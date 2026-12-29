// Shows the push messages of apps/server/src/notifications/push.ts. Nothing is kept for offline use.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const { title, body, path, tag } = event.data.json();
  // Always shown: iPhones take the permission away from sites that get a message and show nothing.
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, renotify: true, icon: "/icon-192.png", lang: "tr", data: { path } }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openPage(event.notification.data.path));
});

async function openPage(path) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const open = windows.find(({ url }) => new URL(url).pathname === path);
  try {
    if (open) return await open.focus();
  } catch {
    // Some versions of iOS refuse this for an app in the background.
  }
  return self.clients.openWindow(path); // not in a window with another page, which may hold a half filled form
}
