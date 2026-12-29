import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import * as schema from "./schema.ts";

export function createDb(databaseUrl: string) {
  const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 });
  // Without listeners, a connection dropped by the server would crash the process. The pool reports
  // idle ones, every connection reports itself.
  pool.on("error", () => {});
  pool.on("connect", (client) => {
    client.on("error", (error) => console.error("Database connection failed:", error.message));
  });
  return { pool, db: drizzle(pool, { schema }) };
}

export type Db = ReturnType<typeof createDb>["db"];

export const migrateDb = (db: Db) =>
  migrate(db, { migrationsFolder: fileURLToPath(new URL("./migrations", import.meta.url)) });
