import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { cleanName, fontCss } from '../src/fonts.ts';
import type { FolderList, NoteData, Status } from '../src/types.ts';

const port = 4700 + (process.pid % 40) + 300, home = `http://localhost:${port}`;
async function start(d: string, args: string[]): Promise<ChildProcess> {
  const p = spawn(process.execPath, ['server/main.ts', '--port', String(port), ...args], { env: { ...process.env, INKMAP_VAULT: '', XDG_DATA_HOME: path.join(d, 'x') } });
  await new Promise<void>((ok, no) => { p.stdout!.once('data', () => ok()); p.stderr!.once('data', e => no(new Error(String(e)))); p.once('exit', () => no(new Error('ended'))); });
  return p;
}
const end = (p: ChildProcess) => new Promise(ok => { p.once('exit', ok); p.kill(); });
const call = async <T>(method: string, url: string, body?: unknown, seat = ''): Promise<{ status: number; data: T }> => { const r = await fetch(home + url, { method, headers: { 'x-inkmap': '1', ...(seat && { 'x-inkmap-vault': seat }) }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, data: await r.json() as T }; };

test('the notes folder can be changed while InkMap runs, and stays chosen', async () => {
  const d = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-')), a = path.join(d, 'a'), b = path.join(d, 'repo', 'b');
  await fs.mkdir(path.join(d, 'repo', '.git'), { recursive: true }); await fs.writeFile(path.join(d, 'repo', '.git', 'HEAD'), 'ref: refs/heads/notes/main\n'); await fs.mkdir(b); await fs.writeFile(path.join(b, 'There.md'), 'here already');
  let p = await start(d, ['--vault', a, '--no-examples']);
  try {
    const one = (await call<Status>('GET', '/api/status')).data; assert.equal(one.vault, a); assert.equal(one.folder.given, true); assert.equal(one.folder.git, null);
    const n = (await call<NoteData>('POST', '/api/note', { path: 'First', md: 'x' }, one.seat)).data;
    const list = (await call<FolderList>('GET', '/api/folders?path=' + encodeURIComponent(d))).data; assert.deepEqual(list.dirs, [{ name: 'a', git: false }, { name: 'repo', git: true }]); assert.equal(list.up, path.dirname(d));
    for (const [bad, status] of [['relative', 400], ['/', 400], [homedir(), 400], [path.join(d, 'none'), 404], [path.join(b, 'There.md'), 400], [path.join(d, 'x', 'inkmap'), 400], ['', 400]] as const) assert.equal((await call('PUT', '/api/folder', { path: bad })).status, status, bad);
    assert.equal((await fetch(home + '/api/folder', { method: 'PUT', body: '{}' })).status, 403);
    assert.equal((await call('PUT', '/api/folder', { path: b })).status, 200);
    const two = (await call<Status>('GET', '/api/status')).data; assert.equal(two.vault, b); assert.notEqual(two.seat, one.seat); assert.deepEqual(two.folder.git, { root: path.join(d, 'repo'), branch: 'notes/main' }); assert.deepEqual(two.folder.recent, [a]);
    // A window that still shows the first folder can neither read nor write here.
    assert.equal((await call('PUT', '/api/note', { path: 'First', rev: n.rev, md: 'late' }, one.seat)).status, 409); assert.equal((await call('GET', '/api/index', undefined, one.seat)).status, 409);
    assert.deepEqual((await fs.readdir(b)).filter(f => !f.startsWith('.')), ['There.md']); assert.equal(await fs.readFile(path.join(a, 'First.md'), 'utf8'), 'x');
    assert.equal((await call<NoteData>('GET', '/api/note?path=There', undefined, two.seat)).data.md, 'here already');
    await end(p); p = await start(d, []);
    assert.equal((await call<Status>('GET', '/api/status')).data.vault, b); assert.deepEqual((await fs.readdir(b)).filter(f => !f.startsWith('.')), ['There.md'], 'no examples are added');
    assert.equal((await call('PUT', '/api/folder', { path: path.join(d, 'new', 'one'), make: true })).status, 200); assert.ok((await fs.stat(path.join(d, 'new', 'one'))).isDirectory());
    await end(p); await fs.rename(path.join(d, 'new'), path.join(d, 'gone'));
    await assert.rejects(start(d, []), /is not there/); await assert.rejects(fs.stat(path.join(d, 'new')), 'a missing disk is not replaced by an empty folder');
  } finally { if (p.exitCode === null && p.signalCode === null) await end(p); await fs.rm(d, { recursive: true, force: true }); }
});
test('a font name cannot leave its quotes', () => {
  assert.equal(cleanName('  Atkinson   Hyperlegible '), 'Atkinson Hyperlegible'); assert.equal(fontCss('=A"; } * { color: red', 'read'), '"A * color: red", Georgia, serif');
  assert.equal(fontCss('', 'ui'), ''); assert.equal(fontCss('nothing', 'ui'), ''); assert.match(fontCss('mono', 'read'), /monospace/); assert.equal(fontCss('=', 'read'), '');
});
