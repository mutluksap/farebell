import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@flight-radar/shared";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Db } from "../db/client.ts";
import * as schema from "../db/auth-schema.ts";
import type { Env } from "../env.ts";
import { describeError } from "../log.ts";
import { type EmailMessage, maskEmail, type SendEmail } from "../notifications/email.ts";
import { passwordResetEmail, verificationEmail } from "./emails.ts";

export type AuthEnv = Pick<
  Env,
  "NODE_ENV" | "APP_URL" | "BETTER_AUTH_URL" | "BETTER_AUTH_SECRET" | "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET"
>;

export function createAuth({ db, env, sendEmail }: { db: Db; env: AuthEnv; sendEmail: SendEmail }) {
  // Not awaited: the response time must not reveal whether an address has an account.
  const send = (message: EmailMessage) => {
    sendEmail(message).catch((error: unknown) =>
      console.error(`Auth email to ${maskEmail(message.to)} failed: ${describeError(error)}`),
    );
  };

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
      sendResetPassword: async ({ user, url }) => send(passwordResetEmail(user.email, url)),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: async ({ user, token }) =>
        send(verificationEmail(user.email, `${env.APP_URL}/eposta-dogrula?token=${encodeURIComponent(token)}`)),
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
      additionalFields: { emailAlertsEnabled: { type: "boolean", defaultValue: true, input: false } },
      deleteUser: { enabled: true },
    },
    // Deletion goes through DELETE /api/me, which always asks for the password if there is one.
    disabledPaths: ["/delete-user", "/delete-user/callback"],
    // Better Auth prints unexpected errors as they are. Pass them on to the error handler in app.ts.
    onAPIError: { throw: true },
    logger: {
      log: (level, message, ...args) => {
        // Other arguments may hold user data. `message` is an Error in some places, despite its type.
        const parts = [message, ...args.filter((arg) => arg instanceof Error)].map(describeError);
        console[level](`Better Auth: ${parts.join(" ")}`);
      },
    },
    rateLimit: { enabled: env.NODE_ENV === "production" },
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
