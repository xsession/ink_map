import './small.css';
import { ApiError } from './api.ts';
import { h } from './dom.ts';
import { outline, pathData } from './ink.ts';
import { flushOutbox, keep, takeShared, waiting, worker } from './outbox.ts';
import { uid, type Stroke } from './types.ts';

/* Quick notes. This page also opens when the computer cannot be reached; then notes wait on this device. */
const theme = localStorage.getItem('inkmap.theme'), dark = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
document.documentElement.dataset.theme = dark ? 'dark' : 'light';
const DRAFT = 'inkmap.draft';
let files: File[] = [], strokes: Stroke[] = [], drawing: Stroke | null = null;

const status = h('p', { role: 'status', cls: 'muted' }), pics = h('div', { cls: 'pics', hidden: true }), pending = h('span', {}), again = h('button', { type: 'button', onclick: () => void flush(true) }, 'Send now'), queue = h('div', { cls: 'waiting', hidden: true }, pending, again);
const text = h('textarea', { 'aria-label': 'Note', placeholder: 'Write it down…', oninput: () => { localStorage.setItem(DRAFT, text.value); fit(); } });
const canvas = h('canvas', { 'aria-label': 'Drawing' }), pad = h('div', { cls: 'pad', hidden: true }, canvas, h('button', { type: 'button', onclick: () => { strokes.pop(); paint(); fit(); } }, 'Undo'));
const pen = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { pad.hidden = !pad.hidden; pen.setAttribute('aria-pressed', String(!pad.hidden)); paint(); } }, 'Draw');
const pick = h('input', { type: 'file', multiple: true, accept: 'image/*,application/pdf', 'aria-label': 'Add photos or PDF files', onchange: () => { files.push(...(pick.files ?? [])); pick.value = ''; drawPics(); } });
const save = h('button', { type: 'button', cls: 'primary', onclick: () => void add() }, 'Save');
const open = h('a', { href: '/' }, 'Open InkMap');
document.getElementById('app')!.append(h('header', {}, h('h1', {}, 'Quick note'), open), text, pad, pics, h('div', { cls: 'tools' }, h('label', { cls: 'button' }, 'Photo', pick), pen, save), status, queue);

const empty = () => !text.value.trim() && !files.length && !strokes.length;
const fit = () => { save.disabled = empty(); };
function drawPics() {
  pics.hidden = !files.length; fit();
  pics.replaceChildren(...files.map((f, i) => {
    const url = f.type.startsWith('image/') ? URL.createObjectURL(f) : '';
    return h('span', {}, url ? h('img', { src: url, alt: f.name, onload: () => URL.revokeObjectURL(url) }) : h('i', {}, f.name), h('button', { type: 'button', 'aria-label': `Remove ${f.name}`, onclick: () => { files.splice(i, 1); drawPics(); } }, '×'));
  }));
}
function paint() {
  const r = canvas.getBoundingClientRect(), d = devicePixelRatio, c = canvas.getContext('2d')!;
  if (!r.width) return;
  if (canvas.width !== Math.round(r.width * d) || canvas.height !== Math.round(r.height * d)) { canvas.width = Math.round(r.width * d); canvas.height = Math.round(r.height * d); }
  c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, r.width, r.height); c.fillStyle = dark ? '#e6eaf2' : '#17203a';
  for (const s of drawing ? [...strokes, drawing] : strokes) c.fill(new Path2D(pathData(outline(s, s !== drawing))));
}
const point = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(), n = (v: number) => Math.round(v * 10) / 10; return [n(e.clientX - r.left), n(e.clientY - r.top), e.pointerType === 'pen' ? Math.round(e.pressure * 100) / 100 : 0.5]; };
canvas.onpointerdown = e => { if (drawing || !e.isPrimary || e.button) return; canvas.setPointerCapture(e.pointerId); drawing = { id: uid(), t: 'stroke', tool: 'pen', c: 'ink', w: 2.5, p: point(e), at: Date.now(), ...(e.pointerType !== 'pen' && { sim: true }) }; paint(); };
canvas.onpointermove = e => { if (!drawing || !e.isPrimary) return; for (const x of e.getCoalescedEvents?.() ?? [e]) drawing.p.push(...point(x)); paint(); };
canvas.onpointerup = () => { if (drawing) strokes.push(drawing); drawing = null; paint(); fit(); };
canvas.onpointercancel = () => { drawing = null; paint(); };
new ResizeObserver(paint).observe(canvas);

async function add() {
  if (empty()) return;
  save.disabled = true;
  // First onto this device, so that nothing is lost whatever happens next.
  try { await keep({ id: uid(), at: Date.now(), text: text.value, items: strokes, files }); }
  catch (e) { console.error(e); status.className = 'error'; status.textContent = 'This note could not be kept on the device. It is still here; copy it before you close this page.'; fit(); return; }
  text.value = ''; localStorage.removeItem(DRAFT); files = []; strokes = []; drawPics(); paint(); text.focus();
  await flush(true);
}
async function flush(loud = false) {
  if (!(await waiting()).length) { queue.hidden = true; return; }
  if (loud) { status.className = 'muted'; status.textContent = 'Sending…'; }
  again.disabled = true;
  const { sent, left, why } = await flushOutbox().catch(e => ({ sent: 0, left: 1, why: e as Error })); again.disabled = false;
  queue.hidden = !left; pending.textContent = `${left} ${left === 1 ? 'note waits' : 'notes wait'} on this device.`;
  status.className = 'muted';
  const code = why instanceof ApiError ? why.status : -1;
  if (!left) status.textContent = sent ? `Saved in the notebook Inbox.` : '';
  else if (code === 401) status.replaceChildren('This device is not paired with InkMap. ', h('a', { href: '/pair.html' }, 'Pair it'), ' and the notes are sent.');
  else if (code === 423) status.replaceChildren('InkMap is locked. ', h('a', { href: '/' }, 'Unlock it'), ' and the notes are sent.');
  else if (code === 0) status.textContent = 'Your computer cannot be reached. The notes are sent when you open InkMap within reach.';
  else { status.className = 'error'; status.textContent = `Not sent: ${why?.message ?? 'something went wrong'}`; }
}
addEventListener('online', () => void flush());
document.addEventListener('visibilitychange', () => { if (!document.hidden) void flush(); });

text.value = localStorage.getItem(DRAFT) ?? ''; fit(); text.focus();
void (async () => {
  void worker();
  for (const s of await takeShared()) { text.value = [text.value.trimEnd(), s.text].filter(Boolean).join('\n'); files.push(...s.files); }
  localStorage.setItem(DRAFT, text.value); drawPics();
  if (new URLSearchParams(location.search).has('away')) status.textContent = 'Your computer cannot be reached. You can still write a note; it is sent later.';
  history.replaceState(null, '', location.pathname);
  await flush();
})().catch(e => { console.error(e); status.className = 'error'; status.textContent = 'This browser keeps nothing on the device, so notes can only be saved within reach of the computer.'; });
