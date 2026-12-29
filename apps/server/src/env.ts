import { z } from "zod";

const databaseUrl = z.url({ protocol: /^postgres(ql)?$/, error: "Expected a postgresql:// URL" });
const origin = z.url({ protocol: /^https?$/, error: "Expected an http(s):// URL" }).transform((url) => new URL(url).origin);

const databaseEnvSchema = z.object({ DATABASE_URL: databaseUrl });

const envSchema = databaseEnvSchema
  .extend({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    APP_URL: origin,
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: z.string().min(32, "Use at least 32 random characters"),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().optional(),
    // Unset means that no prices are checked. The real providers come in phase 5.
    FLIGHT_PROVIDERS: z.literal("mock").optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== "production") return;
    for (const key of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "RESEND_API_KEY", "EMAIL_FROM"] as const) {
      if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: "Required in production" });
    }
    if (env.FLIGHT_PROVIDERS === "mock") {
      ctx.addIssue({ code: "custom", path: ["FLIGHT_PROVIDERS"], message: "Invented prices are only for development" });
    }
    // Better Auth marks session cookies as secure only when its address is https.
    for (const key of ["APP_URL", "BETTER_AUTH_URL"] as const) {
      if (!env[key].startsWith("https://")) ctx.addIssue({ code: "custom", path: [key], message: "Use https in production" });
    }
  });

export type Env = z.infer<typeof envSchema>;

export const loadEnv = (source: NodeJS.ProcessEnv = process.env): Env => parse(envSchema, source);

/** Migrations run before the rest of the settings are needed. */
export const loadDatabaseUrl = (source: NodeJS.ProcessEnv = process.env): string =>
  parse(databaseEnvSchema, source).DATABASE_URL;

function parse<T extends z.ZodType>(schema: T, source: NodeJS.ProcessEnv): z.infer<T> {
  // `KEY=` in .env means "not set", not an empty value.
  const result = schema.safeParse(Object.fromEntries(Object.entries(source).filter(([, value]) => value !== "")));
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
