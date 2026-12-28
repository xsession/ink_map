import { api, ApiError } from './api.ts';
import { h, iconBtn, toast } from './dom.ts';
import { readMht, toMarkdown } from './richtext.ts';
import { modal } from './settings.ts';

/** Store pictures that came inside pasted or imported text; those on the web keep their address. */
export function keepPicture(parts?: Map<string, Blob>, upload = api.upload): (src: string) => Promise<string | null> {
  return async src => {
    let b = parts?.get(src) ?? parts?.get(src.replace(/^cid:/i, ''));
    const m = /^data:(image\/[\w.+-]+);base64,(.+)$/s.exec(src);
    if (m) b = new Blob([Uint8Array.from(atob(m[2].replace(/\s/g, '')), c => c.charCodeAt(0))], { type: m[1] });
    if (b) return upload(b).catch(() => null);
    return /^https?:/i.test(src) ? src : null;
  };
}
/** Turn a file from OneNote, Word or another program into Markdown. Null if it is a kind that cannot be read as text. */
export async function fileToMarkdown(f: File): Promise<string | null> {
  const ext = /\.([a-z0-9]+)$/i.exec(f.name)?.[1].toLowerCase() ?? '';
  if (ext === 'md' || ext === 'txt' || ext === 'markdown') return f.text();
  if (ext === 'html' || ext === 'htm') return toMarkdown(await f.text(), keepPicture());
  if (ext === 'mht' || ext === 'mhtml') { const { html, parts } = readMht(new Uint8Array(await f.arrayBuffer())); return html ? toMarkdown(html, keepPicture(parts)) : null; }
  if (/^(docx?|odt|rtf)$/.test(ext)) return toMarkdown(await api.officeHtml(f), keepPicture());
  return null;
}

/** Let the user cut a picture. The original stays in the vault. */
export async function cropPicture(src: string): Promise<{ src: string; w: number; h: number } | null> {
  const im = h('img', { src: '/vault/' + src, alt: '', draggable: 'false' }); await im.decode();
  let out: { src: string; w: number; h: number } | null = null, box = { x: 0, y: 0, w: 1, h: 1 };
  await modal('Crop', close => {
    const frame = h('div', { cls: 'crop-box' }), area = h('div', { cls: 'crop' }, im, frame);
    const draw = () => { frame.style.cssText = `left:${box.x * 100}%;top:${box.y * 100}%;width:${box.w * 100}%;height:${box.h * 100}%`; };
    area.onpointerdown = e => {
      e.preventDefault(); area.setPointerCapture(e.pointerId);
      const at = (e: PointerEvent) => { const r = im.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; }, [x, y] = at(e), was = box;
      area.onpointermove = e => { const [a, b] = at(e); box = { x: Math.min(x, a), y: Math.min(y, b), w: Math.abs(a - x), h: Math.abs(b - y) }; draw(); };
      area.onpointerup = () => { area.onpointermove = null; if (box.w < 0.02 || box.h < 0.02) { box = was; draw(); } };
    };
    draw();
    return [h('p', { cls: 'muted' }, 'Drag over the part to keep.'), area, h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Cancel'), h('button', { type: 'button', cls: 'primary', onclick: async () => {
      const W = im.naturalWidth, H = im.naturalHeight, c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * box.w)); c.height = Math.max(1, Math.round(H * box.h));
      c.getContext('2d')!.drawImage(im, W * box.x, H * box.y, c.width, c.height, 0, 0, c.width, c.height);
      try { out = { src: await api.upload(await new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error())), 'image/png'))), w: box.w, h: box.h }; close(); } catch (e) { toast(e instanceof ApiError ? e.message : 'The picture could not be cropped.'); }
    } }, 'Crop'))];
  }, true);
  return out;
}

