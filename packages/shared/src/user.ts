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
}

/** Body and response of `/api/me/notifications`. */
export const notificationSettingsSchema = z.object({ emailAlertsEnabled: z.boolean() });
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;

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
] as const;
export type MeError = (typeof ME_ERRORS)[number];
