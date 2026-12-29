import { afterEach, expect, it, vi } from "vitest";
import { passwordResetEmail, verificationEmail } from "../auth/emails.ts";
import { createResendSender, EmailRefusedError, maskEmail } from "./email.ts";

afterEach(() => vi.unstubAllGlobals());

const message = verificationEmail("deniz@example.com", "https://app.example/verify?token=a&callbackURL=b", "https://app.example");

it("sends through the Resend HTTPS API", async () => {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ id: "1" }));
  vi.stubGlobal("fetch", fetch);
  expect(await createResendSender("key", "Alarm <alarm@example.com>")(message)).toBe("1");

  const [url, init] = fetch.mock.calls[0]!;
  expect(url).toBe("https://api.resend.com/emails");
  expect(init.headers).toMatchObject({ authorization: "Bearer key" });
  expect(JSON.parse(String(init.body))).toEqual({ from: "Alarm <alarm@example.com>", ...message });
});

it.each([
  [429, "rate_limit_exceeded", true],
  [403, "validation_error", true],
  [409, "concurrent_idempotent_requests", false],
  [500, "application_error", false],
])("knows whether a mail that got %i %s was certainly not sent", async (status, name, refused) => {
  vi.stubGlobal("fetch", async () => Response.json({ name }, { status }));
  const error = await createResendSender("key", "a@example.com")(message, "1").catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(Error);
  expect(error instanceof EmailRefusedError).toBe(refused);
});

it("passes on the key that prevents a second mail, and takes a used key as sent", async () => {
  const answer = { name: "invalid_idempotent_request", message: "used" };
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json(answer, { status: 409 }));
  vi.stubGlobal("fetch", fetch);
  expect(await createResendSender("key", "a@example.com")(message, "price-news/1")).toBeNull();
  expect(fetch.mock.calls[0]![1].headers).toMatchObject({ "idempotency-key": "price-news/1" });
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
  expect(passwordResetEmail("a@example.com", "https://app.example/x", "https://app.example").subject).toBe("Şifreni yenile");
});

it("masks addresses for the logs", () => {
  expect(maskEmail("deniz@example.com")).toBe("d***@example.com");
});
