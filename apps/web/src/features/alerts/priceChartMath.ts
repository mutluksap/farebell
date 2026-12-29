/** The pure calculations of the price history chart. All positions are pixels. */

/** Smallest price range of the axis, as a share of the price: a few lira must not look like a cliff. */
const MIN_RANGE = 0.1;
const MAX_INTERVALS = 4;

export interface PriceScale {
  min: number;
  max: number;
  ticks: number[];
  showTarget: boolean;
}

/** A round step (1, 2, 2,5 or 5 times a power of ten) that covers `range` in a few intervals. */
function niceStep(range: number): number {
  const rough = range / MAX_INTERVALS;
  const power = 10 ** Math.floor(Math.log10(rough));
  const factor = [1, 2, 2.5, 5].find((f) => f * power >= rough) ?? 10;
  return Math.max(1, Math.ceil(factor * power));
}

export function priceScale(prices: number[], target: number | null): PriceScale {
  const lowest = prices.reduce((a, b) => Math.min(a, b));
  const highest = prices.reduce((a, b) => Math.max(a, b));
  const range = Math.max(highest - lowest, lowest * MIN_RANGE, 1);
  let low = Math.max(0, (lowest + highest - range) / 2);
  let high = low + range;
  // A target far from the prices would flatten the line, so it is left out.
  const showTarget = target !== null && target >= low - range / 2 && target <= high + range / 2;
  if (showTarget) {
    low = Math.min(low, target);
    high = Math.max(high, target);
  }
  const step = niceStep(high - low);
  const min = Math.floor(low / step) * step;
  const max = Math.ceil(high / step) * step;
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
  return { min, max, ticks, showTarget };
}

export const linear = (from: number, to: number, start: number, end: number) => (value: number) =>
  to === from ? (start + end) / 2 : start + ((value - from) / (to - from)) * (end - start);

/** Index of the value closest to `x` in an ascending, non-empty list. */
export function nearestIndex(sorted: number[], x: number): number {
  let low = 0;
  let high = sorted.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (sorted[middle]! < x) low = middle;
    else high = middle;
  }
  return x - sorted[low]! <= sorted[high]! - x ? low : high;
}

/** The latest of the cheapest prices. */
export const lowestIndex = (prices: number[]): number =>
  prices.reduce((best, price, i) => (price <= prices[best]! ? i : best), 0);

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const overlaps = (a: Box, b: Box) =>
  a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

/** How much of the line runs through the box. */
function lineInBox(box: Box, xs: number[], ys: number[]): number {
  let hits = 0;
  for (let x = box.left; x <= box.left + box.width; x += 4) {
    const after = xs.findIndex((value) => value >= x);
    if (after < 0 || x < xs[0]!) continue;
    const before = Math.max(0, after - 1);
    const y = linear(xs[before]!, xs[after]!, ys[before]!, ys[after]!)(x);
    if (y >= box.top && y <= box.top + box.height) hits++;
  }
  return hits;
}

/**
 * The first of the candidates that stays inside `area`, covers no other label and has the least line
 * behind it. `null` if none fits.
 */
export function placeLabel(candidates: Box[], placed: Box[], area: Box, xs: number[], ys: number[]): Box | null {
  let best: Box | null = null;
  let bestHits = Infinity;
  for (const box of candidates) {
    const inside =
      box.left >= area.left &&
      box.top >= area.top &&
      box.left + box.width <= area.left + area.width &&
      box.top + box.height <= area.top + area.height;
    if (!inside || placed.some((other) => overlaps(box, other))) continue;
    const hits = lineInBox(box, xs, ys);
    if (hits < bestHits) {
      best = box;
      bestHits = hits;
    }
  }
  return best;
}
