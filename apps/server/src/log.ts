import { DrizzleQueryError } from "drizzle-orm/errors";

/**
 * Text for the logs. A failed query carries its parameters (addresses, tokens, password
 * hashes) in its message and stack, and Postgres repeats them in the cause, so only the
 * SQL text and the error code are kept.
 */
export function describeError(error: unknown): string {
  if (error instanceof DrizzleQueryError) {
    const cause = error.cause as (Error & { code?: string }) | undefined;
    return `Query failed (${cause?.code ?? cause?.message ?? "unknown"}): ${error.query}`;
  }
  const text = error instanceof Error ? (error.stack ?? error.message) : String(error);
  return text.replace(/\nparams: [^]*/, "");
}
