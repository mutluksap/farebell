import { createECDH, createPublicKey, randomBytes, verify } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import { generateVAPIDKeys, WebPushError } from "web-push";
import { createPushSender, DeviceGoneError, type PushMessage, PushRefusedError } from "./push.ts";

// The real library builds the request, only the sending is replaced.
const requests = vi.hoisted(() => ({ sent: [] as { headers: Record<string, string>; body: Buffer }[], error: null as Error | null, hangs: false }));
vi.mock("web-push", async (importOriginal) => {
  const original = await importOriginal<typeof import("web-push")>();
  return {
    ...original,
    sendNotification: async (...args: Parameters<typeof original.generateRequestDetails>) => {
      requests.sent.push(original.generateRequestDetails(...args) as never);
      if (requests.error) throw requests.error;
      if (requests.hangs) await new Promise(() => {});
    },
  };
});

const { publicKey, privateKey } = generateVAPIDKeys();
const env = { APP_URL: "https://app.example", VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey };
const browser = createECDH("prime256v1");
const device = {
  endpoint: "https://web.push.apple.com/secret-address",
  p256dh: browser.generateKeys().toString("base64url"),
  auth: randomBytes(16).toString("base64url"),
};
const message: PushMessage = { title: "Fiyat düştü", body: "₺4.500", path: "/alarm/1", tag: "0b9d1c9e-7f4b-4c1e-8f0a-0c8a5b1d2e3f" };

beforeEach(() => {
  requests.sent.length = 0;
  requests.error = null;
  requests.hangs = false;
  vi.restoreAllMocks();
});

it("signs a message for the push service that nobody else can read", async () => {
  await createPushSender(env)!(device, message);
  const [{ headers, body }] = requests.sent as [(typeof requests.sent)[0]];
  expect(headers).toMatchObject({ TTL: 21_600, Urgency: "high", Topic: "0b9d1c9e7f4b4c1e8f0a0c8a5b1d2e3f" });
  expect(body.toString()).not.toContain("Fiyat");

  const [, jwt] = headers.Authorization!.match(/^vapid t=([^,]+), ?k=/)!;
  const [head, claims, signature] = jwt!.split(".") as [string, string, string];
  expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({
    aud: "https://web.push.apple.com",
    sub: "https://app.example",
  });
  const point = Buffer.from(publicKey, "base64url");
  const jwk = { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") };
  const key = createPublicKey({ key: jwk, format: "jwk" });
  const signed = verify("sha256", Buffer.from(`${head}.${claims}`), { key, dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"));
  expect(signed).toBe(true);
});

it("tells a device that is gone from a refused message, without its address", async () => {
  const refuse = (status: number) => (requests.error = new WebPushError("Refused", status, {}, "BadJwtToken", device.endpoint));
  const send = () => createPushSender(env)!(device, message);
  for (const status of [404, 410]) {
    refuse(status);
    await expect(send()).rejects.toBeInstanceOf(DeviceGoneError);
  }
  refuse(403);
  await expect(send()).rejects.toBeInstanceOf(PushRefusedError);
  await expect(send()).rejects.toThrow(/^HTTP 403 BadJwtToken$/);
  requests.error = new Error("Socket timeout");
  await expect(send()).rejects.not.toBeInstanceOf(PushRefusedError);
});

it("does not wait for ever for an answer that breaks off", async () => {
  const abort = new AbortController();
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(abort.signal);
  requests.hangs = true;
  const answer = createPushSender(env)!(device, message);
  abort.abort();
  await expect(answer).rejects.toThrow("No answer in 15 seconds");
});

it("is off without keys", () => {
  expect(createPushSender({ APP_URL: "https://app.example" })).toBeNull();
});
