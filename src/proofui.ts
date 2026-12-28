import { api } from './api.ts';
import { h } from './dom.ts';
import { corrections, partsOf, take, type Correction } from './proof.ts';
import { modal } from './settings.ts';
import { languagePicker, languages, windowSpelling } from './spell.ts';
import type { AiShown } from './types.ts';

interface Opts { md: string; /** Put `next` in place of `was`. False if the page is no longer `was`. */ put(was: string, next: string): boolean; choose(): void }
const near = (url: string) => { try { return /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(new URL(url).hostname); } catch { return false; } };
/** Who gets to see the text. */
const reader = (a: AiShown): string => (a.provider === 'claude' ? 'It is sent to Claude (Anthropic).' : a.provider === 'llamacpp' ? 'It stays on the computer InkMap runs on.' : (u => (near(u) ? 'It stays on the computer InkMap runs on.' : `It is sent to ${u}.`))(a.provider === 'ollama' ? a.ollamaUrl : a.netUrl));
const same = (a: Correction, b: Correction) => a.before === b.before && a.after === b.after;

/** Check the spelling and grammar of a page. Each correction is taken or ignored on its own. */
export async function proofDialog(o: Opts): Promise<void> {
  const ai = await api.ai(), known = (await windowSpelling()?.get().catch(() => null))?.known ?? [], stop = new AbortController();
  let md = o.md, list: Correction[] = [], done = 0;
  await modal('Check spelling and grammar', close => {
    if (ai.provider === 'off') return [h('p', {}, 'This needs a model, on your computer or online, and none is chosen yet. Words are marked while you write without one: Settings, Spell check.'), h('div', { cls: 'row' }, h('button', { type: 'button', onclick: close }, 'Close'), h('button', { type: 'button', cls: 'primary', onclick: () => { close(); o.choose(); } }, 'Choose a model…'))];
    const state = h('p', { cls: 'muted', role: 'status' }), err = h('p', { cls: 'error', role: 'alert' }), out = h('ul', { cls: 'proof' });
    const go = h('button', { type: 'button', cls: 'primary', autofocus: true, onclick: () => void check() }, 'Check this page'), halt = h('button', { type: 'button', cls: 'txt', hidden: true, onclick: () => { halted = true; run?.abort(); } }, 'Stop'), all = h('button', { type: 'button', cls: 'txt', hidden: true, onclick: () => fix(list) }, 'Fix all');
    let halted = false, run: AbortController | null = null; stop.signal.addEventListener('abort', () => { halted = true; run?.abort(); });
    const fix = (some: Correction[]) => {
      const r = take(md, some, list.filter(c => !some.includes(c)));
      if (!o.put(md, r.md)) { err.textContent = 'The page changed meanwhile, so nothing was corrected. Check it again.'; list = []; draw(); return; }
      md = r.md; list = r.rest; done += some.length; draw();
    };
    const row = (c: Correction) => {
      const line = md.lastIndexOf('\n', c.start - 1) + 1, a = Math.max(line, c.start - 50), nl = md.indexOf('\n', c.end), z = Math.min(nl < 0 ? md.length : nl, c.end + 50);
      return h('li', {}, h('span', {}, a > line && '…', md.slice(a, c.start), h('del', {}, c.before), ' ', c.after ? h('ins', {}, c.after) : h('i', {}, '(left out)'), md.slice(c.end, z), z < (nl < 0 ? md.length : nl) && '…'), h('small', { cls: 'muted' }, c.kind),
        h('button', { type: 'button', cls: 'txt', onclick: () => fix([c]) }, 'Fix'), h('button', { type: 'button', cls: 'txt', title: 'Leave this as it is, wherever it occurs', onclick: () => { skipped.push(c); list = list.filter(x => !same(x, c)); draw(); } }, 'Ignore'));
    };
    const skipped: Correction[] = [];
    let busy = false, told = '';
    const draw = () => {
      const at = [...out.children].indexOf(document.activeElement?.closest('li') as Element);
      out.replaceChildren(...list.map(row)); all.hidden = list.length < 2 || busy;
      if (at >= 0) (out.children[Math.min(at, out.children.length - 1)]?.querySelector('button') ?? go).focus();
      if (!busy) state.textContent = [told, list.length ? `${list.length} ${list.length === 1 ? 'correction' : 'corrections'} to look at.` : told && done ? 'Nothing left to look at.' : told ? 'No mistakes found.' : '', done ? `${done} fixed.` : ''].filter(Boolean).join(' ');
    };
    const check = async () => {
      const parts = partsOf(md), was = md; let odd = 0, n = 0;
      list = []; done = 0; told = ''; err.textContent = ''; halted = false; busy = true;
      if (!parts.length) { busy = false; draw(); state.textContent = 'There is no text to check on this page.'; return; }
      go.disabled = true; halt.hidden = false; draw();
      try {
        for (; n < parts.length && !halted; n++) {
          state.textContent = `Checking part ${n + 1} of ${parts.length}…`;
          run = new AbortController(); const r = await api.proof(parts[n].text, languages(), run.signal), found = corrections(parts[n].text, r.corrected);
          if (halted) break;
          // Corrections taken while the rest is still being checked have moved the text.
          const moved = md.length - was.length, at = parts[n].at + moved;
          if (!found || md.slice(at, at + parts[n].text.length) !== parts[n].text) { odd++; continue; }
          list.push(...found.map(c => ({ ...c, start: c.start + at, end: c.end + at })).filter(c => !skipped.some(s => same(s, c)))); draw();
        }
      } catch (e) { if (!halted) err.textContent = `${(e as Error).message.replace(/\.$/, '')}.${n ? ' What was checked before that is below.' : ''}`; }
      const whole = n === parts.length;
      busy = false; go.disabled = false; halt.hidden = true; go.textContent = 'Check again';
      told = odd ? `For ${odd} of ${parts.length} parts the model wrote another text instead of a corrected one, so they were not checked. A larger model may do better.` : !whole ? (n ? `Only ${n} of ${parts.length} parts were checked.` : '') : 'The page was checked.';
      draw(); if (!whole && !n) state.textContent = '';
    };
    return [h('p', { cls: 'muted' }, `The model chosen for the assistant reads the text of this page. ${reader(ai)} Code, links and properties are never changed.`), languagePicker(known, () => { const b = windowSpelling(); void b?.get().then(s => b.set({ on: s.on, languages: languages() })).catch(() => {}); }),
      h('div', { cls: 'row-left' }, go, halt, all), state, err, out];
  }, true);
  stop.abort();
}
