import { todayInIstanbul } from "@flight-radar/shared";
import { and, count, eq, gte, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { alerts, priceQueries } from "../db/schema.ts";
import { describeError } from "../log.ts";
import type { SendEmail } from "./email.ts";
import { escapeHtml, htmlPage, styles } from "./html.ts";

const HOUR_MS = 60 * 60 * 1000;
const MAX_SILENCE_MS = 3 * HOUR_MS;
const REPEAT_AFTER_MS = 24 * HOUR_MS;
const RETRY_AFTER_MS = HOUR_MS;

interface WarningOptions {
  db: Db;
  sendEmail: SendEmail;
  /** The owner of the site. Without an address there are no warnings. */
  to: string | undefined;
  appUrl: string;
}

/** Mails to the owner about problems, one a day of each kind. The logs have the details. */
export function createWarnings({ db, sendEmail, to, appUrl }: WarningOptions) {
  const quietUntil = new Map<string, number>();
  let lastFine = Date.now();

  async function warn(kind: "error" | "prices", subject: string, lines: string[], now: number) {
    if (!to || now < (quietUntil.get(kind) ?? 0)) return;
    quietUntil.set(kind, now + REPEAT_AFTER_MS);
    // One mail a day even when the server starts again, or when the answer to the first try was lost.
    const idempotencyKey = `warning-${kind}-${new Date(now).toISOString().slice(0, 10)}`;
    const paragraphs = [...lines, "Sorun sürerse 24 saat sonra bir mail daha gelir."];
    try {
      const body = paragraphs.map((line) => `<p style="margin:12px 0 0">${escapeHtml(line)}</p>`);
      const html = htmlPage({ title: subject, body: [`<h1 style="${styles.title}">${subject}</h1>`, ...body].join("\n"), appUrl });
      await sendEmail({ to, subject, text: paragraphs.join("\n\n"), html }, idempotencyKey);
    } catch (error) {
      quietUntil.set(kind, now + RETRY_AFTER_MS);
      console.error(`Warning "${subject}" was not sent: ${describeError(error)}`);
    }
  }

  return {
    /** `where` is the request, `description` the text for the logs. Only its first line is mailed. */
    serverError: (where: string, description: string) =>
      warn(
        "error",
        "Sitede beklenmeyen bir hata oldu",
        [`${where}: ${description.split("\n")[0]}`, "Ayrıntılar Railway'de, web servisinin loglarında."],
        Date.now(),
      ),

    /** To be called every few minutes: notices when the hourly job does not run or gets no answers. */
    async checkPrices(now = Date.now()) {
      const { lastCheckedAt, lastStatus, departDate } = priceQueries;
      // The first price of an alert is looked up by this server, so it says nothing about the job.
      const answeredToJob = sql`${lastStatus} in ('ok', 'no_flights') and ${lastCheckedAt} > ${alerts.createdAt} + interval '10 minutes'`;
      const [found] = await db
        .select({
          watched: count(),
          answeredAt: sql<Date | null>`max(${lastCheckedAt}) filter (where ${answeredToJob})`.mapWith(lastCheckedAt),
        })
        .from(alerts)
        .innerJoin(priceQueries, eq(priceQueries.id, alerts.queryId))
        .where(and(eq(alerts.status, "active"), gte(departDate, todayInIstanbul())));

      // While there is nothing to look up, silence is fine.
      lastFine = found!.watched > 0 ? Math.max(lastFine, found!.answeredAt?.getTime() ?? 0) : now;
      if (now - lastFine < MAX_SILENCE_MS) return;
      await warn(
        "prices",
        "Fiyat kontrolü çalışmıyor",
        [
          "Aktif alarmlar var, ama 3 saatten uzun süredir hiçbir uçuşun fiyatı alınamadı. Ya saatlik iş çalışmıyor ya da fiyat kaynağı yanıt vermiyor.",
          "Railway'de price-cron servisinin son çalışmalarına ve loglarına bak.",
        ],
        now,
      );
    },
  };
}