/** Reads text aloud with the voices of this computer. Voices that send text to a server are not used. */
export const speech = {
  bar: h('div', { cls: 'rec-pill', hidden: true }),
  stop() { if ('speechSynthesis' in window) speechSynthesis.cancel(); this.bar.hidden = true; },
  async start(text: string) {
    if (!('speechSynthesis' in window)) { toast('This browser cannot read aloud.'); return; }
    this.stop();
    // The list of voices can take a moment to arrive.
    if (!speechSynthesis.getVoices().length) await new Promise(r => { speechSynthesis.addEventListener('voiceschanged', r, { once: true }); setTimeout(r, 1500); });
    const all = speechSynthesis.getVoices().filter(v => v.localService), kept = localStorage.getItem('inkmap.voice'), lang = navigator.language.slice(0, 2);
    let voice = all.find(v => v.voiceURI === kept) ?? all.find(v => v.default && v.lang.startsWith(lang)) ?? all.find(v => v.lang.startsWith(lang)) ?? all[0];
    if (!voice) { toast('No voice is installed on this computer. On Linux, install speech-dispatcher and espeak-ng.'); return; }
    // Short pieces, since some browsers stop in the middle of long ones.
    const parts = text.split(/(?<=[.!?…:;])\s+|\n+/).map(s => s.trim()).filter(Boolean); let at = 0, turn = 0;
    const next = () => {
      const mine = turn;
      if (at >= parts.length) { this.stop(); return; }
      const u = new SpeechSynthesisUtterance(parts[at]); u.voice = voice; u.lang = voice.lang;
      u.onend = () => { if (mine === turn && !this.bar.hidden) { at++; next(); } }; u.onerror = () => { if (mine === turn) this.bar.hidden = true; };
      speechSynthesis.speak(u);
    };
    const pick = h('select', { 'aria-label': 'Voice', onchange: () => { voice = all.find(v => v.voiceURI === pick.value)!; localStorage.setItem('inkmap.voice', pick.value); turn++; speechSynthesis.cancel(); next(); } }, ...all.sort((a, b) => Number(b.lang.startsWith(lang)) - Number(a.lang.startsWith(lang)) || a.lang.localeCompare(b.lang)).slice(0, 150).map(v => h('option', { value: v.voiceURI }, `${v.lang} ${v.name}`)));
    pick.value = voice.voiceURI;
    this.bar.replaceChildren(iconBtn('pause', 'Pause or go on', () => { if (speechSynthesis.paused) speechSynthesis.resume(); else speechSynthesis.pause(); }), pick, iconBtn('stop', 'Stop reading', () => this.stop()));
    this.bar.hidden = false; next();
  },
};

interface Clip { title: string; url: string; html: string }
/** The window a bookmark opened: wait for the page's text and ask before keeping it. */
export function awaitClip(save: (name: string, md: string) => Promise<void>) {
  if (location.pathname !== '/clip') return;
  history.replaceState(null, '', '/');
  const from = window.opener as Window | null, gone = window.setTimeout(() => toast('Nothing arrived. This website does not allow clipping. Copy the text there and paste it into a note instead.'), 6000);
  addEventListener('message', async e => {
    const c = (e.data as { inkmapClip?: Clip } | null)?.inkmapClip;
    if (!from || e.source !== from || !c || typeof c.html !== 'string' || typeof c.title !== 'string' || typeof c.url !== 'string' || c.html.length > 8e6) return;
    clearTimeout(gone);
    let url = ''; try { const u = new URL(c.url); if (u.origin === e.origin) url = u.href; } catch { /* leave it out */ }
    const md = await toMarkdown(c.html, async s => (/^https:/.test(s) ? s : null), url), site = new URL(e.origin).hostname;
    const name = c.title.replace(/[\\:*?"<>|#^[\]/\x00-\x1f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90).replace(/[. ]+$/, '') || site;
    await modal(`Save from ${site}?`, close => {
      const title = h('input', { type: 'text', value: name, 'aria-label': 'Note name' });
      return [title, h('pre', { cls: 'clip-view' }, md.slice(0, 1500) + (md.length > 1500 ? '…' : '')), h('div', { cls: 'row' }, h('button', { type: 'button', onclick: () => window.close() }, 'Cancel'), h('button', { type: 'button', cls: 'primary', onclick: async () => {
        try { await save(title.value.trim() || name, `${url ? `[${site}](${url.replace(/\(/g, '%28').replace(/\)/g, '%29')})\n\n` : ''}${md}\n`); close(); toast('Saved as a note.'); } catch (x) { toast(x instanceof ApiError ? x.message : 'It could not be saved.'); }
      } }, 'Save as a note'))];
    }, true);
  });
  from?.postMessage('inkmap-ready', '*');
}
