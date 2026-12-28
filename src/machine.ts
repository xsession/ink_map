/**
 * State machines as CHSM knows them: states inside states, handlers written `event [guard] / action`, and one start for each level.
 * In the page a machine is an indented text with the positions behind an @, so it can be read and written without InkMap.
 */
export type Side = 'left' | 'right' | 'top' | 'bottom';
export type XY = [x: number, y: number];
export interface End { side: Side; at: number }
export interface State { id: string; name: string; up: string | null; lines: string[]; box: [x: number, y: number, w: number, h: number] }
/** An arrow. A start has no state it comes from: it belongs to the level `up` and begins at its dot. */
export interface Arrow { id: string; from: string | null; up: string | null; to: string; label: string; a?: End; b?: End; dot?: XY; via: XY[]; at?: XY }
export interface Machine { name: string; states: State[]; arrows: Arrow[]; notes: Record<string, string> }
export interface Problem { text: string; bad: boolean; id?: string }
/** Height of a line of text, in steps of the grid. */
export const LINE = 2;
/** Width of a letter, in steps of the grid. */
export const LETTER = 0.7;
export const MIN = { w: 14, h: 6 };

const WORD = /^[\p{L}_][\p{L}\p{N}_]*/u;
export interface Handler { event: string; guard: string; actions: string[] }
/** Take `event [guard] / action(); action()` apart. Throws an Error that says what is wrong. */
export function readHandler(label: string): Handler {
  let s = label.trim(); const out: Handler = { event: '', guard: '', actions: [] };
  const m = WORD.exec(s); if (m) { out.event = m[0]; s = s.slice(m[0].length).trim(); }
  if (s.startsWith('[')) { const end = closing(s, '[', ']'); if (end < 0) throw new Error('the bracket [ is not closed'); out.guard = s.slice(1, end).trim(); s = s.slice(end + 1).trim(); if (!out.guard) throw new Error('there is no condition between [ and ]'); call(out.guard, 'condition'); }
  if (s && !s.startsWith('/')) throw new Error(`a / is needed before “${s}”`);
  s = s.slice(1).trim();
  if (s.startsWith('{')) { if (!s.endsWith('}')) throw new Error('the brace { is not closed'); s = s.slice(1, -1).trim(); }
  while (s) {
    const f = WORD.exec(s); if (!f) throw new Error(`“${s}” is not the name of an action`);
    let end = f[0].length; while (s[end] === ' ') end++;
    if (s[end] === '(') { const e = closing(s.slice(end), '(', ')'); if (e < 0) throw new Error(`the parenthesis after ${f[0]} is not closed`); end += e + 1; } else end = f[0].length;
    out.actions.push(s.slice(0, end).replace(/\s+\(/, '(')); s = s.slice(end).trim();
    if (s && !/^[;,]/.test(s) && !WORD.test(s)) throw new Error(`“${s}” is not expected here`);
    s = s.replace(/^[;,\s]+/, '');
  }
  return out;
}
function closing(s: string, open: string, shut: string) { let n = 0; for (let i = 0; i < s.length; i++) { if (s[i] === open) n++; else if (s[i] === shut && !--n) return i; } return -1; }
/** The name and the text in the parentheses of `name(args)`. */
export function call(s: string, what = 'action'): { name: string; args: string } {
  const m = /^([\p{L}_][\p{L}\p{N}_]*)\s*(?:\(([\s\S]*)\))?$/u.exec(s.trim());
  if (!m) throw new Error(`the ${what} must be a function, such as is_ready()`);
  return { name: m[1], args: (m[2] ?? '').trim() };
}
const handlerOr = (s: string) => { try { return readHandler(s); } catch { return null; } };
export const writeHandler = (h: Handler) => [h.event, h.guard && `[${h.guard}]`].filter(Boolean).join(' ') + (h.actions.length ? ` / ${h.actions.join('; ')}` : '');

/* ---- Looking things up ---- */
export const stateOf = (m: Machine, id: string | null) => (id ? m.states.find(s => s.id === id) : undefined);
export const kidsOf = (m: Machine, id: string | null) => m.states.filter(s => s.up === id);
export const startOf = (m: Machine, up: string | null) => m.arrows.find(a => !a.from && a.up === up);
export function inside(m: Machine, id: string | null, box: string | null): boolean { if (box === null) return id !== null; for (let s = stateOf(m, id)?.up ?? null; s; s = stateOf(m, s)?.up ?? null) if (s === box) return true; return false; }
export function below(m: Machine, id: string): State[] { return m.states.filter(s => inside(m, s.id, id)); }
export function freshId(m: Machine, kind: 's' | 'a') { let n = 0; const has = new Set([...m.states, ...m.arrows].map(x => x.id)); while (has.has(kind + n)) n++; return kind + n; }
export function freeName(m: Machine, want: string) { const has = new Set(m.states.map(s => s.name)); if (!has.has(want)) return want; const base = want.replace(/_?\d+$/, ''); let n = 2; while (has.has(`${base}_${n}`)) n++; return `${base}_${n}`; }

/* ---- Text ---- */
const NAME = /^[^\s@[\](){}/>#][^@[\](){}/>#]*$/u;
/** Why a state cannot have this name, or null. */
export const badName = (s: string) => (!s.trim() ? 'A state needs a name.' : !NAME.test(s.trim()) || /->/.test(s) ? 'A name cannot have @ # / > or brackets in it.' : null);
const num = (n: number) => String(Math.round(n * 10) / 10), nums = (s: string) => s.trim().split(/[\s,]+/).filter(Boolean).map(Number);
export class MachineError extends Error { line: number; constructor(text: string, line: number) { super(text); this.line = line; } }
export function parseMachine(src: string): Machine {
  const m: Machine = { name: '', states: [], arrows: [], notes: {} }, open: { at: number; id: string }[] = [], wants: { a: Arrow; to: string; line: number }[] = [], placed = new Set<string>();
  src.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim(), at = /^\s*/.exec(raw)![0].replace(/\t/g, '    ').length;
    if (!line || line.startsWith('#')) return;
    const fail = (t: string): never => { throw new MachineError(`Line ${i + 1}: ${t}`, i); };
    const head = /^machine\b\s*(.*)$/.exec(line); if (head && !open.length && !m.states.length) { m.name = head[1].trim(); return; }
    const note = /^note\s+([^:]+):\s*(.*)$/.exec(line); if (note) { m.notes[note[1].trim()] = note[2].replace(/\\n/g, '\n'); return; }
    while (open.length && open.at(-1)!.at >= at) open.pop();
    const up = open.at(-1)?.id ?? null, st = /^state\s+(.+?)\s*(?:@\s*([-\d.,\s]*))?$/.exec(line);
    if (st) {
      const name = st[1].trim(), why = badName(name), g = nums(st[2] ?? ''); if (why) fail(why);
      if (m.states.some(s => s.name === name)) fail(`There are two states called “${name}”.`);
      const s: State = { id: `s${m.states.length}`, name, up, lines: [], box: [g[0] || 0, g[1] || 0, Math.max(MIN.w, g[2] || 0), Math.max(MIN.h, g[3] || 0)] };
      if (g.length >= 2 && g.every(Number.isFinite)) placed.add(s.id);
      m.states.push(s); open.push({ at, id: s.id }); return;
    }
    const ar = /^(.*)->\s*([^@[\](){}/>]+?)\s*(?:@\s*(.*))?$/.exec(line);
    if (ar) {
      const left = ar[1].trim(), start = /^\[\*\]\s*(.*)$/.exec(left); if (!start && !up) fail('This arrow is not inside a state. Write it below the state it starts from.');
      const a: Arrow = { id: `a${m.arrows.length}`, from: start ? null : up, up, to: '', label: (start ? start[1] : left).trim(), via: [] };
      geometry(a, ar[3] ?? ''); m.arrows.push(a); wants.push({ a, to: ar[2].trim(), line: i }); return;
    }
    if (!up) fail(`“${line}” belongs to no state. Start a state with: state Name`);
    stateOf(m, up)!.lines.push(line);
  });
  for (const { a, to, line } of wants) { const s = m.states.find(s => s.name === to); if (!s) throw new MachineError(`Line ${line + 1}: there is no state called “${to}”.`, line); a.to = s.id; }
  if (m.states.some(s => !placed.has(s.id))) arrange(m); else for (const s of m.states) grow(m, s);
  return m;
}
/** `right 3 left 14 via 46 27 46 38 at 46 26`, or a dot as two numbers in front. */
function geometry(a: Arrow, s: string) {
  const ends: End[] = []; let mode = '', list: number[] = [], side: Side | null = null;
  const done = () => { if (mode === 'via') for (let i = 0; i + 1 < list.length; i += 2) a.via.push([list[i], list[i + 1]]); else if (mode === 'at') { if (list.length > 1) a.at = [list[0], list[1]]; } else if (list.length > 1 && !a.from) a.dot = [list[0], list[1]]; list = []; };
  for (const w of s.split(/[\s,]+/).filter(Boolean)) {
    if (/^(left|right|top|bottom)$/.test(w)) { done(); mode = ''; side = w as Side; } else if (w === 'via' || w === 'at') { done(); mode = w; side = null; }
    else if (Number.isFinite(Number(w))) { if (side) { ends.push({ side, at: Number(w) }); side = null; } else list.push(Number(w)); }
  }
  done(); if (a.from) [a.a, a.b] = ends; else a.b = ends[0];
  if (a.from && (!a.a || !a.b)) { delete a.a; delete a.b; a.via = []; }
}
export function writeMachine(m: Machine): string {
  const out = [`machine ${m.name}`.trimEnd()], one = (s: string) => s.replace(/\s+/g, ' ').replace(/`{3,}/g, "'''").trim();
  const where = (a: Arrow) => [a.dot && a.dot.map(num).join(' '), a.a && `${a.a.side} ${num(a.a.at)}`, a.b && `${a.b.side} ${num(a.b.at)}`, a.via.length && `via ${a.via.flat().map(num).join(' ')}`, a.at && `at ${a.at.map(num).join(' ')}`].filter(Boolean).join(' ');
  const arrow = (a: Arrow, pad: string) => { const w = where(a); out.push(`${pad}${a.from ? '' : '[*] '}${one(a.label)}${a.label.trim() ? ' ' : ''}-> ${stateOf(m, a.to)?.name ?? ''}${w ? ` @ ${w}` : ''}`); };
  const level = (up: string | null, depth: number) => {
    const pad = '  '.repeat(depth);
    for (const a of m.arrows) if (!a.from && a.up === up) arrow(a, pad);
    for (const s of kidsOf(m, up)) {
      out.push(`${pad}state ${s.name} @ ${s.box.map(num).join(' ')}`);
      for (const l of s.lines) if (one(l)) out.push(`${pad}  ${one(l)}`);
      for (const a of m.arrows) if (a.from === s.id) arrow(a, pad + '  ');
      level(s.id, depth + 1);
    }
  };
  level(null, 0);
  for (const [k, v] of Object.entries(m.notes)) if (v.trim()) out.push(`note ${k}: ${v.trim().replace(/`{3,}/g, "'''").replace(/\r?\n/g, '\\n')}`);
  return out.join('\n');
}

/* ---- Places on the grid ---- */
const longest = (s: State) => Math.max(s.name.length, ...s.lines.map(l => l.length));
/** The smallest box for the text of a state. */
export const textSize = (s: State): XY => [Math.max(MIN.w, Math.ceil(longest(s) * LETTER) + 2), Math.max(MIN.h, LINE * (s.lines.length + 1) + 2)];
export const underText = (s: State) => LINE * (s.lines.length + 1) + 1;
/** Make a state, and those around it, large enough for what they hold. */
export function grow(m: Machine, s: State | undefined) {
  for (; s; s = stateOf(m, s.up)) {
    const [w, h] = textSize(s); s.box[2] = Math.max(s.box[2], w); s.box[3] = Math.max(s.box[3], h);
    for (const k of kidsOf(m, s.id)) { s.box[2] = Math.max(s.box[2], k.box[0] + k.box[2] + 2 - s.box[0]); s.box[3] = Math.max(s.box[3], k.box[1] + k.box[3] + 2 - s.box[1]); }
  }
}
/** Give every state a place, in reading order from the start. */
export function arrange(m: Machine) {
  for (const a of m.arrows) { a.via = []; delete a.a; delete a.b; delete a.dot; delete a.at; }
  const level = (up: string | null, x0: number, y0: number): XY => {
    const all = kidsOf(m, up), order: State[] = [], top = (id: string) => all.find(s => s.id === id || inside(m, id, s.id));
    const visit = (s?: State) => { if (!s || order.includes(s)) return; order.push(s); };
    visit(top(startOf(m, up)?.to ?? ''));
    for (let i = 0; i < all.length; i++) { if (!order[i]) visit(all.find(s => !order.includes(s))); const s = order[i]; for (const a of m.arrows) if (a.from && (a.from === s.id || inside(m, a.from, s.id))) visit(top(a.to)); }
    const wide = Math.max(1, Math.ceil(Math.sqrt(all.length * 1.4))); let x = x0, y = y0, row = 0, right = x0;
    order.forEach((s, i) => {
      if (i && i % wide === 0) { x = x0; y += row + 7; row = 0; }
      s.box = [x, y, ...textSize(s)] as State['box'];
      if (kidsOf(m, s.id).length) { const [r, b] = level(s.id, x + 5, y + underText(s) + 5); s.box[2] = Math.max(s.box[2], r + 4 - x); s.box[3] = Math.max(s.box[3], b + 3 - y); }
      const label = Math.max(0, ...m.arrows.filter(a => a.from === s.id && !inside(m, a.to, s.id)).map(a => a.label.length));
      right = Math.max(right, x + s.box[2]); row = Math.max(row, s.box[3]); x += s.box[2] + Math.min(30, Math.max(8, Math.ceil(label * LETTER) + 4));
    });
    return [right, y + row];
  };
  level(null, 5, 6);
}
/** Free place for a dot beside the state it leads to. */
const dotFor = (s: State): XY => [s.box[0] + 3, s.box[1] - 3];
const point = (s: State, e: End): XY => { const [x, y, w, h] = s.box; return e.side === 'left' ? [x, y + e.at] : e.side === 'right' ? [x + w, y + e.at] : e.side === 'top' ? [x + e.at, y] : [x + e.at, y + h]; };
const OUT: Record<Side, XY> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
export const clampEnd = (s: State, e: End): End => ({ side: e.side, at: Math.max(1, Math.min((e.side === 'left' || e.side === 'right' ? s.box[3] : s.box[2]) - 1, e.at)) });
/** The place on the edge of a state that is nearest to a point. */
export function nearestEnd(s: State, [px, py]: XY): End {
  const [x, y, w, h] = s.box, d: [number, Side][] = [[Math.abs(px - x), 'left'], [Math.abs(px - x - w), 'right'], [Math.abs(py - y), 'top'], [Math.abs(py - y - h), 'bottom']], side = d.sort((a, b) => a[0] - b[0])[0][1];
  return clampEnd(s, { side, at: Math.round(side === 'left' || side === 'right' ? py - y : px - x) });
}
/** Choose the sides an arrow joins, away from places already taken. */
export function join(m: Machine, a: Arrow) {
  const to = stateOf(m, a.to)!, from = stateOf(m, a.from);
  const free = (s: State, side: Side, near = 3): End => {
    const len = side === 'left' || side === 'right' ? s.box[3] : s.box[2], used = m.arrows.filter(o => o !== a).flatMap(o => [o.from === s.id && o.a?.side === side ? o.a.at : null, o.to === s.id && o.b?.side === side ? o.b.at : null]).filter(v => v !== null);
    for (let d = 0; d < len; d++) for (const at of [near + d, near - d]) if (at >= 1 && at <= len - 1 && used.every(u => Math.abs(u - at) >= 2)) return { side, at };
    return clampEnd(s, { side, at: near });
  };
  a.via = []; delete a.at;
  if (!from) { a.dot ??= dotFor(to); const [x, y] = a.dot, b = to.box; a.b = y < b[1] ? free(to, 'top', Math.max(1, Math.min(b[2] - 1, Math.round(x - b[0])))) : x < b[0] ? free(to, 'left', Math.max(1, Math.round(y - b[1]))) : x > b[0] + b[2] ? free(to, 'right', Math.max(1, Math.round(y - b[1]))) : free(to, 'bottom', Math.max(1, Math.round(x - b[0]))); return; }
  const [x, y, w, h] = from.box, [X, Y, W, H] = to.box, mid = (p: number, q: number) => Math.round((p + q) / 2);
  if (from === to) { a.a = free(from, 'right'); a.b = free(from, 'right', a.a.at + 3); }
  else if (inside(m, to.id, from.id)) { a.a = free(from, 'left', Math.max(1, Y - y + 3)); a.b = free(to, 'left'); }
  else if (inside(m, from.id, to.id)) { a.a = free(from, 'right'); a.b = free(to, 'right', Math.max(1, y - Y + a.a.at)); }
  else if (X >= x + w + 2 || x >= X + W + 2) {
    const [s, t]: Side[] = X > x ? ['right', 'left'] : ['left', 'right'], lo = Math.max(y, Y), hi = Math.min(y + h, Y + H);
    a.a = free(from, s, hi - lo > 2 ? Math.max(1, Math.min(lo + 3, hi - 1) - y) : 3); a.b = free(to, t, hi - lo > 2 ? Math.max(1, y + a.a.at - Y) : 3);
  } else { const [s, t]: Side[] = Y > y ? ['bottom', 'top'] : ['top', 'bottom'], c = mid(Math.max(x, X), Math.min(x + w, X + W)); a.a = free(from, s, Math.max(1, c - x)); a.b = free(to, t, Math.max(1, x + a.a.at - X)); }
}
const tidy = (p: XY[]) => p.filter((q, i) => { const a = p[i - 1], b = p[i + 1]; if (a && a[0] === q[0] && a[1] === q[1]) return false; return !(a && b && ((a[0] === q[0] && q[0] === b[0]) || (a[1] === q[1] && q[1] === b[1]))); });
/** The corners of an arrow, its ends included. */
export function route(m: Machine, a: Arrow): XY[] {
  const to = stateOf(m, a.to)!, from = stateOf(m, a.from);
  if (from ? !a.a || !a.b : !a.dot || !a.b) join(m, a);
  const q = point(to, clampEnd(to, a.b!)), p: XY = from ? point(from, clampEnd(from, a.a!)) : a.dot!, sq = a.b!.side;
  if (a.via.length) {
    // Keep the corners someone chose, and let the outer ones follow the ends.
    const v = a.via.map(c => [...c] as XY), flat = (s: Side) => s === 'left' || s === 'right', first = from ? flat(a.a!.side) : v.length > 1 ? v[0][0] !== v[1][0] ? false : true : !flat(sq);
    if (v.length === 1) v[0] = flat(sq) ? [p[0], q[1]] : [q[0], p[1]];
    else { if (first) v[0][1] = p[1]; else v[0][0] = p[0]; if (flat(sq)) v[v.length - 1][1] = q[1]; else v[v.length - 1][0] = q[0]; }
    if (square([p, ...v, q])) return tidy([p, ...v, q]);
  }
  let dp: XY = from ? OUT[a.a!.side] : Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]) ? [Math.sign(q[0] - p[0]) || 1, 0] : [0, Math.sign(q[1] - p[1]) || 1], dq = OUT[sq];
  if (from && inside(m, to.id, from.id)) dp = [-dp[0], -dp[1]];
  if (from && inside(m, from.id, to.id)) dq = [-dq[0], -dq[1]];
  return tidy(connect(p, dp, q, dq));
}
const square = (p: XY[]) => p.every((c, i) => !i || c[0] === p[i - 1][0] || c[1] === p[i - 1][1]);
/** Right-angled way from `p`, leaving along `dp`, to `q`, arriving against `dq`. */
function connect(p: XY, dp: XY, q: XY, dq: XY): XY[] {
  // Turn everything so that the way leaves to the right, then turn it back.
  const flip = dp[0] === 0, sign = flip ? dp[1] : dp[0], t = ([x, y]: XY): XY => (flip ? [y * sign, x] : [x * sign, y]), back = ([x, y]: XY): XY => (flip ? [y, x * sign] : [x * sign, y]);
  const [px, py] = t(p), [qx, qy] = t(q), [ex, ey] = t(dq), GAP = 3; let mid: XY[];
  if (ey === 0 && ex < 0) { const c = qx - px >= 2 ? Math.round((px + qx) / 2) : null, my = Math.round((py + qy) / 2); mid = c !== null ? [[c, py], [c, qy]] : [[px + GAP, py], [px + GAP, my], [qx - GAP, my], [qx - GAP, qy]]; }
  else if (ey === 0) { const c = Math.max(px, qx) + GAP + 1; mid = [[c, py], [c, qy]]; }
  else if (qx > px && (qy - py) * ey < 0) mid = [[qx, py]];
  else { const c = qy + ey * GAP; mid = [[px + GAP, py], [px + GAP, c], [qx, c]]; }
  return [p, ...mid.map(back), q];
}
/** Where the words of an arrow stand when nobody has moved them: above its longest level part, or beside an upright one. */
export function labelAt(p: XY[], chars: number): XY {
  let best = 0, at: XY = p[0];
  p.slice(1).forEach((c, i) => { const [x, y] = p[i], flat = c[1] === y, len = Math.abs(c[0] - x) + Math.abs(c[1] - y), score = flat ? len * 2 : len; if (score > best) { best = score; at = flat ? [Math.max(Math.min(x, c[0]) + 0.6, (x + c[0] - chars * LETTER) / 2), y - 0.6] : [x + 0.6, (y + c[1]) / 2 + 0.4]; } });
  return at;
}
/** Move states and all they hold. Arrows keep their corners where that is possible. */
export function shift(m: Machine, ids: string[], dx: number, dy: number) {
  const all = new Set(ids.flatMap(id => [id, ...below(m, id).map(s => s.id)])), add = (p: XY) => { p[0] += dx; p[1] += dy; };
  for (const s of m.states) if (all.has(s.id)) { s.box[0] += dx; s.box[1] += dy; }
  for (const a of m.arrows) {
    const own = a.from ? all.has(a.from) : a.up ? all.has(a.up) : all.has(a.to), to = all.has(a.to);
    if (own && to) { a.via.forEach(add); if (a.at) add(a.at); if (a.dot) add(a.dot); }
    else if (own || to) { delete a.at; if (a.via.length < 2) a.via = []; else a.via = bent(m, a); }
  }
}
/** The chosen corners after an end has moved. Without a sensible way they are given up. */
const bent = (m: Machine, a: Arrow): XY[] => { const p = route(m, a); return p.length > 3 ? p.slice(1, -1) : []; };
export function removeState(m: Machine, id: string) { const gone = new Set([id, ...below(m, id).map(s => s.id)]); m.states = m.states.filter(s => !gone.has(s.id)); m.arrows = m.arrows.filter(a => !gone.has(a.to) && !(a.from && gone.has(a.from)) && !(a.up && gone.has(a.up))); }

