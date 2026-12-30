import { type Bag, type Baggage, MIN_BAG_KG } from "@flight-radar/shared";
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

/**
 * Enuygun reads a code that is also a city code as the whole city: DXB gives flights to Sharjah.
 * These names, tried on 29 December 2026, give only the airport. Any other name can be matched with
 * a different place ("Josep Tarradellas Barcelona-El Prat" with San José), so try before adding one.
 */
const PLACES: Record<string, string> = {
  ISTA: "IST",
  IST: "İstanbul Havalimanı",
  AMS: "Amsterdam Schiphol Havalimanı",
  BCN: "Barselona El Prat Havalimanı",
  BER: "Berlin Brandenburg Havalimanı",
  BKK: "Suvarnabhumi Havalimanı",
  BRU: "Brussels Havalimanı",
  CPH: "Copenhagen Kastrup International Airport",
  DUS: "Düsseldorf Havalimanı",
  DXB: "Dubai International Airport",
  FRA: "Frankfurt Havalimanı",
  HOU: "William P. Hobby Havalimanı",
  OSL: "Oslo Havalimanı",
  SHA: "Shanghai Hongqiao Havalimanı",
  WAW: "Varşova Chopin Havalimanı",
};
const placeOf = (code: string): string => PLACES[code] ?? code;

const flightSchema = z.object({
  enuid: z.string(),
  airline: z.string(),
  flight_numbers: z.string(), // "JU423 JU356"
  departure: z.string(), // "27.01.2027 11:35 SAW", in the local time of the airport
  arrival: z.string(),
  stops: z.number().int().min(0),
  price: z.string(),
  baggage: z.string().optional().catch(undefined), // only shown, so a price also counts without it
  // Only in a search with a bag, and there it can be missing if `price` already includes one.
  baggage_fare: z.object({ package_id: z.string(), price: z.string(), checked_baggage: z.string() }).optional(),
});
type Flight = z.infer<typeof flightSchema>;

const searchSchema = z.object({
  data: z.object({
    search_url: z.url({ protocol: /^https$/ }),
    request_id: z.string(),
    currency: z.literal("TRY"),
    flights: z.object({ departure: z.array(flightSchema), return: z.array(flightSchema) }),
    round_trip: z
      .object({
        checked_baggage_kg: z.number().optional(), // the bag that `cheapest` includes
        cheapest: z.object({
          departure_flight_id: z.string(),
          return_flight_id: z.string(),
          formatted_price: z.string(),
        }),
      })
      .optional(),
  }),
});

const noResultsSchema = z.object({
  error_code: z.literal("no_results"),
  data: z.object({ search_params: z.object({ origin: z.string(), destination: z.string() }) }),
});

const allocateSchema = z.object({ data: z.object({ deep_link_url: z.url({ protocol: /^https$/ }) }) });

export function createEnuygunProvider(session: McpSession): FlightPriceProvider {
  const name = "enuygun";
  return {
    name,
    findCheapest: (query) =>
      session.call(
        "flight_search",
        {
          origin: placeOf(query.origin),
          destination: placeOf(query.destination),
          departure_date: dayFirst(query.departDate, "."),
          ...(query.returnDate && { return_date: dayFirst(query.returnDate, ".") }),
          adults: query.adults,
          ...(query.directOnly && { direct_flight: true }),
          ...(query.withBag && { checked_baggage_kg: MIN_BAG_KG }),
          limit: 1, // the first flight is the cheapest of the whole search, with the bag if there is one
        },
        (result) => readFare(readBody(result), query, name),
      ),
    getBookingUrl: ({ sourceRef }) =>
      session.call(
        "flight_allocate",
        {
          flight_ids: sourceRef.flightIds,
          request_id: sourceRef.requestId,
          ...(sourceRef.packageIds ? { package_ids: sourceRef.packageIds } : undefined),
        },
        (result) => parse(allocateSchema, readBody(result)).data.deep_link_url,
        false, // a new session does not know the search
      ),
    close: () => session.close(),
  };
}

/** The answer is JSON in a text block. Errors come with `isError: false` and `success: false`. */
function readBody(result: CallToolResult): unknown {
  const block = result.content[0];
  try {
    if (block?.type === "text") return JSON.parse(block.text);
  } catch {
    // Reported below.
  }
  throw new ProviderAnswerError(`Expected JSON, got ${JSON.stringify(block)?.slice(0, 200)}`);
}

