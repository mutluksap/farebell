import { z } from "zod";
import { type Airport, ISTANBUL_ALL } from "./airport.ts";
import type { QueryStatus } from "./query-status.ts";

export const MAX_ADULTS = 9;
/** The lightest suitcase that counts for `withBag`. Turkish airlines give this much on their flights inside the country. */
export const MIN_BAG_KG = 15;
/** How far flexible dates go, before and after the chosen ones. */
export const NEARBY_DAYS = 3;
/** Older prices are not compared with those of other days, they say little about today's. */
export const FRESH_PRICE_MS = 24 * 60 * 60 * 1000;

/** `expired` means the departure date has passed. Users only switch between the other two. */
export const ALERT_STATUSES = ["active", "paused", "expired"] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

const airportCode = z.string().regex(/^[A-Z]{3}$|^ISTA$/);

/** Body of `POST /api/alerts`. `alertInputError` covers what a schema cannot. */
export const alertInputSchema = z.object({
  origin: airportCode,
  destination: airportCode,
  departDate: z.iso.date(),
  returnDate: z.iso.date().nullable(), // null = one way
  adults: z.int().min(1).max(MAX_ADULTS),
  directOnly: z.boolean(),
  withBag: z.boolean(), // only tickets with a checked bag of `MIN_BAG_KG` or more for everyone
  targetPriceTotal: z.int().min(1).max(100_000_000).nullable(), // TRY for all passengers, null = any drop
  flexibleDates: z.boolean(), // also look at the days around the trip, see `NearbyDate`
});
export type AlertInput = z.infer<typeof alertInputSchema>;

/**
 * Body of `PATCH /api/alerts/:id`: the fields to change. Sending a field with its stored value changes nothing.
 *
 * - The stored alert and the changes together must pass `alertInputError`, except when only pausing.
 * - A different search (any field but the target and `flexibleDates`) starts the alert over: `createdAt` moves to now,
 *   and prices found before it no longer count.
 * - A different target keeps the prices, only the notification rules start over.
 * - An expired alert that gets a valid date becomes active, unless `status` says otherwise.
 */
export const alertUpdateSchema = alertInputSchema.partial().extend({ status: z.enum(["active", "paused"]).optional() });
export type AlertUpdate = z.infer<typeof alertUpdateSchema>;

export type AlertInputError = "same_place" | "departure_in_past" | "return_before_departure";

export function alertInputError(input: AlertInput, today = todayInIstanbul()): AlertInputError | null {
  if (isSamePlace(input.origin, input.destination)) return "same_place";
  if (input.departDate < today) return "departure_in_past";
  if (input.returnDate !== null && input.returnDate < input.departDate) return "return_before_departure";
  return null;
}

const ISTANBUL_CODES = [ISTANBUL_ALL, "IST", "SAW"];

/** İstanbul (tümü) contains the two airports, and no flight joins them either. */
const isSamePlace = (a: string, b: string) => a === b || (ISTANBUL_CODES.includes(a) && ISTANBUL_CODES.includes(b));

const istanbulDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" });
/** YYYY-MM-DD, comparable as text with the dates of an alert. */
export const todayInIstanbul = (now = new Date()): string => istanbulDay.format(now);

export const addDays = (date: string, days: number): string =>
  new Date(Date.parse(date) + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** One direction of a trip. The times are local to each airport and have no zone: "2027-03-17T11:35". */
export interface FlightLeg {
  from: string; // the airport it really leaves from, never İstanbul (tümü)
  to: string;
  departsAt: string;
  arrivesAt: string;
  baggage?: Baggage; // missing if the provider did not tell, or for prices from before we kept it
}

/** What one passenger may bring without paying extra. */
export interface Baggage {
  checked: Bag | null; // null: none
  cabin: (Bag & { isHandbag: boolean }) | null; // null: not known. `isHandbag` only if the provider calls it one
}
export interface Bag {
  pieces: number;
  kg: number | null; // of one piece, null: not known
}

/** The cheapest ticket of the latest check that found one. Read from our records, never asks a provider. */
export interface LatestFare {
  totalPrice: number; // TRY for all passengers
  source: string; // provider name, for example "enuygun"
  airline: string | null;
  flightNumbers: string[];
  legs: FlightLeg[]; // there and, if any, back. Empty for prices from before we kept the times.
  transfers: number;
  observedAt: string; // ISO 8601
  url: string | null; // the provider's page for this search, if it gave one
}

/** The same trip up to `NEARBY_DAYS` earlier or later. Its price is only shown, never mailed. */
export interface NearbyDate {
  departDate: string;
  returnDate: string | null; // as many days after the departure as in the alert
  /** `searching`: no check in the last 24 hours. `failed`: that gave no price, the next run tries again. */
  status: "found" | "no_flights" | "searching" | "failed";
  fare: LatestFare | null; // only when `found`
}

/**
 * Item of `GET /api/alerts`, newest first, and response of every other alert endpoint except delete,
 * which answers 204. Searches are shared between users, but an alert only shows what was found
 * after its own `createdAt`. Only the prices in `nearbyDates` can be older, by up to a day.
 */
export interface Alert extends Omit<AlertInput, "origin" | "destination"> {
  id: string;
  origin: Airport;
  destination: Airport;
  status: AlertStatus;
  createdAt: string; // ISO 8601
  startPrice: number | null; // first price, kept when later ones change
  latestFare: LatestFare | null; // kept when a later check finds nothing
  lastCheckedAt: string | null; // null: the first check has not ended yet
  lastStatus: QueryStatus | null; // how the last check ended
  /** In the order of the calendar, without the alert's own dates and days that are over. null: `flexibleDates` is off */
  nearbyDates: NearbyDate[] | null;
}

/** Item of `GET /api/alerts/:id/history`, oldest first: the cheapest fare of each check since `createdAt`. */
export interface PricePoint {
  observedAt: string;
  totalPrice: number;
  source: string;
}

/** The smallest drop worth a message or another date, in percent. MIN_DROP_PERCENT can change it for messages. */
export const DEFAULT_MIN_DROP_PERCENT = 2;

export const NOTIFICATION_TYPES = ["PRICE_DROP", "TARGET_REACHED"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Item of `GET /api/alerts/:id/notifications`, newest first: what was sent since `createdAt`. */
export interface SentNotification {
  type: NotificationType;
  priceTotal: number; // TRY for all passengers
  previousPrice: number | null;
  source: string;
  sentAt: string; // ISO 8601
  channels: ("email" | "push")[];
}

/** `error` values of `/api/alerts` and `/api/airports` responses. */
export const ALERT_ERRORS = [
  "unauthorized", // 401
  "forbidden", // 403
  "email_not_verified", // 403, only when creating
  "not_found", // 404, also for other users' alerts
  "invalid_input", // 400, as are the rest
  "unknown_airport",
  "same_place",
  "departure_in_past",
  "return_before_departure",
] as const;
export type AlertError = (typeof ALERT_ERRORS)[number];
