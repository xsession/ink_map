/**
 * In the Android app there is no server: a service worker answers in its place. Before the window asks for
 * anything, that worker has to be in charge of the page, which on the very first start takes one reload.
 */
export async function appReady(): Promise<void> {
  if (!('serviceWorker' in navigator)) throw new Error('This web view cannot run InkMap: it has no service workers.');
  await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  if (navigator.serviceWorker.controller) return;
  // The worker is there but this page was loaded before it: wait for it to take the page over, or load once more.
  await new Promise<void>(done => { navigator.serviceWorker.addEventListener('controllerchange', () => done(), { once: true }); setTimeout(done, 1500); });
  if (!navigator.serviceWorker.controller) { if (!sessionStorage.getItem('inkmap.app.reload')) { sessionStorage.setItem('inkmap.app.reload', '1'); location.reload(); await new Promise(() => {}); } throw new Error('The storage of the app did not start. Close the app and open it again.'); }
}
