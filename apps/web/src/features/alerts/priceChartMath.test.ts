import { expect, it } from "vitest";
import { lowestIndex, nearestIndex, placeLabel, priceScale } from "./priceChartMath.ts";

it("does not turn a few lira into a cliff", () => {
  const { min, max, ticks } = priceScale([8000, 8003, 7999], null);
  expect(max - min).toBeGreaterThanOrEqual(800);
  expect(ticks).toEqual([7600, 7800, 8000, 8200, 8400, 8600]);
});

it("keeps every price on a round axis", () => {
  for (const prices of [[1], [99, 101], [1234, 98_765], [4999, 5001], [2_000_000, 9_000_000]]) {
    const { min, max, ticks } = priceScale(prices, null);
    expect(min).toBeGreaterThanOrEqual(0);
    expect(min).toBeLessThanOrEqual(Math.min(...prices));
    expect(max).toBeGreaterThanOrEqual(Math.max(...prices));
    expect(ticks.length).toBeLessThanOrEqual(7);
    expect(ticks.every(Number.isInteger)).toBe(true);
  }
});

it("shows a near target and leaves a far one out without stretching the axis", () => {
  const near = priceScale([9000, 9200], 8500);
  expect(near.showTarget).toBe(true);
  expect(near.min).toBeLessThanOrEqual(8500);

  const far = priceScale([9000, 9200], 3000);
  expect(far.showTarget).toBe(false);
  expect(far).toEqual({ ...priceScale([9000, 9200], null), showTarget: false });
});

it("finds the point closest in time, also in uneven gaps and outside the ends", () => {
  const xs = [0, 1, 2, 50, 100];
  expect([-10, 0.4, 25, 27, 74, 76, 500].map((x) => nearestIndex(xs, x))).toEqual([0, 0, 2, 3, 3, 4, 4]);
  expect(nearestIndex([5], 100)).toBe(0);
  expect(lowestIndex([5, 3, 4, 3, 6])).toBe(3);
});

it("never puts a label on another one or outside the chart", () => {
  const area = { left: 0, top: 0, width: 100, height: 100 };
  const taken = { left: 0, top: 0, width: 50, height: 20 };
  const free = { left: 50, top: 50, width: 40, height: 20 };
  const outside = { left: 80, top: 0, width: 40, height: 20 };
  expect(placeLabel([taken, outside, free], [taken], area, [], [])).toBe(free);
  expect(placeLabel([taken, outside], [taken], area, [], [])).toBeNull();
});

it("prefers the place with the least line behind it", () => {
  const area = { left: 0, top: 0, width: 100, height: 100 };
  const crossed = { left: 30, top: 40, width: 40, height: 20 };
  const clear = { left: 30, top: 70, width: 40, height: 20 };
  expect(placeLabel([crossed, clear], [], area, [0, 100], [50, 50])).toBe(clear);
  expect(placeLabel([crossed], [], area, [0, 100], [50, 50])).toBe(crossed);
});
