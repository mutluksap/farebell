import { setTimeout } from "node:timers/promises";
import { airportsOf, type FareQuery, type FlightPriceProvider } from "./provider.ts";

/** Invented fares for development. The price depends on the search and moves a little every hour. */
export const mockProvider: FlightPriceProvider = {
  name: "mock",
  async findCheapest(query) {
    await setTimeout(1500); // long enough to see the waiting state
    if (query.directOnly && query.destination === "JFK") return null;

    const seed = seedOf(query);
    const hour = Math.floor(Date.now() / 3_600_000);
    const perAdult = (1500 + (seed % 6000) + (query.withBag ? 1200 : 0)) * (query.returnDate ? 1.8 : 1) * (1 + 0.08 * Math.sin(seed + hour));
    const [from, to] = [airportsOf(query.origin)[0]!, airportsOf(query.destination)[0]!];
    const { departDate, returnDate } = query;
    const baggage = { checked: query.withBag ? { pieces: 1, kg: 20 } : null, cabin: { pieces: 1, kg: 8, isHandbag: false } };
    return {
      totalPrice: Math.round(perAdult) * query.adults,
      currency: "TRY",
      airline: "Deneme Havayolu",
      source: "mock",
      flightNumbers: query.directOnly ? ["DH101"] : ["DH101", "DH202"],
      legs: [
        { from, to, departsAt: `${departDate}T11:35`, arrivesAt: `${departDate}T14:05`, baggage },
        ...(returnDate ? [{ from: to, to: from, departsAt: `${returnDate}T17:05`, arrivesAt: `${returnDate}T21:30`, baggage }] : []),
      ],
      transfers: query.directOnly ? 0 : 1,
      sourceRef: { searchUrl: "https://www.enuygun.com/ucak-bileti/" },
    };
  },
  getBookingUrl: async (fare) => fare.sourceRef.searchUrl,
  close: async () => {},
};

const seedOf = (query: FareQuery): number =>
  [...`${query.origin}${query.destination}${query.departDate}`].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 100_003, 7);
