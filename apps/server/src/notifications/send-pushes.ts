import { formatPrice, priceChange, sourceName, tripText } from "@flight-radar/shared";
import { and, asc, eq, gt, inArray, lte } from "drizzle-orm";
import type pg from "pg";
import { takeLock } from "../db/advisory-lock.ts";
import type { Db } from "../db/client.ts";
import { alerts, notifications, priceQueries, pushDevices } from "../db/schema.ts";
import { type News, newsTime, newsTitle, outdated, routeText } from "./news.ts";
import { type PushMessage, pushTo, type SendPush } from "./push.ts";

const MAX_AGE_MS = 3 * 60 * 60 * 1000; // two more tries by the hourly job

interface PushOptions {
  db: Db;
  pool: pg.Pool;
  sendPush: SendPush | null;
}

export interface PushSummary {
  sent: number; // news that reached at least one device
  failed: number;
}

/**
 * Sends the news of the last hours to the phones of its users, one message per alert. Does not
 * depend on the mails, which can be off or out of quota. Returns null without the VAPID keys.
 */
export async function sendPushes({ db, pool, sendPush }: PushOptions): Promise<PushSummary | null> {
  if (!sendPush) return null;
  const unlock = await takeLock(pool, "send-pushes", true);
  try {
    return await send(db, sendPush);
  } finally {
    await unlock!();
  }
}

async function send(db: Db, sendPush: SendPush): Promise<PushSummary> {
  const usersWithDevices = db.select({ id: pushDevices.userId }).from(pushDevices);
  const rows: News[] = await db
    .select({ notification: notifications, alert: alerts, query: priceQueries })
    .from(notifications)
    .innerJoin(alerts, eq(alerts.id, notifications.alertId))
    .innerJoin(priceQueries, eq(priceQueries.id, alerts.queryId))
    .where(and(gt(notifications.createdAt, new Date(Date.now() - MAX_AGE_MS)), inArray(notifications.userId, usersWithDevices)))
    .orderBy(asc(notifications.createdAt), asc(notifications.id));
  const newest = new Map(rows.map((row) => [row.alert.id, row]));

  const summary: PushSummary = { sent: 0, failed: 0 };
  for (const news of newest.values()) {
    const { id, userId, createdAt, pushedAt } = news.notification;
    if (pushedAt || outdated(news)) continue;
    // A device that was added later has not missed anything.
    const theirs = and(eq(pushDevices.userId, userId), lte(pushDevices.createdAt, createdAt));
    const devices = await db.select().from(pushDevices).where(theirs);
    if (devices.length === 0) continue;

    const setPushed = (time: Date | null) => db.update(notifications).set({ pushedAt: time }).where(eq(notifications.id, id));
    // Before sending: a run that ends in between must not make the phone ring again in an hour.
    await setPushed(new Date());
    const message = priceMessage(news);
    const results = await Promise.all(devices.map((device) => pushTo(db, sendPush, device, message)));
    if (results.includes("taken")) summary.sent++;
    else {
      summary.failed++;
      if (!results.includes("unknown")) await setPushed(null); // for the next run
    }
  }
  return summary;
}

export function priceMessage({ notification, alert, query }: News): PushMessage {
  const { type, priceTotal, previousPrice, source, createdAt } = notification;
  const change = priceChange(previousPrice, priceTotal);
  return {
    title: `${newsTitle(type)}: ${formatPrice(priceTotal)}`,
    body: [
      routeText(query),
      tripText(query),
      [change?.direction === "down" && change.text, `${sourceName(source)}, ${newsTime(createdAt)}`].filter(Boolean).join(" · "),
    ].join("\n"),
    path: `/alarm/${alert.id}`,
    tag: alert.id,
  };
}
