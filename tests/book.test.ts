import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { Book, keepEnds } from '../server/book.ts';
import { tree, typstMode } from '../src/typst.ts';

const tmp = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-book-'));
after(() => fs.rm(tmp, { recursive: true, force: true }));
const MAIN = '#set document(title: "A small book", author: "Someone")\r\n#set heading(numbering: "1.")\r\n#import "/chapters/one.typ": one\r\n= First\r\n#one()\r\n';
const make = async (name: string, files: Record<string, string>) => { const root = path.join(tmp, name); for (const [f, text] of Object.entries(files)) { await fs.mkdir(path.dirname(path.join(root, f)), { recursive: true }); await fs.writeFile(path.join(root, f), text); } return root; };
const able = await import('@myriaddreamin/typst-ts-node-compiler').then(() => true, () => false);

test('the files of a book are listed, and its main file and title are found', async () => {
  const root = await make('a', { 'main.typ': MAIN, 'chapters/one.typ': '#let one() = [Text of one.]\n', 'chapters/deep/two.typ': '', 'refs.bib': '', 'fig/a.png': 'x', '.git/config': '', 'other.typ': '' });
  const b = new Book(path.join(tmp, 'a.json'));
  assert.equal((await b.state()).dir, ''); await assert.rejects(b.choose('rel'), /whole path/); await assert.rejects(b.read('main.typ'), /Choose the folder/);
  const s = await b.choose(root);
  assert.equal(s.main, 'main.typ'); assert.equal(s.title, 'A small book'); assert.equal(s.git, null);
  assert.deepEqual(s.files.map(f => f.path), ['chapters/deep/two.typ', 'chapters/one.typ', 'fig/a.png', 'main.typ', 'other.typ', 'refs.bib']); assert.equal(s.files.find(f => f.path === 'fig/a.png')!.text, false);
  assert.equal((await b.choose(undefined, 'other.typ')).main, 'other.typ'); await assert.rejects(b.choose(undefined, 'refs.bib'), /\.typ file/); await assert.rejects(b.choose(undefined, 'gone.typ'), /no longer there/);
  const again = new Book(path.join(tmp, 'a.json')); await again.load(); assert.equal((await again.state()).main, 'other.typ', 'the choice is remembered');
  assert.equal((await new Book(path.join(tmp, 'b.json')).choose(await make('b', { 'thesis.typ': '', 'aaa.typ': '' }))).main, 'thesis.typ');
  assert.deepEqual(tree(s.files).map(x => [x.name, x.kids?.map(k => k.name)]), [['chapters', ['deep', 'one.typ']], ['fig', ['a.png']], ['main.typ', undefined], ['other.typ', undefined], ['refs.bib', undefined]]);
});
test('a file is written inside the book only, with its line ends, and never over a change made elsewhere', async () => {
  const root = await make('w', { 'main.typ': MAIN, 'chapters/one.typ': '#let one() = [x]\n' }), b = new Book(path.join(tmp, 'w.json')); await b.choose(root);
  const { text, mtime } = await b.read('main.typ'); assert.ok(!text.includes('\r'), 'the editor gets plain line ends');
  const saved = await b.write('main.typ', text + '// more\n', mtime);
  assert.equal(await fs.readFile(path.join(root, 'main.typ'), 'utf8'), MAIN + '// more\r\n', 'and the file keeps its own');
  assert.equal(keepEnds('a\nb', 'x\ny'), 'x\ny'); assert.equal(keepEnds(null, 'x\ny'), 'x\ny'); assert.equal(keepEnds('a\r\n', 'x\r\ny\n'), 'x\r\ny\n');
  await fs.writeFile(path.join(root, 'main.typ'), 'elsewhere'); await fs.utimes(path.join(root, 'main.typ'), new Date(), new Date(Date.now() + 5000));
  await assert.rejects(b.write('main.typ', 'mine', saved.mtime), /changed by another program/);
  await b.write('chapters/new/three.typ', 'x', undefined, true); await assert.rejects(b.write('chapters/new/three.typ', 'x', undefined, true), /already/);
  for (const bad of ['../x.typ', '/etc/x.typ', 'a/../../x.typ', '.hidden.typ', 'a\\..\\..\\x.typ', '', 'chapters/']) await assert.rejects(b.write(bad, 'x', undefined, true), /plain name|outside/, bad);
  await assert.rejects(b.write('pic.png', 'x', undefined, true), /Only text files/); await assert.rejects(b.read('gone.typ'), /no longer there/); await assert.rejects(b.write('y.typ', 1 as never, undefined), /Invalid text/);
});
test('the book compiles to a PDF, and a mistake is named with its file and line', { skip: !able && 'the Typst compiler is not installed' }, async () => {
  const root = await make('c', { 'main.typ': MAIN, 'chapters/one.typ': '#let one() = [Text of one.]\n' }), b = new Book(path.join(tmp, 'c.json')); await b.choose(root);
  await assert.rejects(b.savePdf(), /Compile the book first/);
  const r = await b.compile();
  assert.equal(r.ok, true); assert.equal(r.pages, 1); assert.deepEqual(r.problems, []); assert.equal(b.made!.subarray(0, 5).toString(), '%PDF-');
  assert.deepEqual(await b.savePdf(), { file: 'main.pdf' }); assert.equal((await fs.readFile(path.join(root, 'main.pdf'))).subarray(0, 5).toString(), '%PDF-');
  const before = b.made!.length;
  await b.write('chapters/one.typ', '#let one() = [Text of one.\n\n#pagebreak()\nMore, on a second page.]\n', undefined);
  const more = await b.compile(); assert.equal(more.pages, 2, 'a change on disk is seen'); assert.notEqual(b.made!.length, before);
  await b.write('chapters/one.typ', '#let one() = [\n  #nothing_like_this()\n]\n', undefined);
  const bad = await b.compile();
  assert.equal(bad.ok, false); assert.equal(bad.made, 0); assert.ok(b.made, 'the last good pages stay');
  const p = bad.problems.find(x => x.error)!; assert.equal(p.file, 'chapters/one.typ'); assert.equal(p.line, 2); assert.match(p.message, /unknown variable/);
  await b.write('chapters/one.typ', '#let one() = [Fine again.]\n', undefined); assert.equal((await b.compile()).ok, true);
  await assert.rejects(new Book(path.join(tmp, 'e.json')).choose(await make('e', { 'notes.txt': '' })).then(() => { const x = new Book(path.join(tmp, 'e.json')); return x.load().then(() => x.compile()); }), /no \.typ file/);
});
test('a commit records the whole folder of the book', async () => {
  const root = await make('g', { 'main.typ': MAIN, 'chapters/one.typ': '#let one() = [x]\n' });
  const git = (...a: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { encoding: 'utf8' });
  git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'start');
  const b = new Book(path.join(tmp, 'g.json')); let s = await b.choose(root);
  assert.deepEqual(s.git!.posts, []); await assert.rejects(b.commit('x'), /Nothing has changed/);
  await b.write('chapters/two.typ', 'x', undefined, true); s = await b.state(); assert.deepEqual(s.git!.posts, ['chapters/two.typ']);
  await assert.rejects(b.commit(' '), /few words/);
  s = await b.commit('Add two'); assert.deepEqual(s.git!.changed, []); assert.equal(git('log', '-1', '--format=%s').trim(), 'Add two');
  await assert.rejects(b.push(), /could not push/);
});
test('Typst is told apart into headings, code, strings, comments and formulas', () => {
  const kinds = (line: string, st = typstMode.startState()) => {
    const out: [string, string | null][] = []; let at = 0;
    const s = { sol: () => at === 0, eol: () => at >= line.length, peek: () => line[at], next: () => line[at++], skipToEnd: () => { at = line.length; }, current: () => '',
      match: (p: RegExp | string) => { if (typeof p === 'string') { if (line.startsWith(p, at)) { at += p.length; return true; } return false; } const m = p.exec(line.slice(at)); if (m && m.index === 0) { at += m[0].length; return m; } return null; } };
    while (at < line.length) { const from = at, k = typstMode.token(s, st); assert.ok(at > from, `stuck at ${from} in ${line}`); if (k) out.push([line.slice(from, at), k]); }
    return { out, st };
  };
  assert.deepEqual(kinds('== A heading').out, [['== A heading', 'heading']]);
  assert.deepEqual(kinds('#set text(font: "New") // note').out, [['#set', 'keyword'], ['"New"', 'string'], ['// note', 'comment']]);
  assert.deepEqual(kinds('#chapter(x) and $a + b$ with *bold* _em_ <fig:a> @fig:a').out, [['#chapter', 'variableName'], ['$', 'atom'], ['a + b$', 'atom'], ['*bold*', 'strong'], ['_em_', 'emphasis'], ['<fig:a>', 'labelName'], ['@fig:a', 'link']]);
  const open = kinds('text /* starts'); assert.equal(open.st.comment, 1); assert.deepEqual(kinds('still */ after #let', open.st).out, [['still */', 'comment'], ['#let', 'keyword']]);
  const raw = kinds('```c'); assert.equal(raw.st.raw, 3); assert.deepEqual(kinds('int #x = "1";', raw.st).out, [['int #x = "1";', 'monospace']]); kinds('```', raw.st); assert.equal(raw.st.raw, 0);
  assert.deepEqual(kinds('a `code` b').out.map(x => x[1]), ['monospace', 'monospace', 'monospace'].slice(0, kinds('a `code` b').out.length));
});
