// Time tracking through ActivityWatch: what InkMap reports, and how the time of issues is read back.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('only an ActivityWatch on this computer is spoken to, and time is summed by the keys of issues', async () => {
  const { localUrl, sumByKey } = await import('../server/activity.ts');
  assert.deepEqual([localUrl(''), localUrl('http://localhost:5666/api/0/'), localUrl(' http://[::1]:5600 ')], ['http://127.0.0.1:5600', 'http://localhost:5666', 'http://[::1]:5600']);
  for (const bad of ['https://127.0.0.1:5600', 'http://example.com:5600', 'http://127.0.0.1.evil.example', 'http://user:pw@127.0.0.1:5600', 'file:///etc/passwd', 'nonsense']) assert.throws(() => localUrl(bad), /address|this computer/, bad);
  const events = [{ duration: 60, data: { title: 'fix INK-12 tray - Editor' } }, { duration: 30, data: { title: 'INK-12 and INK-3, again INK-12' } }, { duration: 99, data: { title: 'LINK-12 and INK-123 are others' } }, { duration: -5, data: { title: 'INK-3' } }, { duration: 7 }];
  assert.deepEqual(sumByKey(events, ['INK-12', 'INK-3'], d => String(d.title)), { 'INK-12': 90, 'INK-3': 30 }); assert.deepEqual(sumByKey(events, [], d => String(d.title)), {});
});
test('InkMap reports the open note as an editor does, and reads back the time of each issue', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-aw-')); process.env.XDG_DATA_HOME = dir;
  // A stand-in for ActivityWatch that keeps what it is sent and answers as the real one does.
  const seen: { method: string; url: string; body: any }[] = [], own: any[] = [];
  const aw = http.createServer((req, res) => {
    let raw = ''; req.on('data', c => { raw += c; }); req.on('end', () => {
      const body = raw ? JSON.parse(raw) : undefined, url = decodeURIComponent(req.url ?? ''); seen.push({ method: req.method!, url, body });
      const send = (v: unknown, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(status === 304 ? undefined : JSON.stringify(v)); };
      if (url === '/api/0/info') return send({ version: 'v0.13.2', hostname: 'here' });
      if (url === '/api/0/buckets/') return send({ [`aw-watcher-inkmap_${os.hostname()}`]: { type: 'app.editor.activity' }, 'aw-watcher-window_here': { type: 'currentwindow' }, 'aw-watcher-afk_here': { type: 'afkstatus' } });
      if (req.method === 'POST' && /\/heartbeat\?pulsetime=120$/.test(url)) { own.push({ duration: 300, data: body.data }); return send(body); }
      if (req.method === 'POST' && url.startsWith('/api/0/buckets/aw-watcher-inkmap_')) return send(null, 304);
      if (url.startsWith('/api/0/buckets/aw-watcher-inkmap_') && url.includes('/events?start=')) return send(own);
      if (url.startsWith('/api/0/buckets/aw-watcher-window_here/events')) return send([{ duration: 120, data: { app: 'code', title: 'IM-3 tray.ts - editor' } }, { duration: 500, data: { app: 'InkMap', title: 'IM-3 Tray stays open · InkMap' } }, { duration: 40, data: { app: 'firefox', title: 'IM-9 not asked for' } }]);
      send({ error: 'unknown' }, 404);
    });
  });
  await new Promise<void>(r => aw.listen(0, '127.0.0.1', r)); t.after(async () => { aw.close(); await fs.rm(dir, { recursive: true, force: true }); });
  const { Activity } = await import('../server/activity.ts'), a = new Activity(), url = `http://127.0.0.1:${(aw.address() as { port: number }).port}`;
  // Off until it is turned on: nothing is sent.
  assert.deepEqual(await a.beat({ path: 'x' }), { sent: false }); assert.deepEqual(await a.spent(['IM-3']), { on: false, own: {}, other: {} }); assert.equal(seen.length, 0);
  assert.deepEqual(await a.set({ on: true, url }), { on: true, url, reachable: true, version: 'v0.13.2', error: '' });
  assert.deepEqual(await a.beat({ path: 'Projects/Ink Map/IM-3 Tray stays open', title: 'Tray stays open', issue: 'IM-3', project: 'Ink Map' }), { sent: true });
  await a.beat({ path: 'Notes/Shopping', title: 'Shopping' });
  const made = seen.filter(x => x.method === 'POST' && !x.url.includes('/heartbeat')); assert.equal(made.length, 1, 'the bucket is made once'); assert.deepEqual(made[0].body, { client: 'aw-watcher-inkmap', type: 'app.editor.activity', hostname: os.hostname() });
  const beat = seen.find(x => x.url.includes('/heartbeat'))!.body; assert.deepEqual(beat.data, { file: 'Projects/Ink Map/IM-3 Tray stays open', project: 'Ink Map', language: 'Markdown', title: 'Tray stays open', issue: 'IM-3' }); assert.equal(beat.duration, 0); assert.ok(!Number.isNaN(Date.parse(beat.timestamp)));
  // Its own time and that of other windows are told apart; InkMap's own window is not counted twice.
  assert.deepEqual(await a.spent(['IM-3', 'IM-4', 'not a key']), { on: true, own: { 'IM-3': 300 }, other: { 'IM-3': 120 } });
  // The choice is kept, and an ActivityWatch that is not there is said so and breaks nothing.
  const b = new Activity(); await b.load(); assert.equal((await b.state()).reachable, true);
  aw.close(); await new Promise(r => setTimeout(r, 50));
  const gone = await b.state(); assert.equal(gone.reachable, false); assert.match(gone.error, /does not answer/); await assert.rejects(b.beat({ path: 'x' }), /does not answer/);
  await assert.rejects(b.set({ url: 'http://example.com' }), /this computer/);
});
