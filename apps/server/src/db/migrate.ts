import { loadDatabaseUrl } from "../env.ts";
import { createDb, migrateDb } from "./client.ts";

const { pool, db } = createDb(loadDatabaseUrl());
try {
  await migrateDb(db);
  console.log("Migrations applied");
} finally {
  await pool.end();
}
