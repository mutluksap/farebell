import { fileURLToPath } from "node:url";
import { buildApp } from "./app.ts";
import { createDb } from "./db/client.ts";
import { loadEnv } from "./env.ts";

const env = loadEnv();
const { pool, db } = createDb(env.DATABASE_URL);

const app = buildApp({
  db,
  logger: true,
  webRoot: env.NODE_ENV === "production" ? fileURLToPath(new URL("../../web/dist", import.meta.url)) : undefined,
});
app.addHook("onClose", () => pool.end());

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => void app.close());
}

await app.listen({ port: env.PORT, host: "0.0.0.0" });
