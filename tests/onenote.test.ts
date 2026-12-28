import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { Backups, zip } from '../server/backup.ts';
import { mergeBoard } from '../server/merge.ts';
import { officeReady, officeToPdf } from '../server/office.ts';
import { Tools } from '../server/tools.ts';
import { Vault } from '../server/vault.ts';
import { answer, evaluate } from '../src/calc.ts';
import { scratched } from '../src/ink.ts';
import { headings, markLine, MARKS, parseMarks } from '../src/links.ts';
import { load, merge, restore } from '../src/roundtrip.ts';
import { textLines, toGrey } from '../src/scan.ts';
import { emptyBoard, type Board, type Recording, type Stroke } from '../src/types.ts';

async function vault(t: { after(f: () => Promise<void>): void }) {
  const dir = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-test-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return new Vault(dir);
}
const icons = MARKS.map(m => m[0]);

test('sums are worked out, other text is left alone', () => {
  for (const [s, v] of [['2+2=', '4'], ['Total 3*4=', '12'], ['1,5+2=', '3,5'], ['0.1+0.2=', '0.3'], ['2^3^2=', '512'], ['-2^2=', '-4'], ['(2+3)*4=', '20'], ['sqrt(16)=', '4'], ['7%3=', '1'], ['50%*10=', '5']] as const) assert.equal(answer(s), v, s);
  for (const s of ['x==', '2026-12-28=', 'a=', '5=', '1/0=', 'constructor(1)=', 'a.b/c=', 'if (x !=', '__proto__+1=']) assert.equal(answer(s), null, s);
  assert.equal(evaluate('('.repeat(5000) + '1' + ')'.repeat(5000)), null);
});
test('markers are found and set on every kind of line', () => {
  const md = '---\ntags: [a]\n---\n⭐ one\n- ❓ two\n- [ ] 💡 three\n```\n⭐ code\n```\ntext ⭐ inside\n## ❗️ four';
  assert.deepEqual(parseMarks(md, icons).map(m => [m.icon, m.text, m.line]), [['⭐', 'one', 3], ['❓', 'two', 4], ['💡', 'three', 5], ['❗', 'four', 10]]);
  assert.equal(markLine('- [x] do it', '⭐', icons), '- [x] ⭐ do it');
  assert.equal(markLine('- [x] ⭐ do it', '⭐', icons), '- [x] do it');
  assert.equal(markLine('⭐ do it', '❓', icons), '❓ do it');
  assert.deepEqual(headings('# A *b*\n```\n# no\n```\n### C [x](y)').map(h => [h.level, h.text, h.line]), [[1, 'A b', 0], [3, 'C x', 4]]);
});
test('scribbling strikes out what is under it, writing does not', () => {
  const word: Stroke = { id: 'w', t: 'stroke', tool: 'pen', c: 'ink', w: 3, p: [10, 10, 1, 50, 14, 1, 90, 10, 1] }, away: Stroke = { ...word, id: 'a', p: [10, 300, 1, 90, 300, 1] };
  const zig: number[] = []; for (let k = 0; k <= 60; k++) { const u = (k / 10) % 2; zig.push(100 * (u < 1 ? u : 2 - u), 2 + k * 0.3, 1); }
  assert.deepEqual(scratched(zig, [word, away]).map(i => i.id), ['w']);
  assert.deepEqual(scratched(zig, [{ ...word, fixed: true }]), []);
  const m: number[] = []; for (let k = 0; k <= 40; k++) m.push(k * 2.5, 12 + 10 * Math.sin(k), 1);
  assert.deepEqual(scratched(m, [word]), []);
});
test('lines of print are found in reading order, columns apart', () => {
  const w = 600, h = 220, d = new Uint8ClampedArray(w * h * 4).fill(255);
  const words = (x: number, y: number, n: number) => { for (let i = 0; i < n; i++) for (let a = 0; a < 26; a++) for (let j = 0; j < 14; j++) if (a % 5 < 2 || j % 6 < 2) { const k = ((y + j) * w + x + i * 34 + a) * 4; d[k] = d[k + 1] = d[k + 2] = 20; } };
  words(20, 20, 5); words(20, 50, 6); words(330, 20, 4); words(330, 50, 5);
  const found = textLines(toGrey(d, w, h));
  assert.deepEqual(found.map(b => [b.x < 300, b.y]), [[true, 20], [true, 50], [false, 20], [false, 50]]);
  assert.ok(found.every(b => b.w > 100));
});
test('subpages move with their note, and so does the sidebar order', async t => {
  const v = await vault(t);
  await v.create('Plan', 'top'); await v.create('Plan/One', '[[Two]]'); await v.create('Plan/Two', 'x'); await v.create('Other', '[[Plan/One]]');
  await v.saveShelf({ pins: ['Plan/One'], order: { Plan: ['Plan/Two', 'Plan/One'] }, colors: { Plan: 'red', x: 'url(evil)' } as Record<string, string> });
  await v.rename('Plan', 'Work/Goal');
  assert.deepEqual((await v.index()).notes.map(n => n.path), ['Other', 'Work/Goal', 'Work/Goal/One', 'Work/Goal/Two']);
  assert.match((await v.read('Other')).md, /\[\[(One|Work\/Goal\/One)\]\]/);
  const s = await v.shelf();
  assert.deepEqual([s.pins, s.order, s.colors], [['Work/Goal/One'], { 'Work/Goal': ['Work/Goal/Two', 'Work/Goal/One'] }, { 'Work/Goal': 'red' }]);
  await assert.rejects(v.rename('Work/Goal', 'Work/Goal/In'));
});
test('marked lines, cards and ink are listed', async t => {
  const v = await vault(t);
  await v.create('N', '⭐ page', { ...emptyBoard(), items: [{ id: 'c', t: 'card', x: 0, y: 0, w: 9, h: 9, text: '❓ card', c: 'ink' }, { id: 's', t: 'stroke', tool: 'pen', c: 'ink', w: 2, p: [0, 0, 1, 9, 9, 1], mark: '💡' }], ocr: [{ k: 'k', text: 'read ink', conf: 1, x: 0, y: 0, w: 10, h: 10 }] });
  assert.deepEqual((await v.marked()).map(m => [m.icon, m.text]), [['⭐', 'page'], ['❓', 'card'], ['💡', 'read ink']]);
});
test('a locked note hides from everything until its password is given', async t => {
  const v = await vault(t), n = await v.create('Diary', 'secret word ⭐', { ...emptyBoard(), items: [{ id: 'c', t: 'card', x: 0, y: 0, w: 1, h: 1, text: 'hidden card', c: 'ink' }] });
  const s = await v.save('Diary', n.rev, 'secret word again');
  assert.ok(s.rev); assert.equal((await v.versions('Diary')).length, 1);
  const { rev } = await v.lockNote('Diary', 'password1');
  const raw = await fs.readFile(path.join(v.root, 'Diary.md'), 'utf8');
  assert.doesNotMatch(raw, /secret|hidden/);
  await assert.rejects(fs.access(path.join(v.root, 'Diary.ink.json')));
  assert.equal((await v.versions('Diary')).length, 0);
  assert.deepEqual(await v.search('secret'), []); assert.deepEqual(await v.marked(), []);
  const shut = await v.read('Diary');
  assert.deepEqual([shut.md, shut.board.items.length, shut.locked], ['', 0, true]);
  await assert.rejects(v.save('Diary', shut.rev, 'oops'), /own password/);
  await v.replace({ find: 'a', to: 'b', kind: 'text' }, ['Diary']);
  await assert.rejects(v.openNote('Diary', 'wrong password'));
  const open = await v.openNote('Diary', 'password1');
  assert.deepEqual([open.md, open.board.items.length], ['secret word again', 1]);
  const next = await v.saveLocked('Diary', 'password1', rev, 'new text', open.board);
  await assert.rejects(v.saveLocked('Diary', 'wrong password', next.rev, 'x', open.board));
  const stale = await v.saveLocked('Diary', 'password1', rev, 'late text', open.board);
  assert.ok(stale.conflict); assert.equal((await v.openNote(stale.conflict!, 'password1')).md, 'late text');
  await v.rename('Diary', 'Deep/Diary');
  assert.equal((await v.unlockNote('Deep/Diary', 'password1')).md, 'new text');
  assert.equal((await v.search('new text')).length, 1);
});
test('the assistant cannot read or change a locked note', async t => {
  const v = await vault(t); await v.create('Diary', 'secret'); await v.lockNote('Diary', 'password1');
  const before = await fs.readFile(path.join(v.root, 'Diary.md'), 'utf8'), tools = new Tools(v);
  const read = await tools.call('note_read', { note: 'Diary' }).then(r => JSON.stringify(r), e => String(e));
  assert.doesNotMatch(read, /secret|INKMAP LOCKED/);
  await tools.call('note_append', { note: 'Diary', text: 'x' }).catch(() => {});
  assert.equal(await fs.readFile(path.join(v.root, 'Diary.md'), 'utf8'), before);
});
test('pieces of a recording survive and join in order, also encrypted', async t => {
  const v = await vault(t); await v.create('N', ''); await v.encrypt('longpassword');
  const info = { path: 'N', at: 5, type: 'audio/webm' };
  for (let n = 0; n < 11; n++) await v.addSound('abc123', n, Buffer.from(`<${n}>`), info);
  assert.deepEqual(await v.unfinished(), [{ id: 'abc123', parts: 11, ...info }]);
  assert.equal((await v.sound('abc123')).toString(), Array.from({ length: 11 }, (_, n) => `<${n}>`).join(''));
  assert.throws(() => v.addSound('../x', 0, Buffer.alloc(1), info));
  await v.dropSound('abc123'); assert.deepEqual(await v.unfinished(), []);
});
test('recordings from two devices are both kept', () => {
  const r = (id: string): Recording => ({ id, src: 's', at: 1, ms: 2 }), b = (...a: Recording[]): Board => ({ ...emptyBoard(), audio: a });
  assert.deepEqual(mergeBoard(b(r('0'), r('9')), b(r('0'), r('9'), r('1')), b(r('0'), r('2'))).audio?.map(x => x.id).sort(), ['0', '1', '2']);
});
test('attached files keep a safe kind, and picture text is searchable', async t => {
  const v = await vault(t);
  for (const [name, ext] of [['a.docx', 'docx'], ['x.html', 'html'], ['x.svg', 'bin'], ['none', 'bin'], ['../../e.sh', 'sh']]) assert.match(await v.addAsset('application/octet-stream', Buffer.from(name), name), new RegExp(`^assets/[0-9a-f]{16}\\.${ext}$`));
  const src = await v.addAsset('image/png', Buffer.from('png'));
  await v.create('P', `![](${src})`);
  assert.deepEqual((await v.index()).notes[0].unread, [src]);
  await v.addPdfText(src, 'invoice 4711');
  assert.equal((await v.index()).notes[0].unread, undefined);
  assert.equal((await v.search('4711')).length, 1);
});
/** Names and contents in a zip file, read through its directory. */
function unzip(b: Buffer) {
  const out = new Map<string, string>(), end = b.length - 22; assert.equal(b.readUInt32LE(end), 0x06054b50);
  for (let k = 0, at = b.readUInt32LE(end + 16); k < b.readUInt16LE(end + 10); k++) {
    const n = b.readUInt16LE(at + 28), size = b.readUInt32LE(at + 20), from = b.readUInt32LE(at + 42), data = b.subarray(from + 30 + b.readUInt16LE(from + 26), from + 30 + b.readUInt16LE(from + 26) + size);
    out.set(b.subarray(at + 46, at + 46 + n).toString(), (b.readUInt16LE(at + 10) ? inflateRawSync(data) : data).toString()); at += 46 + n;
  }
  return out;
}
test('a backup holds the vault, a notebook export only what it uses', async t => {
  const v = await vault(t), src = await v.addAsset('image/png', Buffer.from('used')); await v.addAsset('image/png', Buffer.from('unused'));
  await v.create('A/Ő', `long ${'x'.repeat(500)} ![](${src})`); await v.create('B', 'b');
  const read = async (g: AsyncIterable<Buffer>) => { const all: Buffer[] = []; for await (const x of g) all.push(x); return unzip(Buffer.concat(all)); };
  assert.equal((await read(zip(v.files()))).size, 4);
  const one = await read(zip(v.notebook('A')));
  assert.deepEqual([...one.keys()].sort(), ['A/Ő.md', src].sort()); assert.equal(one.get(src), 'used');
  const home = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-home-')), to = path.join(home, 'copies'); t.after(() => fs.rm(home, { recursive: true, force: true }));
  await fs.mkdir(to); for (const f of ['inkmap-2020-01-01.zip', 'inkmap-2020-01-02.zip', 'holiday.zip']) await fs.writeFile(path.join(to, f), '');
  const b = new Backups(v, home); await b.set(to, 2);
  const left = await fs.readdir(to); assert.equal(left.length, 3); assert.ok(left.includes('holiday.zip') && !left.includes('inkmap-2020-01-01.zip'));
  await assert.rejects(b.set(path.join(v.root, 'in'), 2), /outside/); await assert.rejects(b.set('relative', 2));
});
test('office files are printed, and impostors refused', { skip: !(await officeReady()) && 'LibreOffice is not installed' }, async () => {
  assert.equal((await officeToPdf('a.csv', Buffer.from('name,price\napple,12\n'))).subarray(0, 5).toString(), '%PDF-');
  await assert.rejects(officeToPdf('a.docx', Buffer.from('#!/bin/sh')), /not a document/); await assert.rejects(officeToPdf('a.sh', Buffer.from('x')));
});

