/* DhanaMitra Service Worker — Web Push notifications */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "DhanaMitra Check-in",
    body: "Time to review today's everyday spending.",
    tag: "dhanamitra-reminder",
    url: "/?tab=checkin",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const options = {
    body: payload.body,
    icon: "/dhanamitra-icon-192.png",
    badge: "/dhanamitra-icon-192.png",
    tag: payload.tag || "dhanamitra-reminder",
    renotify: Boolean(payload.renotify),
    data: {
      url: payload.url || "/?tab=checkin",
      type: payload.type || "checkin",
    },
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/?tab=checkin";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.focus();
          client.postMessage({ type: "OPEN_CHECKIN", url: targetUrl });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }),
  );
});
