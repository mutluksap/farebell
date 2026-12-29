import type { Alert, AlertStatus } from "@flight-radar/shared";

const price = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", trailingZeroDisplay: "stripIfInteger" });
const percent = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 1 });
// Flight dates have no time zone. "2027-03-15" parses as UTC midnight, so format it in UTC.
const day = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const time = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const formatPrice = (value: number): string => price.format(value);
/** "₺8.000", or "₺8.000 (kişi başı ₺4.000)" for more than one passenger */
export const totalText = (total: number, adults: number): string =>
  adults > 1 ? `${formatPrice(total)} (kişi başı ${formatPrice(total / adults)})` : formatPrice(total);
export const formatDate = (date: string): string => day.format(new Date(date));
export const formatTime = (iso: string): string => time.format(new Date(iso));

/** "17–24 Mar 2027" or "17 Mar 2027 · Tek yön" */
export const tripText = ({ departDate, returnDate }: Pick<Alert, "departDate" | "returnDate">): string =>
  returnDate === null || returnDate === departDate
    ? `${formatDate(departDate)} · ${returnDate ? "Günübirlik" : "Tek yön"}`
    : day.formatRange(new Date(departDate), new Date(returnDate));

export const filterText = ({ adults, directOnly }: Pick<Alert, "adults" | "directOnly">): string =>
  `${adults} yolcu${directOnly ? " · Direkt" : ""}`;

const sources: Record<string, string> = { enuygun: "Enuygun", kiwi: "Kiwi.com", mock: "Deneme verisi" };
export const sourceName = (source: string): string => sources[source] ?? source;

export const statusNames: Record<AlertStatus, string> = {
  active: "Aktif",
  paused: "Duraklatıldı",
  expired: "Süresi doldu",
};

/** Compared to the start of the alert. */
export interface PriceChange {
  direction: "down" | "up" | "same";
  text: string;
}

export function priceChange(start: number | null, latest: number | undefined): PriceChange | null {
  if (!start || latest === undefined) return null;
  // Rounded to what is shown, so a tiny difference is not "%0 düştü".
  const ratio = Math.round(((latest - start) / start) * 1000) / 1000;
  if (ratio === 0) return { direction: "same", text: "Değişmedi" };
  const direction = ratio < 0 ? "down" : "up";
  return { direction, text: `${percent.format(Math.abs(ratio))} ${ratio < 0 ? "düştü" : "arttı"}` };
}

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

export const transferText = (transfers: number): string => (transfers === 0 ? "Direkt" : `${transfers} aktarma`);
