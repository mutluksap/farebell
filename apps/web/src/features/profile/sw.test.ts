import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";

// The service worker is a plain file that the browser loads by itself, so it runs here with a made-up `self`.
const code = readFileSync(new URL("../../../public/sw.js", import.meta.url), "utf8");
const handlers: Record<string, (event: object) => void> = {};
const clients = { claim: vi.fn(), matchAll: vi.fn(), openWindow: vi.fn() };
const registration = { showNotification: vi.fn() };
const self = { addEventListener: (type: string, run: (event: object) => void) => (handlers[type] = run), clients, registration };
new Function("self", code)(self);

async function fire(type: string, event: object) {
  let done: unknown;
  handlers[type]!({ ...event, waitUntil: (promise: unknown) => (done = promise) });
  await done;
}
const click = () => fire("notificationclick", { notification: { close: vi.fn(), data: { path: "/alarm/1" } } });

beforeEach(() => vi.resetAllMocks());

it("shows every message", async () => {
  await fire("push", { data: { json: () => ({ title: "Fiyat düştü: ₺4.500", body: "Enuygun", path: "/alarm/1", tag: "1" }) } });
  const options = { body: "Enuygun", tag: "1", renotify: true, data: { path: "/alarm/1" } };
  expect(registration.showNotification).toHaveBeenCalledWith("Fiyat düştü: ₺4.500", expect.objectContaining(options));
});

it("opens the alert, in the window that already shows it if there is one", async () => {
  const form = { url: "https://app.example/alarm/yeni", focus: vi.fn() };
  const alert = { url: "https://app.example/alarm/1", focus: vi.fn() };
  clients.matchAll.mockResolvedValue([form, alert]);
  await click();
  expect(alert.focus).toHaveBeenCalled();
  expect(clients.openWindow).not.toHaveBeenCalled();

  alert.focus.mockRejectedValue(new Error("refused"));
  await click();
  clients.matchAll.mockResolvedValue([form]);
  await click();
  expect(clients.openWindow.mock.calls).toEqual([["/alarm/1"], ["/alarm/1"]]);
  expect(form.focus).not.toHaveBeenCalled();
});