/* ---- Meaning ---- */
export interface Branch { guard: string; actions: string[]; to?: string; of: string; id?: string }
export interface Leaf { state: State; events: Map<string, Branch[]>; always: Branch[] }
export interface Flat { start: { actions: string[]; to: string }; leaves: Map<string, Leaf> }
const SYS = ['entry', 'exit', 'init'];
interface Own { entry: string[]; exit: string[]; init: string[]; events: Map<string, Branch[]>; always: Branch[] }
/**
 * What each innermost state does with each event, with everything it takes over from the states around it.
 * The order is that of CHSM: the arrow's actions, then exits from the inside out, entries from the outside in, then starts.
 */
export function flatten(m: Machine): Flat {
  const own = new Map<string | null, Own>(), get = (id: string | null) => { let o = own.get(id); if (!o) own.set(id, (o = { entry: [], exit: [], init: [], events: new Map(), always: [] })); return o; };
  const add = (o: Own, h: Handler, b: Omit<Branch, 'guard' | 'actions'>) => {
    if (SYS.includes(h.event)) { o[h.event as 'entry'].push(...h.actions); return; }
    const list = h.event ? o.events.get(h.event) ?? o.events.set(h.event, []).get(h.event)! : o.always, same = list.find(x => x.guard === h.guard);
    if (same && !(same.to && b.to)) { same.actions.push(...h.actions); if (b.to) { same.to = b.to; same.id = b.id; } } else list.push({ ...b, guard: h.guard, actions: [...h.actions] });
  };
  for (const s of m.states) { get(s.id); for (const l of s.lines) { const h = handlerOr(l); if (h) add(get(s.id), h, { of: s.id }); } }
  for (const a of m.arrows) { const h = handlerOr(a.label); if (!h) continue; if (a.from) add(get(a.from), h, { of: a.from, to: a.to, id: a.id }); else get(a.up).init.push(...h.actions); }
  const upOf = (id: string) => stateOf(m, id)!.up, chain = (from: string, top: string | null) => { const out: string[] = []; for (let s: string | null = from; s !== top && s !== null; s = upOf(s)) out.push(s); return out; };
  const enter = (from: string | null, to: string): { actions: string[]; to: string } => {
    const actions: string[] = [], seen = new Set<string>();
    for (;;) {
      if (from !== to) for (const s of chain(to, from).reverse()) actions.push(...get(s).entry);
      actions.push(...get(to).init); const next = startOf(m, to);
      if (!next || seen.has(to) || !inside(m, next.to, to)) return { actions, to };
      seen.add(to); from = to; to = next.to;
    }
  };
  const go = (leaf: string, b: Branch): Branch => {
    const base = { ...b, actions: [...b.actions] }; if (!b.to) return base;
    // An arrow to a state around the one it starts from does not leave that state; one to the same state does.
    let shared: string | null = b.of;
    if (inside(m, b.of, b.to)) shared = b.to; else while (shared !== null && !inside(m, b.to, shared)) shared = upOf(shared);
    const e = enter(shared, b.to);
    base.actions.push(...chain(leaf, shared).flatMap(s => get(s).exit), ...e.actions); base.to = e.to; return base;
  };
  const leaves = new Map<string, Leaf>();
  for (const s of m.states) {
    if (kidsOf(m, s.id).length) continue;
    const events = new Map<string, Branch[]>(), always: Branch[] = [], take = (list: Branch[], more: Branch[]) => { const has = new Set(list.map(b => b.guard)); for (const b of more) if (!has.has(b.guard)) list.push(b); };
    for (const at of [...chain(s.id, null)]) { const o = get(at); for (const [e, l] of o.events) { if (!events.has(e)) events.set(e, []); take(events.get(e)!, l); } take(always, o.always); }
    leaves.set(s.id, { state: s, always: always.map(b => go(s.id, b)), events: new Map([...events].map(([e, l]) => [e, l.map(b => go(s.id, b))])) });
  }
  const first = startOf(m, null), e = first ? enter(null, first.to) : { actions: [], to: '' };
  return { start: { actions: [...get(null).init, ...e.actions], to: e.to }, leaves };
}
/** Everything that stands in the way of a working machine, and what looks like a slip. */
export function check(m: Machine): Problem[] {
  const out: Problem[] = [], bad = (text: string, id?: string) => out.push({ text, bad: true, id }), odd = (text: string, id?: string) => out.push({ text, bad: false, id }), nm = (id: string | null) => stateOf(m, id)?.name ?? '';
  if (!m.states.length) { odd('There are no states yet.'); return out; }
  const names = new Map<string, State>();
  for (const s of m.states) { const c = cName(s.name), o = names.get(c); if (o) bad(o.name === s.name ? `Two states are called “${s.name}”.` : `“${o.name}” and “${s.name}” get the same name in C, ${c}.`, s.id); else names.set(c, s); }
  for (const s of m.states) for (const l of s.lines) try { const h = readHandler(l); if (!h.event && !h.guard) odd(`${s.name}: “${l}” has no event and no condition, so it runs after every event.`, s.id); else if (h.event === 'entry' || h.event === 'exit' || h.event === 'init') { if (h.guard) bad(`${s.name}: ${h.event} cannot have a condition.`, s.id); } } catch (e) { bad(`${s.name}: “${l}” cannot be read: ${(e as Error).message}.`, s.id); }
  for (const a of m.arrows) {
    const what = a.from ? `The arrow from ${nm(a.from)} to ${nm(a.to)}` : a.up ? `The start in ${nm(a.up)}` : 'The start';
    try {
      const h = readHandler(a.label);
      if (a.from && !h.event && !h.guard) odd(`${what} has no event, so it is taken after the next event, whatever that is. Write what sets it off, such as TIMEOUT or [is_ready()].`, a.id);
      if (a.from && SYS.includes(h.event)) bad(`${what} is set off by “${h.event}”, which is not an event. Use another name.`, a.id);
      if (!a.from && (h.event || h.guard)) bad(`${what} can only have actions, such as / reset().`, a.id);
    } catch (e) { bad(`${what}: “${a.label}” cannot be read: ${(e as Error).message}.`, a.id); }
    if (!a.from && !inside(m, a.to, a.up)) bad(`${what} leads out of it. It must lead to a state inside.`, a.id);
  }
  for (const up of [null, ...m.states.filter(s => kidsOf(m, s.id).length).map(s => s.id)]) {
    const n = m.arrows.filter(a => !a.from && a.up === up).length;
    // A state nothing leads to directly is only entered through a state inside it, and needs no start.
    if (!n && up && !m.arrows.some(a => a.to === up)) continue;
    if (!n) bad(up ? `${nm(up)} has states inside but no start. Add a start, so it is clear where it begins.` : 'There is no start. Add one, so it is clear where the machine begins.', up ?? undefined); else if (n > 1) bad(`${up ? nm(up) : 'The machine'} has ${n} starts. Keep one.`, up ?? undefined);
  }
  if (out.some(p => p.bad)) return out;
  const f = flatten(m), seen = new Set<string>(), next = [f.start.to];
  while (next.length) { const id = next.pop()!; if (seen.has(id)) continue; seen.add(id); const l = f.leaves.get(id); if (l) for (const b of [...l.always, ...[...l.events.values()].flat()]) if (b.to) next.push(b.to); }
  for (const s of m.states) if (!seen.has(s.id) && !below(m, s.id).some(k => seen.has(k.id)) && !(s.up && !seen.has(s.up) && !below(m, s.up).some(k => seen.has(k.id)))) odd(`Nothing leads to ${s.name}.`, s.id);
  for (const s of m.states) {
    const mine: { h: Handler; id: string; to: boolean }[] = [...s.lines.map(l => ({ h: handlerOr(l)!, id: s.id, to: false })), ...m.arrows.filter(a => a.from === s.id).map(a => ({ h: handlerOr(a.label)!, id: a.id, to: true }))].filter(x => !SYS.includes(x.h.event));
    const sure = new Set<string>(), twice = new Set<string>();
    for (const x of mine) {
      const key = `${x.h.event}[${x.h.guard}]`;
      if (x.to && twice.has(key)) bad(`${s.name} has two arrows for ${x.h.event || ''}${x.h.guard ? ` [${x.h.guard}]` : ''}. Only one of them can be taken.`, x.id); else if (sure.has(x.h.event) && x.h.event) odd(`${s.name}: ${x.h.event}${x.h.guard ? ` [${x.h.guard}]` : ''} is never reached, because an arrow without a condition comes before it.`, x.id);
      if (x.to) { twice.add(key); if (!x.h.guard) sure.add(x.h.event); }
    }
  }
  return out;
}
/** Events, conditions and actions used anywhere, for lists and for the code. */
export function words(m: Machine) {
  const events = new Set<string>(), guards = new Set<string>(), actions = new Set<string>();
  for (const l of [...m.states.flatMap(s => s.lines), ...m.arrows.map(a => a.label)]) { const h = handlerOr(l); if (!h) continue; if (h.event && !SYS.includes(h.event)) events.add(h.event); if (h.guard) guards.add(h.guard); for (const a of h.actions) actions.add(a); }
  const s = (x: Set<string>) => [...x].sort(); return { events: s(events), guards: s(guards), actions: s(actions) };
}
/** Try a machine out: send events, answer conditions, and read what it did. */
export class Trial {
  now = ''; yes = new Set<string>(); log: { event: string; from: string; to: string; actions: string[]; arrow?: string }[] = [];
  private flat: Flat; private m: Machine;
  constructor(m: Machine) { this.m = m; this.flat = flatten(m); this.restart(); }
  restart() { this.now = this.flat.start.to; this.log = [{ event: '', from: '', to: this.now, actions: this.flat.start.actions }]; }
  /** Events the present state answers. */
  get heard() { return new Set(this.flat.leaves.get(this.now)?.events.keys()); }
  send(event: string) {
    const l = this.flat.leaves.get(this.now)!, step = { event, from: this.now, to: this.now, actions: [] as string[], arrow: undefined as string | undefined };
    for (const b of [...(l.events.get(event) ?? []), ...l.always]) { if (b.guard && !this.yes.has(b.guard)) continue; step.actions.push(...b.actions); if (b.to) { step.to = b.to; step.arrow = b.id; break; } }
    this.now = step.to; this.log.push(step); return step;
  }
  /** The present state and those around it. */
  get active() { const out = new Set<string>(); for (let s: string | null = this.now || null; s; s = stateOf(this.m, s)?.up ?? null) out.add(s); return out; }
}

