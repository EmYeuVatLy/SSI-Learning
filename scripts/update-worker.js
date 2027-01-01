// Static assets only. Each page keeps its entry bundle until every open client is safe.
const checks = new Map(),
  clientVersions = new Map();
let retiring = false,
  activation;

function readyToActivate() {
  if (activation) return activation;
  activation = (async () => {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!clients.length) return true;
    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      const pending = new Set(clients.map((c) => c.id));
      const finish = (safe) => {
        clearTimeout(timer);
        checks.delete(id);
        resolve(safe);
      };
      const timer = setTimeout(() => finish(false), 4000);
      checks.set(id, (clientId, safe) => {
        if (!pending.delete(clientId)) return;
        if (!safe || !pending.size) finish(safe);
      });
      for (const client of clients) client.postMessage({ type: 'CHECK_UPDATE_SAFETY', id });
    });
  })().finally(() => {
    activation = undefined;
  });
  return activation;
}

self.addEventListener('install', (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })));
      // Also handles the first transition from the previous, click-to-activate client.
      if (self.registration.active && (await readyToActivate())) await self.skipWaiting();
    })(),
  ),
);

self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      for (const client of await self.clients.matchAll({ type: 'window' })) {
        client.postMessage({ type: 'REQUEST_CLIENT_VERSION', version: VERSION });
      }
    })(),
  ),
);

async function navigation(req) {
  try {
    const config = await fetch('/pwa-config.json', { cache: 'no-store' });
    if (config.ok) {
      const json = config.headers.get('content-type')?.includes('application/json')
        ? await config.json()
        : { enabled: false };
      if (json.enabled === false) {
        retiring = true;
        await self.registration.unregister();
        for (const key of await caches.keys()) if (key.startsWith(PREFIX)) await caches.delete(key);
        return fetch(req, { cache: 'no-store' });
      }
    }
  } catch {}
  // A new visit can use the new UI even if a different tab is in a quiz.
  try {
    const response = await fetch(req, { cache: 'no-store' });
    if (response.status < 500) return response;
  } catch {}
  const cache = await caches.open(CACHE);
  return (await cache.match('/index.html')) || (await cache.match('/offline.html')) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (
    retiring ||
    req.method !== 'GET' ||
    url.origin !== location.origin ||
    url.search ||
    url.pathname.startsWith('/downloads/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/storage/')
  )
    return;
  if (req.mode === 'navigate') {
    event.respondWith(navigation(req));
    return;
  }
  if (ALLOW.has(url.pathname) || /^\/assets\/[^/]+\.(js|css|woff2)$/.test(url.pathname)) {
    event.respondWith(
      (async () => {
        const preferred = PREFIX + (clientVersions.get(event.clientId) || VERSION);
        const names = (await caches.keys()).filter((key) => key.startsWith(PREFIX));
        if (names.includes(preferred)) names.unshift(...names.splice(names.indexOf(preferred), 1));
        for (const key of names) {
          const cached = await (await caches.open(key)).match(url.pathname);
          if (cached) return cached;
        }
        return fetch(req);
      })(),
    );
  }
});

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (msg?.type === 'UPDATE_SAFETY') checks.get(msg.id)?.(event.source.id, msg.safe === true);
  if (msg?.type === 'ACTIVATE_SAFELY')
    event.waitUntil(
      (async () => {
        if (await readyToActivate()) await self.skipWaiting();
        else event.source?.postMessage({ type: 'UPDATE_BLOCKED' });
      })(),
    );
  if (msg?.type === 'CLIENT_VERSION') {
    clientVersions.set(event.source.id, msg.version);
    event.waitUntil(
      (async () => {
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        if (
          self.registration.installing ||
          self.registration.waiting ||
          !clients.length ||
          !clients.every((c) => clientVersions.get(c.id) === VERSION)
        )
          return;
        for (const key of await caches.keys())
          if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
      })(),
    );
  }
});
