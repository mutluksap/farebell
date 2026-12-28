import { sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { Db } from "../db/client.ts";

export function healthRoutes(app: FastifyInstance, { db }: { db: Pick<Db, "execute"> }): void {
  app.get("/api/health", async (request, reply) => {
    try {
      await db.execute(sql`select 1`);
      return { status: "ok" };
    } catch (error) {
      request.log.error(error, "Health check could not reach the database");
      return reply.code(503).send({ status: "error" });
    }
  });
}
