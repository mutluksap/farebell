import { existsSync } from "node:fs";
import { join } from "node:path";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import type { Db } from "./db/client.ts";
import { healthRoutes } from "./routes/health.ts";

interface AppOptions {
  db: Pick<Db, "execute">;
  webRoot?: string; // built web app, served only in production
  logger?: boolean;
}

export function buildApp({ db, webRoot, logger = false }: AppOptions) {
  const app = Fastify({ logger });

  healthRoutes(app, { db });

  if (webRoot) {
    // Fail the deploy instead of passing the health check with a blank site.
    if (!existsSync(join(webRoot, "index.html"))) throw new Error(`Web build is missing in ${webRoot}, run pnpm build`);
    app.register(fastifyStatic, { root: webRoot });
    // Client-side routes get index.html. Unknown API paths and missing assets stay 404.
    app.setNotFoundHandler((request, reply) => {
      const wantsPage = request.method === "GET" && request.headers.accept?.includes("text/html");
      if (wantsPage && !request.url.startsWith("/api/")) return reply.sendFile("index.html");
      return reply.code(404).send({ error: "Not found" });
    });
  }

  return app;
}
