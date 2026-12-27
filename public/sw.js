// Never cache cash register pages, API responses or credentials.
self.addEventListener("push", (event) => {
  if (!event.data) return;
  const { title, body, id } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag: id,
      icon: "/pos-192.png",
      badge: "/pos-192.png",
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      const pos = windows.find(
        (client) => new URL(client.url).pathname === "/",
      );
      if (pos) return pos.focus();
      return self.clients.openWindow("/");
    })(),
  );
});
