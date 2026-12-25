// Keeps the app so it opens on a weak signal. Family data (/api) never touches these caches.
// All code comes from one cache that holds one complete version. A new version is fetched whole into its own cache, and is used from the next time a page is opened, so files of two versions never meet.
const DATA = 'data-1', META = 'meta-1', FONTS_AND_ICONS = /^\/(fonts|icons|js\/cards\/fonts)\//, WORDS = /^\/(data|lang)\//, CODE = /^\/(js|css)\/|^\/manifest\.webmanifest$/;
const PAGES = ['after', 'ask', 'auth', 'budget', 'calendar', 'card', 'cards', 'ceremonies', 'checkin', 'checklist', 'devices', 'dress', 'explore', 'family', 'food', 'gifts', 'guest', 'guestphotos', 'guests', 'help', 'helpnow', 'home', 'jewellery', 'join', 'landing', 'legal', 'more', 'move', 'my', 'note', 'notes', 'notifications', 'outfit', 'p', 'payments', 'person', 'photos', 'purohit', 'quotes', 'rsvp', 'sangeet', 'search', 'seating', 'send', 'settings', 'shagun', 'shop', 'shopping', 'start', 'task', 'tasks', 'team', 'themes', 'today', 'travel', 'tree', 'vendor', 'vendors'];
const START = ['/', '/manifest.webmanifest', '/css/fonts.css', '/css/app.css', ...['app', 'core', 'i18n', 'schema', 'art', 'look', 'forms', 'theme', 'pages/landing'].map((n) => `/js/${n}.js`)];
// Only for someone who has a plan: app.js asks for it.
const ALL = [...new Set([...START, ...['add', 'plan', 'push', 'scan', 'voice', 'vendor/jsqr', ...PAGES.map((p) => `pages/${p}`)].map((n) => `/js/${n}.js`), ...['cards.css', 'designs.js', 'motifs.js', 'render.js', 'studio.js', 'words.js'].map((n) => `/js/cards/${n}`)])];
const FONTS = ['/fonts/anek-latin-latin.woff2', '/fonts/marcellus-latin-400.woff2'], MORE = ['/fonts/anek-latin-latin-ext.woff2', '/fonts/marcellus-latin-ext-400.woff2', '/fonts/tenor-sans-latin-400.woff2', '/fonts/tenor-sans-latin-ext-400.woff2', '/icons/icon-192.png', '/data/index.json'];

const good = (r) => r.ok && r.type === 'basic' && !r.redirected;
async function keep(key, res) { try { await (await caches.open(DATA)).put(key, res); } catch { /* storage is full */ } }
// Small notes: "now" the cache in use, "next" a complete newer one, "all" every page is wanted, "seen" when we last looked.
const read = async (k) => (await (await caches.open(META)).match(`/${k}`))?.text();
const note = async (k, v) => { const c = await caches.open(META); return v === null ? c.delete(`/${k}`) : c.put(`/${k}`, new Response(String(v))); };

const many = async (list, fn) => { const left = [...list]; await Promise.all(Array.from({ length: 6 }, async () => { for (let p; (p = left.shift());) await fn(p); })); };
async function whole(p) {   // read to the end, so that a half file is never kept
  const r = await fetch(p, { cache: 'no-cache', credentials: 'omit', signal: AbortSignal.timeout(60000) });
  if (!good(r)) throw new Error(p);
  const head = new Headers(r.headers); for (const h of ['content-encoding', 'content-length']) head.delete(h);
  return new Response(await r.arrayBuffer(), { status: 200, headers: head });
}
const stamp = async (r) => r.headers.get('etag')?.replace(/^W\//, '') || r.clone().text();
// Looks at every file. All the same: nothing to do, or only the missing ones are added. One is different: a new cache with all of them.
let building = null;
const build = () => building ||= (async () => {
  const list = (await read('all')) ? ALL : START, now = await read('now'), next = await read('next'), old = now && await caches.open(now), got = new Map(), extra = [];
  let news = !old;
  await many(list, async (p) => {
    const r = await whole(p), had = await old?.match(p);
    got.set(p, r); if (!had) extra.push(p); else if (await stamp(had) !== await stamp(r)) news = true;
  });
  // A new version can arrive while we fetch. Then the first file has changed again, and we wait for the next look.
  if (await stamp(await whole('/js/core.js')) !== await stamp(got.get('/js/core.js'))) return;
  const name = news ? `shell-${Date.now()}` : now, into = await caches.open(name);
  for (const p of news ? list : extra) await into.put(p, got.get(p));
  if (news) { await note(old ? 'next' : 'now', name); if (next) await caches.delete(next); } else if (next) { await note('next', null); await caches.delete(next); }
  await note('seen', Date.now());
})().finally(() => { building = null; });
async function look() { if (Date.now() - (Number(await read('seen')) || 0) > 6e5) await build().catch(() => {}); }

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil((async () => { if (!(await read('now'))) await build(); await many(FONTS, async (p) => { if (!(await caches.match(p))) await keep(p, await whole(p)); }).catch(() => {}); })());
});
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  const mine = [DATA, META, await read('now'), await read('next')];
  for (const k of await caches.keys()) if (!mine.includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'all') return;
  e.waitUntil((async () => {
    if (await read('all')) return;
    await note('all', 1);
    try { await building?.catch(() => {}); await build(); } catch { return note('all', null); }   // no signal: the next visit asks again
    await many(MORE, async (p) => { if (!(await caches.match(p))) await keep(p, await whole(p)); }).catch(() => {});
  })());
});

