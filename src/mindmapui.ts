import { h, iconBtn } from './dom.ts';
import { bounds, colorOf, countBelow, eachTopic, freeColor, holds, layMap, lighterSide, linkIn, neighbour, parentOf, parseMap, parseTopics, TOPIC_COLORS, writeMap, writeTopic, type MapStyle, type Placed, type Topic } from './mindmap.ts';
import { asPicture, fontOf, framed, isDense, isMod, s, saveFile, Stage, standalone, Steps, textWidth, workshop, type Shop } from './stage.ts';

const style = (): MapStyle & { family: string } => (isDense()
  ? { family: fontOf('--ui'), size: d => (d ? 12 : 14), padX: 8, padY: 4, gapX: 32, gapY: 6, maxW: 260 }
  : { family: fontOf('--ui'), size: d => (d ? (d === 1 ? 14.5 : 14) : 17), padX: 12, padY: 7, gapX: 44, gapY: 10, maxW: 280 });
const weight = (d: number) => (d ? (d === 1 ? 600 : 400) : 700);
const lay = (root: Topic) => { const st = style(); return { st, laid: layMap(root, st, (t, d) => textWidth(t, `${weight(d)} ${st.size(d)}px ${st.family}`)) }; };
const ink = (p: Placed) => `var(--c-${p.color})`;
/** The side of a topic its branches leave from. */
const outer = (p: Placed) => (p.left ? -1 : 1);

interface Look { chosen?: Topic; editing?: boolean; fold?: (t: Topic) => void; open?: (to: string, head?: string) => void; exists?: (to: string) => boolean }
function drawInto(g: SVGGElement, laid: Map<Topic, Placed>, st: ReturnType<typeof style>, o: Look): Map<Element, Topic> {
  const lines = s('g'), boxes = s('g'), hits = new Map<Element, Topic>(), dense = isDense(), r = dense ? 2 : 8;
  for (const p of laid.values()) {
    if (p.up) {
      const u = laid.get(p.up)!, side = p.left ? -1 : 1, x1 = u.x + side * u.w / 2, x2 = p.x - side * p.w / 2, mx = (x1 + x2) / 2;
      lines.append(s('path', { d: dense ? `M${x1} ${u.y}H${mx}V${p.y}H${x2}` : `M${x1} ${u.y}C${mx} ${u.y} ${mx} ${p.y} ${x2} ${p.y}`, style: `fill:none;stroke:${ink(p)};stroke-width:${dense ? 1.5 : p.depth === 1 ? 2.6 : 1.8};stroke-linejoin:round` }));
    }
    const size = st.size(p.depth), link = linkIn(p.t.text), missing = link && o.exists && !o.exists(link.to), box = s('g', { 'data-topic': '' });
    const fill = !p.depth ? 'var(--text)' : p.depth === 1 ? `color-mix(in srgb, ${ink(p)} 14%, var(--paper))` : 'var(--paper)', paint = !p.depth ? 'var(--paper)' : link ? (missing ? 'var(--muted)' : 'var(--link)') : 'var(--text)';
    box.append(s('rect', { x: p.x - p.w / 2, y: p.y - p.h / 2, width: p.w, height: p.h, rx: r, style: `fill:${fill};stroke:${p.depth ? ink(p) : 'var(--text)'};stroke-width:${p.depth > 1 ? 1 : 1.4}` }));
    if (o.chosen === p.t) box.append(s('rect', { x: p.x - p.w / 2 - 3, y: p.y - p.h / 2 - 3, width: p.w + 6, height: p.h + 6, rx: r + 2, 'data-only': 'screen', style: 'fill:none;stroke:var(--accent);stroke-width:2' }));
    const text = s('text', { style: `font:${weight(p.depth)} ${size}px ${st.family};fill:${paint};text-anchor:${p.depth ? 'start' : 'middle'};${link ? 'text-decoration:underline;' : ''}` }, ...p.lines.map((l, i) => s('tspan', { x: p.depth ? p.x - p.w / 2 + st.padX : p.x, y: p.y - p.h / 2 + st.padY + size * (1.3 * i + 1) }, l)));
    if (link && o.open) box.append(s('a', { href: '#', style: 'cursor:pointer', onclick: (e: Event) => { e.preventDefault(); o.open!(link.to, link.head); } }, text)); else box.append(text);
    boxes.append(box); hits.set(box, p.t);
    if (p.depth && p.t.kids.length && (o.fold || p.t.shut)) {
      const n = p.t.shut ? String(countBelow(p.t)) : '−', w = Math.max(14, n.length * 7 + 7), x = p.x + outer(p) * (p.w / 2 + 3 + w / 2);
      if (p.t.shut || o.chosen === p.t || !o.editing) {
        const knob = s('g', { ...(o.fold && { role: 'button', tabindex: 0, 'aria-label': p.t.shut ? `Show ${n} topics below` : 'Fold', onclick: () => o.fold!(p.t), onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.fold!(p.t); } } }), cls: p.t.shut ? undefined : 'knob', ...(!p.t.shut && { 'data-only': 'screen' }), style: o.fold ? 'cursor:pointer' : '' },
          s('rect', { x: x - w / 2, y: p.y - 7, width: w, height: 14, rx: dense ? 2 : 7, style: `fill:var(--paper);stroke:${ink(p)}` }), s('text', { x, y: p.y + 3.5, style: `font:600 10px ${st.family};fill:var(--text);text-anchor:middle` }, n));
        boxes.append(knob);
      }
    }
  }
  g.replaceChildren(lines, boxes); return hits;
}
function picture(root: Topic, o: Look): SVGSVGElement {
  const { st, laid } = lay(root), b = bounds(laid.values(), 26), g = s('g'); drawInto(g, laid, st, o);
  return s('svg', { width: Math.ceil(b.w), height: Math.ceil(b.h), viewBox: `${b.x} ${b.y} ${b.w} ${b.h}`, role: 'group' }, g);
}
export interface MapHooks { open?: (to: string, head?: string) => void; exists?: (to: string) => boolean; edit?: () => void }
/** A mind map in the page. Folding here only changes what is shown, not the text. */
export function mapView(code: string, k: MapHooks): HTMLElement {
  const root = parseMap(code), alt = `Mind map: ${root.text}`;
  if (!k.edit && !k.open) return asPicture(picture(root, {}), alt);
  const make = () => framed('mind map', picture(root, { open: k.open, exists: k.exists, fold: t => { t.shut = !t.shut; const next = make(); el.replaceChildren(...next.childNodes); } }), k.edit ?? null), el = make();
  return el;
}
export const newMap = (name: string) => writeMap({ text: name || 'Topic', kids: [] });

