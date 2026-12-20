// Cache only the app shell. IndexedDB is independent of this cache.
const home = self.registration.scope;
const cacheName = "learning-box-shell-v2-" + home;
async function remember(response) {
  if (response.ok && response.headers.get("content-type")?.includes("text/html")
      && (await response.clone().text()).includes('id="editor"')) {
    const cache = await caches.open(cacheName);
    await cache.put(home, response);
  }
}
self.addEventListener("install", event => {
  event.waitUntil(fetch(home, {cache:"no-cache"}).then(remember).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k.startsWith("learning-box-shell-") && k !== cacheName).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.mode !== "navigate" || request.method !== "GET") return;
  const url = new URL(request.url);
  url.search = "";
  url.hash = "";
  if (url.href !== home && url.href !== home + "index.html") return;
  const online = fetch(home, {cache:"no-cache"});
  event.waitUntil(online.then(response => remember(response.clone())).catch(() => {}));
  event.respondWith((async () => {
    const stored = await caches.open(cacheName).then(cache => cache.match(home)).catch(() => null);
    if (!stored) return online;
    const timeout = new Promise(resolve => setTimeout(() => resolve(stored), 1600));
    return Promise.race([online.then(r => r.ok ? r : stored).catch(() => stored), timeout]);
  })());
});
