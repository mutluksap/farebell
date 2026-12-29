import { randomUUID } from "node:crypto";
import { todayInIstanbul } from "@flight-radar/shared";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type pg from "pg";
import { takeLock } from "../db/advisory-lock.ts";
import type { Db } from "../db/client.ts";
import { alerts, emailUsage, notifications, priceQueries, priceSnapshots, user } from "../db/schema.ts";
import type { Env } from "../env.ts";
import { describeError } from "../log.ts";
import { EmailRefusedError, maskEmail, type SendEmail } from "./email.ts";
import { priceEmail, type PriceNews } from "./price-email.ts";

const HOUR_MS = 60 * 60 * 1000;
const MAX_AGE_MS = 48 * HOUR_MS; // long enough for tomorrow's quota
const MAX_AGE_WITH_KEY_MS = 23 * HOUR_MS; // Resend forgets a key after 24 hours

interface SendOptions {
  db: Db;
  pool: pg.Pool;
  env: Pick<Env, "APP_URL" | "BETTER_AUTH_SECRET" | "EMAIL_DAILY_LIMIT" | "EMAIL_RESERVED_FOR_AUTH">;
  sendEmail: SendEmail;
}

export interface SendSummary {
  sent: number; // mails, one can hold the news of several alerts
  failed: number;
  stopped: string | null; // why the rest waits, for example a used up quota
}

/** Sends the waiting notifications, one mail per user. The web server and the hourly job take turns. */
export async function sendPending(options: SendOptions): Promise<SendSummary> {
  const unlock = await takeLock(options.pool, "send-emails", true);
  try {
    return await send(options);
  } finally {
    await unlock!();
  }
}

type Row = PriceNews & { email: string; emailAlertsEnabled: boolean };

/** The stored price that a notification tells about. */
const priceOfNews = and(
  eq(priceSnapshots.queryId, alerts.queryId),
  eq(priceSnapshots.source, notifications.source),
  eq(priceSnapshots.observedAt, notifications.createdAt),
);

async function send({ db, env, sendEmail }: SendOptions): Promise<SendSummary> {
  const rows: Row[] = await db
    .select({
      notification: notifications,
      alert: alerts,
      query: priceQueries,
      legs: priceSnapshots.legs,
      email: user.email,
      emailAlertsEnabled: user.emailAlertsEnabled,
    })
    .from(notifications)
    .innerJoin(alerts, eq(alerts.id, notifications.alertId))
    .innerJoin(priceQueries, eq(priceQueries.id, alerts.queryId))
    .innerJoin(user, eq(user.id, notifications.userId))
    .leftJoin(priceSnapshots, priceOfNews)
    .where(eq(notifications.status, "pending"))
    .orderBy(asc(notifications.createdAt), asc(notifications.id));

  const newest = new Map(rows.map((row) => [row.alert.id, row]));
  const mails = new Map<string, Row[]>();
  for (const row of rows) {
    const { id, userId, emailKey } = row.notification;
    const reason = newest.get(row.alert.id) === row ? outdated(row) : "newer_price";
    if (reason) {
      await db.update(notifications).set({ status: "failed", error: reason }).where(eq(notifications.id, id));
      continue;
    }
    // A mail whose answer was lost keeps its key and takes no newer news, or it could arrive twice.
    const mail = emailKey ?? userId;
    mails.set(mail, [...(mails.get(mail) ?? []), row]);
  }

  const summary: SendSummary = { sent: 0, failed: 0, stopped: null };
  for (const news of mails.values()) {
    if ((await alertEmailsLeft(db, env)) <= 0) return { ...summary, stopped: "daily_share_used" };

    const [{ email, notification: first }] = news as [Row];
    const ours = inArray(notifications.id, news.map(({ notification }) => notification.id));
    const emailKey = first.emailKey ?? randomUUID();
    await db.update(notifications).set({ emailKey, attempts: sql`${notifications.attempts} + 1` }).where(ours);

    let providerMessageId: string | null;
    try {
      providerMessageId = await sendEmail(priceEmail(email, news, env.APP_URL, env.BETTER_AUTH_SECRET), emailKey);
    } catch (error) {
      // Tried again in the next run, until the news is too old.
      console.error(`Price email to ${maskEmail(email)} failed: ${describeError(error)}`);
      const refused = error instanceof EmailRefusedError ? error : null;
      // This request was not sent, so a new key is not needed any longer. An older one may have been.
      const changes = refused ? { emailKey: first.emailKey, error: refused.code } : { error: String(error) };
      await db.update(notifications).set(changes).where(ours);
      // A quota or the rate limit, which stops the other mails as well.
      if (refused?.status === 429) return { ...summary, stopped: refused.code };
      summary.failed++;
      continue;
    }
    await db.transaction(async (tx) => {
      await tx.update(notifications).set({ status: "sent", sentAt: new Date(), providerMessageId, error: null }).where(ours);
      await countEmail(tx, "alertCount");
    });
    summary.sent++;
  }
  return summary;
}

/** Why the news is no longer worth a mail, or null. */
function outdated({ notification, alert, query, emailAlertsEnabled }: Row): string | null {
  const { createdAt, priceTotal, emailKey } = notification;
  if (!emailAlertsEnabled) return "emails_off";
  if (alert.status !== "active" || query.departDate < todayInIstanbul()) return "alert_stopped";
  if (createdAt < alert.createdAt) return "search_changed";
  if (alert.targetPriceTotal !== null && priceTotal > alert.targetPriceTotal) return "target_changed";
  return Date.now() - createdAt.getTime() > (emailKey ? MAX_AGE_WITH_KEY_MS : MAX_AGE_MS) ? "too_old" : null;
}

/** The quota of Resend follows the day in UTC. */
const today = (): string => new Date().toISOString().slice(0, 10);

export async function countEmail(db: Pick<Db, "insert">, kind: "authCount" | "alertCount"): Promise<void> {
  await db
    .insert(emailUsage)
    .values({ day: today(), [kind]: 1 })
    .onConflictDoUpdate({ target: emailUsage.day, set: { [kind]: sql`${emailUsage[kind]} + 1` } });
}

/** Price mails leave a part of the daily quota to the verification and password mails. */
async function alertEmailsLeft(db: Db, env: SendOptions["env"]): Promise<number> {
  const [usage] = await db.select().from(emailUsage).where(eq(emailUsage.day, today()));
  const { authCount = 0, alertCount = 0 } = usage ?? {};
  return env.EMAIL_DAILY_LIMIT - Math.max(env.EMAIL_RESERVED_FOR_AUTH, authCount) - alertCount;
}
