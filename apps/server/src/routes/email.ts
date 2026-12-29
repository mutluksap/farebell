import { airportLabel, tripText } from "@flight-radar/shared";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { getAirport } from "../airports/airports.ts";
import type { Db } from "../db/client.ts";
import { alerts, priceQueries, user } from "../db/schema.ts";
import { escapeHtml, htmlPage, link, styles } from "../notifications/html.ts";
import { readToken, type UnsubscribeTarget } from "../notifications/unsubscribe-token.ts";

const querySchema = z.object({ token: z.string().max(200) });

/**
 * The links in our mails. No session: the signed token names the only thing the request can change.
 * GET only asks, because mail scanners open links by themselves. Mail programs with their own
 * unsubscribe button send the POST directly (RFC 8058).
 */
export async function emailRoutes(app: FastifyInstance, { db, secret }: { db: Db; secret: string }) {
  // The body says nothing that the token does not.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser("*", { parseAs: "string", bodyLimit: 1024 }, (_request, _body, done) => done(null));

  const answer = (reply: FastifyReply, status: number, title: string, body: string) =>
    reply
      .code(status)
      .headers({
        "cache-control": "no-store",
        "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
        "referrer-policy": "no-referrer", // the address holds the token
      })
      .type("text/html; charset=utf-8")
      .send(htmlPage({ title: `${title} | Uçuş Fiyat Alarmı`, body: `<h1 style="${styles.title}">${title}</h1>\n${body}`, appUrl: "" }));
  const text = "margin:12px 0 24px";
  const home = `<p style="margin:0">${link("/", "Alarmlarıma git")}</p>`;

  const handle = async (request: FastifyRequest, reply: FastifyReply) => {
    const query = querySchema.safeParse(request.query);
    const target = query.success ? readToken(secret, query.data.token) : null;
    const texts = target && (await describe(db, target));
    if (!texts) {
      return answer(reply, 404, "Bağlantı geçersiz", `<p style="${text}">Alarm veya hesap silinmiş olabilir, ya da adres eksik kopyalandı.</p>\n${home}`);
    }
    if (request.method === "POST") {
      await switchOff(db, target);
      return answer(reply, 200, texts.done, `<p style="${text}">${texts.undo}</p>\n${home}`);
    }
    const button = `<button style="${styles.button}">${texts.button}</button>`;
    return answer(reply, 200, texts.question, `<p style="${text}">${escapeHtml(texts.effect)}</p>\n<form method="post">${button}</form>`);
  };
  app.get("/api/email/unsubscribe", handle);
  app.post("/api/email/unsubscribe", handle);
}

async function describe(db: Db, { kind, id }: UnsubscribeTarget) {
  if (kind === "user") {
    if (!(await db.$count(user, eq(user.id, id)))) return null;
    return {
      question: "Bütün fiyat mailleri kapatılsın mı?",
      effect: "Alarmların çalışmaya devam eder ama hiçbiri için mail göndermeyiz.",
      button: "Mailleri kapat",
      done: "Fiyat mailleri kapatıldı",
      undo: "Fikrini değiştirirsen Profil sayfasından yeniden açabilirsin.",
    };
  }
  const [query] = await db
    .select()
    .from(alerts)
    .innerJoin(priceQueries, eq(priceQueries.id, alerts.queryId))
    .where(eq(alerts.id, id));
  if (!query) return null;
  const { origin, destination, ...trip } = query.price_queries;
  const route = `${airportLabel(getAirport(origin))} → ${airportLabel(getAirport(destination))}`;
  return {
    question: "Bu alarm durdurulsun mu?",
    effect: `${route}, ${tripText(trip)}. Fiyatına bakmayı bırakırız, mail göndermeyiz.`,
    button: "Alarmı durdur",
    done: "Alarm durduruldu",
    undo: "Fikrini değiştirirsen alarmın sayfasından devam ettirebilirsin.",
  };
}

async function switchOff(db: Db, { kind, id }: UnsubscribeTarget): Promise<void> {
  if (kind === "user") await db.update(user).set({ emailAlertsEnabled: false }).where(eq(user.id, id));
  else await db.update(alerts).set({ status: "paused" }).where(and(eq(alerts.id, id), eq(alerts.status, "active")));
}
