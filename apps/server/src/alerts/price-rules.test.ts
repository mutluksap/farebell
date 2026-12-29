import { describe, expect, it } from "vitest";
import { decide, type RuleInput } from "./price-rules.ts";

const now = new Date("2027-01-10T12:00:00Z");
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
const at = (hours: number, price: number) => ({ price, at: hoursAgo(hours) });
/** One price an hour, from `from` hours ago until an hour ago. */
const hourly = (from: number, price: number) => Array.from({ length: from }, (_, i) => at(from - i, price));

const run = (input: Partial<RuleInput>) =>
  decide({ target: null, reference: null, price: null, history: [], now, minDropPercent: 2, ...input });
const current = (price: number) => ({ price, at: now });

describe("without a target", () => {
  const reference = at(100, 10_000);

  it("takes the first price as the reference, silently", () => {
    expect(run({ price: 9000 })).toEqual({ notify: null, reference: current(9000) });
  });

  it("ignores 1%", () => {
    expect(run({ reference, price: 9900 })).toEqual({ notify: null, reference });
  });

  it("reports 2.5% and moves the reference", () => {
    const notify = { type: "PRICE_DROP", previousPrice: 10_000 };
    expect(run({ reference, price: 9750 })).toEqual({ notify, reference: current(9750) });
  });

  it("reports exactly 2%, also when it is not a round number", () => {
    expect(run({ reference, price: 9800 }).notify).not.toBeNull();
    expect(run({ reference, price: 9800.01 }).notify).toBeNull();
    expect(run({ reference: at(100, 1234.5), price: 1209.81 }).notify).not.toBeNull();
  });

  it("does not repeat the same price", () => {
    const same = at(5, 9750);
    expect(run({ reference: same, price: 9750 })).toEqual({ notify: null, reference: same });
  });

  it("stays silent when the price goes up for a few hours and comes back", () => {
    const low = at(10, 9750);
    const history = [at(10, 9750), ...hourly(5, 10_400)];
    expect(run({ reference: low, price: 9750, history })).toEqual({ notify: null, reference: low });
  });

  it("raises the reference after 72 hours above it, then reports the next drop", () => {
    const low = at(80, 9750);
    const history = [at(80, 9750), ...hourly(73, 10_600), at(0.5, 10_400)];
    expect(run({ reference: low, price: 10_500, history })).toEqual({ notify: null, reference: current(10_400) });
    const notify = { type: "PRICE_DROP", previousPrice: 10_400 };
    expect(run({ reference: low, price: 10_000, history })).toEqual({ notify, reference: current(10_000) });
  });

  it.each([
    ["it was above for only 71 hours", at(80, 9750), hourly(71, 10_400)],
    ["it was at the reference when the 72 hours began", at(100, 9750), [at(90, 10_400), at(75, 9750), ...hourly(71, 10_400)]],
    ["it touched the reference in between", at(100, 9750), [...hourly(90, 10_400), at(0.5, 9750)]],
    ["the prices above it are older than the reference", at(10, 9750), hourly(90, 10_400)],
    ["nothing was found for 72 hours", at(100, 9750), [at(80, 10_400)]],
  ])("does not raise the reference when %s", (_, reference, history) => {
    expect(run({ reference, price: 10_300, history })).toEqual({ notify: null, reference });
  });
});

describe("with a target of 8,000", () => {
  const target = 8000;
  const reference = at(30, 7900);

  it("waits while the price is above it", () => {
    expect(run({ target, price: 9000 })).toEqual({ notify: null, reference: null });
    expect(run({ target, reference, price: 9000 })).toEqual({ notify: null, reference });
  });

  it.each([7900, 8000])("reports %d at once, also in the first check", (price) => {
    const notify = { type: "TARGET_REACHED", previousPrice: null };
    expect(run({ target, price })).toEqual({ notify, reference: current(price) });
    expect(run({ target, price, history: [at(1, 9000)] }).notify).toEqual({ type: "TARGET_REACHED", previousPrice: 9000 });
  });

  it("needs another 2% while it stays below", () => {
    expect(run({ target, reference, price: 7850 })).toEqual({ notify: null, reference });
    const notify = { type: "PRICE_DROP", previousPrice: 7900 };
    expect(run({ target, reference, price: 7700 })).toEqual({ notify, reference: current(7700) });
  });

  it("reports again after 24 hours above the target", () => {
    const notify = { type: "TARGET_REACHED", previousPrice: 8200 };
    expect(run({ target, reference, price: 7950, history: hourly(24, 8200) })).toEqual({ notify, reference: current(7950) });
    expect(run({ target, reference, price: 7950, history: hourly(23, 8200) })).toEqual({ notify: null, reference });
  });
});

it.each([null, 8000])("changes nothing without a price (target %s)", (target) => {
  const reference = at(100, 10_000);
  expect(run({ target, reference, history: hourly(90, 12_000) })).toEqual({ notify: null, reference });
});
