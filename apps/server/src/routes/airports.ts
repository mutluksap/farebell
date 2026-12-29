import { type AlertError, airportSearchSchema } from "@flight-radar/shared";
import type { FastifyInstance } from "fastify";
import { searchAirports } from "../airports/airports.ts";
import type { Auth } from "../auth/auth.ts";
import { requireSession } from "../auth/session.ts";

export async function airportRoutes(app: FastifyInstance, { auth }: { auth: Auth }) {
  app.addHook("preHandler", requireSession(auth));

  app.get("/api/airports", async (request, reply) => {
    const query = airportSearchSchema.safeParse(request.query);
    if (query.success) return searchAirports(query.data.q);
    return reply.code(400).send({ error: "invalid_input" satisfies AlertError });
  });
}
