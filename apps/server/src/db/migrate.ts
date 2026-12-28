import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { loadEnv } from "../env.ts";
import { createDb } from "./client.ts";

const { pool, db } = createDb(loadEnv().DATABASE_URL);
try {
  await migrate(db, { migrationsFolder: fileURLToPath(new URL("./migrations", import.meta.url)) });
  console.log("Migrations applied");
} finally {
  await pool.end();
}
