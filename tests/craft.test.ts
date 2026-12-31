// The editors of the Craft family: which file each opens, and that only files of a build are served.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { CRAFT, craftFor, fileName, saveAsName } from '../src/craft.ts';

test('each kind of file has its editor, and names from an editor are made safe', () => {
  assert.deepEqual(['Report.DOCX', 'old.doc', 'a.odt', 'Budget.xlsx', 'Talk.pptx', 'scan.pdf', 'notes.md', 'picture.png', 'no ending'].map(craftFor), ['wordcraft', 'wordcraft', 'wordcraft', 'gridcraft', 'deckcraft', 'pdfcraft', null, null, null]);
  assert.ok(Object.values(CRAFT).every(c => c.name && c.exts.length));
  assert.deepEqual([fileName('docs/Talk.pptx', 'x'), fileName('..\\..\\evil<>.xlsx', 'x'), fileName('', 'Fallback.docx'), fileName(7, 'F.pdf')], ['Talk.pptx', 'evil .xlsx', 'Fallback.docx', 'F.pdf']);
});
test('an editor is served from its build and nothing outside it is given out', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-craft-')); process.env.XDG_DATA_HOME = dir; t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const { craftFile, craftRoot, craftState, CRAFT_CSP } = await import('../server/craft.ts');
  assert.equal(await craftRoot('gridcraft') === null || (await craftRoot('gridcraft'))!.includes('externals'), true);
  const root = path.join(dir, 'inkmap', 'craft', 'gridcraft'); await fs.mkdir(path.join(root, 'assets'), { recursive: true });
  await fs.writeFile(path.join(root, 'index.html'), '<html>'); await fs.writeFile(path.join(root, 'assets', 'app.wasm'), 'w'); await fs.writeFile(path.join(dir, 'inkmap', 'secret.txt'), 's');
  assert.equal(await craftRoot('gridcraft'), root); assert.equal((await craftState()).gridcraft, true); assert.equal(await craftRoot('evilcraft'), null);
  assert.deepEqual([(await craftFile('gridcraft', ''))?.ext, (await craftFile('gridcraft', 'index.html'))?.ext, (await craftFile('gridcraft', 'assets/app.wasm'))?.ext], ['html', 'html', 'wasm']);
  for (const bad of ['../secret.txt', '..%2F..%2Fsecret.txt', 'assets/../../secret.txt', '%2e%2e/secret.txt', 'missing.js', 'assets', '%00', '%E0%A4%A']) assert.equal(await craftFile('gridcraft', bad), null, bad);
  assert.equal(await craftFile('nothere', 'index.html'), null); assert.match(CRAFT_CSP, /frame-ancestors 'self'/); assert.match(CRAFT_CSP, /wasm-unsafe-eval/);
});

test('a name typed for Save As keeps the ending of the file, and nothing typed saves nothing', () => {
  assert.deepEqual([saveAsName('Letter 2027', 'letter.docx'), saveAsName('copy.docx', 'letter.docx'), saveAsName('as.pdf', 'letter.docx'), saveAsName('  ', 'letter.docx'), saveAsName(null, 'letter.docx'), saveAsName('a/b/c', 'x.xlsx')],
    ['Letter 2027.docx', 'copy.docx', 'as.pdf', '', '', 'c.xlsx']);
});
