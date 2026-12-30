import { fileURLToPath } from "node:url";
import { buildApp } from "./app.ts";
import { createFirstChecks } from "./alerts/first-checks.ts";
import { createAuth } from "./auth/auth.ts";
import { createDb } from "./db/client.ts";
import { loadEnv } from "./env.ts";
import { describeError } from "./log.ts";
import { createProviders } from "./providers/create-providers.ts";
import { createEmailSender, type SendEmail } from "./notifications/email.ts";
import { countEmail } from "./notifications/quota.ts";
import { createPushSender } from "./notifications/push.ts";
import { sendPending } from "./notifications/send-pending.ts";
import { sendPushes } from "./notifications/send-pushes.ts";
import { createWarnings } from "./notifications/warnings.ts";

const env = loadEnv();
const { pool, db } = createDb(env.DATABASE_URL);
const sendEmail = createEmailSender(env);
const sendPush = createPushSender(env);
/** Account mails and warnings. Price mails are counted by sendPending. */
const sendAndCount: SendEmail = async (message, idempotencyKey) => {
  const id = await sendEmail(message, idempotencyKey);
  // The mail is on its way, so this must not look like a failed one.
  await countEmail(db, "authCount").catch((error: unknown) => console.error(`Email was not counted: ${describeError(error)}`));
  return id;
};

const warnings = createWarnings({ db, sendEmail: sendAndCount, to: env.ADMIN_EMAIL, appUrl: env.APP_URL });

const app = buildApp({
  db,
  auth: createAuth({ db, env, sendEmail: sendAndCount }),
  authUrl: env.BETTER_AUTH_URL,
  firstChecks: createFirstChecks({
    db,
    providers: createProviders(env, pool),
    minDropPercent: env.MIN_DROP_PERCENT,
    sendNews: () => Promise.all([sendPushes({ db, pool, sendPush }), sendPending({ db, pool, env, sendEmail })]),
  }),
  secret: env.BETTER_AUTH_SECRET,
  push: sendPush && { send: sendPush, publicKey: env.VAPID_PUBLIC_KEY! },
  onServerError: (where, description) => void warnings.serverError(where, description),
  logger: true,
  webRoot: env.NODE_ENV === "production" ? fileURLToPath(new URL("../../web/dist", import.meta.url)) : undefined,
  appUrl: env.APP_URL,
});
const watching = setInterval(() => {
  warnings.checkPrices().catch((error: unknown) => {
    const description = describeError(error);
    console.error(`Watching the price checks failed: ${description}`);
    void warnings.serverError("Fiyat kontrolünün izlenmesi", description);
  });
}, 10 * 60 * 1000);
app.addHook("onClose", () => {
  clearInterval(watching);
  return pool.end();
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => void app.close());
}

await app.listen({ port: env.PORT, host: "0.0.0.0" });
