// 알림만 맡는다. 화면이나 자료를 따로 저장하지 않으므로 사이트는 항상 최신 내용으로 열린다.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* 내용이 깨졌으면 기본 문구를 쓴다 */ }
  event.waitUntil(self.registration.showNotification(data.title || "찾아줘", {
    body: data.body || "관심 단지에 새 소식이 있습니다.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    lang: "ko",
    tag: data.tag || "watch",
    renotify: true,
    data: { url: data.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      try { await client.focus(); await client.navigate(url); return; } catch { /* 옮길 수 없는 창이면 새로 연다 */ }
    }
    await self.clients.openWindow(url);
  })());
});
