/**
 * The service worker of the Android app. It is InkMap's server there: every request of the window for notes,
 * pictures and sound is answered here by the vault, which keeps its files in the private storage of the app.
 * Nothing leaves the device.
 */
import './globals.ts';
import { setRoot } from './fs.ts';
import { handle } from './router.ts';
import { Vault } from '../server/vault.ts';

const sw = self as unknown as { skipWaiting(): Promise<void>; clients: { claim(): Promise<void> }; addEventListener(type: string, f: (e: any) => void): void; location: Location };
let vault: Promise<Vault> | undefined;
/** The vault, opened on first use. Its folder is made if this is the first start. */
const open = () => (vault ??= (async () => {
  const top = await navigator.storage.getDirectory();
  await top.getDirectoryHandle('notes', { create: true });
  setRoot(top);
  return new Vault('/notes');
})().catch(e => { vault = undefined; throw e; }));

sw.addEventListener('install', e => e.waitUntil(sw.skipWaiting()));
sw.addEventListener('activate', e => e.waitUntil(sw.clients.claim()));
sw.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== sw.location.origin || !/^\/((api|vault|sound)\/|export\.zip$)/.test(url.pathname)) return;
  e.respondWith((async () => {
    try {
      const req = e.request as Request, body = req.method === 'GET' || req.method === 'HEAD' ? new Uint8Array(0) : new Uint8Array(await req.arrayBuffer());
      const a = await handle(await open(), { method: req.method, path: url.pathname, query: url.searchParams, type: req.headers.get('content-type') ?? '', body });
      return new Response(typeof a.body === 'string' ? a.body : new Uint8Array(a.body), { status: a.status, headers: { 'content-type': a.type, ...a.headers } });
    } catch (err) {
      return new Response(JSON.stringify({ error: `The storage of the app could not be opened: ${(err as Error).message}` }), { status: 500, headers: { 'content-type': 'application/json' } });
    }
  })());
});
