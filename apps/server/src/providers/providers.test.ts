import { readFileSync } from "node:fs";
import type { CallToolResult } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vitest";
import { createEnuygunProvider, readBaggage, readPrice } from "./enuygun.ts";
import { createKiwiProvider } from "./kiwi.ts";
import type { McpSession } from "./mcp-session.ts";
import { type FareQuery, ProviderAnswerError } from "./provider.ts";

/** Real answers of 28 to 30 December 2026, without the fields we do not use. */
const sample = (name: string) => JSON.parse(readFileSync(new URL(`./samples/${name}.json`, import.meta.url), "utf8"));

/** Answers every call with the same body and remembers what was asked. */
function fakeSession(body: unknown) {
  const calls: { tool: string; args: Record<string, unknown> }[] = [];
  const result: CallToolResult = {
    content: [{ type: "text", text: JSON.stringify(body) }],
    structuredContent: body as Record<string, unknown>,
  };
  const session: McpSession = {
    call: async (tool, args, read) => {
      calls.push({ tool, args });
      return read(result);
    },
    close: async () => {},
  };
  return { session, calls };
}

const query: FareQuery = {
  origin: "SAW",
  destination: "ADB",
  departDate: "2027-02-27",
  returnDate: "2027-03-06",
  directOnly: true,
  withBag: false,
  adults: 2,
};

