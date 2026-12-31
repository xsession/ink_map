// The sync with GitHub, carried out against a stand-in that answers as GitHub does.
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { propsOf } from '../src/props.ts';
import { issuesOf, newIssue, newProject } from '../src/tracker.ts';

test('issues go both ways between a project and a repository, and a second sync finds nothing to do', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inkmap-gh-')); process.env.XDG_DATA_HOME = path.join(dir, 'data');
  // GitHub as far as the sync needs it: a list of issues, new ones, and changes to them.
  const issues: any[] = [{ number: 1, title: 'Crash: on "start" / stop?', state: 'open', body: 'It **falls** over.', labels: [{ name: 'bug' }], assignee: { login: 'anna' } }, { number: 2, title: 'A pull request', state: 'open', pull_request: {} }, { number: 3, title: 'Old and closed', state: 'closed', body: null, labels: [] }];
  const calls: string[] = []; let refuse = false;
  const gh = http.createServer((req, res) => {
    let raw = ''; req.on('data', c => { raw += c; }); req.on('end', () => {
      const send = (v: unknown, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
      if (req.headers.authorization !== 'Bearer ghp_abcdefghijklmnopqrstuvwxyz0123456789' || refuse) return send({ message: 'Bad credentials' }, 401);
      const body = raw ? JSON.parse(raw) : null, m = /^\/repos\/acme\/tools\/issues(?:\/(\d+))?(?:\?(.*))?$/.exec(req.url ?? '');
      calls.push(`${req.method} ${req.url}${body ? ' ' + JSON.stringify(body) : ''}`);
      if (!m) return send({ message: 'Not Found' }, 404);
      if (req.method === 'GET') return send(m[2]?.includes('page=1') ? issues : []);
      if (req.method === 'POST') { const made = { number: issues.length + 1, state: 'open', labels: [], ...body }; issues.push(made); return send(made, 201); }
      const it = issues.find(i => i.number === Number(m[1])); Object.assign(it, body); send(it);
    });
  });
  await new Promise<void>(r => gh.listen(0, '127.0.0.1', r)); t.after(async () => { gh.close(); await fs.rm(dir, { recursive: true, force: true }); });
  const { Vault } = await import('../server/vault.ts'), { GitHub, apiBase } = await import('../server/github.ts');
  await fs.mkdir(path.join(dir, 'vault'));
  const v = new Vault(path.join(dir, 'vault')), g = new GitHub(), api = `http://127.0.0.1:${(gh.address() as { port: number }).port}`;
  const project = { ...newProject('Tools', 'Work/Tools', 'TL'), github: { repo: 'acme/tools', push: true as const, api } };
  await v.saveShelf({ projects: [project] });
  const mine = newIssue(project, 1, { title: 'Made here first', type: 'story', text: 'Written **here**.' }); await v.create(mine.path, mine.md);
  await v.saveShelf({ projects: [{ ...project, next: 2 }] });
  const local = async () => issuesOf((await v.shelf()).projects[0], (await v.index()).notes);

  // Without a token nothing is asked; a token that is none is not taken; only GitHub's own address may be unencrypted nowhere but here.
  await assert.rejects(g.sync(v, 'TL'), /Give a token/); assert.equal(calls.length, 0); await assert.rejects(g.setToken('not a token!'), /does not look like a token/);
  assert.throws(() => apiBase({ ...project, github: { repo: 'acme/tools', api: 'http://example.com' } }), /https/); assert.equal(apiBase({ ...project, github: { repo: 'acme/tools' } }), 'https://api.github.com');
  assert.deepEqual(await g.setToken(' ghp_abcdefghijklmnopqrstuvwxyz0123456789 '), { token: true });
  if (process.platform !== 'win32') assert.equal((await fs.stat(path.join(dir, 'data/inkmap/github/token'))).mode & 0o77, 0);

  // First sync: what is on GitHub comes here, what was made here goes there, and the pull request is left out.
  assert.deepEqual(await g.sync(v, 'TL'), { made: 2, sent: 1, pulled: 0, pushed: 0, conflicts: 0, missing: 0, errors: [] });
  let now = await local();
  assert.deepEqual(now.map(i => [i.key, i.title, i.type, i.status, i.assignee, i.github]), [['TL-1', 'Made here first', 'story', 'To do', '', 4], ['TL-2', 'Crash on start stop', 'bug', 'To do', 'anna', 1], ['TL-3', 'Old and closed', 'task', 'Done', '', 3]]);
  assert.match((await v.read(now[1].path)).md, /It \*\*falls\*\* over\./); assert.ok(propsOf((await v.read(now[2].path)).md).finished, 'what came in closed has the day it was finished');
  assert.deepEqual([issues[3].title, issues[3].body, issues[3].labels], ['Made here first', 'Written **here**.', ['story']]); assert.equal((await v.shelf()).projects[0].next, 4);

  // In step: a second sync changes nothing, although one name here differs from GitHub's by signs a note cannot carry.
  const before = calls.length;
  assert.deepEqual(await g.sync(v, 'TL'), { made: 0, sent: 0, pulled: 0, pushed: 0, conflicts: 0, missing: 0, errors: [] });
  assert.ok(calls.slice(before).every(c => c.startsWith('GET ')), 'nothing was sent');

  // Changes on each side go to the other: closed there, renamed there, finished here.
  issues[0].state = 'closed'; issues[3].title = 'Made here, renamed there';
  const third = await v.read(now[2].path); await v.save(now[2].path, third.rev, third.md.replace('status: Done', 'status: In progress').replace(/finished: .*\n/, ''));
  assert.deepEqual(await g.sync(v, 'TL'), { made: 0, sent: 0, pulled: 2, pushed: 1, conflicts: 0, missing: 0, errors: [] });
  now = await local();
  assert.deepEqual(now.map(i => [i.key, i.title, i.status]), [['TL-1', 'Made here, renamed there', 'To do'], ['TL-2', 'Crash on start stop', 'Done'], ['TL-3', 'Old and closed', 'In progress']]);
  assert.equal(issues[2].state, 'open'); assert.equal(issues[0].title, 'Crash: on "start" / stop?', 'the name on GitHub keeps its signs');
  assert.deepEqual(await g.sync(v, 'TL'), { made: 0, sent: 0, pulled: 0, pushed: 0, conflicts: 0, missing: 0, errors: [] });

  // A token GitHub no longer takes is said so, and nothing here is changed.
  refuse = true; await assert.rejects(g.sync(v, 'TL'), /does not accept the token/); assert.equal((await local()).length, 3);
  assert.deepEqual(await g.setToken(''), { token: false }); await assert.rejects(g.sync(v, 'TL'), /Give a token/); await assert.rejects(g.sync(v, 'NO'), /Give a token/);
});
