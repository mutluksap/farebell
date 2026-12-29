import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Db } from "../db/client.ts";
import { fakeProvider } from "../test-server.ts";
import { checkQuery } from "./check-query.ts";
import { createFirstChecks } from "./first-checks.ts";

vi.mock("./check-query.ts", () => ({ checkQuery: vi.fn() }));
const check = vi.mocked(checkQuery);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  check.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const provider = fakeProvider("one");
const sendPending = vi.fn(async () => {});
const create = () => createFirstChecks({ db: {} as Db, providers: [provider], minDropPercent: 2, sendPending });
const checked = () => check.mock.calls.map(([, queryId]) => queryId);

it("checks one after another, also after a failure, and ends the session each time", async () => {
  let running = 0;
  check.mockImplementation(async (_, queryId) => {
    expect(++running).toBe(1);
    await Promise.resolve();
    running--;
    if (queryId === "a") throw new Error("down");
    return { status: "ok", searches: 1, notifications: 0 };
  });
  provider.closed = 0;
  const { add } = create();
  for (const id of ["a", "b", "c"]) add(id);
  await vi.waitFor(() => expect(provider.closed).toBe(3));
  expect(checked()).toEqual(["a", "b", "c"]);
});

it("sends the mail right away when the first price is already at the target", async () => {
  sendPending.mockClear();
  check.mockResolvedValueOnce({ status: "ok", searches: 2, notifications: 1 });
  check.mockResolvedValue({ status: "ok", searches: 1, notifications: 0 });
  provider.closed = 0;
  const { add } = create();
  add("a");
  add("b");
  await vi.waitFor(() => expect(provider.closed).toBe(2));
  expect(sendPending).toHaveBeenCalledTimes(1);
});

it("leaves the rest to the hourly job when too many wait", async () => {
  const { add } = create();
  for (let i = 0; i < 30; i++) add(String(i));
  await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(20));
  await vi.waitFor(() => {
    add("later");
    expect(checked()).toContain("later");
  });
});

it("looks at nearby dates once, and only when no new alert waits", async () => {
  check.mockResolvedValue({ status: "ok", searches: 1, notifications: 0 });
  const { add, addNearby } = create();
  add("a");
  addNearby(["a-1", "a+1"]);
  addNearby(["a+1", "a+2"]);
  add("b");
  await vi.waitFor(() => expect(checked()).toEqual(["a", "b", "a-1", "a+1", "a+2"]));
  addNearby(["a+1"]);
  await vi.waitFor(() => expect(checked()).toHaveLength(6));
});

it("remembers a busy provider for an hour", async () => {
  const seen: string[][] = [];
  check.mockImplementation(async (_, queryId, busy) => {
    seen.push([...busy!]);
    if (queryId === "a") busy!.add("one");
    return { status: "busy", searches: 1, notifications: 0 };
  });
  const { add } = create();
  add("a");
  add("b");
  await vi.waitFor(() => expect(seen).toEqual([[], ["one"]]));
  vi.setSystemTime(Date.now() + 61 * 60_000);
  add("c");
  await vi.waitFor(() => expect(seen).toEqual([[], ["one"], []]));
});
