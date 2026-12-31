// Writing one text together: everybody ends with the same text, and nobody's typing is lost.
import assert from 'node:assert/strict';
import test from 'node:test';
import { diff, Mine, Shared, toText, type Update } from '../src/livetext.ts';

test('the difference between two texts is one stretch, and signs of two halves are not cut apart', () => {
  assert.deepEqual(diff('hello world', 'hello brave world'), { from: 6, to: 6, insert: 'brave ' }); assert.deepEqual(diff('abc', 'abc'), null);
  assert.deepEqual(diff('aaa', 'aa'), { from: 2, to: 3, insert: '' }); assert.deepEqual(diff('', 'x\ny'), { from: 0, to: 0, insert: 'x\ny' });
  for (const [a, b] of [['a😀b', 'a😁b'], ['😀', '😀😀'], ['x😀', 'x'], ['😀😁', '😁'], ['árvíz', 'árvíztűrő']]) {
    const d = diff(a, b)!, made = a.slice(0, d.from) + d.insert + a.slice(d.to); assert.equal(made, b);
    for (const s of [a.slice(0, d.from), d.insert, a.slice(d.to)]) assert.ok(!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(s), `a half sign in ${JSON.stringify(s)}`);
  }
});
/** A server and devices that talk through it, with messages that may be held back to arrive late. */
function room(text: string, names: string[]) {
  const server = new Shared(text), devices = names.map(n => ({ name: n, mine: new Mine(text, 0, n), shown: text, inbox: [] as Update[] }));
  const send = (d: typeof devices[0]) => { const s = d.mine.toSend(); if (!s) return; const u = server.push(s.version, d.name, s.changes); if (u) for (const x of devices) x.inbox.push(u); else d.mine.refused(); };
  const read = (d: typeof devices[0], count = Infinity) => { while (d.inbox.length && count-- > 0) { const c = d.mine.receive(d.inbox.shift()!); if (c) d.shown = c.apply(toText(d.shown)).toString(); assert.equal(d.shown, d.mine.text, 'what is shown is what the device holds'); } };
  const type = (d: typeof devices[0], next: string) => { d.shown = next; d.mine.local(next); };
  const settle = () => { for (let i = 0; i < 200 && (devices.some(d => d.inbox.length || d.mine.busy)); i++) for (const d of devices) { read(d); send(d); } };
  return { server, devices, send, read, type, settle };
}
test('two people type at once in different places, and both keep what they wrote', () => {
  const r = room('The quick fox.\nThe end.', ['anna', 'bela']), [a, b] = r.devices;
  r.type(a, 'The quick brown fox.\nThe end.'); r.type(b, 'The quick fox.\nThe very end.');
  r.send(a); r.send(b);                       // Béla's change is refused: Anna's came first.
  assert.equal(r.server.text, 'The quick brown fox.\nThe end.');
  r.settle();
  assert.equal(r.server.text, 'The quick brown fox.\nThe very end.'); assert.equal(a.shown, r.server.text); assert.equal(b.shown, r.server.text);
});
test('typing goes on while a change is on its way, and at the same spot both insertions stay', () => {
  const r = room('ab', ['anna', 'bela']), [a, b] = r.devices;
  r.type(a, 'aXb'); r.send(a); r.type(a, 'aXYb'); r.type(a, 'aXYZb');   // sent one, typed two more before any answer
  r.type(b, 'a12b'); r.send(b);
  r.settle();
  assert.equal(a.shown, b.shown); assert.equal(a.shown, r.server.text); assert.ok(a.shown.includes('XYZ') && a.shown.includes('12'), a.shown); assert.equal(a.shown.length, 7);
  // One deletes what the other writes into: the text still comes out the same for both.
  const q = room('one two three', ['anna', 'bela']), [c, d] = q.devices;
  q.type(c, 'one three'); q.type(d, 'one twenty-two three'); q.send(d); q.send(c); q.settle();
  assert.equal(c.shown, d.shown); assert.equal(c.shown, q.server.text);
});
test('whatever three people do in whatever order, all end with the same text', () => {
  let seed = 20270104; const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let round = 0; round < 60; round++) {
    const r = room('Lorem ipsum\ndolor sit amet,\nconsectetur 😀 adipiscing.', ['a', 'b', 'c']);
    for (let step = 0; step < 40; step++) {
      const d = r.devices[rnd(3)], what = rnd(5);
      if (what < 2) { const t = d.shown, at = rnd(t.length + 1), cut = rnd(2) ? Math.min(t.length - at, rnd(4)) : 0; let next = t.slice(0, at) + ['x', 'yy', '\n', 'őű', ''][rnd(5)] + t.slice(at + cut); if (/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(next)) next = t; r.type(d, next); }
      else if (what === 2) r.send(d); else r.read(d, 1 + rnd(3));
    }
    r.settle();
    for (const d of r.devices) assert.equal(d.shown, r.server.text, `round ${round}, device ${d.name}`);
  }
});
test('the server keeps what it needs to catch a device up, refuses what does not fit, and takes a file changed elsewhere', () => {
  const s = new Shared('abc');
  assert.equal(s.push(3, 'x', [3]), null, 'a version it does not have'); assert.equal(s.push(0, 'x', 'nonsense'), null); assert.equal(s.push(0, 'x', [9, [0, 'q']]), null, 'a change for a longer text');
  const u = s.replace('abXc')!; assert.deepEqual([u.version, u.client, s.text], [1, 'server', 'abXc']); assert.equal(s.replace('abXc'), null);
  assert.deepEqual(s.after(0)!.map(x => x.version), [1]); assert.deepEqual(s.after(1), []); assert.equal(s.after(5), null);
  for (let i = 0; i < 500; i++) s.replace(i % 2 ? 'abXc' : 'abc');
  assert.equal(s.after(0), null, 'too long ago'); assert.equal(s.after(s.version - 3)!.length, 3);
  // A device that hears of a change twice, or misses one, notices.
  const m = new Mine('abc', 0, 'me'), t = new Shared('abc'), one = t.replace('abcd')!, two = t.replace('abcde')!;
  m.receive(one); assert.equal(m.receive(one), null); assert.throws(() => new Mine('abc', 0, 'me').receive(two), /missing/); m.receive(two); assert.equal(m.text, 'abcde');
});
