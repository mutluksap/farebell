import {
  deleteAccountSchema,
  type MeError,
  type NotificationInfo,
  notificationSettingsSchema,
  pushDeviceSchema,
  pushEndpointSchema,
} from "@flight-radar/shared";
import { APIError } from "better-auth/api";
import { fromNodeHeaders } from "better-auth/node";
import { and, desc, eq, notInArray, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import type { Auth } from "../auth/auth.ts";
import { requireSession } from "../auth/session.ts";
import type { Db } from "../db/client.ts";
import { account, pushDevices, user, userPhotos } from "../db/schema.ts";
import { isPushService, type PushMessage, pushTo, type SendPush } from "../notifications/push.ts";
import { HOUR_MS, limitPerUser, MINUTE_MS } from "../rate-limit.ts";

export interface PushSetup {
  send: SendPush;
  publicKey: string;
}

const MAX_DEVICES = 10; // per user, the oldest goes

const PHOTO_MAX_BYTES = 100 * 1024; // the web app sends about 20 KB
const JPEG_START = Buffer.from([0xff, 0xd8, 0xff]);
const jpegSchema = z.instanceof(Buffer).refine((body) => body.subarray(0, 3).equals(JPEG_START));

const WELCOME: PushMessage = {
  title: "Bildirimler açık",
  body: "Fiyat düşünce bu cihaza haber vereceğiz.",
  path: "/profil",
  tag: "welcome",
};

const DELETE_ERRORS: Record<string, [status: number, error: MeError]> = {
  INVALID_PASSWORD: [400, "invalid_password"],
  CREDENTIAL_ACCOUNT_NOT_FOUND: [400, "invalid_password"],
  SESSION_EXPIRED: [403, "sign_in_again"],
};

export async function meRoutes(app: FastifyInstance, { auth, db, push }: { auth: Auth; db: Db; push: PushSetup | null }) {
  app.addHook("preHandler", requireSession(auth));
  const fail = (reply: FastifyReply, status: number, error: MeError) => reply.code(status).send({ error });

  app.get("/api/me/notifications", (request): NotificationInfo => ({
    emailAlertsEnabled: request.user.emailAlertsEnabled,
    pushKey: push?.publicKey ?? null,
  }));

  app.patch("/api/me/notifications", async (request, reply) => {
    const input = notificationSettingsSchema.safeParse(request.body);
    if (!input.success) return fail(reply, 400, "invalid_input");
    await db.update(user).set(input.data).where(eq(user.id, request.user.id));
    return input.data;
  });

  app.post("/api/me/push", { preHandler: limitPerUser(30, HOUR_MS) }, async (request, reply) => {
    const input = pushDeviceSchema.safeParse(request.body);
    if (!input.success || !push) return fail(reply, 400, "invalid_input");
    const { endpoint, keys, welcome } = input.data;
    if (!isPushService(endpoint)) {
      request.log.warn(`Not a known push service: ${URL.parse(endpoint)?.host}`);
      return fail(reply, 400, "invalid_input");
    }
    const userId = request.user.id;
    await db
      .insert(pushDevices)
      .values({ endpoint, userId, ...keys, createdAt: new Date() })
      // When someone else signed in on this device, it is theirs and new from now on.
      .onConflictDoUpdate({
        target: pushDevices.endpoint,
        set: {
          userId,
          ...keys,
          createdAt: sql`case when ${pushDevices.userId} = excluded.user_id then ${pushDevices.createdAt} else excluded.created_at end`,
        },
      });

    if (welcome && (await pushTo(db, push.send, { endpoint, ...keys }, WELCOME)) !== "taken") {
      await db.delete(pushDevices).where(eq(pushDevices.endpoint, endpoint));
      return fail(reply, 502, "push_failed");
    }
    const theirs = eq(pushDevices.userId, userId);
    const newest = db.select({ endpoint: pushDevices.endpoint }).from(pushDevices).where(theirs);
    await db.delete(pushDevices).where(
      and(theirs, notInArray(pushDevices.endpoint, newest.orderBy(desc(pushDevices.createdAt)).limit(MAX_DEVICES))),
    );
    return reply.code(204).send();
  });

  app.delete("/api/me/push", async (request, reply) => {
    const input = pushEndpointSchema.safeParse(request.body);
    if (!input.success) return fail(reply, 400, "invalid_input");
    await db.delete(pushDevices).where(and(eq(pushDevices.endpoint, input.data.endpoint), eq(pushDevices.userId, request.user.id)));
    return reply.code(204).send();
  });

  // The browser makes the photo small and square (apps/web, squareJpeg), so there is no image library here.
  app.addContentTypeParser("image/jpeg", { parseAs: "buffer", bodyLimit: PHOTO_MAX_BYTES }, (_request, body, done) => done(null, body));

  app.put("/api/me/photo", { preHandler: limitPerUser(20, HOUR_MS) }, async (request, reply) => {
    const input = jpegSchema.safeParse(request.body);
    if (!input.success) return fail(reply, 400, "invalid_input");
    const userId = request.user.id;
    await db.transaction(async (tx) => {
      const photo = { jpeg: input.data };
      await tx.insert(userPhotos).values({ userId, ...photo }).onConflictDoUpdate({ target: userPhotos.userId, set: photo });
      await tx.update(user).set({ photoUpdatedAt: new Date() }).where(eq(user.id, userId));
    });
    return reply.code(204).send();
  });

  app.get("/api/me/photo", async (request, reply) => {
    const [photo] = await db.select().from(userPhotos).where(eq(userPhotos.userId, request.user.id));
    if (!photo) return reply.code(404).send({ error: "Not found" });
    return reply
      .header("cache-control", "private, max-age=86400, immutable") // its address changes with every photo
      .header("x-content-type-options", "nosniff")
      .type("image/jpeg")
      .send(photo.jpeg);
  });

  app.delete("/api/me/photo", async (request, reply) => {
    const userId = request.user.id;
    await db.transaction(async (tx) => {
      await tx.delete(userPhotos).where(eq(userPhotos.userId, userId));
      await tx.update(user).set({ photoUpdatedAt: null }).where(eq(user.id, userId));
    });
    return reply.code(204).send();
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
