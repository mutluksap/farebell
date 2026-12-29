import { createHmac, timingSafeEqual } from "node:crypto";

/** What the holder of a link can switch off: one alert, or every price mail of a user. */
export interface UnsubscribeTarget {
  kind: "alert" | "user";
  id: string;
}

// The prefix keeps these apart from everything else that is signed with the same secret.
const sign = (secret: string, { kind, id }: UnsubscribeTarget): Buffer =>
  createHmac("sha256", secret).update(`email-unsubscribe:${kind}:${id}`).digest();

/** Does not expire: the link has to work for as long as the mail is kept. */
export const createToken = (secret: string, target: UnsubscribeTarget): string =>
  `${target.kind}.${target.id}.${sign(secret, target).toString("base64url")}`;

export function readToken(secret: string, token: string): UnsubscribeTarget | null {
  const match = /^(alert|user)\.([0-9a-f-]{36})\.([\w-]{43})$/.exec(token);
  if (!match) return null;
  const target = { kind: match[1] as UnsubscribeTarget["kind"], id: match[2]! };
  return timingSafeEqual(Buffer.from(match[3]!, "base64url"), sign(secret, target)) ? target : null;
}

export const unsubscribeUrl = (appUrl: string, secret: string, target: UnsubscribeTarget): string =>
  `${appUrl}/api/email/unsubscribe?token=${createToken(secret, target)}`;
