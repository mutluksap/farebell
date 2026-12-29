import type { NotificationType } from "@flight-radar/shared";

const HOUR_MS = 60 * 60 * 1000;
export const RAISE_AFTER_MS = 72 * HOUR_MS;
const TARGET_AGAIN_AFTER_MS = 24 * HOUR_MS;

export interface PriceAt {
  price: number;
  at: Date;
}

export interface RuleInput {
  target: number | null;
  reference: PriceAt | null;
  price: number | null; // null: nothing found
  history: PriceAt[]; // the cheapest price of each earlier check, oldest first
  now: Date;
  minDropPercent: number;
}

export interface Decision {
  notify: { type: NotificationType; previousPrice: number | null } | null;
  /** The new reference, or the same one when nothing changes. */
  reference: PriceAt | null;
}

/** Section 4 of the plan. Prices are for all passengers, in TRY. */
export function decide({ target, reference, price, history, now, minDropPercent }: RuleInput): Decision {
  if (price === null) return { notify: null, reference };
  const current = { price, at: now };

  if (target === null) {
    if (!reference) return { notify: null, reference: current };
    const low = lowestWhileAbove(reference.price, reference.at, RAISE_AFTER_MS, history, now);
    const raised = low === null ? reference : { price: low, at: now };
    return dropped(raised.price, price, minDropPercent)
      ? { notify: { type: "PRICE_DROP", previousPrice: raised.price }, reference: current }
      : { notify: null, reference: raised };
  }

  if (price > target) return { notify: null, reference };
  // With a target, the reference is the price of the last notification.
  if (!reference || lowestWhileAbove(target, reference.at, TARGET_AGAIN_AFTER_MS, history, now) !== null) {
    const previousPrice = history.at(-1)?.price ?? null;
    return { notify: { type: "TARGET_REACHED", previousPrice }, reference: current };
  }
  return dropped(reference.price, price, minDropPercent)
    ? { notify: { type: "PRICE_DROP", previousPrice: reference.price }, reference: current }
    : { notify: null, reference };
}

// In kuruş, so that exactly 2% is not lost to rounding.
const dropped = (from: number, to: number, minDropPercent: number): boolean =>
  (Math.round(from * 100) - Math.round(to * 100)) * 100 >= minDropPercent * Math.round(from * 100);

/**
 * The lowest price of the last `periodMs`, if every known price in it was above `limit`. Otherwise
 * null, also when the prices known after `since` do not cover the whole period.
 */
function lowestWhileAbove(limit: number, since: Date, periodMs: number, history: PriceAt[], now: Date): number | null {
  const start = now.getTime() - periodMs;
  const known = history.filter(({ at }) => at > since);
  const before = known.findLast(({ at }) => at.getTime() <= start); // the price when the period began
  const during = known.filter(({ at }) => at.getTime() > start);
  if (!before || during.length === 0) return null;
  const lowest = Math.min(before.price, ...during.map(({ price }) => price));
  return lowest > limit ? lowest : null;
}
