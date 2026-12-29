import { setTimeout } from "node:timers/promises";
import type pg from "pg";
import { takeLock } from "../db/advisory-lock.ts";

export type Throttle = <T>(request: () => Promise<T>) => Promise<T>;

/**
 * One request at a time, started at least `minIntervalMs` apart. The web server and the hourly job
 * are separate processes that ask the same provider, so the turn is a lock in the database.
 */
export function createThrottle(pool: pg.Pool, name: string, minIntervalMs: number): Throttle {
  // Requests of this process wait here, so that only one of them holds a database connection.
  let queue: Promise<unknown> = Promise.resolve();

  return async (request) => {
    const turn = queue.then(() => takeLock(pool, `provider:${name}`, true));
    const result = turn.then(() => request());
    const interval = turn.then(() => setTimeout(minIntervalMs));
    queue = Promise.allSettled([result, interval])
      .then(() => turn)
      .then((endTurn) => endTurn?.())
      .catch(() => {}); // `result` reports it to the caller
    return result;
  };
}
