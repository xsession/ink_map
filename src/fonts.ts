/** Fonts of the interface and of the notes, and the size and width of a page's text. The choice belongs to this browser, since another device may have other fonts. */
export type Part = 'ui' | 'read';
const SANS = 'system-ui, sans-serif', SERIF = 'Georgia, serif', MONO = "ui-monospace, 'JetBrains Mono', 'SFMono-Regular', Menlo, Consolas, monospace";
/** Offered by name. An empty value is the font of the chosen style. */
export const FONTS: { id: string; name: string; css: string }[] = [
  { id: 'inter', name: 'Inter', css: `'Inter Variable', Inter, ${SANS}` }, { id: 'instrument', name: 'Instrument Sans', css: `'Instrument Sans Variable', ${SANS}` }, { id: 'literata', name: 'Literata, with serifs', css: `'Literata Variable', ${SERIF}` },
  { id: 'system', name: 'Font of this device', css: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' }, { id: 'serif', name: 'Georgia or similar', css: 'Georgia, "Times New Roman", serif' }, { id: 'mono', name: 'Fixed width', css: MONO },
];
const KEY = { ui: 'inkmap.font.ui', read: 'inkmap.font.read' };
/** A font name as people type it, without anything that could end the quotes around it. */
export const cleanName = (s: string): string => s.replace(/["'\\;{}<>\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
/** The value for CSS, or empty to leave it to the style. Own fonts are stored as "=Name". */
export function fontCss(id: string, part: Part): string {
  const own = id.startsWith('=') && cleanName(id.slice(1));
  return own ? `"${own}", ${part === 'ui' ? SANS : SERIF}` : FONTS.find(f => f.id === id)?.css ?? '';
}
export const fontOf = (part: Part): string => localStorage.getItem(KEY[part]) ?? '';
export function setFont(part: Part, id: string) { if (id) localStorage.setItem(KEY[part], id); else localStorage.removeItem(KEY[part]); applyFonts(); }
/** Text sizes in percent of the style's own, and line widths; an empty value is the one of the style. */
export const SIZES = [70, 80, 90, 100, 110, 120, 135, 150, 175, 200];
export const WIDTHS: Record<string, { name: string; css: string }> = { narrow: { name: 'Narrow, about 65 letters', css: '34em' }, wide: { name: 'Wide', css: '76em' }, full: { name: 'As wide as the window', css: 'none' } };
export const sizeOf = (): number => { const n = Number(localStorage.getItem('inkmap.size')); return SIZES.includes(n) ? n : 100; };
export const widthOf = (): string => { const v = localStorage.getItem('inkmap.width') ?? ''; return Object.hasOwn(WIDTHS, v) ? v : ''; };
export function setSize(n: number) { if (n === 100) localStorage.removeItem('inkmap.size'); else localStorage.setItem('inkmap.size', String(n)); applyFonts(); }
export function setWidth(v: string) { if (v) localStorage.setItem('inkmap.width', v); else localStorage.removeItem('inkmap.width'); applyFonts(); }
export function applyFonts() {
  const to = document.documentElement.style, put = (name: string, css: string) => { if (css) to.setProperty(name, css); else to.removeProperty(name); };
  const read = fontCss(fontOf('read'), 'read');
  put('--ui', fontCss(fontOf('ui'), 'ui')); put('--read', read);
  // The dense style writes notes in the font of the interface, unless one was chosen for them.
  put('--note', read);
  put('--size', sizeOf() === 100 ? '' : String(sizeOf() / 100)); put('--measure', widthOf() && WIDTHS[widthOf()].css);
}
/** The font in use now, for drawing on a canvas. */
export const usedFont = (part: Part): string => getComputedStyle(document.documentElement).getPropertyValue(part === 'ui' ? '--ui' : '--read').trim() || 'sans-serif';
/** Whether this device has a font: text is then drawn differently from every plain one. */
export function hasFont(name: string): boolean {
  const g = document.createElement('canvas').getContext('2d')!, text = 'mmmwwwiiillQ@0gáű', wide = (f: string) => { g.font = `72px ${f}`; return g.measureText(text).width; };
  return ['monospace', 'serif', 'sans-serif'].some(b => wide(`"${cleanName(name)}", ${b}`) !== wide(b));
}
