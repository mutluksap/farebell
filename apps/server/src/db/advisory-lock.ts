import type pg from "pg";

/**
 * A lock shared by the web server and the hourly job, held until the returned function is called.
 * It needs a database connection for as long. `null` when it is taken and `wait` is false.
 */
export async function takeLock(pool: pg.Pool, name: string, wait: boolean): Promise<(() => Promise<void>) | null> {
  const client = await pool.connect();
  const run = async (lockFunction: string) => {
    const { rows } = await client.query(`select ${lockFunction}(hashtext($1)) as result`, [name]);
    return rows[0].result;
  };
  try {
    const result = await run(wait ? "pg_advisory_lock" : "pg_try_advisory_lock");
    if (result === false) {
      client.release();
      return null;
    }
  } catch (error) {
    client.release(true);
    throw error;
  }
  return async () => {
    // Closing the connection frees the lock as well.
    const freed = await run("pg_advisory_unlock").catch(() => false);
    client.release(!freed);
  };
}
