import {
  addDays,
  type Alert,
  type AlertStatus,
  DEFAULT_MIN_DROP_PERCENT,
  formatPercent,
  FRESH_PRICE_MS,
  type LatestFare,
  type NearbyDate,
  type PricePoint,
  todayInIstanbul,
} from "@flight-radar/shared";
import { nightsBetween } from "./tripDates.ts";

const time = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const formatTime = (iso: string): string => time.format(new Date(iso));

export const statusNames: Record<AlertStatus, string> = {
  active: "Aktif",
  paused: "Duraklatıldı",
  expired: "Süresi doldu",
};

export const SEARCH_WINDOW_MS = 2 * 60 * 1000;

/** Until when a first price is expected right away, 0 if none is. */
export function searchDeadline(alert: Alert): number {
  if (alert.status === "expired" || alert.lastCheckedAt !== null) return 0;
  return Date.parse(alert.createdAt) + SEARCH_WINDOW_MS;
}

export function checkMessage(alert: Alert, now: number): string | null {
  const deadline = searchDeadline(alert);
  if (now < deadline) return "Fiyat aranıyor…";
  if (deadline) return alert.status === "active" ? "İlk fiyat kontrolü bekleniyor" : null; // paused ones are not checked
  if (alert.lastStatus === "no_flights") return "Bu tarihte uçuş bulunamadı";
  if (alert.lastStatus === "error" || alert.lastStatus === "busy") return "Son kontrolde fiyat alınamadı";
  return null;
}

export function httpsUrl(url: string | null): string | null {
  return url?.startsWith("https://") ? url : null;
}

const shortDay = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });
/** "25 Oca", "17–24 Mar" or "30 Ara – 5 Oca" */
export function shortTripText({ departDate, returnDate }: Pick<NearbyDate, "departDate" | "returnDate">): string {
  const [from, to] = [departDate, returnDate ?? departDate].map((date) => shortDay.format(new Date(date)));
  if (from === to) return from!;
  // Not `formatRange`: that adds the years when they differ.
  return departDate.slice(0, 7) === returnDate?.slice(0, 7) ? `${Number(departDate.slice(8))}–${to}` : `${from} – ${to}`;
}

/** "2 gün erken" or "1 gün geç" */
export function shiftText(alert: Pick<Alert, "departDate">, date: Pick<NearbyDate, "departDate">): string {
  const days = nightsBetween(alert.departDate, date.departDate);
  return `${Math.abs(days)} gün ${days < 0 ? "erken" : "geç"}`;
}

/** The price of the alert's own dates, if it can be compared with the nearby ones. A paused alert can have an old one. */
const comparableFare = ({ latestFare, lastStatus }: Alert, now: number): LatestFare | null =>
  latestFare && lastStatus !== "no_flights" && Date.parse(latestFare.observedAt) >= now - FRESH_PRICE_MS ? latestFare : null;

/** How far back the price is compared, and on how many of these days we must have seen one. */
const COMMENT_DAYS = 14;
const MIN_COMMENT_DAYS = 7;

/** An old price is not worth a comment, nor is one of a flight that has left. */
export const hasPriceComment = (alert: Alert, now: number): boolean =>
  alert.status !== "expired" && comparableFare(alert, now) !== null;

export interface PriceComment {
  text: string;
  kind: "lowest" | "other" | "too_early";
}

/**
 * How good a price is next to those of the two weeks before it. It cannot tell what comes next, and only
 * speaks of prices we saw: a paused alert has days without any.
 */
