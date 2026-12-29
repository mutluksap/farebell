import type { LatestFare } from "@flight-radar/shared";
import type { priceSnapshots } from "../db/schema.ts";

/** What users see of a stored price. The rest of `sourceRef` stays on the server. */
export const toFare = (snapshot: typeof priceSnapshots.$inferSelect): LatestFare => ({
  totalPrice: snapshot.totalPrice,
  source: snapshot.source,
  airline: snapshot.airline,
  flightNumbers: snapshot.flightNumbers,
  legs: snapshot.legs,
  transfers: snapshot.transfers,
  observedAt: snapshot.observedAt.toISOString(),
  url: typeof snapshot.sourceRef.searchUrl === "string" ? snapshot.sourceRef.searchUrl : null,
});
