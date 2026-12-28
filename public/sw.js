// Lets InkMap start as an app when the computer cannot be reached, and takes in what other apps share.
// Only the page for quick notes is kept on the device. Notes themselves never are.
const PAGE = '/capture.html', PREFIX = 'inkmap-capture-';
/** Keep the current page with the scripts and styles it names, all or nothing. */
async function fill() {
  const res = await fetch(PAGE, { cache: 'no-cache' });
  if (!res.ok || res.redirected) return;
  const html = await res.clone().text(), files = [...new Set([...html.matchAll(/(?:src|href)="(\/(?:assets\/[^"]+|icon[^"]+))"/g)].map(m => m[1]))];
  const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(html)))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join(''), name = PREFIX + sum;
  const old = await caches.open(name);
  if (!(await old.match(PAGE))) { await old.addAll(files); await old.put(PAGE, res); }
  // The one before stays, as an open page may still be loading its files.
  for (const k of (await caches.keys()).filter(k => k.startsWith(PREFIX)).slice(0, -2)) await caches.delete(k);
}
/** The newest copy of a file. */
async function kept(req) { for (const k of (await caches.keys()).filter(k => k.startsWith(PREFIX)).reverse()) { const r = await (await caches.open(k)).match(req); if (r) return r; } }
addEventListener('install', e => { skipWaiting(); e.waitUntil(fill()); });
addEventListener('activate', e => e.waitUntil(clients.claim()));

function store(record) {
  return new Promise((ok, no) => {
    const r = indexedDB.open('inkmap-capture', 1);
    r.onupgradeneeded = () => { for (const s of ['outbox', 'shared']) r.result.createObjectStore(s, { keyPath: 'id' }); };
    r.onerror = () => no(r.error);
    r.onsuccess = () => { const t = r.result.transaction('shared', 'readwrite'); t.objectStore('shared').put(record); t.oncomplete = () => { r.result.close(); ok(); }; t.onerror = t.onabort = () => { r.result.close(); no(t.error); }; };
  });
}
async function shared(req) {
  const f = await req.formData(), text = [...new Set(['title', 'text', 'url'].map(k => String(f.get(k) ?? '').trim()).filter(Boolean))].join('\n');
  await store({ id: `${Date.now()}-${Math.random()}`, text, files: f.getAll('files').filter(x => x instanceof File && x.size) });
  return Response.redirect('/capture.html?shared', 303);
}
/** The computer may be off, and a phone waits long for an address that does not answer. */
async function visit(req) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 5000);
  try { return await fetch(req, { signal: stop.signal }); }
  catch (e) { if (await kept(PAGE)) return Response.redirect('/capture.html?away', 302); throw e; }
  finally { clearTimeout(t); }
}
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  if (u.pathname === '/share' && e.request.method === 'POST') { e.respondWith(shared(e.request)); return; }
  if (e.request.method !== 'GET') return;
  if (u.pathname === PAGE) { e.respondWith(kept(PAGE).then(r => r ?? fetch(e.request))); e.waitUntil(fill().catch(() => {})); }
  else if (e.request.mode === 'navigate' && (u.pathname === '/' || u.pathname === '/pair.html')) e.respondWith(visit(e.request));
  else if (u.pathname.startsWith('/assets/') || u.pathname.startsWith('/icon')) e.respondWith(kept(e.request).then(r => r ?? fetch(e.request)));
});
addEventListener('notificationclick', e => {
  e.notification.close(); const path = e.notification.data?.path ?? '';
  e.waitUntil((async () => {
    const w = (await clients.matchAll({ type: 'window' })).find(c => new URL(c.url).pathname === '/');
    if (w) { w.postMessage({ open: path }); await w.focus(); } else await clients.openWindow('/#' + encodeURIComponent(path));
  })());
});
