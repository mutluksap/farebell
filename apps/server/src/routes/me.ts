import { deleteAccountSchema, type MeError, type NotificationSettings, notificationSettingsSchema } from "@flight-radar/shared";
import { APIError } from "better-auth/api";
import { fromNodeHeaders } from "better-auth/node";
import { and, eq } from "drizzle-orm";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { Auth } from "../auth/auth.ts";
import { requireSession } from "../auth/session.ts";
import type { Db } from "../db/client.ts";
import { account, user } from "../db/schema.ts";
import { limitPerUser, MINUTE_MS } from "../rate-limit.ts";

const DELETE_ERRORS: Record<string, [status: number, error: MeError]> = {
  INVALID_PASSWORD: [400, "invalid_password"],
  CREDENTIAL_ACCOUNT_NOT_FOUND: [400, "invalid_password"],
  SESSION_EXPIRED: [403, "sign_in_again"],
};

export async function meRoutes(app: FastifyInstance, { auth, db }: { auth: Auth; db: Db }) {
  app.addHook("preHandler", requireSession(auth));
  const fail = (reply: FastifyReply, status: number, error: MeError) => reply.code(status).send({ error });

  app.get("/api/me/notifications", (request): NotificationSettings => ({
    emailAlertsEnabled: request.user.emailAlertsEnabled,
  }));

  app.patch("/api/me/notifications", async (request, reply) => {
    const input = notificationSettingsSchema.safeParse(request.body);
    if (!input.success) return fail(reply, 400, "invalid_input");
    await db.update(user).set(input.data).where(eq(user.id, request.user.id));
    return input.data;
  });

  // Asks for the password, so it must not be a way around the limit on sign-ins.
  app.delete("/api/me", { preHandler: limitPerUser(10, 10 * MINUTE_MS) }, async (request, reply) => {
    const input = deleteAccountSchema.safeParse(request.body ?? {});
    if (!input.success) return fail(reply, 400, "invalid_input");

    const passwordAccount = and(eq(account.userId, request.user.id), eq(account.providerId, "credential"));
    if (!input.data.password && (await db.$count(account, passwordAccount))) return fail(reply, 400, "password_required");

    try {
      // Without a password, Better Auth only accepts a session that is less than a day old.
      const headers = fromNodeHeaders(request.headers);
      const result = await auth.api.deleteUser({ headers, body: input.data, returnHeaders: true });
      for (const cookie of result.headers.getSetCookie()) reply.header("set-cookie", cookie);
    } catch (error) {
      const known = error instanceof APIError && DELETE_ERRORS[error.body?.code ?? ""];
      if (!known) throw error;
      return fail(reply, ...known);
    }
    return reply.code(204).send();
  });
}