describe("Enuygun", () => {
  const find = (body: unknown, change: Partial<FareQuery> = {}) =>
    createEnuygunProvider(fakeSession(body).session).findCheapest({ ...query, ...change });

  it("reads a round trip and asks for it in the provider's terms", async () => {
    const { session, calls } = fakeSession(sample("enuygun-return"));
    const checked = { pieces: 1, kg: 15 };
    const cabin = { pieces: 1, kg: null, isHandbag: false };
    expect(await createEnuygunProvider(session).findCheapest(query)).toEqual({
      totalPrice: 6764,
      currency: "TRY",
      airline: "Pegasus, AJet",
      flightNumbers: ["PC2202", "VF3071"],
      legs: [
        { from: "SAW", to: "ADB", departsAt: "2027-02-27T00:50", arrivesAt: "2027-02-27T01:55", baggage: { checked, cabin } },
        {
          from: "ADB",
          to: "SAW",
          departsAt: "2027-03-06T23:00",
          arrivesAt: "2027-03-07T00:20",
          baggage: { checked, cabin: { ...cabin, kg: 8 } },
        },
      ],
      transfers: 0,
      source: "enuygun",
      sourceRef: {
        searchUrl: expect.stringMatching(/^https:\/\/www\.enuygun\.com\/ucak-bileti\/arama\//),
        requestId: "f53577ff14f0241196b3ba",
        flightIds: ["PC2202:P:2027-02-27 00:50:00:15X1", "VF3071:P:2027-03-06 23:00:00:15X1"],
      },
    });
    expect(calls).toEqual([
      {
        tool: "flight_search",
        args: {
          origin: "SAW",
          destination: "ADB",
          departure_date: "27.02.2027",
          return_date: "06.03.2027",
          adults: 2,
          direct_flight: true,
          limit: 1,
        },
      },
    ]);
  });

  it("asks for one airport by name and for all of İstanbul by its code", async () => {
    const { session, calls } = fakeSession(sample("enuygun-transfer"));
    const provider = createEnuygunProvider(session);
    const toBerlin = { ...query, destination: "BER", directOnly: false };
    const fare = await provider.findCheapest({ ...toBerlin, origin: "IST" });
    expect(fare).toMatchObject({ totalPrice: 11_791, flightNumbers: ["JU427", "JU354", "JU355", "JU422"], transfers: 2 });
    // One flight for each direction, also with a transfer on the way.
    expect(fare!.legs[0]).toMatchObject({ from: "IST", to: "BER", departsAt: "2027-02-27T05:25", arrivesAt: "2027-02-27T08:40" });
    expect(fare!.legs).toHaveLength(2);
    await provider.findCheapest({ ...toBerlin, origin: "ISTA" });
    expect(calls.map(({ args }) => args.origin)).toEqual(["İstanbul Havalimanı", "IST"]);
  });

  it("refuses flights of another airport, transfers in a direct search and other currencies", async () => {
    const oneWay = { returnDate: null, directOnly: false };
    await expect(find(sample("enuygun-sharjah"), { ...oneWay, origin: "ISTA", destination: "DXB" })).rejects.toThrow("SAW-SHJ");
    await expect(find(sample("enuygun-transfer"), { origin: "IST", destination: "BER" })).rejects.toThrow("transfer");
    await expect(find(sample("enuygun-transfer"), { origin: "SAW", destination: "BER", directOnly: false })).rejects.toThrow("IST-BER");
    const otherReturn = sample("enuygun-return");
    otherReturn.data.flights.return[0].arrival = "07.03.2027 00:20 IST";
    await expect(find(otherReturn)).rejects.toThrow("ADB-IST");
    const euro = sample("enuygun-return");
    euro.data.currency = "EUR";
    await expect(find(euro)).rejects.toThrow(ProviderAnswerError);
  });

  it("keeps a price whose times it cannot read, without any of them", async () => {
    const body = sample("enuygun-return");
    body.data.flights.return[0].arrival = "07.03.2027 SAW";
    expect(await find(body)).toMatchObject({ totalPrice: 6764, legs: [] });
  });

  it("reads the baggage texts of 30 December 2026", () => {
    const cabin = (kg: number | null, isHandbag = false) => ({ pieces: 1, kg, isHandbag });
    const bag = (pieces: number, kg: number | null) => ({ pieces, kg });
    const texts = {
      "cabin 1x8 kg, no checked bag": { checked: null, cabin: cabin(8) },
      "cabin 1 parça X 4 kg el çantası (40x30x15 cm), no checked bag": { checked: null, cabin: cabin(4, true) },
      "cabin El çantası, no checked bag": { checked: null, cabin: cabin(null, true) },
      "cabin 1x8 kg, checked 2x23 kg": { checked: bag(2, 23), cabin: cabin(8) },
      "cabin 1 parça X 7 kg kabin bagajı, checked 1 parça X 30 kg bagaj": { checked: bag(1, 30), cabin: cabin(7) },
      "cabin 1 parça kabin bagajı (55x40x23 cm), checked 1 parça bagaj": { checked: bag(1, null), cabin: cabin(null) },
      "cabin 1x0 kg, checked 1x0 kg": { checked: bag(1, null), cabin: cabin(null) },
      "cabin 0x0 kg, no checked bag": { checked: null, cabin: null },
    };
    for (const [text, baggage] of Object.entries(texts)) expect(readBaggage(text), text).toEqual(baggage);
    for (const text of [undefined, "", "cabin 1x8 kg", "cabin 1x8 kg, checked some", "cabin 1x8 kg, checked 0x0 kg"]) {
      expect(readBaggage(text), text).toBeUndefined();
    }
  });

  it("keeps a price whose baggage it cannot read", async () => {
    const body = sample("enuygun-return");
    body.data.flights.departure[0].baggage = { cabin: 8 };
    delete body.data.flights.return[0].baggage;
    const fare = await find(body);
    expect(fare).toMatchObject({ totalPrice: 6764 });
    expect(fare!.legs.map(({ baggage }) => baggage)).toEqual([undefined, undefined]);
  });

  const toBerlinWithBag = { destination: "BER", departDate: "2027-02-10", directOnly: false, withBag: true };

  it("asks for a bag and takes the price that includes it", async () => {
    const { session, calls } = fakeSession(sample("enuygun-bag"));
    const fare = await createEnuygunProvider(session).findCheapest({ ...query, ...toBerlinWithBag, returnDate: null });
    expect(calls[0]!.args).toMatchObject({ checked_baggage_kg: 15 });
    // Without the bag it is 6434. The cabin bag of that fare is not the one of the dearer package.
    expect(fare).toMatchObject({ totalPrice: 9508, sourceRef: { packageIds: ["ccd19613c1474f92b5a69d1402617874"] } });
    expect(fare!.legs[0]!.baggage).toEqual({ checked: { pieces: 1, kg: 25 }, cabin: null });

    const back = await find(sample("enuygun-bag-return"), { ...toBerlinWithBag, returnDate: "2027-02-17", adults: 1 });
    expect(back).toMatchObject({ totalPrice: 9475 });
    expect(back!.sourceRef.packageIds).toEqual(["0761babff81647a0b382490473030fcc", "32a90f437e25439790a6c10d62a48ef7"]);
  });

  it("takes a ticket that has a bag anyway, but none without", async () => {
    const search = { ...toBerlinWithBag, returnDate: null };
    const body = sample("enuygun-bag");
    const [flight] = body.data.flights.departure;
    flight.baggage = "cabin 1x8 kg, checked 1x23 kg";
    flight.baggage_fare.price = flight.price;
    const baggage = { checked: { pieces: 1, kg: 23 }, cabin: { pieces: 1, kg: 8, isHandbag: false } };
    expect(await find(body, search)).toMatchObject({ totalPrice: 6434, legs: [{ baggage }] });
    delete flight.baggage_fare;
    const fare = await find(body, search);
    expect(fare).toMatchObject({ totalPrice: 6434, legs: [{ baggage }] });
    expect(fare!.sourceRef).not.toHaveProperty("packageIds");
    for (const text of ["cabin 1x8 kg, no checked bag", "cabin 1x8 kg, checked 1x10 kg", "something else"]) {
      flight.baggage = text;
      await expect(find(body, search)).rejects.toThrow("without a bag");
    }
    const back = sample("enuygun-bag-return");
    delete back.data.round_trip.checked_baggage_kg;
    await expect(find(back, { ...toBerlinWithBag, returnDate: "2027-02-17" })).rejects.toThrow("without a bag");
  });

  it("does not take the price with a bag if nobody asked for it", async () => {
    const fare = await find(sample("enuygun-bag"), { ...toBerlinWithBag, returnDate: null, withBag: false });
    expect(fare).toMatchObject({ totalPrice: 6434, legs: [{ baggage: { checked: null } }] });
    expect(fare!.sourceRef).not.toHaveProperty("packageIds");
  });

  it("knows no flights from a failed or misunderstood search", async () => {
    const body = sample("enuygun-no-results");
    expect(await find(body, { origin: "TJK", destination: "MQM" })).toBeNull();
    // "Frankfurt Main Havalimanı" once became ZRB, the railway station.
    await expect(find(body, { origin: "TJK", destination: "FRA" })).rejects.toThrow("TJK-MQM");
    await expect(find({ ...body, error_code: "other" }, { origin: "TJK", destination: "MQM" })).rejects.toThrow(ProviderAnswerError);
  });

  it("gets the booking link of the fare", async () => {
    const fare = await find(sample("enuygun-return"));
    const { session, calls } = fakeSession(sample("enuygun-allocate"));
    const url = await createEnuygunProvider(session).getBookingUrl(fare!);
    expect(url).toMatch(/^https:\/\/www\.enuygun\.com\/ucak-bileti\/deep-link-handler\//);
    expect(calls).toEqual([
      { tool: "flight_allocate", args: { flight_ids: fare!.sourceRef.flightIds, request_id: "f53577ff14f0241196b3ba" } },
    ]);
  });

  it("asks for the fare with the bag in the booking link", async () => {
    const fare = await find(sample("enuygun-bag-return"), { ...toBerlinWithBag, returnDate: "2027-02-17" });
    const { session, calls } = fakeSession(sample("enuygun-allocate"));
    await createEnuygunProvider(session).getBookingUrl(fare!);
    expect(calls[0]!.args).toMatchObject({ package_ids: fare!.sourceRef.packageIds });
  });

  it("reads Turkish prices", () => {
    expect([readPrice("950 TL"), readPrice("13.962 TL"), readPrice("1.234.567,50 TL")]).toEqual([950, 13_962, 1_234_567.5]);
    for (const text of ["", "0 TL", "13,962 TL", "13.96 TL", "100 EUR"]) expect(() => readPrice(text)).toThrow(ProviderAnswerError);
  });
});

describe("Kiwi", () => {
  const oneWay = { ...query, origin: "ISTA", destination: "BER", returnDate: null, directOnly: false, adults: 1 };
  const find = (body: unknown, change: Partial<FareQuery> = {}) =>
    createKiwiProvider(fakeSession(body).session).findCheapest({ ...oneWay, ...change });

  it("takes the cheapest itinerary and asks in TRY without separate tickets", async () => {
    const { session, calls } = fakeSession(sample("kiwi-return"));
    const fare = await createKiwiProvider(session).findCheapest({ ...oneWay, returnDate: "2027-03-06", directOnly: true });
    expect(fare).toEqual({
      totalPrice: 6348,
      currency: "TRY",
      airline: "AJet",
      flightNumbers: ["VF57", "VF60"],
      legs: [
        { from: "SAW", to: "BER", departsAt: "2027-02-27T11:35", arrivesAt: "2027-02-27T12:40" },
        { from: "BER", to: "SAW", departsAt: "2027-03-06T17:05", arrivesAt: "2027-03-06T22:05" },
      ],
      transfers: 0,
      source: "kiwi",
      sourceRef: { searchUrl: "https://kiwi.com/u/k46ucyw9fg" },
    });
    expect(calls[0]!.args).toEqual({
      flyFrom: "IST",
      flyTo: "BER",
      departureDate: "27/02/2027",
      returnDate: "06/03/2027",
      adults: 1,
      currency: "TRY",
      allow_self_transfer: false,
      max_sector_stopovers: 0,
    });
  });

  it("leaves out the other airports of the city", async () => {
    const body = sample("kiwi-oneway");
    body.itineraries.reverse(); // the order is not promised
    expect((await find(body))!.totalPrice).toBe(3246);
    expect(await find(body, { origin: "IST" })).toMatchObject({ totalPrice: 9114, airline: "Turkish Airlines" });
    expect(await find(body, { origin: "SAW", destination: "SXF" })).toBeNull();
  });

  it("asks for a bag for each passenger and leaves out tickets without", async () => {
    const body = sample("kiwi-oneway");
    expect(await find(body, { withBag: true })).toBeNull();
    body.itineraries.at(-1).baggage = { checkedBag: 2 };
    const { session, calls } = fakeSession(body);
    const fare = await createKiwiProvider(session).findCheapest({ ...oneWay, withBag: true, adults: 2 });
    expect(fare?.totalPrice).toBe(body.itineraries.at(-1).price);
    expect(calls[0]!.args).toMatchObject({ adults_hold_bags: [1, 1] });
  });

  it("keeps a price without the time of the airport", async () => {
    for (const arrivalTime of [null, undefined, "2027-02-27T13:05:00Z"]) {
      const body = sample("kiwi-oneway");
      body.itineraries[0].outbound.arrivalTime = arrivalTime;
      expect(await find(body)).toMatchObject({ totalPrice: 3246, legs: [] });
    }
  });

  it("does not take an error with an empty list for no flights", async () => {
    const error = await find(sample("kiwi-error")).catch((error: unknown) => error);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ProviderAnswerError); // may be tried again
    expect(await find({ ...sample("kiwi-oneway"), itineraries: [] })).toBeNull();
    await expect(find({ ...sample("kiwi-oneway"), currency: "EUR" })).rejects.toThrow(ProviderAnswerError);
  });
});
