import type { CallToolResult } from "@modelcontextprotocol/client";
import { z } from "zod";
import type { McpSession } from "./mcp-session.ts";
import {
  airportsOf,
  dayFirst,
  type Fare,
  type FareQuery,
  type FlightPriceProvider,
  joinAirlines,
  knownLegs,
  ProviderAnswerError,
} from "./provider.ts";

const legSchema = z.object({
  from: z.string(),
  to: z.string(),
  departureTime: z.string().nullish(), // "2027-02-27T11:35:00", in the local time of the airport
  arrivalTime: z.string().nullish(),
  stops: z.number().int().min(0),
  segments: z.array(z.object({ carrierName: z.string(), flightNumber: z.string() })).min(1),
});

const searchSchema = z.object({
  currency: z.literal("TRY"),
  itineraries: z.array(
    z.object({
      price: z.number().positive(),
      bookingUrl: z.url({ protocol: /^https$/ }),
      outbound: legSchema,
      inbound: legSchema.nullable(),
      baggage: z.object({ checkedBag: z.number() }).optional().catch(undefined), // of all passengers together
    }),
  ),
});

export function createKiwiProvider(session: McpSession): FlightPriceProvider {
  const name = "kiwi";
  return {
    name,
    findCheapest: (query) =>
      session.call(
        "search-flight",
        {
          flyFrom: query.origin === "ISTA" ? "IST" : query.origin,
          flyTo: query.destination === "ISTA" ? "IST" : query.destination,
          departureDate: dayFirst(query.departDate, "/"),
          ...(query.returnDate && { returnDate: dayFirst(query.returnDate, "/") }),
          adults: query.adults,
          currency: "TRY", // the default is EUR
          allow_self_transfer: false, // separate tickets leave the risk of a missed connection to the traveller
          ...(query.directOnly && { max_sector_stopovers: 0 }),
          ...(query.withBag && { adults_hold_bags: Array.from({ length: query.adults }, () => 1) }), // it knows no weight
        },
        (result) => readFare(result, query, name),
      ),
    getBookingUrl: async (fare) => fare.sourceRef.searchUrl,
    close: () => session.close(),
  };
}

function readFare({ structuredContent }: CallToolResult, query: FareQuery, source: string): Fare | null {
  // "Something went wrong." comes with an empty list and is often gone a moment later.
  const { error } = (structuredContent ?? {}) as { error?: unknown };
  if (error) throw new Error(`Kiwi: ${JSON.stringify(error)}`);
  const parsed = searchSchema.safeParse(structuredContent);
  if (!parsed.success) throw new ProviderAnswerError(z.prettifyError(parsed.error));

  // City codes include every airport of the city and cannot be narrowed, so other airports are left
  // out here. Only the 15 cheapest are listed: null can also mean that this airport was not among them.
  const from = airportsOf(query.origin);
  const to = airportsOf(query.destination);
  const [cheapest] = parsed.data.itineraries
    .filter(({ baggage }) => !query.withBag || (baggage?.checkedBag ?? 0) >= query.adults)
    .filter(({ outbound, inbound }) => {
      const goes = from.includes(outbound.from) && to.includes(outbound.to);
      return goes && (query.returnDate ? inbound && to.includes(inbound.from) && from.includes(inbound.to) : !inbound);
    })
    .sort((a, b) => a.price - b.price);
  if (!cheapest) return null;

  const legs = [cheapest.outbound, ...(cheapest.inbound ? [cheapest.inbound] : [])];
  const segments = legs.flatMap((leg) => leg.segments);
  return {
    totalPrice: cheapest.price,
    currency: "TRY",
    airline: joinAirlines(segments.map((segment) => segment.carrierName)),
    flightNumbers: segments.map((segment) => segment.flightNumber),
    legs: knownLegs(
      legs.map((leg) => ({ from: leg.from, to: leg.to, departsAt: readTime(leg.departureTime), arrivesAt: readTime(leg.arrivalTime) })),
    ),
    transfers: legs.reduce((sum, leg) => sum + leg.stops, 0),
    source,
    sourceRef: { searchUrl: cheapest.bookingUrl },
  };
}

/** Without the seconds. A time with a zone is not the one on the ticket. */
const readTime = (time: string | null | undefined): string | null => /^(\d{4}-\d\d-\d\dT\d\d:\d\d)(:\d\d)?$/.exec(time ?? "")?.[1] ?? null;
