import { fileURLToPath } from "node:url";
import { buildApp } from "./app.ts";
import { createAuth } from "./auth/auth.ts";
import { createDb } from "./db/client.ts";
import { loadEnv } from "./env.ts";
import { mockProvider } from "./providers/mock.ts";
import { createResendSender, printEmail } from "./notifications/email.ts";

const env = loadEnv();
const { pool, db } = createDb(env.DATABASE_URL);
const sendEmail = env.RESEND_API_KEY && env.EMAIL_FROM ? createResendSender(env.RESEND_API_KEY, env.EMAIL_FROM) : printEmail;

const app = buildApp({
  db,
  auth: createAuth({ db, env, sendEmail }),
  authUrl: env.BETTER_AUTH_URL,
  providers: env.FLIGHT_PROVIDERS === "mock" ? [mockProvider] : [],
  logger: true,
  webRoot: env.NODE_ENV === "production" ? fileURLToPath(new URL("../../web/dist", import.meta.url)) : undefined,
});
app.addHook("onClose", () => pool.end());

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => void app.close());
}

await app.listen({ port: env.PORT, host: "0.0.0.0" });
