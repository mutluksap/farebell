import type { PushDeviceInput } from "@flight-radar/shared";

/** What keeps this browser from getting push messages, or null. */
export function pushProblem(): "update_ios" | "add_to_home_screen" | "unsupported" | null {
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) return null;
  // An iPad says that it is a Mac, but no Mac has a touch screen.
  const isIos = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  if (!isIos) return "unsupported";
  // On iOS it only works in an app that was added to the home screen.
  return matchMedia("(display-mode: standalone)").matches ? "update_ios" : "add_to_home_screen";
}

/** This browser's subscription. There is one after the user turned the notifications on here. */
export async function getSubscription(): Promise<PushSubscription | null> {
  if (pushProblem()) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/** Call it first thing in a click: browsers ask for the permission only then. Null when the user refuses. */
export async function subscribe(applicationServerKey: string): Promise<PushSubscription | null> {
  if ((await Notification.requestPermission()) !== "granted") return null;
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  // An old one may belong to another key, and then a new one is refused.
  await (await pushManager.getSubscription())?.unsubscribe();
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
}

const OWNER = "push-user";

/** Call it when a user signs out and the subscription stays, so that nobody else gets notifications without asking. */
export const keepFor = (userId: string) => localStorage.setItem(OWNER, userId);

/** This browser's subscription, unless another user has left it here. Then it is taken away. */
export async function getOwnSubscription(userId: string): Promise<PushSubscription | null> {
  const subscription = await getSubscription();
  const owner = localStorage.getItem(OWNER);
  if (!owner || owner === userId) return subscription;
  await subscription?.unsubscribe();
  localStorage.removeItem(OWNER);
  return null;
}

export function toDevice(subscription: PushSubscription, welcome: boolean): PushDeviceInput {
  const { p256dh, auth } = subscription.toJSON().keys as PushDeviceInput["keys"];
  return { endpoint: subscription.endpoint, keys: { p256dh, auth }, welcome };
}