/** Edit a mind map in a window of its own. `save` answers why it could not save, or null. */
export function editMap(code: string, o: { names: string[]; exists: (to: string) => boolean; save: (code: string) => string | null }): Promise<void> {
  let root = parseMap(code), chosen = root, shop: Shop | null = null, laid = new Map<Topic, Placed>(), hits = new Map<Element, Topic>(), st = style(), finish: () => void = () => {};
  const first = writeMap(root), stage = new Stage(), steps = new Steps(() => ({ root, at: path(chosen) }));
  const path = (t: Topic): number[] => { const up = parentOf(root, t); return up ? [...path(up), up.kids.indexOf(t)] : []; }, follow = (p: number[]) => p.reduce((t, i) => t.kids[i] ?? t, root);
  const box = () => bounds(laid.values(), 30);
  const draw = () => {
    ({ st, laid } = lay(root)); if (!laid.has(chosen)) { let t: Topic | null = chosen; while (t && !laid.has(t)) t = parentOf(root, t); chosen = t ?? root; }
    hits = drawInto(stage.world, laid, st, { chosen, editing: true, exists: o.exists, fold: t => change(() => { t.shut = !t.shut; }) }); tools();
  };
  const show = () => { const p = laid.get(chosen); if (p) stage.reveal({ x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h }); };
  const change = (f: () => void) => { steps.keep(); f(); draw(); show(); };
  const pick = (t: Topic) => { chosen = t; draw(); show(); };
  const go = (v: { root: Topic; at: number[] } | null) => { if (!v) return; root = v.root; chosen = follow(v.at); draw(); show(); };

  const add = (beside: boolean, text = '') => {
    const up = beside ? parentOf(root, chosen) ?? root : chosen, t: Topic = { text, kids: [] };
    steps.keep(); let i = up.kids.length; if (beside && up !== chosen) { i = up.kids.indexOf(chosen) + 1; if (up === root && chosen.left) t.left = true; } else if (up === root && lighterSide(root)) t.left = true;
    // Give each branch its colour now, or it would change when others are moved.
    if (up === root) { root.kids.forEach((k, n) => { k.color ??= colorOf(k, n); }); t.color = freeColor(root); }
    delete up.shut; up.kids.splice(i, 0, t); chosen = t; draw(); show(); write(undefined, true);
  };
  const remove = () => { const up = parentOf(root, chosen); if (!up) { shop?.say('The centre cannot be removed.'); return; } change(() => { const i = up.kids.indexOf(chosen); up.kids.splice(i, 1); chosen = up.kids[i] ?? up.kids[i - 1] ?? up; }); };
  const fold = () => { if (chosen.kids.length && chosen !== root) change(() => { chosen.shut = !chosen.shut; }); };
  const nudge = (d: number) => { const up = parentOf(root, chosen); if (!up) return; const same = up.kids.filter(k => up !== root || !!k.left === !!chosen.left), to = same[same.indexOf(chosen) + d]; if (to) change(() => { const i = up.kids.indexOf(chosen); up.kids.splice(i, 1); up.kids.splice(up.kids.indexOf(to) + (d > 0 ? 1 : 0), 0, chosen); }); };
  /** Type in the topic itself. A new topic left empty is taken away again. */
  function write(start?: string, fresh = false) {
    finish(); const t = chosen, p = laid.get(t); if (!p || !shop) return;
    const f = h('input', { type: 'text', cls: 'topic-text', 'aria-label': 'Topic', list: 'topic-notes', autocomplete: 'off', value: start ?? t.text }), host = stage.el.parentElement!; let over = false;
    const put = () => { const q = laid.get(t); if (!q) return; const size = st.size(q.depth) * stage.z, wide = Math.max(q.w * stage.z, textWidth(f.value, `${weight(q.depth)} ${size}px ${st.family}`) + 2 * st.padX * stage.z + 8, 90); f.style.cssText = `left:${q.left ? (q.x + q.w / 2) * stage.z + stage.x - wide : (q.x - q.w / 2) * stage.z + stage.x}px;top:${(q.y - q.h / 2) * stage.z + stage.y}px;width:${wide}px;height:${q.h * stage.z}px;font:${weight(q.depth)} ${size}px ${st.family}`; };
    const end = (keep: boolean) => {
      if (over) return; over = true; stage.moved = () => {}; f.remove(); finish = () => {}; const text = f.value.replace(/\s+/g, ' ').trim();
      if (fresh && (!keep || !text)) { const up = parentOf(root, t); if (up) { const i = up.kids.indexOf(t); up.kids.splice(i, 1); if (chosen === t) chosen = up.kids[i - 1] ?? up; } steps.drop(); }
      else if (keep && text && text !== t.text) { if (!fresh) steps.keep(); t.text = text; }
      draw(); (stage.el as unknown as HTMLElement).focus();
    };
    f.addEventListener('keydown', e => {
      e.stopPropagation(); if (e.isComposing) return; const some = !!f.value.trim();
      if (e.key === 'Escape') { e.preventDefault(); end(false); } else if (e.key === 'Enter') { e.preventDefault(); end(true); if (isMod(e)) shop?.done(); } else if (e.key === 'Tab') { e.preventDefault(); end(true); if (some) add(false); }
    });
    finish = () => end(true); f.addEventListener('input', put); f.addEventListener('blur', () => end(true)); stage.moved = put;
    host.append(f); put(); f.focus(); if (start === undefined) f.select(); else f.setSelectionRange(start.length, start.length);
  }

  /** Where a dragged topic would go: into another, or before or after it. */
  type Drop = { up: Topic; at: number; left: boolean; mark: SVGElement };
  const dropAt = ([x, y]: [number, number], t: Topic): Drop | null => {
    const line = (q: Placed, below: boolean) => s('line', { x1: q.x - q.w / 2, x2: q.x + q.w / 2, y1: q.y + (below ? 1 : -1) * (q.h / 2 + 3), y2: q.y + (below ? 1 : -1) * (q.h / 2 + 3), style: 'stroke:var(--accent);stroke-width:3' });
    for (const q of laid.values()) {
      if (holds(t, q.t) || Math.abs(x - q.x) > q.w / 2 + 14 || Math.abs(y - q.y) > q.h / 2 + st.gapY / 2) continue;
      const edge = q.depth ? (y - q.y) / (q.h / 2) : 0;
      if (Math.abs(edge) > 0.45) { const up = q.up!; return { up, at: up.kids.indexOf(q.t) + (edge > 0 ? 1 : 0), left: q.left, mark: line(q, edge > 0) }; }
      return { up: q.t, at: q.t.kids.length, left: q.depth ? q.left : x < q.x, mark: s('rect', { x: q.x - q.w / 2 - 3, y: q.y - q.h / 2 - 3, width: q.w + 6, height: q.h + 6, rx: 3, style: 'fill:none;stroke:var(--accent);stroke-width:3' }) };
    }
    // Beside the centre, a branch changes sides.
    if (root.kids.includes(t) && x < 0 !== !!t.left) { const c = laid.get(root)!; return { up: root, at: root.kids.length, left: x < 0, mark: s('line', { x1: (x < 0 ? -1 : 1) * (c.w / 2 + 5), x2: (x < 0 ? -1 : 1) * (c.w / 2 + 5), y1: -c.h / 2, y2: c.h / 2, style: 'stroke:var(--accent);stroke-width:3' }) }; }
    return null;
  };
  const topicAt = (e: Event) => { const g = (e.target as Element).closest?.('[data-topic]'); return g ? hits.get(g) ?? null : null; };
  stage.el.addEventListener('pointerdown', e => {
    if (e.button > 1 || stage.pinching) return; if ((e.target as Element).closest('[role=button]')) return;
    e.preventDefault(); finish(); (stage.el as unknown as HTMLElement).focus(); const t = topicAt(e);
    if (stage.twice(e) && t) { pick(t); write(); return; }
    if (!t || e.button === 1) { stage.pan(e); return; }
    pick(t); if (t === root) { stage.pan(e); return; }
    const x0 = e.clientX, y0 = e.clientY, p = laid.get(t)!, from = stage.at(e); let far = false, drop: Drop | null = null; const ghost = s('g', { style: 'opacity:.6;pointer-events:none' }), mark = s('g', { style: 'pointer-events:none' });
    stage.drag(e, m => {
      if (!far && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
      if (!far) { far = true; ghost.append(s('rect', { x: p.x - p.w / 2, y: p.y - p.h / 2, width: p.w, height: p.h, rx: 3, style: `fill:${ink(p)}` })); stage.world.append(ghost, mark); }
      const at = stage.at(m); ghost.setAttribute('transform', `translate(${at[0] - from[0]} ${at[1] - from[1]})`); drop = dropAt(at, t); mark.replaceChildren(...(drop ? [drop.mark] : []));
    }, done => {
      ghost.remove(); mark.remove(); if (!far || !done || !drop) return; const d = drop;
      change(() => {
        const up = parentOf(root, t)!, i = up.kids.indexOf(t); root.kids.forEach((k, n) => { k.color ??= colorOf(k, n); });
        up.kids.splice(i, 1); d.up.kids.splice(d.up === up && d.at > i ? d.at - 1 : d.at, 0, t); if (d.up !== root && t !== root) { delete d.up.shut; delete t.left; } else if (d.left) t.left = true; else delete t.left;
        if (d.up === root) t.color ??= freeColor(root); else if (up === root) delete t.color;
      });
    });
  });

  const undoB = iconBtn('undo', 'Undo (Ctrl+Z)', () => go(steps.undo())), redoB = iconBtn('redo', 'Redo (Ctrl+Y)', () => go(steps.redo())), below = h('button', { type: 'button', cls: 'txt', title: 'Add a topic below the chosen one (Tab)', onclick: () => add(false) }, '+ Below'), beside = h('button', { type: 'button', cls: 'txt', title: 'Add a topic beside the chosen one (Enter)', onclick: () => add(true) }, '+ Beside');
  const foldB = iconBtn('room', 'Fold or unfold (Space)', fold), trash = iconBtn('trash', 'Remove with all below (Delete)', remove), noteB = iconBtn('links', 'Link to a note', () => { write('[['); });
  const colors = TOPIC_COLORS.map(c => h('button', { type: 'button', cls: 'swatch', style: `--sw:var(--c-${c})`, title: `Colour of the branch: ${c}`, 'aria-label': c, onclick: () => { if (chosen !== root) change(() => { chosen.color = c; }); } }));
  const tools = () => {
    undoB.disabled = !steps.can.undo; redoB.disabled = !steps.can.redo; trash.disabled = beside.disabled = chosen === root; foldB.disabled = chosen === root || !chosen.kids.length;
    const now = laid.get(chosen)?.color; colors.forEach((b, i) => { b.disabled = chosen === root; b.setAttribute('aria-pressed', String(chosen !== root && TOPIC_COLORS[i] === now)); });
  };
  const copy = (cut: boolean) => (e: ClipboardEvent) => { if (/^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) return; e.preventDefault(); e.clipboardData?.setData('text/plain', writeTopic({ ...chosen, left: undefined })); if (cut) remove(); };
  const paste = (e: ClipboardEvent) => {
    if (/^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) return; e.preventDefault();
    const more = parseTopics(e.clipboardData?.getData('text/plain') ?? ''); let n = 0; more.forEach(t => eachTopic(t, () => n++)); if (!n) return;
    if (n > 500) { shop?.say(`That would add ${n} topics. A map of more than 500 at once is too much to paste.`, true); return; }
    change(() => { delete chosen.shut; for (const t of more) { delete t.left; if (chosen === root) { if (lighterSide(root)) t.left = true; t.color ??= freeColor(root); } chosen.kids.push(t); } }); shop?.say(n === 1 ? 'One topic added.' : `${n} topics added.`);
  };
  ({ st, laid } = lay(root));
  const names = h('datalist', { id: 'topic-notes' }, ...o.names.map(n => h('option', { value: `[[${n}]]` })));
  return workshop({ title: 'Mind map', stage, box, hint: 'Tab adds below · Enter adds beside · type to rename · drag to move · paste a list to add it',
    tools: [undoB, redoB, h('span', { cls: 'sep' }), below, beside, noteB, foldB, trash, h('span', { cls: 'sep' }), ...colors, h('span', { cls: 'sep' }), iconBtn('keep', 'Save as a picture (SVG)', () => saveFile(standalone(picture(root, {})), `${root.text.replace(/[^\p{L}\p{N} _-]+/gu, ' ').trim() || 'Mind map'}.svg`, 'image/svg+xml')), names],
    settle: () => finish(), changed: () => writeMap(root) !== first, save: () => o.save(writeMap(root)),
    key: e => {
      const k = e.key; if (isMod(e)) {
        if (/^z$/i.test(k)) { e.preventDefault(); go(e.shiftKey ? steps.redo() : steps.undo()); } else if (/^y$/i.test(k)) { e.preventDefault(); go(steps.redo()); } else if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); nudge(k === 'ArrowUp' ? -1 : 1); }
        return;
      }
      if (e.target !== (stage.el as unknown) || e.altKey) return;
      if (k === 'Tab' && !e.shiftKey) { e.preventDefault(); add(false); } else if (k === 'Enter') { e.preventDefault(); if (chosen === root) write(); else add(true); } else if (k === 'F2') { e.preventDefault(); write(); }
      else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); remove(); } else if (k === ' ') { e.preventDefault(); fold(); } else if (/^Arrow/.test(k)) { e.preventDefault(); if (k !== 'ArrowUp' && k !== 'ArrowDown' && chosen.shut) { fold(); return; } const n = neighbour(laid, chosen, k); if (n) pick(n); }
      else if ([...k].length === 1) { e.preventDefault(); write(k); }
    }, open: x => { shop = x; x.el.addEventListener('copy', copy(false)); x.el.addEventListener('cut', copy(true)); x.el.addEventListener('paste', paste); draw(); } });
}
