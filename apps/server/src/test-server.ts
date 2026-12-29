import { randomUUID } from "node:crypto";
import { type AlertInput, todayInIstanbul } from "@flight-radar/shared";
import type { LightMyRequestResponse } from "fastify";
import pg from "pg";
import { describe } from "vitest";
import { buildApp } from "./app.ts";
import { type AuthEnv, createAuth } from "./auth/auth.ts";
import { createDb, migrateDb } from "./db/client.ts";
import type { EmailMessage } from "./notifications/email.ts";
import type { FlightPriceProvider } from "./providers/provider.ts";

const serverUrl = process.env.TEST_DATABASE_URL;
if (!serverUrl && process.env.CI) throw new Error("TEST_DATABASE_URL is required in CI");

/** Skipped on machines without TEST_DATABASE_URL, never in CI. */
export const describeWithDb = describe.skipIf(!serverUrl);

/** A valid body for `POST /api/alerts`, leaving in 60 days. */
export const alertInput: AlertInput = {
  origin: "IST",
  destination: "BER",
  departDate: inDays(60),
  returnDate: null,
  adults: 2,
  directOnly: false,
  targetPriceTotal: null,
};

export function inDays(days: number): string {
  return todayInIstanbul(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
}

export const APP_URL = "http://localhost:5173";
const AUTH_URL = "http://localhost:3000";

/** A throwaway database with all migrations. */
export async function createTestDatabase() {
  const name = `flight_radar_test_${randomUUID().replaceAll("-", "")}`;
  const admin = new pg.Client({ connectionString: serverUrl });
  await admin.connect();
  await admin.query(`create database ${name}`);

  const url = new URL(serverUrl!);
  url.pathname = name;
  const { pool, db } = createDb(url.href);
  await migrateDb(db);

  const drop = async () => {
    await pool.end();
    await admin.query(`drop database ${name} with (force)`);
    await admin.end();
  };
  return { url: url.href, pool, db, drop };
}

/** Runs the real app against its own throwaway database. */
export async function startTestServer(env: Partial<AuthEnv> = {}, providers: FlightPriceProvider[] = []) {
  const { db, drop } = await createTestDatabase();
  const emails: EmailMessage[] = [];
  const auth = createAuth({
    db,
    env: {
      NODE_ENV: "test",
      APP_URL,
      BETTER_AUTH_URL: AUTH_URL,
      BETTER_AUTH_SECRET: "test-secret-that-is-long-enough-1234",
      GOOGLE_CLIENT_ID: "google-client-id",
      GOOGLE_CLIENT_SECRET: "google-client-secret",
      ...env,
    },
    sendEmail: async (message) => void emails.push(message),
  });
  const app = buildApp({ db, auth, authUrl: AUTH_URL, providers });

  return {
    app,
    auth,
    db,
    emails,
    browser: () => new Browser(app),
    /** The link in the last email sent to this address. */
    emailedLink(to: string) {
      const link = emails.findLast((email) => email.to === to)?.text.match(/http\S+/)?.[0];
      if (!link) throw new Error(`No email was sent to ${to}`);
      return new URL(link);
    },
    async stop() {
      await app.close();
      await drop();
    },
  };
}

export type TestServer = Awaited<ReturnType<typeof startTestServer>>;

/** Keeps cookies between requests and sends the Origin header of our own pages. */
class Browser {
  readonly #cookies = new Map<string, string>();
  readonly #app: ReturnType<typeof buildApp>;
  headers: Record<string, string> = { origin: APP_URL };

  constructor(app: ReturnType<typeof buildApp>) {
    this.#app = app;
  }

  get = (url: string | URL) => this.#send("GET", url instanceof URL ? url.pathname + url.search : url);
  post = (url: string, body: object = {}) => this.#send("POST", url, body);
  patch = (url: string, body: object) => this.#send("PATCH", url, body);
  delete = (url: string, body: object = {}) => this.#send("DELETE", url, body);

  signUp = (email: string, password = "correct-horse") =>
    this.post("/api/auth/sign-up/email", { name: "Deniz", email, password });
  signIn = (email: string, password = "correct-horse") => this.post("/api/auth/sign-in/email", { email, password });
  /** What our verification page does with the emailed link. */
  verify = (link: URL) => this.get(`/api/auth/verify-email?token=${link.searchParams.get("token")}`);
  signUpVerified = async (server: Pick<TestServer, "emailedLink">, email: string) => {
    await this.signUp(email);
    await this.verify(server.emailedLink(email));
    return this;
  };
  user = async () => (await this.get("/api/auth/get-session")).json()?.user ?? null;

  async #send(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, body?: object): Promise<LightMyRequestResponse> {
    const response = await this.#app.inject({
      method,
      url,
      headers: this.headers,
      cookies: Object.fromEntries(this.#cookies),
      ...(body && { payload: body }),
    });
    for (const { name, value, maxAge } of response.cookies) {
      if (maxAge === 0) this.#cookies.delete(name);
      else this.#cookies.set(name, value);
    }
    return response;
  }
}
