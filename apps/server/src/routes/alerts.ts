import { type AlertError, alertInputSchema, alertUpdateSchema, NEARBY_DAYS } from "@flight-radar/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { createAlert, deleteAlert, findAlerts, findHistory, findSentNotifications, updateAlert } from "../alerts/alerts.ts";
import type { FirstChecks } from "../alerts/first-checks.ts";
import { findDueNearby } from "../alerts/nearby.ts";
import type { Auth } from "../auth/auth.ts";
import { requireSession, requireVerifiedEmail } from "../auth/session.ts";
import type { Db } from "../db/client.ts";
import { HOUR_MS, limitPerUser } from "../rate-limit.ts";

interface Options {
  auth: Auth;
  db: Db;
  firstChecks: FirstChecks;
  maxSavesPerHour?: number;
}

type WithId = { Params: { id: string } };

// Apps that were opened before the option came do not send it. Only here: in an update it would switch the bag off.
const createSchema = alertInputSchema.extend({ withBag: z.boolean().default(false) });

/** Every function in alerts.ts takes the user's id, so nobody reaches an alert that is not theirs. */
export async function alertRoutes(app: FastifyInstance, { auth, db, firstChecks, maxSavesPerHour = 30 }: Options) {
  const fail = (reply: FastifyReply, status: number, error: AlertError) => reply.code(status).send({ error });

  /** Creating and changing count together: both can start up to seven searches. */
  const limitSaves = limitPerUser(maxSavesPerHour, HOUR_MS);

  /** The alert as it was saved. Its prices are looked up in the background. */
  async function loadAndCheck(userId: string, { id, queryId }: { id: string; queryId?: string }) {
    const nearby = await findDueNearby(db, NEARBY_DAYS * 2, id);
    const [alert] = await findAlerts(db, userId, id);
    if (queryId) firstChecks.add(queryId);
    firstChecks.addNearby(nearby);
    return alert;
  }

  app.addHook("preHandler", requireSession(auth));
  app.addHook("preHandler", async (request: FastifyRequest, reply) => {
    const { id } = request.params as { id?: string };
    if (id !== undefined && !z.uuid().safeParse(id).success) return fail(reply, 404, "not_found");
  });

  app.get("/api/alerts", (request) => findAlerts(db, request.user.id));

  app.post("/api/alerts", { preHandler: [requireVerifiedEmail, limitSaves] }, async (request, reply) => {
    const input = createSchema.safeParse(request.body);
    if (!input.success) return fail(reply, 400, "invalid_input");
    const saved = await createAlert(db, request.user.id, input.data);
    if ("error" in saved) return fail(reply, 400, saved.error);
    return reply.code(201).send(await loadAndCheck(request.user.id, saved));
  });

  app.get<WithId>("/api/alerts/:id", async (request, reply) => {
    const [alert] = await findAlerts(db, request.user.id, request.params.id);
    return alert ?? fail(reply, 404, "not_found");
  });

  app.patch<WithId>("/api/alerts/:id", { preHandler: limitSaves }, async (request, reply) => {
    const update = alertUpdateSchema.safeParse(request.body);
    if (!update.success) return fail(reply, 400, "invalid_input");
    const saved = await updateAlert(db, request.user.id, request.params.id, update.data);
    if (!saved) return fail(reply, 404, "not_found");
    if ("error" in saved) return fail(reply, 400, saved.error);
    return loadAndCheck(request.user.id, saved);
  });

  app.delete<WithId>("/api/alerts/:id", async (request, reply) => {
    const deleted = await deleteAlert(db, request.user.id, request.params.id);
    return deleted ? reply.code(204).send() : fail(reply, 404, "not_found");
  });

  app.get<WithId>("/api/alerts/:id/history", async (request, reply) => {
    const [alert] = await findAlerts(db, request.user.id, request.params.id);
    return alert ? findHistory(db, request.user.id, alert.id) : fail(reply, 404, "not_found");
  });

  app.get<WithId>("/api/alerts/:id/notifications", async (request, reply) => {
    const [alert] = await findAlerts(db, request.user.id, request.params.id);
    return alert ? findSentNotifications(db, request.user.id, alert.id) : fail(reply, 404, "not_found");
  });
}