/* ---- C code for the CHSM runtime ---- */
const KEYWORDS = new Set('auto break case char const continue default do double else enum extern float for goto if inline int long register restrict return short signed sizeof static struct switch typedef union unsigned void volatile while bool true false self'.split(' '));
export const cName = (s: string) => { let n = s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'state'; if (/^\d/.test(n)) n = '_' + n; return KEYWORDS.has(n) ? n + '_' : n; };
export interface CodeFile { name: string; text: string; once?: boolean }
/** The files CHSM's own generator makes. Those marked `once` are only a beginning, to be changed by hand. */
export function toC(m: Machine): CodeFile[] {
  const n = cName(m.name || 'machine').toLowerCase(), N = n.toUpperCase(), f = flatten(m), w = words(m), leaves = [...f.leaves.values()], fn = (id: string) => cName(stateOf(m, id)!.name), mark = '/* Made with a drawing of a state machine. Changes made here are lost when it is made again. */';
  const say = (s: string) => s.replace(/\*\//g, '* /').replace(/\s*\n\s*/g, ' '), ARGS = 'chsm_tst *self, const cevent_tst *e_pst';
  const run = (a: string) => { const { name, args } = call(a); return `${name}(self, e_pst${args && `, ${args}`})`; }, plain = (l: string[]) => [...new Set(l.map(x => call(x)).filter(c => !c.args).map(c => c.name))].sort(), withArgs = (l: string[]) => [...new Set(l.map(x => call(x)).filter(c => c.args).map(c => c.name))].sort();
  const branch = (b: Branch, pad: string) => { const p = b.guard ? pad + '    ' : pad, body = [...b.actions.map(a => `${p}${run(a)};`), ...(b.to ? [`${p}return chsm_transition(self, ${fn(b.to)});`] : [])]; return b.guard ? [`${pad}if (${run(b.guard)})`, `${pad}{`, ...body, `${pad}}`] : body; };
  // After an arrow without a condition nothing more is reached, and compilers say so.
  const upTo = (l: Branch[]) => { const i = l.findIndex(b => b.to && !b.guard); return i < 0 ? l : l.slice(0, i + 1); };
  const state = (l: Leaf) => [`static chsm_result_ten ${cName(l.state.name)}(${ARGS})`, '{', ...(l.events.size ? ['    switch (e_pst->sig)', '    {', ...[...l.events].flatMap(([e, bs]) => { const used = upTo(bs), last = used.at(-1)!; return [`        case ${cName(e)}:`, ...used.flatMap(b => branch(b, '            ')), ...(last.to && !last.guard ? [] : ['            break;']), '']; }), '        default:', '            break;', '    }', ''] : l.always.length ? [] : ['    (void)e_pst;', '']), ...upTo(l.always).flatMap(b => [...branch(b, '    '), '']), '    return chsm_ignored(self);', '}'];
  const note = (k: string) => { const t = m.notes[k] ?? m.notes[`${k}()`]; return t ? [`/* ${say(t)} */`] : []; }, top = `${n}_top`;
  const source = [mark, '#include "cevent.h"', '#include "chsm.h"', `#include "${n}.h"`, `#include "${n}_functions.h"`, '', ...leaves.map(l => `static chsm_result_ten ${cName(l.state.name)}(${ARGS});`), '', ...leaves.flatMap(l => [...note(l.state.name), ...state(l), '']), `chsm_result_ten ${top}(${ARGS})`, '{', '    switch (e_pst->sig)', '    {', '        case C_SIG_INIT:', ...f.start.actions.map(a => `            ${run(a)};`), `            return chsm_transition(self, ${fn(f.start.to)});`, '', '        default:', '            break;', '    }', '', '    return chsm_ignored(self);', '}', ''];
  const other = [...withArgs(w.actions), ...withArgs(w.guards)];
  const functions = [`#ifndef ${N}_FUNCTIONS_H`, `#define ${N}_FUNCTIONS_H`, '', mark, '#include <stdbool.h>', '#include "cevent.h"', '#include "chsm.h"', `#include "${n}.h"`, '', ...plain(w.actions).flatMap(a => [...note(a), `void ${a}(${ARGS});`]), '', ...plain(w.guards).flatMap(a => [...note(a), `bool ${a}(${ARGS});`]), '', ...(other.length ? [`/* Declare these in ${n}.h, since the drawing does not say the types of what they are given: ${other.join(', ')} */`, ''] : []), `typedef enum ${n}_state_id_ten`, '{', ...leaves.map((l, i) => `    ${N}_STATE_${cName(l.state.name).toUpperCase()} = ${i},`), `} ${n}_state_id_ten;`, '', '#endif', ''];
  const header = [`#ifndef ${N}_H`, `#define ${N}_H`, '', '#include "chsm.h"', '', '/* The events. Move them to a file of their own if other machines use them too. */', 'enum', '{', ...w.events.map((e, i) => `    ${cName(e)}${i ? '' : ' = SIGNAL_FROM_CLASS(CRF_SIGNAL_CLASS_START)'},${m.notes[e] ? ` /* ${say(m.notes[e])} */` : ''}`), ...(w.events.length ? [] : [`    ${N}_NO_EVENTS`]), '};', '', 'typedef struct', '{', '    chsm_tst    sm;', '    /* What the machine needs to remember goes here. */', `} ${n}_tst;`, '', `chsm_result_ten ${top}(${ARGS});`, '', '#endif', ''];
  const body = (a: string, what: string) => [`${what} ${a}(${ARGS})`, '{', '    (void)self;', '    (void)e_pst;', ...(what === 'bool' ? ['    return false;'] : []), '}', ''];
  const stubs = [`#include "${n}_functions.h"`, '', ...plain(w.actions).flatMap(a => body(a, 'void')), ...plain(w.guards).flatMap(a => body(a, 'bool'))];
  return [{ name: `${n}.c`, text: source.join('\n') }, { name: `${n}_functions.h`, text: functions.join('\n') }, { name: `${n}.h`, text: header.join('\n'), once: true }, { name: `${n}_functions.c`, text: stubs.join('\n'), once: true }];
}

/* ---- Files of the CHSM editor ---- */
const JSON_IN = /<pre id='chsm-json-data'>\s*\n?([\s\S]+?)<\/pre>/;
type Raw = Record<string, any>;
/** Read a drawing saved by the CHSM editor: a page with the data in it, or the data alone. */
export function fromChsm(text: string): Machine {
  let d: Raw; try { d = JSON.parse(JSON_IN.exec(text)?.[1] ?? text); } catch { throw new Error('This is not a drawing of the CHSM editor.'); }
  if (!d?.states?.__top__ || !d.transitions || !d.connectors) throw new Error('This is not a drawing of the CHSM editor.');
  const m: Machine = { name: '', states: [], arrows: [], notes: {} }, ids = new Map<string, string>(), pt = (p: any): XY => [Number(p?.[0]) || 0, Number(p?.[1]) || 0];
  const real = Object.entries<Raw>(d.states).filter(([, s]) => s.type === 'normal');
  real.forEach(([k], i) => ids.set(k, `s${i}`));
  const up = (k: any) => ids.get(k) ?? null;
  for (const [k, s] of real) {
    // A list of actions between braces may stand on several lines.
    const joined: string[] = []; for (const l of (s.text as unknown[] ?? []).map(l => String(l).trim())) { const last = joined.at(-1); if (last && last.includes('{') && !last.includes('}')) joined[joined.length - 1] = `${last}${/[{;,]$/.test(last) || l === '}' ? '' : ';'} ${l}`; else joined.push(l); }
    const lines = joined.filter(l => l && !/^(entry|exit|init)\s*\/?$/.test(l)), raw = String(s.title ?? '').trim();
    m.states.push({ id: ids.get(k)!, name: freeName(m, badName(raw) ? cName(raw) : raw), up: up(s.parent), lines, box: [...pt(s.pos), ...pt(s.size)] as State['box'] });
  }
  for (const s of m.states) grow(m, s);
  for (const t of Object.values<Raw>(d.transitions)) {
    const a = d.connectors[t.start], b = d.connectors[t.end], from = d.states[a?.parent], to = ids.get(b?.parent); if (!from || !to || from.type === 'top') continue;
    const end = (c: Raw): End | undefined => (/^(left|right|top|bottom)$/.test(c.side) ? { side: c.side, at: Number(c.offset) || 0 } : undefined), start = from.type === 'initial';
    const v = tidy((t.vertices as unknown[] ?? []).map(pt)).slice(1, -1), arrow: Arrow = { id: `a${m.arrows.length}`, from: start ? null : ids.get(a.parent)!, up: start ? up(from.parent) : ids.get(a.parent)!, to, label: String(t.label ?? '').trim(), a: start ? undefined : end(a), b: end(b), via: v };
    if (start) arrow.dot = pt(from.pos); if (t.label && Array.isArray(t.label_pos)) arrow.at = pt(t.label_pos);
    if (!arrow.b || (!start && !arrow.a)) { delete arrow.a; delete arrow.b; arrow.via = []; }
    m.arrows.push(arrow);
  }
  for (const [k, v] of Object.entries(d.notes ?? {})) if (typeof v === 'string' && v.trim() && !/^\w+_\d+$/.test(k)) m.notes[k] = v.trim();
  return m;
}
/** The data of a drawing as the CHSM editor keeps it. */
export function toChsm(m: Machine): Raw {
  const BIG = 1e8, states: Raw = { __top__: { pos: [-BIG, -BIG], size: [2 * BIG, 2 * BIG], title: '__top__', text: [], connectors: [], parent: null, children: [], type: 'top' } }, connectors: Raw = {}, transitions: Raw = {}, key = new Map<string | null, string>([[null, '__top__']]);
  m.states.forEach((s, i) => key.set(s.id, `state_${i}`));
  // CHSM reads several actions only between braces.
  const line = (l: string) => { const h = handlerOr(l); return h && h.actions.length > 1 ? `${writeHandler({ ...h, actions: [] })}/ {${h.actions.join('; ')}}` : l; };
  for (const s of m.states) { states[key.get(s.id)!] = { pos: s.box.slice(0, 2), size: s.box.slice(2), title: cName(s.name), text: s.lines.map(line), connectors: [], parent: key.get(s.up), children: [], type: 'normal' }; }
  for (const s of m.states) states[key.get(s.up)!].children.push(key.get(s.id));
  let c = 0, dots = 0;
  m.arrows.forEach((a, i) => {
    const p = route(m, a), id = `trans_${i}`, one = `conn_${c++}`, two = `conn_${c++}`; let from = key.get(a.from)!;
    if (!a.from) { from = `istate_${dots++}`; states[from] = { pos: a.dot, size: [2, 2], title: from, text: [], connectors: [], parent: key.get(a.up), children: [], type: 'initial' }; states[key.get(a.up)!].children.push(from); }
    connectors[one] = { parent: from, offset: a.from ? a.a!.at : 0, side: a.from ? a.a!.side : 'all', dir: 'out', transition: id }; connectors[two] = { parent: key.get(a.to), offset: a.b!.at, side: a.b!.side, dir: 'in', transition: id };
    states[from].connectors.push(one); states[key.get(a.to)!].connectors.push(two);
    // Its editor expects at least one corner between the ends.
    const v = p.length < 3 ? [p[0], p[0], p[1]] : p, at = a.at ?? labelAt(p, a.label.length); transitions[id] = { start: one, end: two, vertices: v, label: line(a.label), label_offset: [at[0] - v[1][0], at[1] - v[1][1]], label_anchor: 1, label_pos: at };
  });
  return { states, connectors, transitions, notes: { ...m.notes }, view: { translate: [10, 10], scale: 10 } };
}
/** A page the CHSM editor opens and any browser shows. */
export const chsmPage = (m: Machine, svg: string) => `<!DOCTYPE html>\n<html>\n<head>\n<meta charset="utf-8">\n<title>${cName(m.name || 'machine')}</title>\n</head>\n<body>\n${svg}\n<pre id='chsm-json-data'>\n${JSON.stringify(toChsm(m)).replace(/</g, '\\u003c')}\n</pre>\n<style>#chsm-json-data { display: none; }</style>\n</body>\n</html>\n`;
