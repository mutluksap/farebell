import { setTimeout } from "node:timers/promises";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createDb } from "../db/client.ts";
import { createTestDatabase, describeWithDb } from "../test-server.ts";
import { createThrottle } from "./throttle.ts";

describeWithDb("createThrottle", () => {
  let database: Awaited<ReturnType<typeof createTestDatabase>>;
  let otherPool: ReturnType<typeof createDb>["pool"];
  beforeAll(async () => {
    database = await createTestDatabase();
    otherPool = createDb(database.url).pool;
  });
  afterAll(async () => {
    await otherPool.end();
    await database.drop();
  });

  it("asks one at a time and keeps the interval, also across processes", async () => {
    const web = createThrottle(database.pool, "a", 80);
    const job = createThrottle(otherPool, "a", 80);
    let running = 0;
    const starts: number[] = [];
    const request = async () => {
      starts.push(performance.now());
      expect(++running).toBe(1);
      await setTimeout(starts.length === 2 ? 120 : 5); // one is slower than the interval
      running--;
    };
    await Promise.all([web(request), job(request), web(request), job(request), web(request)]);
    const gaps = starts.slice(1).map((start, index) => start - starts[index]!);
    expect(gaps).toHaveLength(4);
    for (const gap of gaps) expect(gap).toBeGreaterThan(75);
  });

  it("survives a lost database connection", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const throttle = createThrottle(database.pool, "d", 1);
    const killOthers = "select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()";
    await throttle(() => otherPool.query(killOthers));
    expect(await throttle(async () => "next")).toBe("next");
    expect(console.error).toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("goes on after a failed request and does not hold up other providers", async () => {
    const throttle = createThrottle(database.pool, "b", 400);
    const other = createThrottle(database.pool, "c", 400);
    await expect(throttle(() => Promise.reject(new Error("down")))).rejects.toThrow("down");
    const order: string[] = [];
    await Promise.all([throttle(async () => order.push("b")), other(async () => order.push("c"))]);
    expect(order).toEqual(["c", "b"]);
  });
});
