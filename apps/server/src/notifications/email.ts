export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type SendEmail = (message: EmailMessage) => Promise<void>;

/** Sends through the Resend HTTPS API. Railway blocks SMTP on this plan. */
export function createResendSender(apiKey: string, from: string): SendEmail {
  return async (message) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ from, ...message }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { name?: string } | null;
      throw new Error(`Resend rejected the email: ${response.status} ${body?.name ?? "unknown_error"}`);
    }
  };
}

/** Development only: prints the email, links included, instead of sending it. */
export const printEmail: SendEmail = async ({ to, subject, text }) => {
  console.log(`\n--- email to ${to}\n${subject}\n\n${text}\n---\n`);
};

export const maskEmail = (email: string): string => email.replace(/^(.)[^@]*/, "$1***");
