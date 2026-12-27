import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parseLinks, replacer, rewriteLinks } from '../src/links.ts';
import { emptyBoard, type Board, type Item } from '../src/types.ts';
import { Idle } from '../server/idle.ts';
import { Vault } from '../server/vault.ts';

type T = { after(f: () => Promise<void> | void): void };
const tmp = async (t: T) => { const d = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-test-')); t.after(() => fs.rm(d, { recursive: true, force: true })); return d; };
const card = (id: string, text = id): Item => ({ id, t: 'card', x: 0, y: 0, w: 1, h: 1, c: 'ink', text });
const board = (...items: Item[]): Board => ({ ...emptyBoard(), items });

test('replacing leaves note links and addresses alone', () => {
  const r = replacer({ kind: 'text', find: 'hand', to: '$& kéz' })('Hand [[Hand|hand]] ![](assets/hand.png) handle');
  assert.equal(r.text, '$& kéz [[Hand|$& kéz]] ![](assets/hand.png) $& kézle'); assert.equal(r.count, 3);
  assert.equal(replacer({ kind: 'text', find: 'Út', to: 'X', word: true, matchCase: true })('Út Útja út (Út)').text, 'X Útja út (X)');
  assert.equal(replacer({ kind: 'text', find: 'a.b*[', to: '' })('a.b*[ aXb').text, ' aXb');
  assert.throws(() => replacer({ kind: 'text', find: '', to: 'x' }));
});
test('renaming a tag takes the tags below it and skips code and longer names', () => {
  const r = replacer({ kind: 'tag', find: '#terv', to: 'plan' })('#terv, #Terv/ház #terve x#terv `#terv`\n#terv\n```\n#terv\n```');
  assert.equal(r.text, '#plan, #plan/ház #terve x#terv `#terv`\n#plan\n```\n#terv\n```'); assert.equal(r.count, 3);
  assert.throws(() => replacer({ kind: 'tag', find: 'a', to: 'two words' }));
});
test('links with an alias inside tables are followed and renamed', () => {
  const row = '| [[Hand\\|kéz]] | [[B#x\\|b]] |';
  assert.deepEqual(parseLinks(row), ['Hand', 'B']); assert.equal(rewriteLinks(row, t => (t === 'Hand' ? 'Arm' : null)), '| [[Arm\\|kéz]] | [[B#x\\|b]] |');
});
test('replacing across notes previews first, changes only chosen notes and can be undone', async t => {
  const d = await tmp(t), v = new Vault(d), ink = board({ ...card('a', 'old card'), label: 'old label' });
  await v.create('A', 'old old', ink); await v.create('B', 'old'); await v.create('C', 'new'); await v.create('D', 'old'); await fs.writeFile(path.join(d, 'D.ink.json'), '{');
  const o = { kind: 'text' as const, find: 'old', to: 'fresh' };
  assert.deepEqual((await v.replace(o)).map(c => [c.path, c.count]), [['A', 4], ['B', 1]]); assert.equal((await v.read('A')).md, 'old old');
  await v.replace(o, ['A']);
  const a = await v.read('A'); assert.equal(a.md, 'fresh fresh'); assert.deepEqual([(a.board.items[0] as { text: string }).text, a.board.items[0].label], ['fresh card', 'fresh label']);
  assert.equal((await v.read('B')).md, 'old'); assert.equal(await fs.readFile(path.join(d, 'D.md'), 'utf8'), 'old');
  const [was] = await v.versions('A'); assert.equal((await v.revert('A', was.at)).md, 'old old');
});
test('a recovery key sets a new password and survives password changes', async t => {
  const d = await tmp(t), v = new Vault(d); await v.create('A', 'text'); await v.encrypt('first password');
  await assert.rejects(v.recover('AAAAA', 'other password'), /no recovery key/); await assert.rejects(v.newRecovery('nope nope'), /Wrong password/);
  const old = await v.newRecovery('first password'), code = await v.newRecovery('first password');
  assert.match(code, /^([0-9A-HJKMNP-TV-Z]{5}-){4}[0-9A-HJKMNP-TV-Z]{5}$/); assert.ok(!(await fs.readFile(path.join(d, '.inkmap/vault.json'), 'utf8')).includes(code.slice(0, 5) + '-'));
  await v.changePassword('first password', 'second password'); v.forget();
  await assert.rejects(v.recover(old, 'third password'), /Wrong recovery key/); await assert.rejects(v.recover(code, 'short'), /8 characters/);
  await v.recover(' ' + code.toLowerCase().replaceAll('0', 'o').replaceAll('1', 'l').replaceAll('-', ' '), 'third password');
  await assert.rejects(v.unlock('second password')); await v.unlock('third password'); assert.equal((await v.read('A')).md, 'text');
});
test('an idle encrypted vault locks, a used or plain one does not', async t => {
  const d = await tmp(t), v = new Vault(d), file = path.join(d, 'settings.json'), i = new Idle(v, () => false, file), now = Date.now(); await v.create('A', 'x');
  await i.set(5); await i.check(now + 1e9); assert.equal(await v.state(), 'plain');
  await v.encrypt('correct horse'); i.touch(now); await i.check(now + 4 * 60_000); assert.equal(await v.state(), 'open');
  await i.check(now + 5 * 60_000); assert.equal(await v.state(), 'locked');
  await v.unlock('correct horse'); await i.set(0); await i.check(now + 1e9); assert.equal(await v.state(), 'open');
  await assert.rejects(i.set(-1)); await assert.rejects(i.set('5')); assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).autoLock, 0);
});
for (const secret of [false, true]) test(`Syncthing copies can be settled in ${secret ? 'an encrypted' : 'a plain'} vault`, async t => {
  const d = await tmp(t), v = new Vault(d); await v.create('N/A', 'mine', board(card('a'), card('m')));
  if (secret) await v.encrypt('correct horse');
  // Build each copy the way Syncthing does: same bytes as another device's file, renamed.
  const store = v.secret, clash = async (rel: string, data: string, tag: string) => {
    const at = `.sync-conflict-20261227-10203${tag}-ABCDEF7`;
    if (!store) { await fs.writeFile(path.join(d, rel.replace(/(\.[^.]+)$/, at + '$1')), data); return; }
    const id = (store as unknown as { find(r: string): string }).find(rel); await fs.writeFile(path.join(d, `data/${id.slice(0, 2)}/${id}${at}.bin`), store.seal(id, rel, Buffer.from(data)));
  };
  const theirs = JSON.stringify(board(card('a'), card('t')));
  await clash('N/A.md', 'theirs', '1'); await clash('N/A.md', 'third', '2'); await clash('N/A.md', 'fourth', '3'); await clash('N/A.ink.json', theirs, '4');
  assert.deepEqual((await v.index()).notes.map(n => n.path), ['N/A']); assert.equal((await v.index()).clashes, 4);
  if (!secret) await assert.rejects(v.encrypt('correct horse'), /conflicting copies/);
  const by = async (text: string) => { for (const c of await v.clashes()) if (c.kind === 'md' && (await v.clashed(c.file)).md === text) return c.file; throw new Error('missing'); };
  assert.equal((await v.settle(await by('theirs'), 'both')).path, 'N/A (conflict 2026-12-27)'); assert.equal((await v.read('N/A (conflict 2026-12-27)')).md, 'theirs');
  await v.settle(await by('third'), 'take'); assert.equal((await v.read('N/A')).md, 'third');
  await new Promise(r => setTimeout(r, 5));
  await v.settle(await by('fourth'), 'discard'); assert.equal((await v.read('N/A')).md, 'third'); assert.equal((await v.version('N/A', (await v.versions('N/A'))[0].at)).md, 'fourth');
  const ink = (await v.clashes())[0]; assert.equal(ink.kind, 'ink'); await v.settle(ink.file, 'combine');
  assert.deepEqual((await v.read('N/A')).board.items.map(i => i.id).sort(), ['a', 'm', 't']); assert.equal((await v.index()).clashes, 0);
  await assert.rejects(v.settle('../x', 'take'), /gone/);
});
