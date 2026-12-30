import type { AlertInput, Bag, Baggage, FlightLeg } from "./alert.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const price = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", trailingZeroDisplay: "stripIfInteger" });
const percent = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 1 });
// Flight dates have no time zone. "2027-03-15" parses as UTC midnight, so format it in UTC.
const day = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const formatPrice = (value: number): string => price.format(value);
/** "%17,1" for 0.171 */
export const formatPercent = (ratio: number): string => percent.format(ratio);
/** "₺8.000", or "₺8.000 (kişi başı ₺4.000)" for more than one passenger */
export const totalText = (total: number, adults: number): string =>
  adults > 1 ? `${formatPrice(total)} (kişi başı ${formatPrice(total / adults)})` : formatPrice(total);
export const formatDate = (date: string): string => day.format(new Date(date));

/** "17–24 Mar 2027" or "17 Mar 2027 · Tek yön" */
export const tripText = ({ departDate, returnDate }: Pick<AlertInput, "departDate" | "returnDate">): string =>
  returnDate === null || returnDate === departDate
    ? `${formatDate(departDate)} · ${returnDate ? "Günübirlik" : "Tek yön"}`
    : day.formatRange(new Date(departDate), new Date(returnDate));

export const filterText = ({ adults, directOnly, withBag }: Pick<AlertInput, "adults" | "directOnly" | "withBag">): string =>
  [`${adults} yolcu`, directOnly && "Direkt", withBag && "Valizli"].filter(Boolean).join(" · ");

/** "SAW 11:35 → BER 12:40", and "(+1 gün)" after it when the flight lands on another day */
export function legText({ from, to, departsAt, arrivesAt }: FlightLeg): string {
  const days = (Date.parse(arrivesAt.slice(0, 10)) - Date.parse(departsAt.slice(0, 10))) / DAY_MS;
  const otherDay = days === 0 ? "" : ` (${days > 0 ? "+" : ""}${days} gün)`;
  return `${from} ${departsAt.slice(11)} → ${to} ${arrivesAt.slice(11)}${otherDay}`;
}
/** Of a flight by its place in `legs`. */
export const legName = (index: number): string => (index === 0 ? "Gidiş" : "Dönüş");

/** "Valiz yok, 8 kg el bagajı", or a line for each direction if they differ. Without the ones that are not known. */
export function baggageLines(legs: FlightLeg[]): string[] {
  const texts = legs.map(({ baggage }) => baggage && baggageText(baggage));
  const isSame = new Set(texts).size === 1;
  return texts.flatMap((text, i) => (!text || (isSame && i > 0) ? [] : isSame ? text : `${legName(i)}: ${text}`));
}

function baggageText({ checked, cabin }: Baggage): string {
  const checkedText = checked ? bagText(checked, "valiz") : "Valiz yok";
  return cabin ? `${checkedText}, ${bagText(cabin, cabin.isHandbag ? "el çantası" : "el bagajı")}` : checkedText;
}

/** "15 kg valiz", "2 × 23 kg valiz" or "1 valiz" */
const bagText = ({ pieces, kg }: Bag, name: string): string =>
  kg === null ? `${pieces} ${name}` : `${pieces > 1 ? `${pieces} × ` : ""}${kg} kg ${name}`;
/** The amounts in `baggageLines` are for each passenger. */
export const baggageTitle = (adults: number): string => (adults > 1 ? "Bagaj (kişi başı)" : "Bagaj");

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
  return { direction, text: `${formatPercent(Math.abs(ratio))} ${ratio < 0 ? "düştü" : "arttı"}` };
}
