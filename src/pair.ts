import './small.css';
import { h } from './dom.ts';
import { worker } from './outbox.ts';

/* A device enters its code here once. The code may come with the link, after the # that is never sent anywhere. */
const theme = localStorage.getItem('inkmap.theme');
document.documentElement.dataset.theme = (theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
const app = document.getElementById('app')!; app.className = 'pairing';
const ua = navigator.userAgent, touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
const device = touchMac || /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet') : /Windows/.test(ua) ? 'Windows computer' : /Macintosh/.test(ua) ? 'Mac' : 'Computer';
const here = decodeURIComponent(location.hash.slice(1)); history.replaceState(null, '', location.pathname);

const code = h('input', { cls: 'code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', required: true, maxlength: '14', value: here }), name = h('input', { value: device, maxlength: '60', required: true }), err = h('p', { cls: 'error', role: 'alert' }), go = h('button', { cls: 'primary' }, 'Pair');
const form = h('form', { onsubmit: (e: Event) => { e.preventDefault(); void pair(); } }, h('label', {}, h('span', {}, 'Code'), code), h('label', {}, h('span', {}, 'Name of this device'), name), err, go);
app.append(h('h1', {}, 'Pair this device'), h('p', {}, 'On your computer, open InkMap → Settings → Other devices and press “Pair a device”. Scan the picture or type the code.'), form);
async function pair() {
  go.disabled = true; err.textContent = '';
  try {
    const r = await fetch('/api/pair', { method: 'POST', headers: { 'x-inkmap': '1', 'content-type': 'application/json' }, body: JSON.stringify({ code: code.value, name: name.value }) }), b = await r.json().catch(() => ({}));
    if (!r.ok) { err.textContent = r.status === 404 ? 'This page is for other devices. This computer needs no pairing.' : b.error ?? 'Something went wrong'; return; }
    await done();
  } catch { err.textContent = 'Your computer cannot be reached.'; } finally { go.disabled = false; }
}
async function done() {
  const state = await worker(), apple = /iPhone|iPad/.test(ua) || touchMac;
  app.replaceChildren(h('h1', {}, 'This device is paired'),
    state === 'on' ? h('p', {}, apple ? 'For an app of its own, press Share → Add to Home Screen. If it asks for a code there, make a second one.' : 'For an app of its own, choose “Install app” or “Add to Home screen” in the menu of the browser.')
      : h('p', {}, 'The connection is encrypted, but this device does not trust the certificate yet. Without that, notes cannot be written out of reach of the computer. ', h('a', { href: `http://${location.host}/` }, 'Set it up')),
    h('a', { href: '/', cls: 'button primary' }, 'Open InkMap'), h('a', { href: '/capture.html' }, 'Write a quick note'));
}
if (here) void pair(); else code.focus();