function readFare(body: unknown, query: FareQuery, source: string): Fare | null {
  const noResults = noResultsSchema.safeParse(body);
  if (noResults.success) {
    const { origin, destination } = noResults.data.data.search_params;
    // "BERA" is all of Berlin. Any other code means that a different place was searched.
    if (origin.slice(0, 3) === query.origin.slice(0, 3) && destination.slice(0, 3) === query.destination.slice(0, 3)) return null;
    throw new ProviderAnswerError(`Searched ${origin}-${destination} for ${query.origin}-${query.destination}`);
  }

  const { data } = parse(searchSchema, body);
  // A price without the bag would look like a big drop, and one with a bag nobody asked for like a rise.
  if (query.withBag && query.returnDate && data.round_trip?.checked_baggage_kg !== MIN_BAG_KG) {
    throw new ProviderAnswerError("The price of the round trip is without a bag");
  }
  if (!query.withBag) for (const flight of [...data.flights.departure, ...data.flights.return]) delete flight.baggage_fare;

  const pair = data.round_trip?.cheapest;
  const flights = query.returnDate
    ? [
        data.flights.departure.find((flight) => flight.enuid === pair?.departure_flight_id),
        data.flights.return.find((flight) => flight.enuid === pair?.return_flight_id),
      ]
    : [data.flights.departure[0]];
  if (!flights.every((flight) => flight !== undefined)) throw new ProviderAnswerError("The cheapest flight is not listed");

  const [outbound, inbound] = flights;
  const legs = [readLeg(outbound!, query.origin, query.destination, query)];
  if (inbound) legs.push(readLeg(inbound, query.destination, query.origin, query));

  const packageIds = flights.flatMap((flight) => flight.baggage_fare?.package_id ?? []);
  const price = pair && query.returnDate ? pair.formatted_price : (outbound!.baggage_fare?.price ?? outbound!.price);

  return {
    totalPrice: readPrice(price),
    currency: data.currency,
    airline: joinAirlines(flights.map((flight) => flight.airline)),
    flightNumbers: flights.flatMap((flight) => flight.flight_numbers.split(" ")),
    legs: knownLegs(legs),
    transfers: flights.reduce((sum, flight) => sum + flight.stops, 0),
    source,
    sourceRef: {
      searchUrl: data.search_url,
      requestId: data.request_id,
      flightIds: flights.map((flight) => flight.enuid),
      ...(packageIds.length > 0 && { packageIds }),
    },
  };
}

/** Refuses a flight that is not what was asked for. */
function readLeg(flight: Flight, origin: string, destination: string, { directOnly, withBag }: FareQuery) {
  const { departure, arrival, stops } = flight;
  const from = departure.slice(-3);
  const to = arrival.slice(-3);
  if (!airportsOf(origin).includes(from) || !airportsOf(destination).includes(to)) {
    throw new ProviderAnswerError(`Got a flight ${from}-${to} for ${origin}-${destination}`);
  }
  if (directOnly && stops > 0) throw new ProviderAnswerError("Got a transfer in a direct search");
  const baggage = baggageOf(flight);
  const checked = baggage?.checked;
  if (withBag && (!checked || (checked.kg ?? MIN_BAG_KG) < MIN_BAG_KG)) throw new ProviderAnswerError("Got a flight without a bag");
  return { from, to, departsAt: readTime(departure), arrivesAt: readTime(arrival), baggage };
}

function readTime(text: string): string | null {
  const [, day, month, year, time] = /^(\d\d)\.(\d\d)\.(\d{4}) (\d\d:\d\d) /.exec(text) ?? [];
  return time ? `${year}-${month}-${day}T${time}` : null;
}

/** `baggage` tells about the fare of `price`. What a dearer package allows in the cabin is not known. */
function baggageOf({ price, baggage, baggage_fare: fare }: Flight): Baggage | undefined {
  if (!fare || fare.price === price) return readBaggage(baggage);
  const checked = readBag(fare.checked_baggage);
  return checked && { checked, cabin: null };
}

/** "cabin 1x8 kg, no checked bag". undefined if we cannot tell whether there is a checked bag. */
export function readBaggage(text = ""): Baggage | undefined {
  const [, cabin = "", checkedText] = /^cabin (.+), (?:no checked bag|checked (.+))$/.exec(text) ?? [];
  const checked = checkedText === undefined ? null : readBag(checkedText);
  if (!cabin || checked === undefined) return undefined;
  const isHandbag = /el çantası/i.test(cabin);
  const bag = readBag(cabin) ?? (isHandbag ? { pieces: 1, kg: null } : undefined); // also only "El çantası"
  return { checked, cabin: bag ? { ...bag, isHandbag } : null };
}

/** "1x15 kg", "1 parça X 15 kg bagaj" or "1 parça bagaj". "1x0 kg" is a bag whose weight Enuygun does not know, "0x0 kg" tells nothing. */
function readBag(text: string): Bag | undefined {
  const [, pieces, kg] = /^(\d+)(?:x| parça(?: [xX])?)(?: ?(\d+) kg)?/.exec(text) ?? [];
  return Number(pieces) ? { pieces: Number(pieces), kg: Number(kg) || null } : undefined;
}

/** "13.962 TL" or "13.962,50 TL" */
export function readPrice(text: string): number {
  const match = /^(\d{1,3}(?:\.\d{3})*)(?:,(\d{2}))? TL$/.exec(text);
  const price = match ? Number(`${match[1]!.replaceAll(".", "")}.${match[2] ?? "0"}`) : 0;
  if (price <= 0) throw new ProviderAnswerError(`Not a price: ${text}`);
  return price;
}

function parse<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  throw new ProviderAnswerError(`${JSON.stringify(body)?.slice(0, 200)}\n${z.prettifyError(parsed.error)}`);
}
