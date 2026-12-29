import { afterEach, expect, it, vi } from "vitest";
import { passwordResetEmail, verificationEmail } from "../auth/emails.ts";
import { createResendSender, maskEmail } from "./email.ts";

afterEach(() => vi.unstubAllGlobals());

const message = verificationEmail("deniz@example.com", "https://app.example/verify?token=a&callbackURL=b");

it("sends through the Resend HTTPS API", async () => {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ id: "1" }));
  vi.stubGlobal("fetch", fetch);
  await createResendSender("key", "Alarm <alarm@example.com>")(message);

  const [url, init] = fetch.mock.calls[0]!;
  expect(url).toBe("https://api.resend.com/emails");
  expect(init.headers).toMatchObject({ authorization: "Bearer key" });
  expect(JSON.parse(String(init.body))).toEqual({ from: "Alarm <alarm@example.com>", ...message });
});

it("reports a refusal without the address or the key", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ name: "daily_quota_exceeded", message: "deniz@example.com" }, { status: 429 }));
  await expect(createResendSender("key", "a@example.com")(message)).rejects.toThrow(
    /^Resend rejected the email: 429 daily_quota_exceeded$/,
  );
});

it("puts the link in both versions of the email, escaped in HTML", () => {
  expect(message.text).toContain("https://app.example/verify?token=a&callbackURL=b");
  expect(message.html).toContain('href="https://app.example/verify?token=a&amp;callbackURL=b"');
  expect(passwordResetEmail("a@example.com", "https://app.example/x").subject).toBe("Şifreni yenile");
});

it("masks addresses for the logs", () => {
  expect(maskEmail("deniz@example.com")).toBe("d***@example.com");
});
