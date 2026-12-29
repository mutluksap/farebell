import { type AlertError, alertInputSchema, alertUpdateSchema } from "@flight-radar/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { createAlert, deleteAlert, findAlerts, findHistory, updateAlert } from "../alerts/alerts.ts";
import { checkQuery } from "../alerts/check-query.ts";
import type { Auth } from "../auth/auth.ts";
import { requireSession, requireVerifiedEmail } from "../auth/session.ts";
import type { Db } from "../db/client.ts";
import { describeError } from "../log.ts";
import type { FlightPriceProvider } from "../providers/provider.ts";

interface Options {
  auth: Auth;
  db: Db;
  providers: FlightPriceProvider[];
}

type WithId = { Params: { id: string } };

/** Every function in alerts.ts takes the user's id, so nobody reaches an alert that is not theirs. */
export async function alertRoutes(app: FastifyInstance, { auth, db, providers }: Options) {
  const fail = (reply: FastifyReply, status: number, error: AlertError) => reply.code(status).send({ error });

  app.addHook("preHandler", requireSession(auth));
  app.addHook("preHandler", async (request: FastifyRequest, reply) => {
    const { id } = request.params as { id?: string };
    if (id !== undefined && !z.uuid().safeParse(id).success) return fail(reply, 404, "not_found");
  });

  // Not awaited: a search takes seconds. The page asks again until the first price is there.
  const startFirstCheck = (queryId: string | undefined) => {
    if (!queryId || providers.length === 0) return;
    checkQuery(db, providers, queryId).catch((error: unknown) => {
      console.error(`First price check failed: ${describeError(error)}`);
    });
  };

  app.get("/api/alerts", (request) => findAlerts(db, request.user.id));

  app.post("/api/alerts", { preHandler: requireVerifiedEmail }, async (request, reply) => {
    const input = alertInputSchema.safeParse(request.body);
    if (!input.success) return fail(reply, 400, "invalid_input");
    const saved = await createAlert(db, request.user.id, input.data);
    if ("error" in saved) return fail(reply, 400, saved.error);
    const [alert] = await findAlerts(db, request.user.id, saved.id);
    startFirstCheck(saved.queryId);
    return reply.code(201).send(alert);
  });

  app.get<WithId>("/api/alerts/:id", async (request, reply) => {
    const [alert] = await findAlerts(db, request.user.id, request.params.id);
    return alert ?? fail(reply, 404, "not_found");
  });

  app.patch<WithId>("/api/alerts/:id", async (request, reply) => {
    const update = alertUpdateSchema.safeParse(request.body);
    if (!update.success) return fail(reply, 400, "invalid_input");
    const saved = await updateAlert(db, request.user.id, request.params.id, update.data);
    if (!saved) return fail(reply, 404, "not_found");
    if ("error" in saved) return fail(reply, 400, saved.error);
    const [alert] = await findAlerts(db, request.user.id, saved.id);
    startFirstCheck(saved.queryId);
    return alert;
  });

  app.delete<WithId>("/api/alerts/:id", async (request, reply) => {
    const deleted = await deleteAlert(db, request.user.id, request.params.id);
    return deleted ? reply.code(204).send() : fail(reply, 404, "not_found");
  });

  app.get<WithId>("/api/alerts/:id/history", async (request, reply) => {
    const [alert] = await findAlerts(db, request.user.id, request.params.id);
    return alert ? findHistory(db, request.user.id, alert.id) : fail(reply, 404, "not_found");
  });
}
