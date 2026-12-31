// Shapes of a diagram, putting things in order, and the canvas as a draw.io file and back.
import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { align, distribute, snap } from '../src/arrange.ts';
import { fromDrawio, toDrawio, unpackDrawio } from '../src/drawio.ts';
import { edgeCurve, edgeHeads, hit, shapePath } from '../src/ink.ts';
import { CLOSED, closedPoints, textBox, wrap } from '../src/shapes.ts';
import { emptyBoard, type Edge, type Item, type Shape } from '../src/types.ts';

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
