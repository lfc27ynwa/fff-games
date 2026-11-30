/* FFF offline: the page, its data, avatars and fonts are kept on the device, so the site and the admin open without internet.
   The page and data.json come from the network first (a fresh version wins), from the device when there is no network or it is too slow.
   Avatars, icons and fonts come from the device first (avatars and icons refresh in the background). version.json and the admin server are never cached. */
const CACHE = 'fff-v1';
const CORE = ['./', 'data.json', 'manifest.webmanifest', 'favicon.svg', 'bg.svg', 'app-icon-180.png', 'app-icon-192.png', 'app-icon-512.png'];

self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.add(new Request(u, {cache: 'reload'})).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// the page is kept under one key whatever its query (?v=…, ?app)
const keyOf = req => { const u = new URL(req.url); if (req.mode === 'navigate' || u.pathname.endsWith('/index.html')) return new URL('./', self.registration.scope).href; u.search = ''; return u.href; };

async function netFirst(req, wait) {
  const c = await caches.open(CACHE), key = keyOf(req);
  const net = fetch(req).then(r => { if (r.ok) c.put(key, r.clone()); return r; });
  const slow = new Promise(res => setTimeout(res, wait));
  try {
    const r = await Promise.race([net, slow.then(() => null)]);
    if (r) return r;
    const hit = await c.match(key); if (hit) { net.catch(() => {}); return hit; }
    return await net;
  } catch (e) { const hit = await c.match(key); if (hit) return hit; throw e; }
}
async function cacheFirst(req) {
  const c = await caches.open(CACHE), key = keyOf(req), hit = await c.match(key);
  if (hit) return hit;
  const r = await fetch(req); if (r.ok || r.type === 'opaque') c.put(key, r.clone()); return r;
}
async function staleOk(req) {
  const c = await caches.open(CACHE), key = keyOf(req), hit = await c.match(key);
  const net = fetch(req).then(r => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => hit);
  return hit || net;
}

self.addEventListener('fetch', ev => {
  const req = ev.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin === self.location.origin) {
    if (u.pathname.endsWith('/version.json')) return;
    if (req.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('/index.html')) return ev.respondWith(netFirst(req, 4000));
    if (u.pathname.endsWith('/data.json')) return ev.respondWith(netFirst(req, 6000));
    return ev.respondWith(staleOk(req));
  }
  if (u.hostname === 'fonts.gstatic.com') return ev.respondWith(cacheFirst(req));
  if (u.hostname === 'fonts.googleapis.com') return ev.respondWith(staleOk(req));
});
