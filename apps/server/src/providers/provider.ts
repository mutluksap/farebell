import type { FlightLeg } from "@flight-radar/shared";

export interface FareQuery {
  origin: string;
  destination: string;
  departDate: string; // YYYY-MM-DD
  returnDate: string | null;
  directOnly: boolean;
  withBag: boolean; // see `MIN_BAG_KG`, the price must include it
  adults: number;
}

export interface Fare {
  totalPrice: number; // all passengers
  currency: "TRY"; // other currencies would turn exchange rates into price drops
  airline: string | null;
  flightNumbers: string[]; // both directions
  legs: FlightLeg[]; // one for each direction, or empty if a time is not known
  transfers: number; // both directions together
  source: string;
  /** What the provider needs to find this fare again. `searchUrl` is the page shown to the user. */
  sourceRef: { searchUrl: string } & Record<string, unknown>;
}

export interface FlightPriceProvider {
  readonly name: string;
  findCheapest(query: FareQuery): Promise<Fare | null>; // null = no flights
  /** Works only right after the search that returned the fare, in the same session. */
  getBookingUrl(fare: Fare): Promise<string>;
  /** Ends the session. The next search starts a new one. */
  close(): Promise<void>;
}

/** The provider asked us to slow down. It is left alone until the next run. */
export class ProviderBusyError extends Error {
  override name = "ProviderBusyError";
}

/** An answer we cannot use. Asking the same again would not help. */
export class ProviderAnswerError extends Error {
  override name = "ProviderAnswerError";
}

/** İstanbul (tümü) is two airports, every other place is one. */
export const airportsOf = (code: string): string[] => (code === "ISTA" ? ["IST", "SAW"] : [code]);

export const dayFirst = (isoDate: string, separator: string): string => isoDate.split("-").reverse().join(separator);

type ReadLeg = Omit<FlightLeg, "departsAt" | "arrivesAt"> & { departsAt: string | null; arrivesAt: string | null };

/** The times are only shown, so a price also counts without them. Half of them would be misleading. */
export const knownLegs = (legs: ReadLeg[]): FlightLeg[] =>
  legs.every((leg): leg is FlightLeg => leg.departsAt !== null && leg.arrivesAt !== null) ? legs : [];

/** "AJet", or "AJet, Pegasus" when the two directions differ. */
export const joinAirlines = (names: string[]): string => [...new Set(names)].join(", ");
