import type pg from "pg";
import type { PriceEnv } from "../env.ts";
import { createEnuygunProvider } from "./enuygun.ts";
import { createKiwiProvider } from "./kiwi.ts";
import { createMcpSession } from "./mcp-session.ts";
import { mockProvider } from "./mock.ts";
import type { FlightPriceProvider } from "./provider.ts";
import { createThrottle } from "./throttle.ts";

export function createProviders(env: PriceEnv, pool: pg.Pool): FlightPriceProvider[] {
  const session = (name: string, url: string) =>
    createMcpSession(url, createThrottle(pool, name, env.PROVIDER_MIN_INTERVAL_MS));
  const create = {
    mock: () => mockProvider,
    enuygun: () => createEnuygunProvider(session("enuygun", env.ENUYGUN_MCP_URL)),
    kiwi: () => createKiwiProvider(session("kiwi", env.KIWI_MCP_URL)),
  };
  return env.FLIGHT_PROVIDERS.map((name) => create[name]());
}
