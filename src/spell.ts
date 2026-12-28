import { h } from './dom.ts';
/** Spell check. The desktop window has dictionaries of its own (electron/spell.js); a browser uses the languages in its settings. */
export interface Spelling { on: boolean; languages: string[]; /** Languages words are marked in. Without a choice: those of the system, and English. */ active: string[]; /** The system finds the language itself. */ system: boolean; known: string[]; /** Dictionaries that could not be fetched, and those still on their way. */ failed: string[]; loading: string[] }
interface Bridge { get(): Promise<Spelling>; set(v: { on: boolean; languages: string[] }): Promise<Spelling> }
type Holder = { inkmapSpell?: Bridge };
/** Undefined in a browser. */
export const windowSpelling = (): Bridge | undefined => (window as Holder).inkmapSpell ?? (parent !== window ? (parent as Holder).inkmapSpell : undefined);
/** Whether the page asks for spell check at all. The desktop window decides that itself. */
export const spellOn = (): boolean => localStorage.getItem('inkmap.spell') !== '0' || !!windowSpelling();
export const applySpelling = () => { document.documentElement.dataset.spell = spellOn() ? 'on' : 'off'; document.documentElement.spellcheck = spellOn(); };
export function setSpelling(v: boolean) { if (v) localStorage.removeItem('inkmap.spell'); else localStorage.setItem('inkmap.spell', '0'); applySpelling(); }
/** The name of a language, such as "Hungarian" for "hu". */
export const languageName = (code: string): string => { try { return new Intl.DisplayNames([navigator.language, 'en'], { type: 'language' }).of(code) ?? code; } catch { return code; } };

// Offered where nothing says which dictionaries there are.
const COMMON = ['bg', 'cs', 'da', 'de', 'el', 'en-GB', 'en-US', 'es', 'et', 'fi', 'fr', 'he', 'hr', 'hu', 'id', 'it', 'ja', 'ko', 'lt', 'lv', 'nb', 'nl', 'pl', 'pt-BR', 'pt-PT', 'ro', 'ru', 'sk', 'sl', 'sr', 'sv', 'tr', 'uk', 'vi', 'zh'];
export const MOST_LANGUAGES = 12;
/** The languages the user writes in; empty means they are found out. */
export function languages(): string[] { try { const v = JSON.parse(localStorage.getItem('inkmap.langs') ?? '[]'); return Array.isArray(v) ? v.filter((l): l is string => typeof l === 'string').slice(0, MOST_LANGUAGES) : []; } catch { return []; } }
const keep = (l: string[]) => { if (l.length) localStorage.setItem('inkmap.langs', JSON.stringify(l)); else localStorage.removeItem('inkmap.langs'); };
/** At the start, the window checks in the languages chosen here, which may have come from a settings file. */
export async function matchSpelling() {
  const b = windowSpelling(), s = await b?.get(); if (!b || !s) return;
  if (localStorage.getItem('inkmap.langs') === null) { if (s.languages.length) keep(s.languages); } else if (languages().join() !== s.languages.join()) await b.set({ on: s.on, languages: languages() });
}
/** Any number of languages to tick, the chosen ones first. `changed` is called after each tick. */
export function languagePicker(known: string[], changed: () => void): HTMLElement {
  const title = h('summary', {}), say = () => { const l = languages(); title.textContent = `Languages I write in: ${l.length ? l.map(languageName).join(', ') : 'automatic'}`; };
  const all = [...new Set([...languages(), ...(known.length ? known : COMMON)])].map(l => [l, languageName(l)] as const).sort((a, b) => Number(languages().includes(b[0])) - Number(languages().includes(a[0])) || a[1].localeCompare(b[1]));
  const boxes = all.map(([l, name]) => h('label', {}, h('input', { type: 'checkbox', value: l, checked: languages().includes(l), onchange: (e: Event) => {
    keep((e.target as HTMLInputElement).checked ? [...languages(), l] : languages().filter(x => x !== l)); say(); full(); changed();
  } }), name));
  const full = () => { const stop = languages().length >= MOST_LANGUAGES; for (const b of boxes) { const i = b.querySelector('input')!; i.disabled = stop && !i.checked; } };
  say(); full();
  return h('details', { cls: 'langs' }, title, h('div', { role: 'group', 'aria-label': 'Languages I write in' }, ...boxes));
}
