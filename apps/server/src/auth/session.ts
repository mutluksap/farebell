import type { MeError } from "@flight-radar/shared";
import { fromNodeHeaders } from "better-auth/node";
import type { FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from "fastify";
import type { Auth, AuthUser } from "./auth.ts";

declare module "fastify" {
  interface FastifyRequest {
    /** Set by `requireSession`. */
    user: AuthUser;
  }
}

const refuse = (reply: FastifyReply, status: 401 | 403, error: MeError | "email_not_verified") =>
  reply.code(status).send({ error });

/** Needs a signed-in user. Requests that change something must also come from our own pages. */
export function requireSession(auth: Auth): preHandlerAsyncHookHandler {
  return async (request, reply) => {
    if (request.method !== "GET" && !(await isTrustedOrigin(auth, request))) return refuse(reply, 403, "forbidden");
    const session = await auth.api.getSession({
      headers: fromNodeHeaders(request.headers),
      // Renewing sets a new cookie, which only /api/auth/get-session passes on to the browser.
      query: { disableRefresh: true },
    });
    if (!session) return refuse(reply, 401, "unauthorized");
    request.user = session.user;
  };
}

/** Runs after `requireSession`. Alerts need a verified address (plan, section 9). */
export const requireVerifiedEmail: preHandlerAsyncHookHandler = async (request, reply) => {
  if (!request.user.emailVerified) return refuse(reply, 403, "email_not_verified");
};

async function isTrustedOrigin(auth: Auth, request: FastifyRequest): Promise<boolean> {
  const { origin } = request.headers;
  return origin !== undefined && (await auth.$context).isTrustedOrigin(origin);
}
