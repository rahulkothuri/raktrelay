self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* fall through to the plain message */ }
  e.waitUntil(self.registration.showNotification(d.title || "Someone near you needs blood", { body: d.body || "Open RaktRelay to answer.", icon: "/icon-192.png", tag: d.url, data: { url: d.url } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const to = new URL(e.notification.data?.url || "/donate", self.location.origin);
  e.waitUntil(clients.openWindow(to.origin === self.location.origin ? to.href : "/donate"));
});