async function code(e, path) {
  const now = await read('now'), hit = now && await (await caches.open(now)).match(path);
  return hit || fetch(e.request);
}
// Every page is the same index.html. It is kept as "/", so invitation links are never stored.
async function page(e) {
  const next = await read('next'), old = await read('now');
  if (next) { await note('now', next); await note('next', null); if (old) await caches.delete(old); }
  e.waitUntil(new Promise((ok) => setTimeout(ok, 4000)).then(look));
  return code(e, '/');
}
// Shows the kept copy at once and fetches the newer one for the next time.
async function words(e, key) {
  const net = fetch(e.request).then((r) => { if (good(r)) e.waitUntil(keep(key, r.clone())); return r; });
  e.waitUntil(net.catch(() => {}));
  return (await caches.match(key, { cacheName: DATA })) || net;
}
async function kept(e, key) {
  const hit = await caches.match(key, { cacheName: DATA });
  if (hit) return hit;
  const r = await fetch(e.request);
  if (good(r)) e.waitUntil(keep(key, r.clone()));
  return r;
}

self.addEventListener('fetch', (e) => {
  const { request: q } = e, url = new URL(q.url), path = url.pathname;
  if (q.method !== 'GET' || url.origin !== location.origin || q.headers.has('range')) return;
  if (/^\/(api|healthz|setup|\.well-known)(\/|$)/.test(path)) return;
  if (q.mode === 'navigate') { if (!/\.\w+$/.test(path)) e.respondWith(page(e)); return; }
  if (FONTS_AND_ICONS.test(path)) e.respondWith(kept(e, path));
  else if (WORDS.test(path)) e.respondWith(words(e, path));
  else if (CODE.test(path)) e.respondWith(code(e, path));
});

// ---------- messages ----------
self.addEventListener('push', (e) => {
  let m = {}; try { m = e.data.json(); } catch { /* an empty push still has to show something */ }
  e.waitUntil(Promise.all([
    self.registration.showNotification(m.title || 'The Big Fat Wedding', { body: m.body || 'There is news in your plan.', tag: m.tag || 'news', renotify: true, icon: '/icons/icon-192.png', data: { url: m.url || '/notifications' } }),
    self.clients.matchAll({ type: 'window' }).then((all) => { for (const c of all) c.postMessage({ type: 'news' }); }),
  ]));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const to = new URL(e.notification.data?.url || '/notifications', location.origin), url = to.origin === location.origin ? to.href : `${location.origin}/notifications`;
  e.waitUntil((async () => {
    const [c] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!c) return self.clients.openWindow(url);
    await c.focus().catch(() => {});
    // An open app goes there by itself; one that does not answer is sent there.
    const heard = await new Promise((done) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => done(true); setTimeout(done, 700, false); c.postMessage({ type: 'open', url }, [port2]); });
    if (!heard) await c.navigate(url).catch(() => self.clients.openWindow(url));
  })());
});
// The browser changed this phone's address: tell the server, so messages keep coming.
self.addEventListener('pushsubscriptionchange', (e) => e.waitUntil((async () => {
  const { features } = await (await fetch('/api/me')).json();
  if (!features?.vapid) return;
  const sub = e.newSubscription || await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: e.oldSubscription?.options.applicationServerKey || features.vapid });
  await fetch('/api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'web', subscription: sub.toJSON() }) });
})().catch(() => {})));
