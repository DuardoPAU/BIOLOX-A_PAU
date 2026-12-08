// XOGO PAU - Service Worker con Push (Opción B Supabase)
// DEBE llamarse sw.js y estar junto a index.html

const CACHE_NAME = "xogo-pau-v42";
const CORE = ["./", "./index.html", "./manifest.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(CORE)).catch(()=>{}));
  self.skipWaiting();
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.map((k) => k !== CACHE_NAME ? caches.delete(k) : Promise.resolve())))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  // index.html SIEMPRE de red primero, para que lo nuevo aparezca
  if (url.pathname.endsWith("index.html") || url.pathname === "/" || url.pathname.endsWith("/")) {
    e.respondWith(
      fetch(e.request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(e.request, copy));
        }
        return res;
      }).catch(() => caches.match(e.request).then((c) => c || caches.match("./index.html")))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(e.request, copy));
        }
        return res;
      }).catch(() => caches.match("./index.html"));
    })
  );
});

// --- PUSH: cuando Supabase manda el aviso a las 20:00 ---
self.addEventListener("push", (e) => {
  let data = { title: "🔥 XOGO PAU: ¡No pierdas tu racha!", body: "Te quedan 4 horas para jugar el Reto diario y mantener tu racha. ¡Entra ahora!" };
  try { if (e.data) data = { ...data, ...e.data.json() }; } catch (err) {}
  const opts = {
    body: data.body,
    icon: "./icon-192.png",
    badge: "./icon-192.png",
    tag: "racha-diaria",
    renotify: true,
    vibrate: [200, 100, 200],
    data: { url: "./?v=V42" },
  };
  e.waitUntil(self.registration.showNotification(data.title, opts));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      for (const w of wins) { if ("focus" in w) { w.navigate(url); return w.focus(); } }
      return clients.openWindow(url);
    })
  );
});
