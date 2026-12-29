import { eq, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { emailUsage } from "../db/schema.ts";
import type { Env } from "../env.ts";

/** The quota of Resend follows the day in UTC. */
const today = (): string => new Date().toISOString().slice(0, 10);

export async function countEmail(db: Pick<Db, "insert">, kind: "authCount" | "alertCount"): Promise<void> {
  await db
    .insert(emailUsage)
    .values({ day: today(), [kind]: 1 })
    .onConflictDoUpdate({ target: emailUsage.day, set: { [kind]: sql`${emailUsage[kind]} + 1` } });
}

async function sentToday(db: Db) {
  const [usage] = await db.select().from(emailUsage).where(eq(emailUsage.day, today()));
  return usage ?? { authCount: 0, alertCount: 0 };
}

/** Price mails leave a part of the daily quota to the verification and password mails. */
export async function alertEmailsLeft(
  db: Db,
  env: Pick<Env, "EMAIL_DAILY_LIMIT" | "EMAIL_RESERVED_FOR_AUTH">,
): Promise<number> {
  const { authCount, alertCount } = await sentToday(db);
  return env.EMAIL_DAILY_LIMIT - Math.max(env.EMAIL_RESERVED_FOR_AUTH, authCount) - alertCount;
}

/** Verification and password mails get at most half of the quota, so that sign-ups cannot stop the price mails. */
export async function authEmailsLeft(db: Db, env: Pick<Env, "EMAIL_DAILY_LIMIT">): Promise<number> {
  const { authCount, alertCount } = await sentToday(db);
  return Math.min(env.EMAIL_DAILY_LIMIT / 2, env.EMAIL_DAILY_LIMIT - alertCount) - authCount;
}
