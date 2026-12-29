import { describeError } from "../log.ts";
import { type CheckOptions, checkQuery } from "./check-query.ts";

const MAX_WAITING = 20; // about two minutes, the hourly job takes the rest
const BUSY_MS = 60 * 60 * 1000;

export interface FirstChecks {
  add(queryId: string): void;
}

interface FirstCheckOptions extends CheckOptions {
  /** Called when a first price is already at the target, so that its mail does not wait for the hourly job. */
  sendPending: () => Promise<unknown>;
}

/**
 * Looks up the price of new searches in the background, so that the user does not wait for the next
 * hour. One after another: a check can end the session of a provider, another one may still need it.
 */
export function createFirstChecks({ sendPending, ...options }: FirstCheckOptions): FirstChecks {
  let queue = Promise.resolve();
  let waiting = 0;
  // Busy providers are left alone for an hour, like in the hourly job.
  const busy = new Set<string>();
  let busySince = 0;

  async function check(queryId: string) {
    if (Date.now() - busySince >= BUSY_MS) busy.clear();
    const busyBefore = busy.size;
    try {
      const { notifications } = await checkQuery(options, queryId, busy);
      if (notifications > 0) await sendPending();
    } catch (error) {
      console.error(`First price check failed: ${describeError(error)}`);
    }
    if (busy.size > busyBefore) busySince = Date.now();
    await Promise.all(options.providers.map((provider) => provider.close()));
  }

  return {
    add(queryId) {
      if (waiting >= MAX_WAITING) return;
      waiting++;
      queue = queue.then(() => check(queryId)).finally(() => waiting--);
    },
  };
}
