import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** The `user` part of `GET /api/auth/get-session`, limited to the fields the web app reads. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  emailAlertsEnabled: boolean;
  image?: string | null; // the picture of their Google account
  photoUpdatedAt?: string | null; // when they uploaded a photo of their own, see `/api/me/photo`
}

/** Body and response of `PATCH /api/me/notifications`. */
export const notificationSettingsSchema = z.object({ emailAlertsEnabled: z.boolean() });
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

/** Response of `GET /api/me/notifications`. */
export interface NotificationInfo extends NotificationSettings {
  pushKey: string | null; // for `pushManager.subscribe`, null when the server has no keys for push messages
}

const endpoint = z.string().max(2000).regex(/^https:\/\/[\x21-\x7e]+$/);

/** Body of `POST /api/me/push`: the browser's own `PushSubscription`, as JSON. */
export const pushDeviceSchema = z.object({
  endpoint, // the server also checks that it belongs to a push service
  keys: z.object({
    p256dh: z.string().regex(/^[\w-]{87}$/), // 65 bytes
    auth: z.string().regex(/^[\w-]{22}$/), // 16 bytes
  }),
  welcome: z.boolean(), // send a first notification, and refuse the device when that fails
});
export type PushDeviceInput = z.infer<typeof pushDeviceSchema>;

/** Body of `DELETE /api/me/push`. */
export const pushEndpointSchema = z.object({ endpoint });
export type PushEndpoint = z.infer<typeof pushEndpointSchema>;

/** Body of `DELETE /api/me`. The password is required when the account has one. */
export const deleteAccountSchema = z.object({ password: z.string().min(1).max(PASSWORD_MAX_LENGTH).optional() });
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;

/** `error` values of `/api/me` responses. Better Auth endpoints return `{ code, message }` instead. */
export const ME_ERRORS = [
  "unauthorized",
  "forbidden",
  "invalid_input",
  "password_required",
  "invalid_password",
  "sign_in_again",
  "push_failed", // 502, the push service did not take the first notification
] as const;
export type MeError = (typeof ME_ERRORS)[number];
