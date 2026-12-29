import {
  airportLabel,
  filterText,
  type FlightLeg,
  formatPrice,
  ISTANBUL_ALL,
  legName,
  legText,
  priceChange,
  sourceName,
  totalText,
  tripText,
} from "@flight-radar/shared";
import { getAirport } from "../airports/airports.ts";
import type { alerts, notifications, priceQueries } from "../db/schema.ts";
import type { EmailMessage } from "./email.ts";
import { escapeHtml, htmlPage, styles } from "./html.ts";
import { unsubscribeUrl } from "./unsubscribe-token.ts";

export interface PriceNews {
  notification: typeof notifications.$inferSelect;
  alert: typeof alerts.$inferSelect;
  query: typeof priceQueries.$inferSelect;
  legs: FlightLeg[] | null;
}

const time = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Istanbul",
});

/** One mail for all news of a user. */
export function priceEmail(to: string, news: PriceNews[], appUrl: string, secret: string): EmailMessage {
  const items = news.map((item) => describe(item, appUrl, secret));
  const subject =
    items.length === 1 ? `${items[0]!.title}: ${items[0]!.route}, ${items[0]!.price}` : `${items.length} alarmında uygun fiyat var`;
  const times = news.some(({ legs }) => legs?.length) ? "Uçuş saatleri havalimanlarının yerel saatidir. " : "";
  const warning = `${times}Fiyatlar hızlı değişir, almadan önce sitedeki son fiyata bak.`;
  const reason = "Bu maili Uçuş Fiyat Alarmı'nda alarm kurduğun için aldın.";
  const stopAll = unsubscribeUrl(appUrl, secret, { kind: "user", id: news[0]!.alert.userId });

  return {
    to,
    subject,
    text: [...items.map(textOf), warning, `${reason}\nBütün fiyat maillerini kapat: ${stopAll}`].join("\n\n"),
    html: htmlPage(
      subject,
      `${items.map(htmlOf).join("\n")}
      <p style="${styles.muted}">${warning}</p>
      <p style="${styles.muted}">${reason} ${link(stopAll, "Bütün fiyat maillerini kapat")}</p>`,
    ),
    headers: { "List-Unsubscribe": `<${stopAll}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

type Item = ReturnType<typeof describe>;

function describe({ notification, alert, query, legs }: PriceNews, appUrl: string, secret: string) {
  const { priceTotal, previousPrice, source, createdAt, bookingUrl, type } = notification;
  const change = priceChange(previousPrice, priceTotal);
  return {
    title: type === "TARGET_REACHED" ? "Hedef fiyata indi" : "Fiyat düştü",
    route: `${airportLabel(getAirport(query.origin))} → ${airportLabel(getAirport(query.destination))}`,
    trip: [`${tripText(query)} · ${filterText(query)}`, ...(legs ?? []).map((leg, i) => `${legName(i)} ${legText(leg)}`)],
    price: formatPrice(priceTotal),
    details: [
      query.adults > 1 && `Kişi başı ${formatPrice(priceTotal / query.adults)}`,
      previousPrice !== null && `Önceki fiyat ${formatPrice(previousPrice)}${change?.direction === "down" ? `, ${change.text}` : ""}`,
      alert.targetPriceTotal !== null && `Hedefin ${totalText(alert.targetPriceTotal, query.adults)}`,
      `${sourceName(source)}, ${time.format(createdAt)}`,
    ].filter((line) => line !== false),
    buy: bookingUrl,
    compare: googleFlightsUrl(query),
    open: `${appUrl}/alarm/${alert.id}`,
    stop: unsubscribeUrl(appUrl, secret, { kind: "alert", id: alert.id }),
  };
}

const textOf = (item: Item): string =>
  [
    `${item.title}: ${item.price}`,
    item.route,
    ...item.trip,
    ...item.details,
    "",
    `Satın al: ${item.buy}`,
    `Google Flights'ta karşılaştır: ${item.compare}`,
    `Fiyat geçmişi: ${item.open}`,
    `Bu alarmı durdur: ${item.stop}`,
  ].join("\n");

const htmlOf = (item: Item): string => `      <div style="margin:0 0 24px;padding:20px;border:1px solid #e3e9f5;border-radius:16px">
        <p style="margin:0;font-weight:700;color:#0b7a48">${item.title}</p>
        <h1 style="margin:4px 0 0;font-size:18px;line-height:1.4">${escapeHtml(item.route)}</h1>
        <p style="margin:0;${styles.muted}">${item.trip.map(escapeHtml).join("<br>")}</p>
        <p style="margin:12px 0 0;font-size:34px;line-height:1.2;font-weight:800">${escapeHtml(item.price)}</p>
        <p style="margin:4px 0 16px;${styles.muted}">${item.details.map(escapeHtml).join("<br>")}</p>
        <p style="margin:0 0 16px"><a href="${escapeHtml(item.buy)}" style="${styles.button}">Satın al</a></p>
        <p style="margin:0;font-size:14px;line-height:2">
          ${link(item.compare, "Google Flights'ta karşılaştır")}<br>
          ${link(item.open, "Fiyat geçmişi")}<br>
          ${link(item.stop, "Bu alarmı durdur")}
        </p>
      </div>`;

const link = (url: string, text: string): string => `<a href="${escapeHtml(url)}" style="${styles.link}">${text}</a>`;

/** Only a link for the reader to open, we never ask Google Flights ourselves (plan, section 3). */
export function googleFlightsUrl({ origin, destination, departDate, returnDate }: PriceNews["query"]): string {
  // Our own code for all of İstanbul means nothing to Google.
  const place = (code: string) => (code === ISTANBUL_ALL ? "Istanbul" : code);
  const dates = returnDate ? `on ${departDate} through ${returnDate}` : `on ${departDate} one way`;
  const q = `Flights from ${place(origin)} to ${place(destination)} ${dates}`;
  return `https://www.google.com/travel/flights?${new URLSearchParams({ q, curr: "TRY", hl: "tr" })}`;
}
