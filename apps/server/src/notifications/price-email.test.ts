import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { googleFlightsUrl, priceEmail, type PriceNews } from "./price-email.ts";

const APP_URL = "https://app.example";
const alertId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";

interface Changes {
  legs?: PriceNews["legs"];
  notification?: Partial<PriceNews["notification"]>;
  alert?: Partial<PriceNews["alert"]>;
  query?: Partial<PriceNews["query"]>;
}
const news = ({ notification, alert, query, legs = null }: Changes = {}) =>
  ({
    notification: {
      type: "PRICE_DROP",
      priceTotal: 9550,
      previousPrice: 10_000,
      source: "enuygun",
      bookingUrl: "https://enuygun.example/book?a=1&b=2",
      createdAt: new Date("2026-12-29T10:02:00Z"),
      ...notification,
    },
    alert: { id: alertId, userId, targetPriceTotal: null, ...alert },
    query: { origin: "IST", destination: "BER", departDate: "2027-03-17", returnDate: "2027-03-24", adults: 2, directOnly: true, ...query },
    legs,
  }) as PriceNews;
const mail = (...items: PriceNews[]) => priceEmail("ayse@example.com", items, APP_URL, "secret");

it("tells the flight, both prices, where they were seen and the links", () => {
  const { subject, text, html, headers } = mail(news());
  expect(subject).toBe("Fiyat düştü: İstanbul (IST) → Berlin (BER), ₺9.550");
  const lines = ["17–24 Mar 2027 · 2 yolcu · Direkt", "Kişi başı ₺4.775", "₺10.000", "%4,5 düştü", "Enuygun, 29 Ara 13:02"];
  for (const line of lines) {
    expect(text).toContain(line);
    expect(html).toContain(line);
  }
  expect(text).toContain("Önceki fiyat ₺10.000, %4,5 düştü\n");
  expect(text).toContain("Satın al: https://enuygun.example/book?a=1&b=2");
  expect(html).toContain('href="https://enuygun.example/book?a=1&amp;b=2"');
  expect(text).toContain(`Fiyat geçmişi: ${APP_URL}/alarm/${alertId}`);
  expect(text).toContain(`Bu alarmı durdur: ${APP_URL}/api/email/unsubscribe?token=alert.${alertId}.`);

  const stopAll = /Bütün fiyat maillerini kapat: (\S+)/.exec(text)![1]!;
  expect(stopAll).toContain(`token=user.${userId}.`);
  expect(headers).toEqual({ "List-Unsubscribe": `<${stopAll}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
});

it("tells when the flights leave and land, if it is known", () => {
  const { text, html } = mail(
    news({
      legs: [
        { from: "IST", to: "BER", departsAt: "2027-03-17T11:35", arrivesAt: "2027-03-17T12:40" },
        { from: "BER", to: "SAW", departsAt: "2027-03-24T22:10", arrivesAt: "2027-03-25T03:05" },
      ],
    }),
  );
  expect(text).toContain("Direkt\nGidiş IST 11:35 → BER 12:40\nDönüş BER 22:10 → SAW 03:05 (+1 gün)\n");
  expect(html).toMatch(/Gidiş<[^]*>IST 11:35 → BER 12:40<[^]*Dönüş<[^]*>BER 22:10 → SAW 03:05 \(\+1 gün\)</);
  expect(text).toContain("yerel saatidir");
  expect(mail(news()).text).not.toMatch(/Gidiş|yerel saat/);
});

it("tells what each passenger may bring, if it is known", () => {
  const leg = { from: "IST", to: "BER", departsAt: "2027-03-17T11:35", arrivesAt: "2027-03-17T12:40" };
  const baggage = { checked: null, cabin: { pieces: 1, kg: 8, isHandbag: false } };
  const { text, html } = mail(news({ legs: [{ ...leg, baggage }] }));
  expect(text).toContain("12:40\nBagaj (kişi başı): Valiz yok, 8 kg el bagajı\n");
  expect(html).toMatch(/Bagaj \(kişi başı\)<[^]*>Valiz yok, 8 kg el bagajı</);
  const back = { ...leg, baggage: { ...baggage, checked: { pieces: 1, kg: 15 } } };
  expect(mail(news({ legs: [{ ...leg, baggage }, back] })).html).toMatch(/Gidiş: Valiz yok, [^<]*<br>Dönüş: 15 kg valiz, /);
  expect(mail(news({ legs: [leg] })).text).not.toContain("Bagaj");
});

it("names the target, also without an earlier price", () => {
  const { subject, text } = mail(news({ notification: { type: "TARGET_REACHED", previousPrice: null }, alert: { targetPriceTotal: 9600 } }));
  expect(subject).toMatch(/^Hedef fiyata indi: /);
  expect(text).toContain("Hedefin ₺9.600 (kişi başı ₺4.800)");
  expect(text).not.toContain("Önceki fiyat");
});

it("does not call a higher price a drop", () => {
  const { text, html } = mail(news({ notification: { type: "TARGET_REACHED", previousPrice: 9000 }, alert: { targetPriceTotal: 9600 } }));
  expect(text).toMatch(/Önceki fiyat ₺9\.000\n/);
  expect(html).not.toContain("düştü");
});

it("shows airports as the site does", () => {
  const { html } = mail(news({ query: { origin: "ISTA" } }));
  expect(html).toMatch(/>IST<[^]*>İstanbul \(tümü\)<[^]*>BER<[^]*>Berlin</);
});

it("takes its pictures from the site", () => {
  const pictures = [...mail(news()).html.matchAll(/src="([^"]+)"/g)].map((match) => match[1]!);
  expect(pictures).toHaveLength(2);
  for (const address of pictures) {
    expect(address.startsWith(`${APP_URL}/mail/`)).toBe(true);
    expect(existsSync(new URL(`../../../web/public${new URL(address).pathname}`, import.meta.url))).toBe(true);
  }
});

it("holds several alerts", () => {
  const { subject, text } = mail(news(), news({ query: { destination: "AMS", returnDate: null } }));
  expect(subject).toBe("2 alarmında uygun fiyat var");
  expect(text).toMatch(/\(BER\)[^]*\(AMS\)\n17 Mar 2027 · Tek yön/);
});

it("asks Google Flights for the same trip", () => {
  const params = (changes: Changes["query"]) => new URL(googleFlightsUrl(news({ query: changes }).query)).searchParams.get("q");
  expect(params({})).toBe("Flights from IST to BER on 2027-03-17 through 2027-03-24");
  expect(params({ origin: "ISTA", returnDate: null })).toBe("Flights from Istanbul to BER on 2027-03-17 one way");
});
