// Chat and writing together, through a running InkMap with two windows that each keep a line open.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ChangeSet } from '@codemirror/state';
import { channelId, cleanChannels, directId, parts, shownName, unread, visibleTo } from '../src/chat.ts';
import { diff, Mine, toText } from '../src/livetext.ts';

test('channels, conversations and the parts of a message', () => {
  assert.deepEqual([channelId(' Árvíz & Tűz! '), directId(['Béla', 'Anna Kovács']), directId(['Anna Kovács', 'Béla', 'béla'])], ['arviz-tuz', 'dm-anna-kovacs--bela', 'dm-anna-kovacs--bela']);
  const all = cleanChannels([{ id: 'dev', name: ' Dev ', made: 5 }, { id: 'dev', name: 'Twice' }, { id: 'Bad Id', name: 'x' }, { id: 'dm-anna--bela', name: 'Anna, Béla', members: ['Anna', 'Béla', 'Anna'] }, { id: 'solo', name: 'Solo', members: ['Anna'] }, null]);
  assert.deepEqual(all.map(c => [c.id, c.name, c.members]), [['general', 'General', undefined], ['dev', 'Dev', undefined], ['dm-anna--bela', 'Anna, Béla', ['Anna', 'Béla']], ['solo', 'Solo', undefined]]);
  assert.deepEqual(visibleTo(all, 'béla').map(c => c.id), ['general', 'dev', 'dm-anna--bela', 'solo']); assert.deepEqual(visibleTo(all, 'Zoé').map(c => c.id), ['general', 'dev', 'solo']); assert.equal(visibleTo(all, '').length, 3);
  assert.equal(shownName(all[2], 'Anna'), 'Béla'); assert.equal(shownName(all[1], 'Anna'), 'Dev');
  assert.deepEqual(parts('See [[Plan]] and IM-12, @Anna: https://example.org/a?b=1. Not LINK-3x or a@b.hu'), [{ t: 'text', v: 'See ' }, { t: 'note', v: 'Plan' }, { t: 'text', v: ' and ' }, { t: 'key', v: 'IM-12' }, { t: 'text', v: ', ' }, { t: 'mention', v: 'Anna' }, { t: 'text', v: ': ' }, { t: 'url', v: 'https://example.org/a?b=1' }, { t: 'text', v: '. Not LINK-3x or a@b.hu' }]);
  assert.equal(unread([{ id: '1', who: 'Anna', at: 5, text: 'a' }, { id: '2', who: 'Béla', at: 9, text: 'b' }, { id: '3', who: 'anna', at: 12, text: 'c' }], 4, 'Anna'), 1);
});
test('two windows chat and write one note together, and the file holds what both wrote', async t => {
  const d = await fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-live-')), port = 6200 + Math.floor(Math.random() * 1500);
  const p = spawn(process.execPath, ['server/main.ts', '--vault', path.join(d, 'v'), '--port', String(port), '--no-examples'], { env: { ...process.env, XDG_DATA_HOME: path.join(d, 'x') } });
  let out = ''; for (const s of [p.stdout, p.stderr]) s.on('data', x => { out += x; });
  const stop: AbortController[] = []; t.after(async () => { for (const s of stop) s.abort(); p.kill(); await fs.rm(d, { recursive: true, force: true }); });
  for (let i = 0; i < 600 && !out.includes('Vault'); i++) await new Promise(r => setTimeout(r, 50));
  const call = async (method: string, at: string, b?: unknown) => { const r = await fetch(`http://localhost:${port}${at}`, { method, headers: { 'x-inkmap': '1', 'content-type': 'application/json' }, body: b === undefined ? undefined : JSON.stringify(b) }); return { status: r.status, body: await r.json() as any }; };
  /** A window: its open line, and everything that came down it. */
  const win = async (id: string, name: string) => {
    const got: any[] = [], ac = new AbortController(); stop.push(ac);
    const r = await fetch(`http://localhost:${port}/events?client=${id}&name=${name}`, { headers: { 'x-inkmap': '1' }, signal: ac.signal }); assert.equal(r.status, 200); assert.match(r.headers.get('content-type')!, /event-stream/);
    void (async () => { const dec = new TextDecoder(); let buf = ''; try { for await (const c of r.body as any) { buf += dec.decode(c, { stream: true }); let k; while ((k = buf.indexOf('\n\n')) >= 0) { const line = buf.slice(0, k); buf = buf.slice(k + 2); if (line.startsWith('data: ')) got.push(JSON.parse(line.slice(6))); } } } catch { /* closed */ } })();
    const wait = async (f: (e: any) => boolean, what: string) => { for (let i = 0; i < 200; i++) { const e = got.find(f); if (e) return e; await new Promise(r => setTimeout(r, 25)); } throw new Error(`${id} never heard: ${what}; it heard ${JSON.stringify(got)}`); };
    await wait(e => e.t === 'hello', 'hello');
    return { id, name, got, wait, close: () => ac.abort() };
  };
  assert.equal((await fetch(`http://localhost:${port}/events?client=window-anna`)).status, 400, 'no line without the header');
  const a = await win('window-anna', 'Anna'), b = await win('window-bela', 'Béla');

  // Chat: a message reaches both, is kept, and a conversation between two is made once.
  assert.deepEqual((await call('GET', '/api/chat')).body.channels.map((c: any) => c.id), ['general']);
  const sent = (await call('POST', '/api/chat/send', { channel: 'general', who: 'Anna', text: ' Hello @Béla, see IM-3 \r\n' })).body;
  assert.deepEqual([sent.who, sent.text], ['Anna', 'Hello @Béla, see IM-3']);
  for (const w of [a, b]) assert.equal((await w.wait(e => e.t === 'chat' && e.message.id === sent.id, 'the message')).channel, 'general');
  assert.equal((await call('POST', '/api/chat/send', { channel: 'general', who: '', text: 'x' })).status, 400); assert.equal((await call('POST', '/api/chat/send', { channel: 'nowhere', who: 'Anna', text: 'x' })).status, 404);
  const dm = (await call('POST', '/api/chat/channel', { members: ['Béla', 'Anna'] })).body; assert.equal(dm.id, 'dm-anna--bela'); assert.equal((await call('POST', '/api/chat/channel', { members: ['Anna', 'Béla'] })).body.made, dm.made);
  assert.equal((await call('POST', '/api/chat/channel', { name: 'Dev' })).body.id, 'dev'); assert.equal((await call('POST', '/api/chat/channel', { name: 'dev' })).status, 409);
  await call('POST', '/api/chat/send', { channel: dm.id, who: 'Béla', text: 'Between us' });
  assert.deepEqual((await call('GET', `/api/chat/messages?channel=${dm.id}`)).body.messages.map((m: any) => m.text), ['Between us']);
  await call('POST', '/api/chat/remove', { channel: 'general', id: sent.id }); await b.wait(e => e.t === 'chat-gone' && e.id === sent.id, 'the removal');
  assert.deepEqual((await call('GET', '/api/chat/messages?channel=general')).body.messages, []);
  assert.match(await fs.readFile(path.join(d, 'v/.inkmap/chat/dm-anna--bela.json'), 'utf8'), /Between us/);

  // A window without an open line is not listed, however late its word arrives.
  assert.deepEqual((await call('POST', '/api/live/open', { client: 'window-gone1', path: 'Nowhere', name: 'Ghost' })).body.peers, []);
  // Writing together begins when the second window opens the same note.
  await call('POST', '/api/note', { path: 'Plan', md: 'One.\nTwo.\n' });
  assert.deepEqual((await call('POST', '/api/live/open', { client: a.id, path: 'Plan', name: 'Anna' })).body.peers.length, 1);
  assert.equal((await a.wait(e => e.t === 'together', 'who is here')).live, false);
  await call('POST', '/api/live/open', { client: b.id, path: 'Plan', name: 'Béla' });
  const both = await a.wait(e => e.t === 'together' && e.peers.length === 2, 'the second window'); assert.equal(both.live, true); assert.deepEqual(both.peers.map((x: any) => x.name).sort(), ['Anna', 'Béla']);
  const ja = (await call('POST', '/api/live/join', { client: a.id, path: 'Plan' })).body, jb = (await call('POST', '/api/live/join', { client: b.id, path: 'Plan' })).body;
  assert.deepEqual([ja.text, ja.version, jb.version], ['One.\nTwo.\n', 0, 0]);
  const ma = new Mine(ja.text, 0, a.id), mb = new Mine(jb.text, 0, b.id);
  let shownA = ja.text, shownB = jb.text;
  const type = (m: Mine, next: string) => { m.local(next); return m.toSend(); };
  // Both type at once on the same version: one is taken, the other is told to wait for the first.
  const sa = type(ma, 'One, by Anna.\nTwo.\n')!, sb = type(mb, 'One.\nTwo, by Béla.\n')!; shownA = 'One, by Anna.\nTwo.\n'; shownB = 'One.\nTwo, by Béla.\n';
  assert.deepEqual((await call('POST', '/api/live/change', { client: a.id, path: 'Plan', ...sa })).body, { ok: true, version: 1 });
  assert.deepEqual((await call('POST', '/api/live/change', { client: b.id, path: 'Plan', ...sb })).body, { ok: false, version: 1 }); mb.refused();
  const first = await b.wait(e => e.t === 'live' && e.version === 1, 'the change of the other'); assert.equal(first.client, a.id);
  shownB = mb.receive(first)!.apply(toText(shownB)).toString(); assert.equal(ma.receive(await a.wait(e => e.t === 'live' && e.version === 1, 'its own change')), null);
  assert.equal(shownB, 'One, by Anna.\nTwo, by Béla.\n');
  assert.deepEqual((await call('POST', '/api/live/change', { client: b.id, path: 'Plan', ...mb.toSend()! })).body, { ok: true, version: 2 });
  shownA = ma.receive(await a.wait(e => e.t === 'live' && e.version === 2, 'the second change'))!.apply(toText(shownA)).toString();
  assert.equal(shownA, shownB); assert.equal(ma.text, shownA);
  // The file follows a moment later, and at once when asked.
  await call('POST', '/api/live/save', { path: 'Plan' }); assert.equal((await call('GET', '/api/note?path=Plan')).body.md, 'One, by Anna.\nTwo, by Béla.\n');
  // A window that missed something asks for it; a change by something outside the session reaches those in it.
  assert.deepEqual((await call('GET', `/api/live/since?client=${a.id}&path=Plan&version=1`)).body.updates.map((u: any) => u.version), [2]);
  const disk = (await call('GET', '/api/note?path=Plan')).body; await call('PUT', '/api/note', { path: 'Plan', rev: disk.rev, md: disk.md + 'Three, from elsewhere.\n' });
  const outside = await a.wait(e => e.t === 'live' && e.version === 3, 'the change from outside'); assert.equal(outside.client, 'server');
  assert.equal(ma.receive(outside)!.apply(toText(shownA)).toString(), 'One, by Anna.\nTwo, by Béla.\nThree, from elsewhere.\n');
  // What does not fit is refused, and a window that is not part of it is told so.
  assert.deepEqual((await call('POST', '/api/live/change', { client: a.id, path: 'Plan', version: 3, changes: ChangeSet.of(diff('x', 'xy')!, 1).toJSON() })).body, { ok: false, version: 3 });
  assert.deepEqual((await call('POST', '/api/live/change', { client: 'window-zoe1', path: 'Plan', version: 3, changes: [] })).body, { gone: true }); assert.equal((await call('POST', '/api/live/join', { client: 'window-zoe1', path: 'Plan' })).status, 409);
  // When a window closes, the other is told; when the last one leaves, the session ends with the file written.
  const last = { version: 3, changes: ChangeSet.of({ from: 0, insert: '# Plan\n' }, 51).toJSON() };
  assert.equal((await call('POST', '/api/live/change', { client: b.id, path: 'Plan', ...last })).body.ok, true);
  a.close(); await b.wait(e => e.t === 'together' && e.peers.length === 1, 'being alone again');
  await call('POST', '/api/live/open', { client: b.id, path: '', name: 'Béla' });
  assert.equal((await call('GET', '/api/note?path=Plan')).body.md, '# Plan\nOne, by Anna.\nTwo, by Béla.\nThree, from elsewhere.\n'); assert.deepEqual((await call('POST', '/api/live/change', { client: b.id, path: 'Plan', version: 4, changes: [] })).body, { gone: true });
});
