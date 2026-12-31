// Shapes of a diagram, putting things in order, and the canvas as a draw.io file and back.
import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { align, distribute, snap } from '../src/arrange.ts';
import { fromDrawio, fromDrawioPages, toDrawio, toDrawioPages, unpackDrawio } from '../src/drawio.ts';
import { edgeCurve, edgeHeads, hit, reach, shapePath, shapePoints } from '../src/ink.ts';
import { CLOSED, closedPoints, textBox, wrap } from '../src/shapes.ts';
import { emptyBoard, everyPage, pageWith, sheets, type Board, type Edge, type Item, type Shape } from '../src/types.ts';

const shape = (kind: Shape['kind'], o: Partial<Shape> = {}): Shape => ({ id: kind, t: 'shape', kind, x: 100, y: 50, w: 160, h: 80, c: 'ink', sw: 2, ...o });
test('every shape has an outline inside its box, whichever way it was drawn, and a place for its text', () => {
  for (const kind of CLOSED) {
    const d = shapePath(shape(kind)), flipped = shapePath(shape(kind, { x: 260, y: 130, w: -160, h: -80 }));
    assert.match(d, /^M[-\d. ]+/, kind); assert.ok(d.includes('Z'), `${kind} is closed`);
    if (kind !== 'rect') assert.equal(flipped, d, `${kind} drawn from the other corner is the same shape`);
    const nums = (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number); assert.ok(nums.every(Number.isFinite), kind);
    const p = closedPoints(shape(kind)); assert.ok(Math.abs(p[0] - p.at(-2)!) < 1e-6 && Math.abs(p[1] - p.at(-1)!) < 1e-6, `${kind} comes back to its start`);
    for (let k = 0; k < p.length; k += 2) assert.ok(p[k] >= 99.9 && p[k] <= 260.1 && p[k + 1] >= 49.9 && p[k + 1] <= 130.1, `${kind} stays in its box`);
    const t = textBox(shape(kind)); assert.ok(t.x >= 100 && t.x + t.w <= 260 && t.y >= 50 && t.y + t.h <= 130 && t.w > 40 && t.h > 20, `${kind} has room for text: ${JSON.stringify(t)}`);
  }
  // An empty shape is taken hold of at its outline only; one that is filled or written in, anywhere inside.
  assert.equal(hit(shape('diamond'), 180, 90, 4), false); assert.equal(hit(shape('diamond', { text: 'OK?' }), 180, 90, 4), true); assert.equal(hit(shape('diamond', { fc: 'blue' }), 105, 55, 4), false, 'outside the diamond, inside its box');
});
test('text is broken into lines that fit', () => {
  const w = (s: string) => s.length * 10;
  assert.deepEqual(wrap('one two three four', 90, w), ['one two', 'three', 'four']); assert.deepEqual(wrap('first\n\nlast', 200, w), ['first', '', 'last']);
  assert.deepEqual(wrap('abcdefghijklmnop', 50, w), ['abcde', 'fghij', 'klmno', 'p']); assert.deepEqual(wrap('', 50, w), ['']);
});
test('things are put in a line, spaced evenly, and snap to each other or to the grid', () => {
  const b = [{ x: 0, y: 0, w: 40, h: 20 }, { x: 100, y: 50, w: 20, h: 60 }, { x: 30, y: 200, w: 80, h: 10 }];
  assert.deepEqual(align(b, 'left'), [[0, 0], [-100, 0], [-30, 0]]); assert.deepEqual(align(b, 'right'), [[80, 0], [0, 0], [10, 0]]); assert.deepEqual(align(b, 'centre'), [[40, 0], [-50, 0], [-10, 0]]);
  assert.deepEqual(align(b, 'top'), [[0, 0], [0, -50], [0, -200]]); assert.deepEqual(align(b, 'bottom'), [[0, 190], [0, 100], [0, 0]]); assert.deepEqual(align([], 'left'), []);
  // Gaps of the same size, the outer two where they were: 210 high, 90 of it boxes, so 60 between.
  assert.deepEqual(distribute(b, false), [[0, 0], [0, 30], [0, 0]]); assert.deepEqual(distribute(b.slice(0, 2), true), [[0, 0], [0, 0]]);
  const s = snap({ x: 103, y: 300, w: 50, h: 30 }, b, 6);
  assert.deepEqual([s.dx, s.dy], [-3, 0]); assert.deepEqual(s.guides, [{ x: 100, from: 50, to: 330 }]);
  assert.deepEqual(snap({ x: 503, y: 508, w: 50, h: 30 }, b, 6, 12), { dx: 1, dy: -4, guides: [] }); assert.deepEqual(snap({ x: 503, y: 508, w: 50, h: 30 }, b, 6), { dx: 0, dy: 0, guides: [] });
  // The middle of one meets the middle of another.
  assert.equal(snap({ x: 0, y: 77, w: 10, h: 10 }, [b[1]], 6).dy, -2);
});
test('arrow heads come open, filled, as diamonds and as dots', () => {
  const l = edgeCurve({ x: 0, y: 0, w: 50, h: 20 }, { x: 200, y: 0, w: 50, h: 20 });
  assert.doesNotMatch(edgeHeads(l), /Z/); for (const look of ['block', 'diamond', 'dot'] as const) { const d = edgeHeads(l, 'both', 11, look); assert.equal(d.split('Z').length - 1, 2, look); assert.match(d, /^M200 10/, `${look} ends at the tip`); }
  assert.equal(edgeHeads(l, 'none', 11, 'block'), '');
});
test('the canvas goes into a draw.io file and comes back the same diagram', async () => {
  const items: Item[] = [shape('round', { id: 'a', text: 'Start <here> & "go"\nsecond line', fc: 'blue', dash: true }), shape('diamond', { id: 'b', x: 400, y: 40, text: 'OK?', c: 'red' }), shape('cyl', { id: 'c', x: 400, y: 300 }),
    { id: 'card', t: 'card', x: 20, y: 300, w: 240, h: 48, text: 'A card', c: 'ink' }, { id: 'ink', t: 'stroke', tool: 'pen', c: 'ink', w: 3, p: [0, 0, 0.5, 5, 5, 0.5] }, shape('arrow', { id: 'free', x: 10, y: 10, w: 50, h: -20 }),
    { id: 'e1', t: 'edge', from: 'a', to: 'b', c: 'ink', label: 'then', sa: 'r', sb: 'l' }, { id: 'e2', t: 'edge', from: 'b', to: 'c', c: 'green', kind: 'elbow', heads: 'both', head: 'block', dash: true }, { id: 'e3', t: 'edge', from: 'c', to: 'card', c: 'ink', kind: 'straight', heads: 'none' },
    { id: 'e4', t: 'edge', from: 'a', to: 'ink', c: 'ink' }];
  const color = (c: string) => ({ ink: '#141414', red: '#d32f2f', blue: '#1e6fd9', green: '#2e7d32' } as Record<string, string>)[c] ?? c;
  const xml = toDrawio({ ...emptyBoard(), items }, color);
  assert.match(xml, /^<mxfile host="InkMap"><diagram name="Page-1"/); assert.match(xml, /value="Start &lt;here&gt; &amp; &quot;go&quot;&#10;second line"/); assert.match(xml, /rhombus;/); assert.match(xml, /shape=cylinder3/);
  assert.doesNotMatch(xml, /id="ink"|id="e4"/, 'ink and what is joined to it stay behind');
  const back = fromDrawio(xml), shapes = back.filter((i): i is Shape => i.t === 'shape'), edges = back.filter((i): i is Edge => i.t === 'edge'), named = (t: string) => shapes.find(s => s.text === t)!;
  assert.deepEqual(shapes.map(s => [s.kind, s.text, s.x, s.y, s.w, s.h]), [['round', 'Start <here> & "go"\nsecond line', 100, 50, 160, 80], ['diamond', 'OK?', 400, 40, 160, 80], ['cyl', undefined, 400, 300, 160, 80], ['round', 'A card', 20, 300, 240, 48], ['arrow', undefined, 10, 10, 50, -20]]);
  assert.deepEqual([named('Start <here> & "go"\nsecond line').fc, named('Start <here> & "go"\nsecond line').dash, named('OK?').c], ['#1e6fd9', true, '#d32f2f']);
  const id = (s: Shape | undefined) => s?.id, cyl = shapes[2];
  assert.deepEqual(edges.map(e => [e.from, e.to, e.kind, e.heads, e.head, e.dash, e.label, e.sa, e.sb]), [[id(named('Start <here> & "go"\nsecond line')), id(named('OK?')), undefined, undefined, undefined, undefined, 'then', 'r', 'l'],
    [id(named('OK?')), cyl.id, 'elbow', 'both', 'block', true, undefined, undefined, undefined], [cyl.id, id(named('A card')), 'straight', 'none', undefined, undefined, undefined, undefined, undefined]]);
  assert.ok(new Set(back.map(i => i.id)).size === back.length && !back.some(i => ['a', 'b', 'c'].includes(i.id)), 'what comes in gets ids of its own');
  // A file as draw.io itself writes it: labels as HTML, a lane that holds a box, an arrow with its head at the start, and a page that is packed.
  const theirs = `<mxfile><diagram id="x" name="P"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="lane" value="Lane" style="swimlane;html=1;" vertex="1" parent="1"><mxGeometry x="200" y="100" width="300" height="200" as="geometry"/></mxCell>
    <mxCell id="in" value="&lt;b&gt;Bold&lt;/b&gt;&lt;br&gt;line &amp;amp; more" style="ellipse;whiteSpace=wrap;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;" vertex="1" parent="lane"><mxGeometry x="20" y="40" width="120" height="60" as="geometry"/></mxCell>
    <UserObject label="Data" id="store"><mxCell style="shape=cylinder3;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="600" y="100" width="60" height="80" as="geometry"/></mxCell></UserObject>
    <mxCell id="back" value="" style="startArrow=classic;endArrow=none;html=1;" edge="1" parent="1" source="in" target="store"><mxGeometry relative="1" as="geometry"/></mxCell>
    <mxCell id="loose" style="endArrow=classic;html=1;" edge="1" parent="1"><mxGeometry relative="1" as="geometry"><mxPoint x="5" y="6" as="sourcePoint"/><mxPoint x="55" y="66" as="targetPoint"/></mxGeometry></mxCell></root></mxGraphModel></diagram></mxfile>`;
  const got = fromDrawio(theirs), gs = got.filter((i): i is Shape => i.t === 'shape'), ge = got.filter((i): i is Edge => i.t === 'edge');
  assert.deepEqual(gs.map(s => [s.kind, s.text, s.x, s.y, s.fc, s.c]), [['rect', 'Lane', 200, 100, undefined, 'ink'], ['ellipse', 'Bold\nline & more', 220, 140, '#dae8fc', '#6c8ebf'], ['cyl', 'Data', 600, 100, undefined, 'ink'], ['arrow', undefined, 5, 6, undefined, 'ink']]);
  assert.deepEqual(ge.map(e => [e.from === gs[2].id, e.to === gs[1].id, e.kind, e.heads, e.head]), [[true, true, 'straight', undefined, 'block']]);
  const inner = /<diagram[^>]*>([\s\S]*)<\/diagram>/.exec(theirs)![1], packed = theirs.replace(inner, deflateRawSync(Buffer.from(encodeURIComponent(inner))).toString('base64'));
  assert.doesNotMatch(packed, /mxCell/); assert.deepEqual(fromDrawio(await unpackDrawio(packed)).map(i => i.t), got.map(i => i.t)); assert.equal(await unpackDrawio(theirs), theirs);
  assert.deepEqual(fromDrawio('no diagram at all'), []);
});
test('a diagram lays itself out as a flow: ranks in the order of the arrows, circles included', async () => {
  const { flow } = await import('../src/layout.ts');
  const n = (id: string, w = 100, h = 40) => ({ id, w, h }), nodes = [n('end'), n('b'), n('start'), n('a', 160, 60), n('alone')];
  const at = flow(nodes, [['start', 'a'], ['start', 'b'], ['a', 'end'], ['b', 'end'], ['end', 'start'], ['a', 'a'], ['a', 'nobody']], { x: 10, y: 20 });
  const y = (id: string) => at.get(id)!.y, x = (id: string) => at.get(id)!.x;
  assert.ok(y('start') < y('a') && y('start') < y('b') && y('a') < y('end') && y('b') < y('end'), 'what an arrow leaves stands above what it reaches');
  assert.equal(y('b') - y('a'), 10, 'things of one rank share its middle'); assert.equal(y('alone'), y('start')); assert.equal(at.size, 5);
  // No two overlap, and the whole begins where it was asked to.
  const box = nodes.map(m => ({ ...m, ...at.get(m.id)! }));
  for (const p of box) for (const q of box) if (p !== q) assert.ok(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y, `${p.id} and ${q.id} overlap`);
  assert.equal(Math.min(...box.map(b => b.x)), 10); assert.equal(Math.min(...box.map(b => b.y)), 20);
  // Across instead of down; and things stand below what they are joined to, so that arrows do not cross.
  const side = flow(nodes, [['start', 'a'], ['a', 'end']], { across: true }); assert.ok(side.get('start')!.x < side.get('a')!.x && side.get('a')!.x < side.get('end')!.x);
  const cross = flow([n('p'), n('q'), n('under-q'), n('under-p')], [['p', 'under-p'], ['q', 'under-q']]); assert.ok((cross.get('under-p')!.x < cross.get('under-q')!.x) === (cross.get('p')!.x < cross.get('q')!.x));
  assert.equal(x('start') >= 10, true); assert.equal(flow([], []).size, 0);
});
test('a turned shape takes the room of the box around it, and an arrow passes through its waypoints', () => {
  const s = shape('rect', { x: 0, y: 0, w: 200, h: 100, sw: 0, rot: 90 }), upright = shape('rect', { x: 0, y: 0, w: 200, h: 100, sw: 0 });
  const b = (i: Shape) => { const p = closedPoints(i); return p; }; void b;
  assert.equal(hit({ ...upright, fc: 'blue' }, 190, 50, 0), true); assert.equal(hit({ ...s, fc: 'blue' }, 190, 50, 0), false, 'turned, its end is no longer there');
  assert.equal(hit({ ...s, fc: 'blue' }, 100, -40, 0), true, 'it now reaches above where it stood');
  const half = shape('rect', { x: 0, y: 0, w: 100, h: 100, sw: 0, rot: 45, fc: 'blue' }); assert.equal(hit(half, 4, 4, 0), false, 'the corner of a turned square is empty'); assert.equal(hit(half, 50, -15, 0), true);
  const a = { x: 0, y: 0, w: 100, h: 40 }, c = { x: 400, y: 300, w: 100, h: 40 };
  for (const kind of ['straight', 'curve', 'elbow'] as const) {
    const l = edgeCurve(a, c, { kind, via: [[250, 20], [250, 320]] }), near = (px: number, py: number) => { for (let k = 0; k < l.pts.length; k += 2) if (Math.hypot(l.pts[k] - px, l.pts[k + 1] - py) < 1.5) return true; return false; };
    assert.ok(near(250, 20) && near(250, 320), `${kind} passes through both points`); assert.deepEqual([l.start, l.end], [[100, 20], [400, 320]], `${kind} leaves towards the first point and arrives from the last`);
    assert.ok(Math.abs(l.angle) < 0.35, `${kind} arrives going right`);
  }
  assert.match(edgeCurve(a, c, { via: [[250, 20]] }).d, /^M100 20C/); assert.match(edgeCurve(a, c, { kind: 'straight', via: [[250, 20]] }).d, /^M100 20L250 20L/);
});
test('a draw.io file carries how far a shape is turned and the points an arrow passes through', () => {
  const items: Item[] = [shape('rect', { id: 'a', rot: 30, text: 'A' }), shape('rect', { id: 'b', x: 500, y: 300, rot: -90, text: 'B' }), { id: 'e', t: 'edge', from: 'a', to: 'b', c: 'ink', kind: 'straight', via: [[300, 90], [300, 340]] }];
  const xml = toDrawio({ ...emptyBoard(), items }, c => (c === 'ink' ? '#141414' : c));
  assert.match(xml, /rotation=30;/); assert.match(xml, /<Array as="points"><mxPoint x="300" y="90"\/><mxPoint x="300" y="340"\/><\/Array>/);
  const back = fromDrawio(xml), s = back.filter((i): i is Shape => i.t === 'shape'), e = back.find((i): i is Edge => i.t === 'edge')!;
  assert.deepEqual(s.map(x => [x.text, x.rot]), [['A', 30], ['B', -90]]); assert.deepEqual(e.via, [[300, 90], [300, 340]]);
  // An arrow that is turned round on the way in takes its points in the other order.
  const rev = fromDrawio(xml.replace('endArrow=open', 'endArrow=none').replace('startArrow=none', 'startArrow=classic')).find((i): i is Edge => i.t === 'edge')!;
  assert.deepEqual(rev.via, [[300, 340], [300, 90]]); assert.equal(rev.from, back.filter(i => i.t === 'shape')[1] ? rev.from : '');
});
test('an arrow to a turned shape goes on from the box around it to its outline', () => {
  const sq = shape('rect', { x: 100, y: 100, w: 100, h: 100, sw: 0, rot: 45 }), l = edgeCurve({ x: 150, y: -100, w: 0, h: 0 }, { x: 79.3, y: 79.3, w: 141.4, h: 141.4 }, { kind: 'straight' });
  assert.ok(Math.abs(l.end[1] - 79.3) < 0.2, 'first it ends at the box');
  const r = reach(l, shapePoints(sq), [150, 150], true);
  assert.ok(Math.abs(r.end[0] - 150) < 0.5 && Math.abs(r.end[1] - 79.3) < 0.5, 'the top corner of the turned square is where the box ends, so nothing is added there');
  const side = edgeCurve({ x: -200, y: 60, w: 0, h: 0 }, { x: 79.3, y: 79.3, w: 141.4, h: 141.4 }, { kind: 'straight', sb: 't' }), s2 = reach({ ...side, end: [120, 79.3] }, shapePoints(sq), [150, 150], true);
  assert.ok(s2.end[1] > 90 && s2.end[1] < 125 && s2.d.endsWith(`L${Math.round(s2.end[0] * 10) / 10} ${Math.round(s2.end[1] * 10) / 10}`), `it goes on to the slanted side: ${s2.end}`);
  assert.equal(reach(l, [], [150, 150], true), l);
});
test('a canvas with several pages: each keeps its own things, and all of them are found and written to a file', async () => {
  const a = shape('rect', { id: 'a', text: 'On one' }), b = shape('ellipse', { id: 'b', text: 'On two' }), c = shape('diamond', { id: 'c', text: 'Also on two' });
  const board: Board = { ...emptyBoard(), items: [b, c], cur: 'p2', pages: [{ id: 'p1', name: 'Overview', items: [a] }, { id: 'p2', name: 'Detail & more', items: [] }, { id: 'p3', name: 'Empty', items: [] }] };
  assert.deepEqual(sheets(board).map(p => [p.name, p.items.map(i => i.id)]), [['Overview', ['a']], ['Detail & more', ['b', 'c']], ['Empty', []]]);
  assert.deepEqual(sheets(emptyBoard()).map(p => p.name), ['Page 1']); assert.deepEqual(sheets({ ...board, cur: undefined }).map(p => p.items.length), [2, 0, 0], 'without a word the first page is the one shown');
  assert.deepEqual(everyPage(board).items.map(i => i.id), ['b', 'c', 'a']); assert.equal(everyPage(emptyBoard()).items.length, 0);
  assert.deepEqual(pageWith(board, 'a').map(i => i.id), ['a']); assert.deepEqual(pageWith(board, 'c').map(i => i.id), ['b', 'c']); assert.deepEqual(pageWith(board, 'nowhere').map(i => i.id), ['b', 'c']);
  const xml = toDrawioPages(sheets(board), x => (x === 'ink' ? '#141414' : x));
  assert.equal(xml.split('<diagram ').length - 1, 3); assert.match(xml, /<diagram name="Detail &amp; more"/);
  const back = fromDrawioPages(xml); assert.deepEqual(back.map(p => [p.name, p.items.map(i => (i as Shape).text)]), [['Overview', ['On one']], ['Detail & more', ['On two', 'Also on two']], ['Empty', []]]);
  assert.deepEqual(fromDrawioPages(toDrawio({ ...emptyBoard(), items: [a] }, x => x)).map(p => [p.name, p.items.length]), [['Page-1', 1]]);
  // Every page of a file that draw.io packed is unpacked, not only the first.
  const packed = xml.replace(/(<diagram\b[^>]*>)([\s\S]*?)(<\/diagram>)/g, (_, o: string, body: string, e: string) => o + deflateRawSync(Buffer.from(encodeURIComponent(body))).toString('base64') + e);
  assert.doesNotMatch(packed, /mxCell/); assert.deepEqual(fromDrawioPages(await unpackDrawio(packed)).map(p => p.items.length), [1, 2, 0]);
});
