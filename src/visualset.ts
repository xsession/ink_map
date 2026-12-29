/** How the visual editor behaves and how it writes Markdown: the settings of the "Visual editor" group. */
export interface VisualSet {
  /** Turn "# ", "- ", "**bold**" and the like into what they mean while typing. */
  autoformat: boolean;
  /** Tidy what is pasted from Word and other office programs. */
  office: boolean;
  /** The sign written around italics. */
  em: '*' | '_';
  /** The sign before a point of a list; empty for the editor's own. */
  bullet: '' | '-' | '*' | '+';
  /** Colour links, tags, highlights and the kinds of callouts while writing. */
  marks: boolean;
  /** Rows and columns of a new table. */
  rows: number; cols: number;
}
export const VISUAL_DEFAULT: VisualSet = { autoformat: true, office: true, em: '*', bullet: '', marks: true, rows: 3, cols: 3 };
const int = (v: unknown, least: number, most: number, or: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v !== null && v !== '' ? Math.min(most, Math.max(least, n)) : or; };
export function cleanVisual(from: unknown): VisualSet {
  const o = (from && typeof from === 'object' ? from : {}) as Record<string, unknown>, d = VISUAL_DEFAULT;
  return { autoformat: o.autoformat !== false, office: o.office !== false, em: o.em === '_' ? '_' : '*', bullet: o.bullet === '-' || o.bullet === '*' || o.bullet === '+' ? o.bullet : '', marks: o.marks !== false, rows: int(o.rows, 1, 20, d.rows), cols: int(o.cols, 1, 12, d.cols) };
}
const KEY = 'inkmap.visual.set';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const own = (): Store | null => (typeof localStorage === 'undefined' ? null : localStorage);
export function readVisual(store: Pick<Storage, 'getItem'> | null = own()): VisualSet { try { return cleanVisual(JSON.parse(store?.getItem(KEY) ?? 'null')); } catch { return cleanVisual(null); } }
export function writeVisual(set: VisualSet, store: Store | null = own()) { const clean = cleanVisual(set); if (JSON.stringify(clean) === JSON.stringify(VISUAL_DEFAULT)) store?.removeItem(KEY); else store?.setItem(KEY, JSON.stringify(clean)); }
