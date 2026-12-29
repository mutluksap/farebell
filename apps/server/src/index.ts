import { fileURLToPath } from "node:url";
import { buildApp } from "./app.ts";
import { createFirstChecks } from "./alerts/first-checks.ts";
import { createAuth } from "./auth/auth.ts";
import { createDb } from "./db/client.ts";
import { loadEnv } from "./env.ts";
import { createProviders } from "./providers/create-providers.ts";
import { createEmailSender, type SendEmail } from "./notifications/email.ts";
import { countEmail } from "./notifications/quota.ts";
import { sendPending } from "./notifications/send-pending.ts";

const env = loadEnv();
const { pool, db } = createDb(env.DATABASE_URL);
const sendEmail = createEmailSender(env);
const sendAuthEmail: SendEmail = async (message) => {
  const id = await sendEmail(message);
  await countEmail(db, "authCount");
  return id;
};

const app = buildApp({
  db,
  auth: createAuth({ db, env, sendEmail: sendAuthEmail }),
  authUrl: env.BETTER_AUTH_URL,
  firstChecks: createFirstChecks({
    db,
    providers: createProviders(env, pool),
    minDropPercent: env.MIN_DROP_PERCENT,
    sendPending: () => sendPending({ db, pool, env, sendEmail }),
  }),
  secret: env.BETTER_AUTH_SECRET,
  logger: true,
  webRoot: env.NODE_ENV === "production" ? fileURLToPath(new URL("../../web/dist", import.meta.url)) : undefined,
});
app.addHook("onClose", () => pool.end());

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => void app.close());
}

await app.listen({ port: env.PORT, host: "0.0.0.0" });
