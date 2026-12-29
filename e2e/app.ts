import { execFile, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { createDb, migrateDb } from "../apps/server/src/db/client.ts";

const APP = "http://localhost:5173";
const SERVER = "http://localhost:3000";

const path = (file: string) => fileURLToPath(new URL(`../${file}`, import.meta.url));

/**
 * The server and the web app as `pnpm dev` runs them, on their usual ports, with a throwaway
 * database and invented prices. Mails are printed by the server and read from there.
 */
export async function startApp() {
  const serverUrl = process.env.TEST_DATABASE_URL;
  if (!serverUrl) throw new Error("Set TEST_DATABASE_URL to a PostgreSQL server, the test makes its own database there");

  // Otherwise the test would sign up in the development database, and could send real mails.
  for (const address of [APP, SERVER]) {
    const answers = await fetch(address).then(() => true, () => false);
    if (answers) throw new Error(`Something already runs on ${address}, stop \`pnpm dev\` first`);
  }

  const name = `flight_radar_e2e_${randomUUID().replaceAll("-", "")}`;
  const { pool: admin } = createDb(serverUrl);
  await admin.query(`create database ${name}`);
  const url = new URL(serverUrl);
  url.pathname = name;
  const { pool, db } = createDb(url.href);

  const env = {
    ...process.env,
    NODE_ENV: "development",
    DATABASE_URL: url.href,
    PORT: "3000",
    APP_URL: APP,
    BETTER_AUTH_URL: SERVER,
    BETTER_AUTH_SECRET: randomUUID(),
    FLIGHT_PROVIDERS: "mock",
    // Empty, so that no mail can leave this machine.
    RESEND_API_KEY: "",
    EMAIL_FROM: "",
  };
  let output = "";
  let ended = false;
  const running: { kill: () => void; exit: Promise<void> }[] = [];
  const start = (args: string[], cwd: string) => {
    const child = spawn(process.execPath, args, { cwd, env });
    child.stdout.on("data", (text) => (output += text));
    child.stderr.on("data", (text) => (output += text));
    const exit = new Promise<void>((resolve) => child.once("exit", () => resolve(void (ended = true))));
    running.push({ kill: () => child.kill(), exit });
  };

  async function stop() {
    for (const { kill } of running) kill();
    await Promise.all(running.map(({ exit }) => exit));
    await pool.end();
    await admin.query(`drop database ${name} with (force)`);
    await admin.end();
  }

  try {
    await migrateDb(db);
    start([path("apps/server/src/index.ts")], path(""));
    start([path("apps/web/node_modules/vite/bin/vite.js"), "--strictPort"], path("apps/web"));
    await until(async () => {
      if (ended) throw new Error(`The app did not start:\n${output}`);
      return (await fetch(`${APP}/api/health`).catch(() => null))?.ok;
    });
  } catch (error) {
    await stop();
    throw error;
  }

  return {
    pool,
    stop,
    /** The first link to this page in the mails so far. */
    mailedLink: (page: string) => until(async () => output.match(new RegExp(`${APP}${page}\\S+`))?.[0]),
    /** One hourly run. Returns what it printed, mails included. */
    checkPrices: async () =>
      (await promisify(execFile)(process.execPath, [path("apps/server/src/jobs/check-prices.ts")], { env })).stdout,
  };
}

async function until<T>(find: () => Promise<T | undefined>): Promise<T> {
  for (let tries = 0; tries < 100; tries++) {
    const found = await find();
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("Waited 20 seconds in vain");
}
