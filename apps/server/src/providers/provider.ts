export interface FareQuery {
  origin: string;
  destination: string;
  departDate: string; // YYYY-MM-DD
  returnDate: string | null;
  directOnly: boolean;
  adults: number;
}

export interface Fare {
  totalPrice: number; // all passengers
  currency: "TRY"; // other currencies would turn exchange rates into price drops
  airline: string | null;
  flightNumbers: string[];
  transfers: number;
  /** What the provider needs to find this fare again. `searchUrl` is the page shown to the user. */
  sourceRef: { searchUrl?: string } & Record<string, unknown>;
}

export interface FlightPriceProvider {
  readonly name: string;
  findCheapest(query: FareQuery): Promise<Fare | null>; // null = no flights
}
