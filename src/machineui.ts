import { h, iconBtn, type Kid } from './dom.ts';
import { arrange, badName, below, call, check, chsmPage, clampEnd, cName, freeName, freshId, fromChsm, grow, inside, join, kidsOf, labelAt, LETTER, LINE, MachineError, MIN, nearestEnd, parseMachine, removeState, route, shift, startOf, stateOf, textSize, toC, Trial, words, writeMachine, type Arrow, type End, type Machine, type State, type XY } from './machine.ts';
import { modal } from './settings.ts';
import { asPicture, fontOf, framed, isDense, isMod, s, saveFile, Stage, standalone, Steps, textWidth, workshop, type Box, type Shop } from './stage.ts';

/** Pixels for a step of the grid. */
const U = 9;
interface Look { chosen?: string; active?: Set<string>; taken?: string; edit?: boolean; wrong?: Set<string> }
const inner = (m: Machine, a: Arrow) => { const at = a.at ?? labelAt(route(m, a), a.label.length); return at; };
function extent(m: Machine): Box {
  const l: number[] = [], t: number[] = [], r: number[] = [], b: number[] = [], add = (x: number, y: number, w = 0, h = 0) => { l.push(x); t.push(y); r.push(x + w); b.push(y + h); };
  for (const x of m.states) add(...x.box);
  for (const a of m.arrows) { for (const [x, y] of route(m, a)) add(x - 0.8, y - 0.8, 1.6, 1.6); if (a.label) { const [x, y] = inner(m, a); add(x, y - 1.2, a.label.length * LETTER + 1, 1.6); } }
  if (!l.length) return { x: 0, y: 0, w: 60 * U, h: 30 * U };
  const x = Math.min(...l) - 2, y = Math.min(...t) - 2; return { x: x * U, y: y * U, w: (Math.max(...r) + 2 - x) * U, h: (Math.max(...b) + 2 - y) * U };
}
/** Draw the machine. Parts carry data-id, so the editor finds what was clicked. */
function drawInto(g: SVGGElement, m: Machine, o: Look) {
  const mono = fontOf('--mono'), dense = isDense(), r = dense ? 2 : 7, states = s('g'), labels = s('g'), arrows = s('g'), depth = (x: State): number => (x.up ? 1 + depth(stateOf(m, x.up)!) : 0);
  for (const x of [...m.states].sort((a, b) => depth(a) - depth(b))) {
    const [X, Y, W, H] = x.box.map(v => v * U), on = o.active?.has(x.id), chosen = o.chosen === x.id, wrong = o.wrong?.has(x.id), odd = depth(x) % 2, leaf = !kidsOf(m, x.id).length;
    const edge = chosen ? 'var(--accent)' : wrong ? 'var(--c-red)' : on ? 'var(--c-green)' : 'var(--muted)', clip = (t: string, big: boolean) => { const room = W - 1.4 * U, font = big ? `600 11.5px ${mono}` : `10.5px ${mono}`; if (textWidth(t, font) <= room) return t; let n = t.length - 1; while (n > 1 && textWidth(t.slice(0, n) + '…', font) > room) n--; return t.slice(0, n) + '…'; };
    states.append(s('g', { 'data-id': x.id, style: o.edit ? 'cursor:move' : '' },
      s('rect', { x: X, y: Y, width: W, height: H, rx: r, style: `fill:${on ? `color-mix(in srgb, var(--c-green) ${leaf ? 16 : 6}%, var(--paper))` : odd ? 'var(--raised)' : 'var(--paper)'};stroke:${edge};stroke-width:${chosen || on ? 2 : 1.2}` }),
      s('path', { d: `M${X} ${Y + LINE * U}h${W}`, style: `stroke:${edge};stroke-width:.8;opacity:.7` }),
      s('text', { x: X + 0.7 * U, y: Y + 1.4 * U, style: `font:600 11.5px ${mono};fill:var(--text)` }, clip(x.name, true)),
      ...x.lines.map((l, i) => s('text', { x: X + 0.7 * U, y: Y + (LINE * (i + 1) + 1.5) * U, style: `font:10.5px ${mono};fill:${/^(entry|exit|init)\b/.test(l) ? 'var(--muted)' : 'var(--text)'}` }, clip(l, false)))));
  }
  for (const a of m.arrows) {
    const p = route(m, a), chosen = o.chosen === a.id, color = chosen ? 'var(--accent)' : o.wrong?.has(a.id) ? 'var(--c-red)' : o.taken === a.id ? 'var(--c-green)' : 'var(--text)', w = chosen || o.taken === a.id ? 2 : 1.2, d = 'M' + p.map(([x, y]) => `${x * U} ${y * U}`).join('L');
    const [x, y] = p.at(-1)!, [bx, by] = p.at(-2) ?? p[0], dx = Math.sign(x - bx), dy = Math.sign(y - by), X = x * U, Y = y * U, L = 8, T = 3.6;
    const el = s('g', { 'data-id': a.id, style: o.edit ? 'cursor:pointer' : '' }, !!o.edit && s('path', { d, 'data-line': '', 'data-only': 'screen', style: 'fill:none;stroke:transparent;stroke-width:11' }), s('path', { d, style: `fill:none;stroke:${color};stroke-width:${w};stroke-linejoin:round;pointer-events:none` }), s('path', { d: `M${X} ${Y}L${X - dx * L + dy * T} ${Y - dy * L + dx * T}L${X - dx * L - dy * T} ${Y - dy * L - dx * T}Z`, style: `fill:${color};pointer-events:none` }), !a.from && s('circle', { cx: a.dot![0] * U, cy: a.dot![1] * U, r: 5.5, 'data-dot': '', style: `fill:${color};${o.edit ? 'cursor:move' : ''}` }));
    if (a.label) { const [lx, ly] = inner(m, a); labels.append(s('g', { 'data-id': a.id }, s('text', { x: lx * U, y: ly * U, 'data-label': '', style: `font:10.5px ${mono};fill:${chosen ? 'var(--accent)' : color === 'var(--text)' ? 'var(--link)' : color};paint-order:stroke;stroke:var(--paper);stroke-width:3px;stroke-linejoin:round;${o.edit ? 'cursor:move' : ''}` }, a.label))); }
    arrows.append(el);
  }
  // Words lie below the lines, so their edge does not cut through one.
  g.replaceChildren(states, labels, arrows);
}
function picture(m: Machine, o: Look = {}): SVGSVGElement {
  const b = extent(m), g = s('g'); drawInto(g, m, o);
  return s('svg', { width: Math.ceil(b.w), height: Math.ceil(b.h), viewBox: `${b.x} ${b.y} ${b.w} ${b.h}`, role: 'img', 'aria-label': `State machine ${m.name}: ${m.states.map(x => x.name).join(', ')}` }, g);
}
/** A state machine in the page. Without `edit` it is a plain picture. */
export function machineView(code: string, edit?: () => void): HTMLElement {
  let m: Machine;
  try { m = parseMachine(code); } catch (e) {
    if (!(e instanceof MachineError)) throw e;
    return h('div', { cls: 'drawn' }, h('p', { cls: 'error' }, `This state machine cannot be drawn. ${e.message}`), h('pre', {}, h('code', {}, code)));
  }
  if (!edit) return asPicture(picture(m), `State machine ${m.name}: ${m.states.map(x => x.name).join(', ')}`);
  const bad = check(m).filter(p => p.bad);
  return framed('state machine', picture(m, { wrong: new Set(bad.flatMap(p => p.id ?? [])) }), edit, bad.length ? h('p', { cls: 'drawn-note' }, bad.length > 1 ? `${bad[0].text} And ${bad.length - 1} more.` : bad[0].text) : null);
}
export const newMachine = (name: string) => `machine ${cName(name)}\n[*] -> idle\nstate idle @ 5 8 18 8\n  entry / stop()\n  START -> running\nstate running @ 41 8 18 8\n  entry / run()\n  STOP -> idle`;

