import { z } from "zod";

const databaseUrl = z.url({ protocol: /^postgres(ql)?$/, error: "Expected a postgresql:// URL" });
const origin = z.url({ protocol: /^https?$/, error: "Expected an http(s):// URL" }).transform((url) => new URL(url).origin);

const databaseEnvSchema = z.object({ DATABASE_URL: databaseUrl });

const PROVIDERS = ["mock", "enuygun", "kiwi"] as const;

/** What the web server and the hourly job share. */
const priceEnvSchema = databaseEnvSchema.extend({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  FLIGHT_PROVIDERS: z
    .string()
    .transform((names) => names.split(",").map((name) => name.trim()))
    .pipe(z.array(z.enum(PROVIDERS)))
    .refine((names) => new Set(names).size === names.length, "Name each provider once"),
  ENUYGUN_MCP_URL: z.url().default("https://ai.enuygun.com/mcp"),
  KIWI_MCP_URL: z.url().default("https://mcp.kiwi.com"),
  PROVIDER_MIN_INTERVAL_MS: z.coerce.number().int().min(0).default(3000),
  MAX_QUERIES_PER_RUN: z.coerce.number().int().min(1).default(300),
  MIN_DROP_PERCENT: z.coerce.number().positive().max(100).default(2),
});

const checkPriceEnv = (env: z.infer<typeof priceEnvSchema>, ctx: z.RefinementCtx) => {
  if (!env.FLIGHT_PROVIDERS.includes("mock")) return;
  const refuse = (message: string) => ctx.addIssue({ code: "custom", path: ["FLIGHT_PROVIDERS"], message });
  if (env.NODE_ENV === "production") refuse("Invented prices are only for development");
  else if (env.FLIGHT_PROVIDERS.length > 1) refuse("Do not mix invented prices with real ones");
};

const envSchema = priceEnvSchema
  .extend({
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    APP_URL: origin,
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: z.string().min(32, "Use at least 32 random characters"),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().optional(),
  })
  .superRefine(checkPriceEnv)
  .superRefine((env, ctx) => {
    // Without both, the site has no Google sign-in and its button is hidden (vite.config.ts).
    if (!env.GOOGLE_CLIENT_ID !== !env.GOOGLE_CLIENT_SECRET) {
      const missing = env.GOOGLE_CLIENT_ID ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID";
      ctx.addIssue({ code: "custom", path: [missing], message: "Set both Google values or neither" });
    }
    if (env.NODE_ENV !== "production") return;
    for (const key of ["RESEND_API_KEY", "EMAIL_FROM"] as const) {
      if (!env[key]) ctx.addIssue({ code: "custom", path: [key], message: "Required in production" });
    }
    // Better Auth marks session cookies as secure only when its address is https.
    for (const key of ["APP_URL", "BETTER_AUTH_URL"] as const) {
      if (!env[key].startsWith("https://")) ctx.addIssue({ code: "custom", path: [key], message: "Use https in production" });
    }
  });

export type Env = z.infer<typeof envSchema>;
export type PriceEnv = z.infer<typeof priceEnvSchema>;

export const loadEnv = (source: NodeJS.ProcessEnv = process.env): Env => parse(envSchema, source);

/** The hourly job has no use for the settings of the web server. */
export const loadPriceEnv = (source: NodeJS.ProcessEnv = process.env): PriceEnv =>
  parse(priceEnvSchema.superRefine(checkPriceEnv), source);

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
