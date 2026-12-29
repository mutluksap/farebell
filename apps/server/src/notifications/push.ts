import { eq } from "drizzle-orm";
import { sendNotification, WebPushError } from "web-push";
import type { Db } from "../db/client.ts";
import { pushDevices } from "../db/schema.ts";
import type { JobEnv } from "../env.ts";

/** What apps/web/public/sw.js shows. */
export interface PushMessage {
  title: string;
  body: string;
  path: string; // the page that a click opens
  tag: string; // a newer message with the same tag takes the place of the older one
}

export type PushDevice = Pick<typeof pushDevices.$inferSelect, "endpoint" | "p256dh" | "auth">;

/** Throws when it is not certain that the push service took the message. */
export type SendPush = (device: PushDevice, message: PushMessage) => Promise<void>;

/** The push service answered that it did not take the message. */
export class PushRefusedError extends Error {}

/** The device unsubscribed, or removed the app. */
export class DeviceGoneError extends PushRefusedError {}

/**
 * The push services of Chrome, Firefox, Safari and Edge. The server sends requests to the address
 * that a browser gives it, so any other address could make it call machines it must not reach.
 */
export function isPushService(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { protocol, host, username, password } = new URL(address); // `host` has the port, unless it is 443
  if (protocol !== "https:" || username || password) return false;
  return (
    ["fcm.googleapis.com", "updates.push.services.mozilla.com"].includes(host) ||
    [".push.apple.com", ".notify.windows.com"].some((domain) => host.endsWith(domain))
  );
}

const TTL_SECONDS = 6 * 60 * 60; // for a phone that is off. Later the price is old news.

/** Null without the VAPID keys, then nothing offers or sends phone notifications. */
export function createPushSender(env: Pick<JobEnv, "APP_URL" | "VAPID_PUBLIC_KEY" | "VAPID_PRIVATE_KEY">): SendPush | null {
  const { APP_URL, VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = env;
  if (!publicKey || !privateKey) return null;
  // Who sends, for the push service. It takes no http address, which only development has.
  const subject = APP_URL.startsWith("https://") ? APP_URL : "mailto:development@example.com";

  return async ({ endpoint, p256dh, auth }, message) => {
    // `timeout` below only counts while the connection is silent, and an answer that breaks off is never reported.
    const limit = AbortSignal.timeout(15_000);
    const tooLate = new Promise<never>((_, reject) => {
      limit.addEventListener("abort", () => reject(new Error("No answer in 15 seconds")));
    });
    const request = sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), {
      vapidDetails: { subject, publicKey, privateKey },
      TTL: TTL_SECONDS,
      urgency: "high", // a phone that saves its battery would show it much later
      topic: message.tag.replaceAll("-", ""), // at most 32 characters
      timeout: 10_000,
    });
    try {
      await Promise.race([request, tooLate]);
    } catch (error) {
      if (!(error instanceof WebPushError)) throw error;
      if (error.statusCode === 404 || error.statusCode === 410) throw new DeviceGoneError();
      // Not the error itself, it holds the endpoint.
      throw new PushRefusedError(`HTTP ${error.statusCode} ${error.body.slice(0, 200)}`);
    }
  };
}

/**
 * "unknown" when the answer got lost: the device may show the message, so sending it again could
 * make it ring twice. Forgets a device that is gone.
 */
export async function pushTo(
  db: Db,
  sendPush: SendPush,
  device: PushDevice,
  message: PushMessage,
): Promise<"taken" | "refused" | "unknown"> {
  try {
    await sendPush(device, message);
    return "taken";
  } catch (error) {
    if (error instanceof DeviceGoneError) {
      await db.delete(pushDevices).where(eq(pushDevices.endpoint, device.endpoint));
      return "refused";
    }
    const { message: reason, code = "" } = error as Error & { code?: string };
    console.error(`Push message to ${new URL(device.endpoint).host} failed: ${reason}`);
    const neverSent = ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED"].includes(code);
    return neverSent || error instanceof PushRefusedError ? "refused" : "unknown";
  }
}
