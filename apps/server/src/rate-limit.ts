import type { preHandlerAsyncHookHandler } from "fastify";

export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;

/**
 * Counts how often each key is used. The returned function gives the seconds to wait when there
 * were `max` uses in the last `windowMs`, or 0 after counting one more.
 * The counts are in memory: there is one web server, and a new deployment starts them again.
 */
export function createRateLimit(max: number, windowMs: number): (key: string) => number {
  const uses = new Map<string, number[]>();
  return (key) => {
    const now = Date.now();
    const isRecent = (time: number) => time > now - windowMs;
    for (const [other, times] of uses) if (!isRecent(times.at(-1)!)) uses.delete(other);

    const recent = (uses.get(key) ?? []).filter(isRecent);
    if (recent.length >= max) return Math.ceil((recent[0]! + windowMs - now) / 1000);
    uses.set(key, [...recent, now]);
    return 0;
  };
}

/** Runs after `requireSession`. Routes that get the same handler share the count. */
export function limitPerUser(max: number, windowMs: number): preHandlerAsyncHookHandler {
  const use = createRateLimit(max, windowMs);
  return async (request, reply) => {
    const wait = use(request.user.id);
    if (wait) return reply.code(429).header("x-retry-after", wait).send({ error: "too_many_requests" });
  };
}
