import type { Env } from "../env.ts";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
}

/**
 * Returns the id the mail service gave, if any. Sending again with the same key within 24 hours
 * does not send a second mail.
 */
export type SendEmail = (message: EmailMessage, idempotencyKey?: string) => Promise<string | null>;

/** The mail was certainly not sent. After any other error it may have been. */
export class EmailRefusedError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(`Resend rejected the email: ${status} ${code}`);
    this.status = status;
    this.code = code;
  }
}

/** Sends through the Resend HTTPS API. Railway blocks SMTP on this plan. */
export function createResendSender(apiKey: string, from: string): SendEmail {
  return async (message, idempotencyKey) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        ...(idempotencyKey && { "idempotency-key": idempotencyKey }),
      },
      body: JSON.stringify({ from, ...message }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await response.json().catch(() => null)) as { id?: string; name?: string } | null;
    if (response.ok) return body?.id ?? null;
    const code = body?.name ?? "unknown_error";
    // A mail with this key went out before, only its text was different.
    if (code === "invalid_idempotent_request") return null;
    // 409 here: an earlier request with the same key has not ended yet.
    if (response.status >= 500 || response.status === 409) throw new Error(`Resend failed: ${response.status} ${code}`);
    throw new EmailRefusedError(response.status, code);
  };
}

/** Development only: prints the email, links included, instead of sending it. */
export const printEmail: SendEmail = async ({ to, subject, text }) => {
  console.log(`\n--- email to ${to}\n${subject}\n\n${text}\n---\n`);
  return null;
};

export const createEmailSender = ({ RESEND_API_KEY, EMAIL_FROM }: Pick<Env, "RESEND_API_KEY" | "EMAIL_FROM">): SendEmail =>
  RESEND_API_KEY && EMAIL_FROM ? createResendSender(RESEND_API_KEY, EMAIL_FROM) : printEmail;

export const maskEmail = (email: string): string => email.replace(/^(.)[^@]*/, "$1***");