/** Stands in for the visual editor: gives text back as that editor writes it, in the ways that matter here. */
const trip = (md: string) => (md.startsWith('`') ? md : md.replace(/^- /gm, '*   ').replace(/(?<!\\)\*(\w+)\*/g, '_$1_').replace(/(?<=\S)\n(?=[^\s*|>])/g, '  \n').replace(/^3\. /gm, '1.  ').replace(/\\([$#=<>.,!:;(){}|/&%"'~^+-])/g, (m, c) => (c === '<' ? m : c)));
const PAGE = `---
tags: [x]
---

# Title

One [[a_b|c]] and $x_1 * y$
two \\$5 <kbd>K</kbd>


- [ ] task *it*
- b

$$
a \\, b
$$

3. three

\`\`\`js title
[[code]]
\`\`\`
End #a_b
`;
test('a page comes back from the visual editor letter for letter if nothing was edited', () => {
  for (const md of [PAGE, '', 'x', '\n\nx\n\n\n', '- a\n\n* b\n', PAGE.replace(/\n/g, '\r\n'), '[r]: https://e.com\n\nsee [r]']) { const l = load(md, trip); assert.equal(merge(l, l.blocks.flatMap(b => b.norm).join('\n\n')), md); }
});
test('an edit in the visual editor changes only its own block', () => {
  const l = load(PAGE, trip), all = l.blocks.flatMap(b => b.norm);
  assert.deepEqual(all.filter(b => b.startsWith('```')).map(b => b.split('\n')[0]), ['```inkmap', '```inkmap', '````inkmap']);
  assert.ok(l.text.includes('````inkmap\n```js title'));
  const at = (t: string) => all.findIndex(b => b.includes(t)), edit = (t: string, f: (s: string) => string) => merge(l, all.map((b, i) => (i === at(t) ? f(b) : b)).join('\n\n'));
  assert.equal(edit('Title', b => b + '!'), PAGE.replace('# Title', '# Title!'));
  assert.equal(edit('task', b => b.replace('task', 'job')), PAGE.replace('task *it*', 'job _it_'));
  assert.equal(edit('three', b => b.replace('three', 'four')), PAGE.replace('three', 'four'));
  assert.equal(merge(l, [...all.slice(0, 1), 'New \\[\\[a\\_b\\]\\]', ...all.slice(1)].join('\n\n')), PAGE.replace('# Title\n\n', '# Title\n\nNew [[a_b]]\n\n'));
  // Text marked in the visual editor: it puts a backslash before a sign that starts a piece of text.
  assert.equal(merge(l, [...all.slice(0, 1), "==**Pump**\\== runs", ...all.slice(1)].join("\n\n")), PAGE.replace("# Title\n\n", "# Title\n\n==**Pump**== runs\n\n"));
  assert.equal(merge(l, all.filter((_, i) => i !== at('Title')).join('\n\n')), PAGE.replace('# Title\n\n', ''));
  assert.equal(merge(l, ''), PAGE.slice(0, PAGE.indexOf('\n# Title')));
});
test('signs of InkMap are put back in text the visual editor wrote', () => {
  const none = new Set<string>();
  for (const [a, b] of [['\\[\\[A\\_b#C d|e\\]\\]', '[[A_b#C d|e]]'], ['!\\[\\[p.png\\]\\]', '![[p.png]]'], ['$x\\_1 \\\\frac{1}{2}$', '$x_1 \\frac{1}{2}$'], ['#a\\_b c', '#a_b c'], ['\\==x== y', '==x== y'], ['> \\[!tip\\]  \n> x', '> [!tip]\n> x'], ['a\\_b 2 \\* 3', 'a_b 2 * 3'],
    ['`\\[\\[x\\]\\]`', '`\\[\\[x\\]\\]`'], ['\\*not stress\\*', '\\*not stress\\*'], ['*   a\n    *   b', '- a\n    - b'], ['\\<b> as text', '\\<b> as text']]) assert.equal(restore(a, none), b, a);
  assert.equal(restore('\\<b\\_x> t', new Set(['<b_x>'])), '<b_x> t');
});
test('columns keep how they are aligned', () => {
  const md = '| a | b |\n|:-:|--:|\n| 1 | 2 |\n', l = load(md, s => s.replace('|:-:|--:|', '| --- | --- |'));
  assert.match(merge(l, l.text.replace('|:-:|--:|', '| --- | --- |').replace('1', '9')), /\| :-: \| --: \|\n\| 9 /);
});
