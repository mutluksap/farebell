import type { AlertInput } from "./alert.ts";

const price = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", trailingZeroDisplay: "stripIfInteger" });
const percent = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 1 });
// Flight dates have no time zone. "2027-03-15" parses as UTC midnight, so format it in UTC.
const day = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const formatPrice = (value: number): string => price.format(value);
/** "₺8.000", or "₺8.000 (kişi başı ₺4.000)" for more than one passenger */
export const totalText = (total: number, adults: number): string =>
  adults > 1 ? `${formatPrice(total)} (kişi başı ${formatPrice(total / adults)})` : formatPrice(total);
export const formatDate = (date: string): string => day.format(new Date(date));

/** "17–24 Mar 2027" or "17 Mar 2027 · Tek yön" */
export const tripText = ({ departDate, returnDate }: Pick<AlertInput, "departDate" | "returnDate">): string =>
  returnDate === null || returnDate === departDate
    ? `${formatDate(departDate)} · ${returnDate ? "Günübirlik" : "Tek yön"}`
    : day.formatRange(new Date(departDate), new Date(returnDate));

export const filterText = ({ adults, directOnly }: Pick<AlertInput, "adults" | "directOnly">): string =>
  `${adults} yolcu${directOnly ? " · Direkt" : ""}`;

const sources: Record<string, string> = { enuygun: "Enuygun", kiwi: "Kiwi.com", mock: "Deneme verisi" };
export const sourceName = (source: string): string => sources[source] ?? source;

export interface PriceChange {
  direction: "down" | "up" | "same";
  text: string;
}

export function priceChange(before: number | null, now: number | undefined): PriceChange | null {
  if (!before || now === undefined) return null;
  // Rounded to what is shown, so a tiny difference is not "%0 düştü".
  const ratio = Math.round(((now - before) / before) * 1000) / 1000;
  if (ratio === 0) return { direction: "same", text: "Değişmedi" };
  const direction = ratio < 0 ? "down" : "up";
  return { direction, text: `${percent.format(Math.abs(ratio))} ${ratio < 0 ? "düştü" : "arttı"}` };
}
