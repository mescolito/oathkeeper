// Offline support: the app opens without a connection. It always tries the network first,
// skipping the browser's own cache, so a new version shows up as soon as you're online; the cached copy is only a fallback.
const CACHE = 'oathkeeper-281759410b';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192-v5.png', './icon-512-v5.png', './icon-512-mask-v5.png', './apple-touch-icon-v5.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // GitHub sync and fonts go straight to the network
  e.respondWith(fetch(e.request, {cache:'no-cache'}).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then(m => m || caches.match('./index.html'))));
});
// push-v1: party news from the server, shown even when the app is closed
self.addEventListener('push', e => { let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_) { d = {body: e.data ? e.data.text() : ''}; }
  e.waitUntil(self.registration.showNotification(d.title || 'Oathkeeper', {body: d.body || '', tag: d.tag || 'party', renotify: true, icon: './icon-192-v5.png', badge: './icon-192-v5.png', data: {go: d.go || ''}})); });
// pomonote-v1, push-v1: tapping a notification brings the app back, on the page it's about
self.addEventListener('notificationclick', e => { e.notification.close(); const go = (e.notification.data && e.notification.data.go) || (e.notification.tag === 'oathkeeper-focus' ? 'focus' : '');
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(cs => { const c = cs.find(x => 'focus' in x);
    if (c){ c.postMessage({type: 'go', go}); return c.focus(); } return self.clients.openWindow('./' + (go ? '?go=' + go : '')); })); });
