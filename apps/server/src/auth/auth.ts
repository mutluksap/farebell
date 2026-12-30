import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@flight-radar/shared";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import * as schema from "../db/auth-schema.ts";
import { pushDevices } from "../db/schema.ts";
import type { Env } from "../env.ts";
import { describeError } from "../log.ts";
import { type EmailMessage, maskEmail, type SendEmail } from "../notifications/email.ts";
import { authEmailsLeft } from "../notifications/quota.ts";
import { createRateLimit, HOUR_MS } from "../rate-limit.ts";
import { passwordResetEmail, verificationEmail } from "./emails.ts";

export type AuthEnv = Pick<
  Env,
  | "NODE_ENV"
  | "APP_URL"
  | "BETTER_AUTH_URL"
  | "BETTER_AUTH_SECRET"
  | "GOOGLE_CLIENT_ID"
  | "GOOGLE_CLIENT_SECRET"
  | "EMAIL_DAILY_LIMIT"
>;

// Better Auth counts these per client address, in seconds. Anyone can call them without an account.
const PASSWORD_ATTEMPTS = { window: 10 * 60, max: 10 };
const EMAIL_REQUESTS = { window: 60 * 60, max: 5 };

/** Requests that send a mail to the address in their body. */
const EMAIL_PATHS = ["/sign-up/email", "/send-verification-email", "/request-password-reset"];

export function createAuth({ db, env, sendEmail }: { db: Db; env: AuthEnv; sendEmail: SendEmail }) {
  // Not awaited: the response time must not reveal whether an address has an account.
  const send = (message: EmailMessage) => {
    sendEmail(message).catch((error: unknown) =>
      console.error(`Auth email to ${maskEmail(message.to)} failed: ${describeError(error)}`),
    );
  };

  const countRequest = createRateLimit(5, HOUR_MS);
  const limitEmails = createAuthMiddleware(async ({ path, body }) => {
    if (!EMAIL_PATHS.includes(path) || typeof body?.email !== "string") return;
    // Counted before looking for an account, so the answer does not tell whether there is one. Each path has
    // its own count: otherwise requests that send nothing could keep someone from resetting their password.
    const wait = countRequest(`${path} ${body.email.toLowerCase()}`);
    if (wait) throw new APIError("TOO_MANY_REQUESTS", { message: "Too many emails" }, { "x-retry-after": String(wait) });
    if ((await authEmailsLeft(db, env)) <= 0) {
      console.error("Auth email refused: the daily share is used up");
      throw new APIError("SERVICE_UNAVAILABLE", { code: "DAILY_EMAILS_USED" });
    }
  });

  // A new password signs the other devices out, so they must not get notifications either. The one
  // in the user's hand adds itself again (apps/web, usePushSync).
  const forgetDevices = (userId: string) => db.delete(pushDevices).where(eq(pushDevices.userId, userId));
  const afterPasswordChange = createAuthMiddleware(async ({ path, context }) => {
    if (path === "/change-password" && context.newSession) await forgetDevices(context.newSession.user.id);
  });

  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = env;

  const auth = betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_URL],
    database: drizzleAdapter(db, { provider: "pg", schema, transaction: true }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => send(passwordResetEmail(user.email, url, env.APP_URL)),
      onPasswordReset: async ({ user }) => void (await forgetDevices(user.id)),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: async ({ user, token }) =>
        send(verificationEmail(user.email, `${env.APP_URL}/eposta-dogrula?token=${encodeURIComponent(token)}`, env.APP_URL)),
      // Someone can sign up with a stranger's address. Opening the link, by the stranger or by their
      // mail scanner, must not verify that account: it takes both the inbox and the account's session.
      beforeEmailVerification: async (user, request) => {
        if ((await signedInUserId(request)) !== user.id) throw new APIError("FORBIDDEN", { code: "INVALID_USER" });
      },
    },
    socialProviders: clientId && clientSecret ? { google: { clientId, clientSecret } } : {},
    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        // Someone can sign up with a stranger's address and wait for them. Google must not be
        // linked to such an unverified account, or both of them would have access to it.
        requireLocalEmailVerified: true,
      },
    },
    user: {
      additionalFields: {
        emailAlertsEnabled: { type: "boolean", defaultValue: true, input: false },
        photoUpdatedAt: { type: "date", required: false, input: false },
      },
      deleteUser: { enabled: true },
      validateUserInfo: async ({ user, source }) => {
        if (source.method !== "oauth") return;
        // Google can report an address that it has not verified. An account made with one would stay open
        // to that Google account even after the address's owner takes it back with a password reset.
        if (!user.emailVerified) return { error: "google_email_not_verified" };
        // Better Auth only stores the picture of new users. Its own setting for the others also replaces
        // their name, which they may have changed here.
        if (source.action !== "create-user" && user.id) {
          await db.update(schema.user).set({ image: user.image ?? null }).where(eq(schema.user.id, user.id));
        }
      },
    },
    // Deletion goes through DELETE /api/me, which always asks for the password if there is one.
    // Checking a password is not used, and would be a way around the limits on password attempts.
    // Google accounts are linked by signing in with them, never from inside an account.
    disabledPaths: ["/delete-user", "/delete-user/callback", "/verify-password", "/link-social"],
    // Better Auth prints unexpected errors as they are. Pass them on to the error handler in app.ts.
    // `errorURL` is for a Google sign-in that no longer knows its page, such as one opened a second time.
    onAPIError: { throw: true, errorURL: `${env.APP_URL}/giris` },
    logger: {
      log: (level, message, ...args) => {
        // Other arguments may hold user data. `message` is an Error in some places, despite its type.
        const parts = [message, ...args.filter((arg) => arg instanceof Error)].map(describeError);
        console[level](`Better Auth: ${parts.join(" ")}`);
      },
    },
    rateLimit: {
      enabled: env.NODE_ENV === "production",
      customRules: {
        "/sign-in/email": PASSWORD_ATTEMPTS,
        "/change-password": PASSWORD_ATTEMPTS,
        ...Object.fromEntries(EMAIL_PATHS.map((path) => [path, EMAIL_REQUESTS])),
      },
    },
    hooks: { before: limitEmails, after: afterPasswordChange },
    advanced: {
      // Better Auth turns this check off when NODE_ENV is "test". Keep tests as strict as production.
      disableOriginCheck: false,
      database: { generateId: "uuid" },
      // Railway sets X-Real-IP itself. X-Forwarded-For can be sent by the client.
      ipAddress: { ipAddressHeaders: ["x-real-ip"] },
    },
  });

  async function signedInUserId(request: Request | undefined): Promise<string | undefined> {
    const session = request && (await auth.api.getSession({ headers: request.headers, query: { disableRefresh: true } }));
    return session?.user.id;
  }

  return auth;
}

export type Auth = ReturnType<typeof createAuth>;
export type AuthUser = Auth["$Infer"]["Session"]["user"];
