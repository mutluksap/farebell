import { randomUUID } from "node:crypto";
import { type AlertInput, type FlightLeg, todayInIstanbul } from "@flight-radar/shared";
import type { LightMyRequestResponse } from "fastify";
import pg from "pg";
import { describe } from "vitest";
import { buildApp } from "./app.ts";
import { createFirstChecks } from "./alerts/first-checks.ts";
import { type AuthEnv, createAuth } from "./auth/auth.ts";
import { createDb, migrateDb } from "./db/client.ts";
import type { EmailMessage, SendEmail } from "./notifications/email.ts";
import { sendPending } from "./notifications/send-pending.ts";
import { DeviceGoneError, PushRefusedError, type PushDevice, type PushMessage, type SendPush } from "./notifications/push.ts";
import { sendPushes } from "./notifications/send-pushes.ts";
import type { Fare, FareQuery, FlightPriceProvider } from "./providers/provider.ts";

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
  withBag: false,
  targetPriceTotal: null,
  flexibleDates: false,
};

export function inDays(days: number): string {
  return todayInIstanbul(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
}

export const APP_URL = "http://localhost:5173";
const AUTH_URL = "http://localhost:3000";
export const SECRET = "test-secret-that-is-long-enough-1234";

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

export const testLeg: FlightLeg = { from: "SAW", to: "BER", departsAt: "2027-03-17T11:35", arrivesAt: "2027-03-17T12:40" };

/** Plays back prepared answers: a price, null for no flights or an error. The last one is repeated. */
export function fakeProvider(name: string, answers: (number | null | Error)[] = []) {
  const provider = {
    name,
    answers,
    searches: [] as FareQuery[],
    closed: 0,
    linkError: undefined as Error | undefined,
    findCheapest: async (query: FareQuery): Promise<Fare | null> => {
      provider.searches.push(query);
      const answer = provider.answers.length > 1 ? provider.answers.shift()! : provider.answers[0]!;
      if (answer instanceof Error) throw answer;
      if (answer === null) return null;
      const sourceRef = { searchUrl: `https://${name}.example/search`, search: provider.searches.length };
      const flight = { airline: "AJet", flightNumbers: ["VF57"], legs: [testLeg], transfers: 0 };
      return { totalPrice: answer, currency: "TRY", ...flight, source: name, sourceRef };
    },
    getBookingUrl: async ({ sourceRef }: Fare) => {
      if (provider.linkError) throw provider.linkError;
      return `https://${name}.example/book/${sourceRef.search}`;
    },
    close: async () => void provider.closed++,
  };
  return provider satisfies FlightPriceProvider;
}

/**
 * A push service that keeps the messages. Endpoints in `gone` have unsubscribed, those in `down` get an error, the answers
 * for those in `silent` are lost.
 */
export function fakePush() {
  const push = {
    messages: [] as { device: PushDevice; message: PushMessage }[],
    gone: new Set<string>(),
    down: new Set<string>(),
    silent: new Set<string>(),
    send: (async (device, message) => {
      if (push.gone.has(device.endpoint)) throw new DeviceGoneError();
      if (push.down.has(device.endpoint)) throw new PushRefusedError("HTTP 503");
      if (push.silent.has(device.endpoint)) throw new Error("Socket timeout");
      push.messages.push({ device, message });
    }) as SendPush,
  };
  return push;
}

/** Runs the real app against its own throwaway database. */
export async function startTestServer(
  env: Partial<AuthEnv> = {},
  providers: FlightPriceProvider[] = [],
  maxAlertSavesPerHour = Infinity,
) {
  const { db, pool, drop } = await createTestDatabase();
  const emails: EmailMessage[] = [];
  const sendEmail: SendEmail = async (message) => {
    emails.push(message);
    return null;
  };
  const auth = createAuth({
    db,
    env: {
      NODE_ENV: "test",
      APP_URL,
      BETTER_AUTH_URL: AUTH_URL,
      BETTER_AUTH_SECRET: SECRET,
      GOOGLE_CLIENT_ID: "google-client-id",
      GOOGLE_CLIENT_SECRET: "google-client-secret",
      EMAIL_DAILY_LIMIT: 100,
      ...env,
    },
    sendEmail,
  });
  const push = fakePush();
  const mailEnv = { APP_URL, BETTER_AUTH_SECRET: SECRET, EMAIL_DAILY_LIMIT: 100, EMAIL_RESERVED_FOR_AUTH: 20 };
  const firstChecks = createFirstChecks({
    db,
    providers,
    minDropPercent: 2,
    sendNews: () => Promise.all([sendPushes({ db, pool, sendPush: push.send }), sendPending({ db, pool, env: mailEnv, sendEmail })]),
  });
  const app = buildApp({
    db,
    auth,
    authUrl: AUTH_URL,
    firstChecks,
    secret: SECRET,
    push: { send: push.send, publicKey: "public-key" },
    maxAlertSavesPerHour,
  });

  return {
    app,
    auth,
    db,
    emails,
    push,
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
  put = (url: string, body: Buffer, type: string) => this.#send("PUT", url, body, { "content-type": type });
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

  async #send(
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    url: string,
    body?: object,
    headers?: Record<string, string>,
  ): Promise<LightMyRequestResponse> {
    const response = await this.#app.inject({
      method,
      url,
      headers: { ...this.headers, ...headers },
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
