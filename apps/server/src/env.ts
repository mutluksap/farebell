import { DEFAULT_MIN_DROP_PERCENT } from "@flight-radar/shared";
import { z } from "zod";

const databaseUrl = z.url({ protocol: /^postgres(ql)?$/, error: "Expected a postgresql:// URL" });
const origin = z.url({ protocol: /^https?$/, error: "Expected an http(s):// URL" }).transform((url) => new URL(url).origin);

const vapidKey = (length: number) =>
  z.string().regex(new RegExp(`^[\\w-]{${length}}$`), "Use a key from `web-push generate-vapid-keys`").optional();

const databaseEnvSchema = z.object({ DATABASE_URL: databaseUrl });

const PROVIDERS = ["mock", "enuygun", "kiwi"] as const;

/** What the web server and the hourly job share. */
const jobEnvSchema = databaseEnvSchema.extend({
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
  MIN_DROP_PERCENT: z.coerce.number().positive().max(100).default(DEFAULT_MIN_DROP_PERCENT),
  APP_URL: origin,
  BETTER_AUTH_SECRET: z.string().min(32, "Use at least 32 random characters"),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  EMAIL_DAILY_LIMIT: z.coerce.number().int().min(0).default(100),
  EMAIL_RESERVED_FOR_AUTH: z.coerce.number().int().min(0).default(20),
  VAPID_PUBLIC_KEY: vapidKey(87),
  VAPID_PRIVATE_KEY: vapidKey(43),
});

const refuser = (ctx: z.RefinementCtx) => (key: string, message: string) =>
  ctx.addIssue({ code: "custom", path: [key], message });

const checkJobEnv = (env: z.infer<typeof jobEnvSchema>, ctx: z.RefinementCtx) => {
  const refuse = refuser(ctx);
  const production = env.NODE_ENV === "production";
  if (env.FLIGHT_PROVIDERS.includes("mock")) {
    if (production) refuse("FLIGHT_PROVIDERS", "Invented prices are only for development");
    else if (env.FLIGHT_PROVIDERS.length > 1) refuse("FLIGHT_PROVIDERS", "Do not mix invented prices with real ones");
  }
  // Without both, there are no phone notifications and the profile page does not offer them.
  if (!env.VAPID_PUBLIC_KEY !== !env.VAPID_PRIVATE_KEY) {
    refuse(env.VAPID_PUBLIC_KEY ? "VAPID_PRIVATE_KEY" : "VAPID_PUBLIC_KEY", "Set both VAPID values or neither");
  }
  if (!production) return;
  if (!env.RESEND_API_KEY) refuse("RESEND_API_KEY", "Required in production");
  if (!env.EMAIL_FROM) refuse("EMAIL_FROM", "Required in production");
  if (!env.APP_URL.startsWith("https://")) refuse("APP_URL", "Use https in production");
};

const envSchema = jobEnvSchema
  .extend({
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    BETTER_AUTH_URL: origin,
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    ADMIN_EMAIL: z.email().optional(),
  })
  .superRefine(checkJobEnv)
  .superRefine((env, ctx) => {
    // Without both, the site has no Google sign-in and its button is hidden (vite.config.ts).
    if (!env.GOOGLE_CLIENT_ID !== !env.GOOGLE_CLIENT_SECRET) {
      refuser(ctx)(env.GOOGLE_CLIENT_ID ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID", "Set both Google values or neither");
    }
    // Better Auth marks session cookies as secure only when its address is https.
    if (env.NODE_ENV === "production" && !env.BETTER_AUTH_URL.startsWith("https://")) {
      refuser(ctx)("BETTER_AUTH_URL", "Use https in production");
    }
  });

export type Env = z.infer<typeof envSchema>;
export type JobEnv = z.infer<typeof jobEnvSchema>;

export const loadEnv = (source: NodeJS.ProcessEnv = process.env): Env => parse(envSchema, source);

/** The hourly job has no use for the address and the sign-in settings of the web server. */
export const loadJobEnv = (source: NodeJS.ProcessEnv = process.env): JobEnv =>
  parse(jobEnvSchema.superRefine(checkJobEnv), source);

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
