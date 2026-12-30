import { existsSync } from "node:fs";
import { join } from "node:path";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyError, type FastifyRequest } from "fastify";
import type { Auth } from "./auth/auth.ts";
import type { Db } from "./db/client.ts";
import { describeError } from "./log.ts";
import type { FirstChecks } from "./alerts/first-checks.ts";
import { airportRoutes } from "./routes/airports.ts";
import { alertRoutes } from "./routes/alerts.ts";
import { authRoutes } from "./routes/auth.ts";
import { emailRoutes } from "./routes/email.ts";
import { healthRoutes } from "./routes/health.ts";
import { meRoutes, type PushSetup } from "./routes/me.ts";

interface AppOptions {
  db: Db;
  auth: Auth;
  authUrl: string;
  firstChecks: FirstChecks;
  secret: string; // signs the links in price mails
  push?: PushSetup | null;
  maxAlertSavesPerHour?: number;
  onServerError?: (where: string, description: string) => void;
  webRoot?: string; // built web app, served only in production
  appUrl?: string; // where that web app lives, its pages at other addresses lead there
  logger?: boolean;
}

export function buildApp(options: AppOptions) {
  const { db, auth, authUrl, firstChecks, secret, push = null, maxAlertSavesPerHour, onServerError, webRoot, appUrl, logger = false } = options;
  const serializers = {
    req: ({ method, url, host }: FastifyRequest) => ({ method, url: loggableUrl(url), host }),
  };
  const app = Fastify({ logger: logger ? { serializers } : false });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error.statusCode && error.statusCode < 500) return reply.send(error);
    const description = describeError(error);
    request.log.error(description);
    onServerError?.(`${request.method} ${loggableUrl(request.url)}`, description);
    return reply.code(500).send({ error: "internal_error" });
  });

  healthRoutes(app, { db });
  app.register(authRoutes, { auth, baseUrl: authUrl });
  app.register(meRoutes, { auth, db, push });
  app.register(airportRoutes, { auth });
  app.register(alertRoutes, { auth, db, firstChecks, maxSavesPerHour: maxAlertSavesPerHour });
  app.register(emailRoutes, { db, secret });

  if (webRoot) {
    // Fail the deploy instead of passing the health check with a blank site.
    if (!existsSync(join(webRoot, "index.html"))) throw new Error(`Web build is missing in ${webRoot}, run pnpm build`);
    const wantsPage = ({ method, headers, url }: FastifyRequest) =>
      method === "GET" && headers.accept?.includes("text/html") && !url.startsWith("/api/");
    if (appUrl) {
      const { host, origin } = new URL(appUrl);
      // The first address of the site still works, but nobody can sign in there. Temporary, so that no browser remembers a mistake.
      app.addHook("onRequest", async (request, reply) => {
        if (request.host !== host && wantsPage(request)) return reply.redirect(origin + request.url, 302);
      });
    }
    app.register(fastifyStatic, { root: webRoot });
    // Client-side routes get index.html. Unknown API paths and missing assets stay 404.
    app.setNotFoundHandler((request, reply) =>
      wantsPage(request) ? reply.sendFile("index.html") : reply.code(404).send({ error: "Not found" }),
    );
  }

  return app;
}

/** Verification, password reset, unsubscribe and Google sign-in links carry secrets that must not reach the logs. */
export const loggableUrl = (url: string): string =>
  url.replace(/\?.*$/s, "").replace(/(\/reset-password\/).+/, "$1***");
