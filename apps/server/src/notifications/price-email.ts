import {
  type Airport,
  baggageLines,
  baggageTitle,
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
import type { EmailMessage } from "./email.ts";
import { button, escapeHtml, htmlPage, link, picture, row, styles } from "./html.ts";
import { type News, newsTime, newsTitle, routeText } from "./news.ts";
import { unsubscribeUrl } from "./unsubscribe-token.ts";

export type PriceNews = News & { legs: FlightLeg[] | null };

/** One mail for all news of a user. */
export function priceEmail(to: string, news: PriceNews[], appUrl: string, secret: string): EmailMessage {
  const items = news.map((item) => describe(item, appUrl, secret));
  const subject =
    items.length === 1 ? `${items[0]!.title}: ${items[0]!.route}, ${items[0]!.price}` : `${items.length} alarmında uygun fiyat var`;
  const times = news.some(({ legs }) => legs?.length) ? "Uçuş saatleri havalimanlarının yerel saatidir. " : "";
  const warning = `${times}Fiyatlar hızlı değişir, almadan önce sitedeki son fiyata bak.`;
  const reason = "Bu maili Farebell'de alarm kurduğun için aldın.";
  const stopAll = unsubscribeUrl(appUrl, secret, { kind: "user", id: news[0]!.alert.userId });

  return {
    to,
    subject,
    text: [...items.map(textOf), warning, `${reason}\nBütün fiyat maillerini kapat: ${stopAll}`].join("\n\n"),
    html: htmlPage({
      title: subject,
      body: `<h1 style="${styles.title}">${items.length === 1 ? items[0]!.title : subject}</h1>
${items.map((item) => htmlOf(item, appUrl, items.length > 1)).join("\n")}
<p style="margin:20px 0 0;${styles.muted}">${warning}</p>`,
      footer: `${reason}<br>${link(stopAll, "Bütün fiyat maillerini kapat")}`,
      appUrl,
    }),
    headers: { "List-Unsubscribe": `<${stopAll}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
  };
}

type Item = ReturnType<typeof describe>;

function describe({ notification, alert, query, legs }: PriceNews, appUrl: string, secret: string) {
  const { priceTotal, previousPrice, source, createdAt, bookingUrl, type } = notification;
  const change = priceChange(previousPrice, priceTotal);
  return {
    title: newsTitle(type),
    route: routeText(query),
    places: [getAirport(query.origin), getAirport(query.destination)] as const,
    trip: `${tripText(query)} · ${filterText(query)}`,
    legs: (legs ?? []).map((leg, i) => ({ name: legName(i), value: legText(leg) })),
    baggage: { name: baggageTitle(query.adults), lines: baggageLines(legs ?? []) },
    price: formatPrice(priceTotal),
    drop: change?.direction === "down" ? change.text : null,
    perPerson: query.adults > 1 ? `Kişi başı ${formatPrice(priceTotal / query.adults)}` : null,
    previous: previousPrice === null ? null : formatPrice(previousPrice),
    target: alert.targetPriceTotal === null ? null : totalText(alert.targetPriceTotal, query.adults),
    seen: `${sourceName(source)}, ${newsTime(createdAt)}`,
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
    item.trip,
    ...item.legs.map(({ name, value }) => `${name} ${value}`),
    item.baggage.lines.length > 0 ? `${item.baggage.name}: ${item.baggage.lines.join(" · ")}` : null,
    item.perPerson,
    item.previous && `Önceki fiyat ${item.previous}${item.drop ? `, ${item.drop}` : ""}`,
    item.target && `Hedefin ${item.target}`,
    item.seen,
    "",
    `Satın al: ${item.buy}`,
    `Google Flights'ta karşılaştır: ${item.compare}`,
    `Fiyat geçmişi: ${item.open}`,
    `Bu alarmı durdur: ${item.stop}`,
  ]
    .filter((line) => line !== null)
    .join("\n");

const green = "color:#0b7a48";

function htmlOf(item: Item, appUrl: string, oneOfSeveral: boolean): string {
  const [from, to] = item.places;
  const prices = [
    item.previous && box("Önceki fiyat", item.previous),
    item.target && box("Hedefin", item.target),
  ].filter((cell) => cell !== null);

  return [
    oneOfSeveral && `<h2 style="margin:20px 0 0;padding:20px 0 0;border-top:1px solid #e3e9f5;font-size:16px;${green}">${item.title}: ${escapeHtml(`${from.city} → ${to.city}`)}</h2>`,
    row(
      `${place(from)}<td align="center" valign="top">${picture(appUrl, "route", 80, "→", "display:block;margin:0 auto")}</td>${place(to, "right")}`,
      "margin:16px 0 0",
    ),
    `<p style="margin:8px 0 0;${styles.muted}">${escapeHtml(item.trip)}</p>`,
    row(
      `<td style="font-size:34px;line-height:1.2;font-weight:800;letter-spacing:-0.02em">${item.price}</td>` +
        (item.drop
          ? `<td align="right"><span style="display:inline-block;padding:3px 10px;border-radius:99px;background:#dcf7e8;${green};font-size:14px;font-weight:700;white-space:nowrap">${item.drop}</span></td>`
          : ""),
      "margin:12px 0 0",
    ),
    `<p style="margin:2px 0 14px;${styles.muted}">${[item.perPerson, item.seen].filter((line) => line !== null).map(escapeHtml).join("<br>")}</p>`,
    ...item.legs.map(({ name, value }) => row(box(name, value), "margin:8px 0 0")),
    item.baggage.lines.length > 0 && row(box(item.baggage.name, ...item.baggage.lines), "margin:8px 0 0"),
    prices.length > 0 && row(prices.join('<td width="8"></td>'), "margin:8px 0 0"),
    `<div style="margin:16px 0 0">${button(item.buy, "Satın al")}</div>`,
    `<p style="margin:12px 0 0;font-size:14px;line-height:2.2;text-align:center">${[
      link(item.open, "Fiyat geçmişi"),
      link(item.compare, "Google Flights'ta karşılaştır"),
      link(item.stop, "Bu alarmı durdur"),
    ].join("<br>")}</p>`,
  ]
    .filter((part) => part !== false)
    .join("\n");
}

/** The code of an airport above its city, as on the cards of the site. */
const place = ({ code, city }: Airport, align = "left"): string => {
  const all = code === ISTANBUL_ALL;
  return `<td align="${align}" valign="top" width="36%"><strong style="font-size:28px;line-height:1.15;font-weight:800;letter-spacing:-0.02em">${all ? "IST" : code}</strong><br><span style="${styles.muted}">${escapeHtml(city)}${all ? " (tümü)" : ""}</span></td>`;
};

const box = (name: string, ...lines: string[]): string =>
  `<td valign="top" width="48%" style="padding:10px 14px;border-radius:16px;background:#eef3fd"><span style="${styles.muted}">${name}</span><br><strong style="font-weight:600">${lines.map(escapeHtml).join("<br>")}</strong></td>`;

/** Only a link for the reader to open, we never ask Google Flights ourselves (plan, section 3). */
export function googleFlightsUrl({ origin, destination, departDate, returnDate }: PriceNews["query"]): string {
  // Our own code for all of İstanbul means nothing to Google.
  const place = (code: string) => (code === ISTANBUL_ALL ? "Istanbul" : code);
  const dates = returnDate ? `on ${departDate} through ${returnDate}` : `on ${departDate} one way`;
  const q = `Flights from ${place(origin)} to ${place(destination)} ${dates}`;
  return `https://www.google.com/travel/flights?${new URLSearchParams({ q, curr: "TRY", hl: "tr" })}`;
}
