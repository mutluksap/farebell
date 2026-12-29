import { airportLabel, type NotificationType, todayInIstanbul } from "@flight-radar/shared";
import { getAirport } from "../airports/airports.ts";
import type { alerts, notifications, priceQueries } from "../db/schema.ts";

/** A row of `notifications` with what it is about. */
export interface News {
  notification: typeof notifications.$inferSelect;
  alert: typeof alerts.$inferSelect;
  query: typeof priceQueries.$inferSelect;
}

/** Why the user has no use for the news any longer, or null. */
export function outdated({ notification, alert, query }: News): string | null {
  const { createdAt, priceTotal } = notification;
  if (alert.status !== "active" || query.departDate < todayInIstanbul()) return "alert_stopped";
  if (createdAt < alert.createdAt) return "search_changed";
  return alert.targetPriceTotal !== null && priceTotal > alert.targetPriceTotal ? "target_changed" : null;
}

export const newsTitle = (type: NotificationType): string => (type === "TARGET_REACHED" ? "Hedef fiyata indi" : "Fiyat düştü");

export const routeText = ({ origin, destination }: News["query"]): string =>
  `${airportLabel(getAirport(origin))} → ${airportLabel(getAirport(destination))}`;

const time = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Istanbul",
});

export const newsTime = (date: Date): string => time.format(date);
