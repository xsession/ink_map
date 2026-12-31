// Components for diagrams: the sets that come with InkMap, the user's own, and library files.
import assert from 'node:assert/strict';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { unpackEntry } from '../src/drawio.ts';
import { bounds, union } from '../src/ink.ts';
import { builtIn, cleanLibraries, component, fromFile, matches, place, thumb, toFile } from '../src/library.ts';
import type { Item, Shape } from '../src/types.ts';

const box = (id: string, x: number, y: number, o: Partial<Shape> = {}): Shape => ({ id, t: 'shape', kind: 'round', x, y, w: 100, h: 50, c: 'ink', sw: 2, ...o });
test('the sets that come with InkMap are whole: each component has a name, a size and items that begin at the corner', () => {
  const sets = builtIn(); assert.deepEqual(sets.map(s => s.id), ['flow', 'uml', 'arch']);
  const ids = new Set<string>();
  for (const s of sets) for (const c of s.parts) {
    assert.ok(c.name && c.w > 0 && c.h > 0 && c.items.length, c.name); assert.ok(!ids.has(c.id), 'ids differ'); ids.add(c.id);
    const b = union(c.items.filter(i => i.t !== 'edge').map(bounds))!; assert.ok(Math.abs(b.x) < 0.6 && Math.abs(b.y) < 0.6, `${c.name} begins at the corner: ${b.x}, ${b.y}`);
    for (const e of c.items) if (e.t === 'edge') assert.ok(c.items.some(i => i.id === e.from) && c.items.some(i => i.id === e.to), `${c.name}: its arrow joins its own items`);
    assert.match(thumb(c), /^<svg [^>]*viewBox="[-\d. ]+"[^>]*>.*<\/svg>$/);
  }
  assert.notEqual(builtIn()[0].parts[0].id, sets[0].parts[0].id, 'made anew each time');
});
test('what is chosen becomes a component, and a component goes onto the canvas as new items', () => {
  const items: Item[] = [box('a', 300, 200, { text: 'Árvíz', grp: 'g', layer: 'L', fixed: true, link: 'Note', mark: '⭐' }), box('b', 500, 320), { id: 'e', t: 'edge', from: 'a', to: 'b', c: 'ink', via: [[450, 220]] }, { id: 'out', t: 'edge', from: 'a', to: 'elsewhere', c: 'ink' },
    { id: 'n', t: 'note', x: 0, y: 0, w: 10, h: 10, note: 'Other' }, { id: 's', t: 'stroke', tool: 'pen', c: 'ink', w: 3, p: [310, 210, 0.5, 330, 240, 0.5] }];
  const c = component('  My\n piece ', items)!;
  assert.deepEqual([c.name, c.w, c.h, c.items.map(i => i.t)], ['My piece', 302, 172, ['shape', 'shape', 'edge', 'stroke']]);
  const a = c.items[0] as Shape; assert.deepEqual([a.x, a.y, a.grp, a.layer, a.fixed, a.link, a.mark, a.text], [1, 1, undefined, undefined, undefined, undefined, undefined, 'Árvíz']);
  assert.deepEqual((c.items[2] as Extract<Item, { t: 'edge' }>).via, [[151, 21]]); assert.equal(component('x', [items[3]]), null); assert.equal(component('x', []), null);
  const put = place(c, 1000, 500, true), again = place(c, 0, 0, false), e = put.find(i => i.t === 'edge') as Extract<Item, { t: 'edge' }>;
  assert.ok(put.every(i => !c.items.some(x => x.id === i.id)) && put.every(i => !again.some(x => x.id === i.id)), 'new ids every time');
  assert.ok(put.some(i => i.id === e.from) && put.some(i => i.id === e.to)); assert.deepEqual(e.via, [[1000, 435]]);
  const b = union(put.filter(i => i.t !== 'edge').map(bounds))!; assert.deepEqual([b.x + b.w / 2, b.y + b.h / 2], [1000, 500]);
  const groups = new Set(put.filter(i => i.t !== 'edge').map(i => i.grp)); assert.ok(groups.size === 1 && !groups.has(undefined)); assert.ok(again.every(i => !i.grp));
  assert.ok(matches(c, 'piece') && matches(c, 'arviz') && matches(c, '') && !matches(c, 'nothing'));
});
test('libraries are kept clean, and go into a file that draw.io reads and come back', async () => {
  const c = component('Pair', [box('a', 0, 0, { text: 'A & <B>' }), box('b', 200, 0), { id: 'e', t: 'edge', from: 'a', to: 'b', c: 'ink' }, { id: 's', t: 'stroke', tool: 'pen', c: 'ink', w: 3, p: [0, 60, 0.5, 30, 70, 0.5] }])!;
  const kept = cleanLibraries([{ id: 'mine', name: ' Mine ', parts: [c, { ...c }, { id: 'bad', items: 'no' }, { id: 'empty', items: [{ id: 'e', t: 'edge', from: 'a', to: 'b' }] }, { id: 'odd', name: '', items: [{ id: 'x', t: 'shape', kind: 'rect', x: 0, y: 0, w: 5, h: 5, c: 'ink', sw: 1 }, { id: 'y', t: 'image' }], w: -3 }] },
    { id: 'mine', name: 'Twice', parts: [] }, { id: 'noname', name: '', parts: [] }, null]);
  assert.deepEqual(kept.map(l => [l.id, l.name, l.parts.map(p => [p.name, p.items.length, p.w])]), [['mine', 'Mine', [['Pair', 4, c.w], ['Component', 1, 100]]]]); assert.deepEqual(cleanLibraries(undefined), []);
  const file = toFile({ id: 'mine', name: 'Mine & more', parts: [c] }, x => (x === 'ink' ? '#141414' : x));
  assert.match(file, /^<mxlibrary title="Mine &#38; more">\[\{"xml":"&lt;mxGraphModel/); assert.doesNotMatch(file.slice(40, -14), /<|&(?!amp;|lt;)/, 'what lies inside is escaped for XML');
  const back = await fromFile(file); assert.equal(back.name, 'Mine & more');
  assert.deepEqual(back.parts.map(p => [p.name, p.w, p.h, p.items.map(i => i.t)]), [['Pair', c.w, c.h, ['shape', 'shape', 'edge', 'stroke']]]); assert.equal((back.parts[0].items[0] as Shape).text, 'A & <B>');
  // A library as draw.io writes it: entries without InkMap's own copy, one of them packed.
  const model = '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="Gate" style="rhombus;whiteSpace=wrap;html=1;" vertex="1" parent="1"><mxGeometry x="40" y="30" width="80" height="80" as="geometry"/></mxCell></root></mxGraphModel>';
  const theirs = `<mxlibrary>${JSON.stringify([{ xml: model, w: 80, h: 80, title: 'Gate' }, { xml: deflateRawSync(Buffer.from(encodeURIComponent(model))).toString('base64'), w: 80, h: 80 }, { xml: 'rubbish', w: 1, h: 1 }, 7]).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</mxlibrary>`;
  const got = await fromFile(theirs, unpackEntry);
  assert.deepEqual(got.parts.map(p => [p.name, p.w, p.h, (p.items[0] as Shape).kind, (p.items[0] as Shape).text]), [['Gate', 82, 82, 'diamond', 'Gate'], ['Component 2', 82, 82, 'diamond', 'Gate']]); assert.equal(got.name, 'Library');
  await assert.rejects(fromFile('<mxfile/>'), /no library/); await assert.rejects(fromFile('<mxlibrary>not json</mxlibrary>'), /cannot be read/);
});
