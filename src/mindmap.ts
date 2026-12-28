/** A topic of a mind map with what hangs on it. In the page a map is an indented list, so it stays readable without InkMap. */
export interface Topic { text: string; kids: Topic[]; left?: boolean; shut?: boolean; color?: string }
export const TOPIC_COLORS = ['blue', 'red', 'green', 'orange', 'violet', 'ink'];
/** A new one takes the first colour that no branch has yet. */
const TURN = ['blue', 'orange', 'green', 'violet', 'red'];

const SIGNS = new RegExp(`\\s*\\{((?:\\s*(?:left|shut|${TOPIC_COLORS.join('|')}))+)\\s*\\}\\s*$`);
const topic = (line: string): Topic => {
  const m = SIGNS.exec(line), t: Topic = { text: (m ? line.slice(0, m.index) : line).trim(), kids: [] };
  for (const w of m?.[1].trim().split(/\s+/) ?? []) if (w === 'left') t.left = true; else if (w === 'shut') t.shut = true; else t.color = w;
  return t;
};
/** Read an indented list, with or without list signs. */
export function parseTopics(src: string): Topic[] {
  const top: Topic[] = [], open: { at: number; t: Topic }[] = [];
  for (const raw of src.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const m = /^(\s*)(?:(?:[-*+]|\d+[.)])(?:\s+|$)|#{1,6}\s+)?(.*)$/.exec(raw)!, heads = /^\s*(#{1,6})\s/.exec(raw);
    // Headings of pasted text count as levels above any list.
    const at = heads ? heads[1].length - 10 : m[1].replace(/\t/g, '    ').length, t = topic(m[2]);
    while (open.length && open.at(-1)!.at >= at) open.pop();
    (open.at(-1)?.t.kids ?? top).push(t); open.push({ at, t });
  }
  return top;
}
/** The first topic is the centre; others on its level become branches of it. */
export function parseMap(src: string): Topic {
  const [root = { text: '', kids: [] }, ...more] = parseTopics(src);
  root.kids.push(...more); delete root.shut; delete root.left;
  return root;
}
const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/`{3,}/g, m => "'".repeat(m.length)).trim();
export function writeTopic(t: Topic, depth = 0): string {
  const signs = [t.left && depth === 1 && 'left', t.shut && t.kids.length && 'shut', t.color].filter(Boolean).join(' ');
  return [`${'  '.repeat(depth)}- ${clean(t.text)}${signs ? ` {${signs}}` : ''}`.trimEnd(), ...t.kids.map(k => writeTopic(k, depth + 1))].join('\n');
}
export const writeMap = (root: Topic) => writeTopic(root);

export function eachTopic(t: Topic, f: (t: Topic, up: Topic | null) => void, up: Topic | null = null) { f(t, up); for (const k of t.kids) eachTopic(k, f, t); }
export function parentOf(root: Topic, t: Topic): Topic | null { let out: Topic | null = null; eachTopic(root, (x, up) => { if (x === t) out = up; }); return out; }
export const holds = (t: Topic, x: Topic): boolean => t === x || t.kids.some(k => holds(k, x));
export const countBelow = (t: Topic): number => t.kids.reduce((n, k) => n + 1 + countBelow(k), 0);
export function freeColor(root: Topic): string { const used = root.kids.map((k, i) => colorOf(k, i)); return TURN.find(c => !used.includes(c)) ?? TURN[root.kids.length % TURN.length]; }
export const colorOf = (branch: Topic, i: number) => branch.color ?? TURN[i % TURN.length];
/** The side with fewer topics, for a new branch. */
export function lighterSide(root: Topic): boolean { const n = (left: boolean) => root.kids.filter(k => !!k.left === left).reduce((s, k) => s + 1 + (k.shut ? 0 : countBelow(k)), 0); return n(true) < n(false); }

/** The words shown for a topic: a link shows its name. */
export const shownText = (s: string) => s.replace(/\[\[([^\]|#]+)(?:#([^\]|]*))?(?:\|([^\]]*))?\]\]/g, (_, to: string, head?: string, as?: string) => as || (head ? `${to.slice(to.lastIndexOf('/') + 1)} › ${head}` : to.slice(to.lastIndexOf('/') + 1)));
export const linkIn = (s: string) => { const m = /\[\[([^\]|#]+)(?:#([^\]|]*))?(?:\|[^\]]*)?\]\]/.exec(s); return m ? { to: m[1].trim(), head: m[2] } : null; };

export interface Placed { t: Topic; up: Topic | null; x: number; y: number; w: number; h: number; left: boolean; depth: number; lines: string[]; color: string }
export interface MapStyle { size: (depth: number) => number; padX: number; padY: number; gapX: number; gapY: number; maxW: number }
/** Break a text into lines no wider than `max`. */
export function wrapText(s: string, max: number, width: (s: string) => number): string[] {
  const out: string[] = []; let line = '';
  for (let w of s.split(' ')) {
    if (line && width(`${line} ${w}`) > max) { out.push(line); line = ''; }
    // A word longer than a line, such as an address, is cut.
    while (!line && width(w) > max && [...w].length > 1) { let cut = [...w].length - 1; while (cut > 1 && width([...w].slice(0, cut).join('')) > max) cut--; out.push([...w].slice(0, cut).join('')); w = [...w].slice(cut).join(''); }
    line = line ? `${line} ${w}` : w;
  }
  return [...out, line];
}
/** Where each visible topic stands. The centre is at 0, 0 and positions are those of the middle of a box. */
export function layMap(root: Topic, st: MapStyle, width: (s: string, depth: number) => number): Map<Topic, Placed> {
  const out = new Map<Topic, Placed>(), tall = new Map<Topic, number>();
  const box = (t: Topic, up: Topic | null, depth: number, left: boolean, color: string) => {
    const lines = wrapText(shownText(t.text) || ' ', st.maxW, s => width(s, depth)), size = st.size(depth);
    const p: Placed = { t, up, x: 0, y: 0, depth, left, color, lines, w: Math.ceil(Math.max(size, ...lines.map(l => width(l, depth)))) + 2 * st.padX, h: Math.ceil(lines.length * size * 1.3) + 2 * st.padY };
    out.set(t, p);
    let sum = 0;
    if (!t.shut || !depth) t.kids.forEach((k, i) => { const own = box(k, t, depth + 1, depth ? left : !!k.left, depth ? k.color ?? color : colorOf(k, i)); if (depth) sum += own + (i ? st.gapY : 0); });
    const need = Math.max(p.h, sum); tall.set(t, need); return need;
  };
  const place = (t: Topic, kids: Topic[]) => {
    const p = out.get(t)!; let y = p.y - (kids.reduce((s, k) => s + tall.get(k)!, 0) + (kids.length - 1) * st.gapY) / 2;
    for (const k of kids) {
      const q = out.get(k)!, need = tall.get(k)!;
      q.y = y + need / 2; q.x = p.x + (q.left ? -1 : 1) * (p.w / 2 + st.gapX + q.w / 2); y += need + st.gapY;
      if (!k.shut) place(k, k.kids);
    }
  };
  box(root, null, 0, false, 'ink');
  place(root, root.kids.filter(k => !k.left)); place(root, root.kids.filter(k => k.left));
  return out;
}
export function bounds(boxes: Iterable<{ x: number; y: number; w: number; h: number }>, pad = 0) {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const p of boxes) { l = Math.min(l, p.x - p.w / 2); r = Math.max(r, p.x + p.w / 2); t = Math.min(t, p.y - p.h / 2); b = Math.max(b, p.y + p.h / 2); }
  return l > r ? { x: 0, y: 0, w: 1, h: 1 } : { x: l - pad, y: t - pad, w: r - l + 2 * pad, h: b - t + 2 * pad };
}
/** The nearest visible topic in a direction, as seen on the screen. */
export function neighbour(laid: Map<Topic, Placed>, from: Topic, key: string): Topic | null {
  const p = laid.get(from); if (!p) return null;
  const side = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0;
  if (side) {
    if (p.depth && (side < 0) !== p.left) return p.up;
    const kids = p.t.kids.filter(k => laid.has(k) && (p.depth > 0 || !!k.left === side < 0));
    return kids.sort((a, b) => Math.abs(laid.get(a)!.y - p.y) - Math.abs(laid.get(b)!.y - p.y))[0] ?? null;
  }
  const down = key === 'ArrowDown' ? 1 : -1;
  return [...laid.values()].filter(q => q.t !== from && q.depth === p.depth && q.left === p.left && (q.y - p.y) * down > 0).sort((a, b) => (a.y - b.y) * down)[0]?.t ?? null;
}