export function priceComment(
  { totalPrice, observedAt }: Pick<LatestFare, "totalPrice" | "observedAt">,
  history: PricePoint[],
): PriceComment {
  const today = todayInIstanbul(new Date(observedAt));
  const firstDay = addDays(today, 1 - COMMENT_DAYS);
  const recent = history
    .map((point) => ({ day: todayInIstanbul(new Date(point.observedAt)), price: point.totalPrice }))
    .filter(({ day }) => day >= firstDay);
  if (new Set(recent.map(({ day }) => day)).size < MIN_COMMENT_DAYS) {
    return { text: `Fiyat yorumu için ${MIN_COMMENT_DAYS} günlük kayıt gerekiyor.`, kind: "too_early" };
  }

  const days = nightsBetween(recent[0]!.day, today) + 1;
  const prices = recent.map(({ price }) => price).sort((a, b) => a - b);
  const lowest = prices[0]!;
  const highest = prices.at(-1)!;
  const usual = prices[Math.floor(prices.length / 2)]!;
  const isClearlyLess = (a: number, b: number) => a <= b * (1 - DEFAULT_MIN_DROP_PERCENT / 100);

  const comment = (text: string): PriceComment => ({ text: `Son ${days} günde ${text}`, kind: "other" });
  if (!isClearlyLess(lowest, highest)) return comment("belirgin bir değişim görmedik.");
  if (totalPrice <= lowest) {
    // Not good news if it is the usual price and only went up for a while.
    return { ...comment("gördüğümüz en düşük fiyat."), kind: isClearlyLess(totalPrice, usual) ? "lowest" : "other" };
  }
  if (totalPrice >= highest && isClearlyLess(usual, totalPrice)) return comment("gördüğümüz en yüksek fiyat.");
  if (!isClearlyLess(lowest, totalPrice)) return comment("gördüğümüz en düşüğe yakın.");
  return comment(`${formatPercent(1 - lowest / totalPrice)} daha ucuzunu gördük.`);
}

/** The alert's own dates between the nearby ones, in the order of the calendar. */
export function datesAround(alert: Alert, now: number): NearbyDate[] {
  const { departDate, returnDate, lastStatus, lastCheckedAt, nearbyDates } = alert;
  const fare = comparableFare(alert, now);
  const status = fare ? "found" : lastStatus === "no_flights" ? lastStatus : lastCheckedAt ? "failed" : "searching";
  const own: NearbyDate = { departDate, returnDate, status, fare };
  return [...(nearbyDates ?? []), own].sort((a, b) => (a.departDate < b.departDate ? -1 : 1));
}

export type PricedDate = NearbyDate & { fare: LatestFare };

/** The first of the cheapest ones. */
export const cheapestOf = (dates: NearbyDate[]): PricedDate | null =>
  dates
    .filter((date): date is PricedDate => date.fare !== null)
    .reduce<PricedDate | null>((best, date) => (best && best.fare.totalPrice <= date.fare.totalPrice ? best : date), null);

/** The cheapest nearby date, if it is clearly cheaper than the alert's own or if that one has no flights. */
export function cheaperDate(alert: Alert, now: number): PricedDate | null {
  const cheapest = cheapestOf(alert.nearbyDates ?? []);
  if (!cheapest || alert.lastStatus === "no_flights") return cheapest;
  const limit = (comparableFare(alert, now)?.totalPrice ?? 0) * (1 - DEFAULT_MIN_DROP_PERCENT / 100);
  return cheapest.fare.totalPrice <= limit ? cheapest : null;
}

/** What is still missing, or that there is nothing better on the other dates. */
export function nearbyMessage(alert: Alert, now: number, isLate: boolean): string | null {
  const { status, lastStatus } = alert;
  const dates = alert.nearbyDates ?? [];
  const some = (value: NearbyDate["status"]) => dates.some((date) => date.status === value);
  if (some("searching") || some("failed")) {
    if (status !== "active") return "Alarm duraklatıldığı için yakın tarihlere bakmıyoruz.";
    if (some("searching")) return isLate ? "Eksik tarihlere bir saat içinde bakacağız." : "Yakın tarihlere bakıyoruz…";
    return "Bazı tarihlerin fiyatını alamadık, bir saat içinde yeniden deneyeceğiz.";
  }
  if (!some("found")) return lastStatus === "no_flights" ? "Yakın tarihlerde de uçuş yok." : "Yakın tarihlerde uçuş yok.";
  return comparableFare(alert, now) && !cheaperDate(alert, now) ? "Yakın tarihlerde belirgin şekilde daha ucuz bilet yok." : null;
}

export const transferText = (transfers: number): string => (transfers === 0 ? "Direkt" : `${transfers} aktarma`);
