// Keeps the last menu page on the guest's phone, so opening it again during the same visit is instant.
// The page then checks for changes at once, and the restaurant checks every price again when an order is sent.
const CACHE = "jabili-page-1",
  KEEP = 6 * 3600 * 1000;
const isMenu = (url) =>
  url.origin === location.origin &&
  url.pathname === "/" &&
  /^(\?t=[\w.-]{1,40})?$/.test(url.search);

async function save(url, response) {
  if (!response.ok) return;
  const text = await response.text();
  // Only complete pages with the published menu.
  if (!text.includes('"preview":false') || !text.includes("</html>")) return;
  const headers = new Headers(response.headers);
  for (const name of ["content-encoding", "content-length"]) headers.delete(name);
  headers.set("x-saved", String(Date.now()));
  const cache = await caches.open(CACHE);
  await cache.put(url, new Response(text.replace("<html ", "<html data-saved "), { headers }));
  const old = await cache.keys();
  for (const key of old.slice(0, -3)) await cache.delete(key);
}

addEventListener("install", () => skipWaiting());
addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
      await registration.navigationPreload?.enable();
      await clients.claim();
    })(),
  ),
);
addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.mode !== "navigate" || request.method !== "GET" || !isMenu(new URL(request.url))) return;
  const network = Promise.resolve(event.preloadResponse).then((r) => r || fetch(request));
  event.waitUntil(network.then((r) => save(request.url, r.clone())).catch(() => {}));
  event.respondWith(
    (async () => {
      const saved = await caches.match(request.url);
      if (saved && Date.now() - Number(saved.headers.get("x-saved")) < KEEP) return saved;
      try {
        return (await network).clone();
      } catch (e) {
        if (saved) return saved; // No internet: an older menu is better than an error page.
        throw e;
      }
    })(),
  );
});
addEventListener("message", (event) => {
  const url = event.source?.url;
  if (event.data === "save" && url && isMenu(new URL(url)))
    event.waitUntil(fetch(url).then((r) => save(url, r)).catch(() => {}));
});

// Staff alerts. The push is empty; the device asks the restaurant what is new, but rings even if no answer comes.
addEventListener("push", (event) =>
  event.waitUntil(
    (async () => {
      let news = {};
      try {
        const r = await fetch("/alerts", { cache: "no-store", signal: AbortSignal.timeout(6000) });
        if (r.ok) news = await r.json();
      } catch {}
      const lines = news.lines || [];
      if (news.lines && !lines.length) lines.push("All orders are taken care of.");
      await registration.showNotification("Jabili Restaurant", {
        body: lines.join("\n") || "Something new has arrived. Tap to open.",
        icon: "/icon-192.png",
        badge: "/badge.png",
        tag: "jabili",
        renotify: true,
        requireInteraction: true,
        vibrate: [250, 120, 250, 120, 250],
        data: news.home || "/staff",
      });
    })(),
  ),
);
addEventListener("notificationclick", (event) => {
  event.notification.close();
  const home = event.notification.data;
  event.waitUntil(
    (async () => {
      const pages = await clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = pages.find((c) => ["/counter", "/captain"].includes(new URL(c.url).pathname));
      if (open) return open.focus();
      return clients.openWindow(home);
    })(),
  );
});