const HELP = 'event [condition()] / action()';
/** Design a state machine in a window of its own. `save` answers why it could not save, or null. */
export function editMachine(code: string, o: { save: (code: string) => string | null }): Promise<void> {
  let m = parseMachine(code), chosen = '', shop: Shop | null = null, placing = false, trial: Trial | null = null, taken = '';
  for (const a of m.arrows) route(m, a);
  const first = writeMachine(m), stage = new Stage(), steps = new Steps(() => m), side = h('aside', { cls: 'shop-side' }), over = s('g', { 'data-only': 'screen' }), host = s('g');
  stage.world.append(host, over);
  const px = ([x, y]: XY): XY => [x * U, y * U], unit = (e: { clientX: number; clientY: number }): XY => { const [x, y] = stage.at(e); return [x / U, y / U]; }, snap = (v: number) => Math.round(v);
  const state = () => stateOf(m, chosen), arrow = () => m.arrows.find(a => a.id === chosen);
  const wrong = () => { try { return check(m); } catch { return []; } };
  /** The innermost state at a point, leaving out some. */
  const stateAt = ([x, y]: XY, not: Set<string> = new Set(), pad = 0): State | undefined => m.states.filter(q => !not.has(q.id) && x >= q.box[0] - pad && x <= q.box[0] + q.box[2] + pad && y >= q.box[1] - pad && y <= q.box[1] + q.box[3] + pad).sort((a, b) => a.box[2] * a.box[3] - b.box[2] * b.box[3])[0];

  const draw = () => {
    const list = wrong();
    drawInto(host, m, { edit: !trial, chosen: trial ? '' : chosen, active: trial?.active, taken, wrong: new Set(list.filter(p => p.bad).flatMap(p => p.id ?? [])) });
    const x = state(), a = arrow(), grip = (kind: string, [cx, cy]: XY, cursor: string, round = true) => s('g', { 'data-grip': kind, style: `cursor:${cursor}` }, s('circle', { cx, cy, r: 11, style: 'fill:transparent' }), round ? s('circle', { cx, cy, r: 4.5, style: 'fill:var(--paper);stroke:var(--accent);stroke-width:1.6' }) : s('rect', { x: cx - 4, y: cy - 4, width: 8, height: 8, style: 'fill:var(--accent)' }));
    over.replaceChildren(...(trial ? [] : x ? [...(['left', 'right', 'top', 'bottom'] as const).map(d => { const [X, Y, W, H] = x.box; return grip(`out ${d}`, px(d === 'left' ? [X - 1.5, Y + H / 2] : d === 'right' ? [X + W + 1.5, Y + H / 2] : d === 'top' ? [X + W / 2, Y - 1.5] : [X + W / 2, Y + H + 1.5]), 'crosshair'); }), grip('size', px([x.box[0] + x.box[2], x.box[1] + x.box[3]]), 'nwse-resize', false)]
      : a ? (() => { const p = route(m, a); return [...p.slice(1, -2).map((c, i) => { const n = p[i + 2], mid: XY = [(c[0] + n[0]) / 2, (c[1] + n[1]) / 2]; return grip(`bend ${i + 1}`, px(mid), c[0] === n[0] ? 'ew-resize' : 'ns-resize', false); }), ...(a.from ? [grip('from', px(p[0]), 'crosshair')] : []), grip('to', px(p.at(-1)!), 'crosshair')]; })() : []));
    undoB.disabled = !steps.can.undo || !!trial; redoB.disabled = !steps.can.redo || !!trial; trash.disabled = !chosen || !!trial; addB.disabled = arrB.disabled = openB.disabled = !!trial; addB.setAttribute('aria-pressed', String(placing)); tryB.setAttribute('aria-pressed', String(!!trial)); stage.el.style.cursor = placing ? 'copy' : '';
  };
  const change = (f: () => void, kind = '') => { steps.keep(kind); f(); draw(); };
  const pick = (id: string) => { if (chosen !== id) steps.pause(); chosen = id; draw(); panel(); };
  const go = (v: Machine | null) => { if (!v) return; m = v; if (!state() && !arrow()) chosen = ''; draw(); panel(); };
  const remove = () => { const x = state(), a = arrow(); if (!x && !a) return; const n = x ? below(m, x.id).length : 0; change(() => { if (x) removeState(m, x.id); else m.arrows = m.arrows.filter(q => q !== a); chosen = ''; }); panel(); if (n) shop?.say(`${x!.name} and ${n === 1 ? 'the state' : `the ${n} states`} inside removed. Ctrl+Z brings them back.`); };
  const addState = (p: XY, up: State | undefined): State => { const q: State = { id: freshId(m, 's'), name: freeName(m, 'state_1'), up: up?.id ?? null, lines: [], box: [snap(p[0]), snap(p[1]), MIN.w, MIN.h] }; m.states.push(q); if (!startOf(m, q.up) && kidsOf(m, q.up).length === 1) addStart(q); grow(m, up); return q; };
  const addStart = (q: State, up = q.up) => { m.arrows = m.arrows.filter(a => a.from || a.up !== up); const a: Arrow = { id: freshId(m, 'a'), from: null, up, to: q.id, label: '', via: [] }; m.arrows.push(a); route(m, a); if (up) { const u = stateOf(m, up)!, need = u.box[1] + LINE * (u.lines.length + 1) + 1 - a.dot![1]; if (need > 0) { a.dot![1] += need; a.dot![0] = q.box[0] - 3; join(m, a); } } };
  const addArrow = (from: State, to: State, a?: End, b?: End): Arrow => { const n: Arrow = { id: freshId(m, 'a'), from: from.id, up: from.id, to: to.id, label: '', via: [] }; m.arrows.push(n); join(m, n); if (a && b) { n.a = a; n.b = b; } return n; };
  const named = () => { const f = side.querySelector<HTMLInputElement>('input'); f?.focus(); f?.select(); };

  /* ---- Pointer ---- */
  stage.el.addEventListener('pointerdown', e => {
    if (e.button > 1 || stage.pinching) return; e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); (stage.el as unknown as HTMLElement).focus();
    const p0 = unit(e), t = e.target as Element, id = t.closest('[data-id]')?.getAttribute('data-id') ?? '', gripped = t.closest('[data-grip]')?.getAttribute('data-grip');
    if (e.button === 1 || trial) { stage.pan(e); return; }
    if (stage.twice(e) && !placing && !gripped) { if (id) { pick(id); named(); } else { change(() => { chosen = addState([p0[0] - 2, p0[1] - 1], undefined).id; }); panel(); named(); } return; }
    if (placing) { placing = false; change(() => { chosen = addState([p0[0] - 2, p0[1] - 1], stateAt(p0)).id; }); panel(); named(); return; }
    if (gripped) { grab(e, gripped, p0); return; }
    if (!id) { stage.pan(e, () => pick('')); return; }
    pick(id); const x = state(), a = arrow();
    // The label or dot of an arrow moves by itself.
    if (a) { const what = t.closest('[data-label]') ? 'label' : t.closest('[data-dot]') ? 'dot' : ''; if (what) follow(e, p0, (dx, dy, was) => { const b = was.arrows.find(q => q.id === id)!, n = arrow()!; if (what === 'label') { const l = inner(was, b); n.at = [Math.round((l[0] + dx) * 2) / 2, Math.round((l[1] + dy) * 2) / 2]; } else { n.dot = [snap(b.dot![0] + dx), snap(b.dot![1] + dy)]; n.via = []; delete n.at; join(m, n); } }); return; }
    if (!x) return;
    follow(e, p0, (dx, dy) => shift(m, [id], snap(dx), snap(dy)), at => {
      const own = new Set([id, ...below(m, id).map(q => q.id)]), q = state()!, up = stateAt(at, own); if ((up?.id ?? null) === q.up) { grow(m, up); return; }
      q.up = up?.id ?? null; grow(m, up); if (up && !startOf(m, up.id)) addStart(q); shop?.say(up ? `${q.name} is now inside ${up.name}.` : `${q.name} now stands by itself.`);
    });
  });
  /** Repeat a change from the state before the drag for each movement, so nothing adds up. */
  function follow(e: PointerEvent, p0: XY, move: (dx: number, dy: number, was: Machine) => void, end?: (at: XY) => void) {
    const was = structuredClone(m), x0 = e.clientX, y0 = e.clientY; let far = false;
    stage.drag(e, q => { if (!far && Math.hypot(q.clientX - x0, q.clientY - y0) < 4) return; if (!far) { far = true; steps.keep(); } const [x, y] = unit(q); m = structuredClone(was); move(x - p0[0], y - p0[1], was); draw(); },
      (done, q) => { if (!far) return; if (!done) { m = was; steps.drop(); } else end?.(unit(q)); draw(); panel(); });
  }
  function grab(e: PointerEvent, what: string, p0: XY) {
    const id = chosen, [kind, arg] = what.split(' ');
    if (kind === 'size') { follow(e, p0, (dx, dy, was) => { const q = state()!, [w, hh] = textSize(q), b = stateOf(was, id)!.box; q.box[2] = Math.max(w, snap(b[2] + dx)); q.box[3] = Math.max(hh, snap(b[3] + dy)); grow(m, q); for (const a of m.arrows) if (a.from === id || a.to === id) { if (a.a && a.from === id) a.a = clampEnd(q, a.a); if (a.b && a.to === id) a.b = clampEnd(q, a.b); } }); return; }
    if (kind === 'bend') { const i = Number(arg); follow(e, p0, (dx, dy, was) => { const b = was.arrows.find(q => q.id === id)!, p = route(was, b), n = arrow()!, up = p[i][0] === p[i + 1][0]; for (const c of [p[i], p[i + 1]]) c[up ? 0 : 1] = snap(c[up ? 0 : 1] + (up ? dx : dy)); n.via = p.slice(1, -1); delete n.at; }); return; }
    if (kind === 'from' || kind === 'to') {
      follow(e, p0, (dx, dy) => { const n = arrow()!, at: XY = [p0[0] + dx, p0[1] + dy], q = stateAt(at, new Set(), 1); if (!q) return; if (kind === 'to') { if (!n.from && !inside(m, q.id, n.up)) return; n.to = q.id; n.b = nearestEnd(q, at); } else { n.from = n.up = q.id; n.a = nearestEnd(q, at); } n.via = []; delete n.at; }); return;
    }
    // A new arrow: to the state it is dropped on, or to a new state where there is none.
    const from = state()!, line = s('path', { style: 'fill:none;stroke:var(--accent);stroke-width:2;stroke-dasharray:5 4;pointer-events:none' }), mark = s('rect', { style: 'fill:none;stroke:var(--accent);stroke-width:2.5;pointer-events:none' }); let far = false; over.append(line, mark);
    stage.drag(e, q => { const p = unit(q); far ||= Math.hypot(p[0] - p0[0], p[1] - p0[1]) > 1; line.setAttribute('d', `M${px(p0).join(' ')}L${px(p).join(' ')}`); const t = stateAt(p); for (const [k, v] of Object.entries(t && far ? { x: t.box[0] * U - 3, y: t.box[1] * U - 3, width: t.box[2] * U + 6, height: t.box[3] * U + 6 } : { width: 0, height: 0 })) mark.setAttribute(k, String(v)); }, (done, q) => {
      line.remove(); mark.remove(); if (!done || !far) { draw(); return; }
      const p = unit(q), t = stateAt(p), up = stateOf(m, from.up);
      // Inside the parent but beside every other state, a new one is meant.
      change(() => { const to = t && t.id !== from.up && !(t !== from && inside(m, from.id, t.id)) ? t : addState([p[0] - (arg === 'right' ? 0 : arg === 'left' ? MIN.w : MIN.w / 2), p[1] - 3], up); chosen = addArrow(from, to).id; }); panel(); named();
    });
  }

  /* ---- Panel ---- */
  const field = (label: string, el: HTMLElement, more?: Kid) => h('label', { cls: 'field' }, h('span', {}, label), el, more);
  const problems = () => { const l = wrong(); return h('section', { cls: 'shop-problems' }, h('h3', {}, l.length ? `To look at (${l.length})` : 'Checks'), l.length ? h('ul', {}, ...l.map(p => h('li', { cls: p.bad ? 'bad' : '' }, p.id ? h('button', { type: 'button', onclick: () => { pick(p.id!); const b = boxOf(p.id!); if (b) stage.reveal(b); } }, p.text) : p.text))) : h('p', { cls: 'muted' }, 'Nothing is missing.')); };
  const boxOf = (id: string): Box | null => { const x = stateOf(m, id); if (x) { const [X, Y, w, hh] = x.box; return { x: X * U, y: Y * U, w: w * U, h: hh * U }; } const a = m.arrows.find(q => q.id === id); if (!a) return null; const p = route(m, a), xs = p.map(c => c[0]), ys = p.map(c => c[1]), x0 = Math.min(...xs), y0 = Math.min(...ys); return { x: x0 * U, y: y0 * U, w: (Math.max(...xs) - x0) * U, h: (Math.max(...ys) - y0) * U }; };
  const list = () => { const old = side.querySelector('.shop-problems'); old?.replaceWith(problems()); };
  const noteField = (key: string, label: string) => { const f = h('textarea', { rows: 2, placeholder: 'Goes into the C code as a comment', oninput: () => change(() => { if (f.value.trim()) m.notes[key] = f.value; else delete m.notes[key]; }, `note ${key}`) }); f.value = m.notes[key] ?? ''; return field(label, f); };
  function panel() {
    const x = state(), a = arrow();
    if (trial) { side.replaceChildren(...tryPanel(trial).filter((x): x is Node | string => !!x)); return; }
    if (x) {
      const why = h('small', { cls: 'error' }), name = h('input', { type: 'text', value: x.name, spellcheck: 'false', autocomplete: 'off', oninput: () => {
        const v = name.value.trim(), q = state()!, twin = m.states.find(k => k !== q && k.name === v); why.textContent = badName(v) ?? (twin ? 'Another state has this name.' : ''); if (why.textContent) return;
        change(() => { if (m.notes[q.name]) { m.notes[v] = m.notes[q.name]; delete m.notes[q.name]; } q.name = v; grow(m, q); }, `name ${q.id}`); list();
      }, onblur: () => { const q = stateOf(m, x.id); if (q && name.isConnected) { name.value = q.name; why.textContent = ''; } }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && !isMod(e)) { e.preventDefault(); does.focus(); } } });
      const does = h('textarea', { rows: Math.max(4, x.lines.length + 1), spellcheck: 'false', placeholder: 'entry / led_on()\nexit / led_off()\nTICK [is_late()] / alarm()', oninput: () => { change(() => { const q = state()!; q.lines = does.value.split('\n').map(l => l.trim()).filter(Boolean); q.box[3] = Math.max(q.box[3], textSize(q)[1]); grow(m, q); }, `lines ${x.id}`); list(); } }); does.value = x.lines.join('\n');
      const starts = startOf(m, x.up)?.to === x.id, up = stateOf(m, x.up);
      side.replaceChildren(h('h3', {}, 'State'), field('Name', name, why), field('What it does, one line for each', does), h('p', { cls: 'muted' }, 'entry, exit and init run by themselves. Other lines are written ', h('code', {}, HELP), '.'),
        h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: starts, onchange: (e: Event) => { const on = (e.target as HTMLInputElement).checked; change(() => { if (on) addStart(state()!); else m.arrows = m.arrows.filter(q => q.from || q.up !== x.up); }); panel(); } }), up ? `Start of ${up.name}` : 'Start of the machine'), noteField(x.name, 'Note'), problems());
    } else if (a) {
      const label = h('input', { type: 'text', value: a.label, spellcheck: 'false', autocomplete: 'off', placeholder: a.from ? 'TIMEOUT [is_ready()] / stop()' : '/ reset()', list: 'machine-events', oninput: () => { change(() => { arrow()!.label = label.value.trim(); }, `label ${a.id}`); list(); }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && !isMod(e)) { e.preventDefault(); (stage.el as unknown as HTMLElement).focus(); } } });
      const choose = (now: string, can: State[], set: (id: string) => void) => { const f = h('select', { onchange: () => { change(() => { set(f.value); const n = arrow()!; delete n.a; delete n.b; if (!n.from) delete n.dot; join(m, n); }); panel(); } }, ...can.map(q => h('option', { value: q.id }, q.name))); f.value = now; return f; };
      side.replaceChildren(h('h3', {}, a.from ? 'Arrow' : 'Start'), field(a.from ? 'When it is taken, and what it does' : 'What it does at the start', label), h('p', { cls: 'muted' }, a.from ? h('code', {}, HELP) : h('code', {}, '/ action()')), h('datalist', { id: 'machine-events' }, ...words(m).events.map(value => h('option', { value }))),
        a.from ? field('From', choose(a.from, m.states, id => { const n = arrow()!; n.from = n.up = id; })) : '', field('To', choose(a.to, m.states.filter(q => a.from || inside(m, q.id, a.up)), id => { arrow()!.to = id; })),
        h('button', { type: 'button', cls: 'txt', title: 'Forget the corners and the place of the words', onclick: () => change(() => { const n = arrow()!; if (!n.from) delete n.dot; join(m, n); }) }, 'Lay the arrow anew'), problems());
    } else {
      const w = words(m), name = h('input', { type: 'text', value: m.name, spellcheck: 'false', autocomplete: 'off', oninput: () => change(() => { m.name = name.value.trim(); }, 'machine') });
      const group = (title: string, l: string[], key: (s: string) => string) => (l.length ? h('details', {}, h('summary', {}, `${title} (${l.length})`), ...l.map(v => noteField(key(v), v))) : '');
      side.replaceChildren(h('h3', {}, 'State machine'), field('Name, also of the C files', name), h('p', { cls: 'muted' }, 'Press N and click to add a state. Drag from a dot at its edge to draw an arrow. Drop a state on another to put it inside.'), group('Events', w.events, v => v), group('Conditions', [...new Set(w.guards.map(g => call(g).name))], v => `${v}()`), group('Actions', [...new Set(w.actions.map(g => call(g).name))], v => `${v}()`), problems());
    }
  }
  /* ---- Trying it out ---- */
  function tryPanel(t: Trial): Kid[] {
    const w = words(m), heard = t.heard, name = (id: string) => stateOf(m, id)?.name ?? '', step = (f: () => void) => () => { f(); draw(); panel(); };
    return [h('h3', {}, 'Try it'), h('p', {}, 'Now in ', h('b', {}, [...t.active].reverse().map(name).join(' › '))),
      w.events.length ? h('div', { cls: 'try-events' }, ...w.events.map(ev => h('button', { type: 'button', cls: `txt${heard.has(ev) ? ' heard' : ''}`, title: heard.has(ev) ? 'This state answers it' : 'This state ignores it', onclick: step(() => { taken = t.send(ev).arrow ?? ''; }) }, ev))) : h('p', { cls: 'muted' }, 'No events are used yet.'),
      w.guards.length ? h('fieldset', {}, h('legend', {}, 'Conditions that are true'), ...w.guards.map(g => h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: t.yes.has(g), onchange: (e: Event) => { if ((e.target as HTMLInputElement).checked) t.yes.add(g); else t.yes.delete(g); } }), h('code', {}, g)))) : '',
      h('button', { type: 'button', cls: 'txt', onclick: step(() => { t.restart(); taken = ''; }) }, 'Start again'), h('h3', {}, 'What happened'),
      h('ol', { cls: 'try-log' }, ...[...t.log].reverse().slice(0, 100).map(l => h('li', {}, h('b', {}, l.event || 'Start'), l.to === l.from && l.event && !l.arrow ? (l.actions.length ? ' ' : ' ignored') : ` → ${name(l.to)}`, l.actions.length ? h('code', {}, l.actions.join('\n')) : '')))];
  }
  const toggleTry = () => {
    if (trial) { trial = null; taken = ''; draw(); panel(); return; }
    const bad = wrong().filter(p => p.bad); if (bad.length || !m.states.length) { chosen = ''; draw(); panel(); shop?.say(bad[0]?.text ?? 'Add a state first.', true); return; }
    trial = new Trial(m); placing = false; draw(); panel();
  };
  const showCode = () => {
    const bad = wrong().filter(p => p.bad); if (bad.length || !m.states.length) { shop?.say(`No C code yet. ${bad[0]?.text ?? 'Add a state first.'}`, true); return; }
    const files = toC(m);
    void modal('C code for CHSM', () => [h('p', {}, 'The first two files follow the drawing and are made again each time. The others are a beginning: keep your own if you have them already. The code needs the runtime of CHSM.'), ...files.map(f => h('details', { cls: 'code-file', open: f === files[0] }, h('summary', {}, h('code', {}, f.name), f.once ? ' only once' : '', h('button', { type: 'button', cls: 'txt', onclick: (e: Event) => { e.preventDefault(); void navigator.clipboard.writeText(f.text).then(() => { (e.target as HTMLElement).textContent = 'Copied'; }, () => { (e.target as HTMLElement).textContent = 'Not copied'; }); } }, 'Copy'), h('button', { type: 'button', cls: 'txt', onclick: (e: Event) => { e.preventDefault(); saveFile(f.text, f.name); } }, 'Save')), h('pre', {}, f.text)))], true);
  };
  const openFile = () => { const f = h('input', { type: 'file', accept: '.html,.htm,.json,.chsm', onchange: async () => {
    const file = f.files?.[0]; if (!file) return;
    try { const next = fromChsm(await file.text()); next.name = m.name && m.states.length === 0 ? m.name : file.name.replace(/\.\w+$/, ''); change(() => { m = next; chosen = ''; }); panel(); stage.fit(extent(m)); shop?.say(`${file.name} opened: ${m.states.length} states and ${m.arrows.length} arrows. Ctrl+Z brings the drawing before it back.`); } catch (e) { shop?.say(`${file.name} was not opened. ${(e as Error).message}`, true); }
  } }); f.click(); };

  const undoB = iconBtn('undo', 'Undo (Ctrl+Z)', () => go(steps.undo())), redoB = iconBtn('redo', 'Redo (Ctrl+Y)', () => go(steps.redo())), trash = iconBtn('trash', 'Remove (Delete)', remove);
  const addB = h('button', { type: 'button', cls: 'txt', title: 'Add a state: click where it goes (N)', onclick: () => { placing = !placing; draw(); if (placing) shop?.say('Click where the state goes. Inside another state it becomes part of it.'); } }, '+ State');
  const arrB = h('button', { type: 'button', cls: 'txt', title: 'Place all states and arrows anew', onclick: () => { change(() => { arrange(m); for (const a of m.arrows) route(m, a); }); stage.fit(extent(m)); } }, 'Arrange'), tryB = h('button', { type: 'button', cls: 'txt', title: 'Send events and see what happens', onclick: toggleTry }, 'Try it');
  const openB = h('button', { type: 'button', cls: 'txt', title: 'Open a drawing of the CHSM editor in place of this one', onclick: openFile }, 'Open CHSM…'), name = () => cName(m.name || 'machine');
  return workshop({ title: 'State machine', stage, side, box: () => extent(m), hint: 'N adds a state · drag a dot at the edge to draw an arrow · double-click to rename · Delete removes',
    tools: [undoB, redoB, h('span', { cls: 'sep' }), addB, trash, arrB, h('span', { cls: 'sep' }), tryB, h('button', { type: 'button', cls: 'txt', onclick: showCode }, 'C code…'), h('span', { cls: 'sep' }), openB, h('button', { type: 'button', cls: 'txt', title: 'Save a file the CHSM editor can open', onclick: () => saveFile(chsmPage(m, standalone(picture(m))), `${name()}.html`, 'text/html') }, 'Save for CHSM'), iconBtn('keep', 'Save as a picture (SVG)', () => saveFile(standalone(picture(m)), `${name()}.svg`, 'image/svg+xml'))],
    changed: () => writeMachine(m) !== first, save: () => o.save(writeMachine(m)),
    key: e => {
      const k = e.key; if (isMod(e)) { if (/^z$/i.test(k)) { e.preventDefault(); if (!trial) go(e.shiftKey ? steps.redo() : steps.undo()); } else if (/^y$/i.test(k)) { e.preventDefault(); if (!trial) go(steps.redo()); } return; }
      if (e.altKey || e.target !== (stage.el as unknown)) return; if (k === '0') { e.preventDefault(); stage.fit(extent(m)); return; } if (trial) return;
      if (k === 'Escape' && placing) { e.preventDefault(); placing = false; draw(); return; }
      if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); remove(); } else if (/^n$/i.test(k)) { e.preventDefault(); addB.click(); } else if ((k === 'Enter' || k === 'F2') && chosen) { e.preventDefault(); named(); }
      else if (k === 'Tab' && m.states.length) { const all = [...m.states, ...m.arrows], i = all.findIndex(x => x.id === chosen) + (e.shiftKey ? -1 : 1); if (i >= 0 && i < all.length) { e.preventDefault(); pick(all[i].id); const b = boxOf(chosen); if (b) stage.reveal(b); } }
      else if (/^Arrow/.test(k) && state()) { e.preventDefault(); const d = e.shiftKey ? 5 : 1; change(() => { shift(m, [chosen], k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0, k === 'ArrowUp' ? -d : k === 'ArrowDown' ? d : 0); grow(m, stateOf(m, state()!.up)); }, `nudge ${chosen}`); }
    }, open: x => { shop = x; draw(); panel(); } });
}
