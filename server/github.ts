/**
 * The link to GitHub: the issues of a project and those of a repository are kept in step when the user asks for it.
 * The token stays on this computer, outside the notes folder, in a file only this user can read, and is sent to
 * GitHub's own address and nowhere else. What is to be done is worked out in src/ghsync.ts; here it is carried out.
 */
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { planSync, remoteOf, typeOf, type Local, type Remote, type Snap } from '../src/ghsync.ts';
import { pageText } from '../src/links.ts';
import { setProp } from '../src/props.ts';
import { issuesOf, issueTitle, moved, newIssue, nextNumber, type Project } from '../src/tracker.ts';
import { dataDir } from './sync.ts';
import { VaultError, type Vault } from './vault.ts';

export interface GitHubResult { made: number; sent: number; pulled: number; pushed: number; conflicts: number; missing: number; errors: string[] }
const API = 'https://api.github.com';
/** GitHub's own address, or that of a GitHub Enterprise: encrypted always, except for a stand-in on this computer. */
export function apiBase(p: Project): string {
  const u = new URL(p.github?.api ?? API);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname))) throw new VaultError(400, 'The address of GitHub has to begin with https://');
  return u.origin + u.pathname.replace(/\/+$/, '');
}

export class GitHub {
  private token = ''; private busy = false;
  private get dir() { return path.join(dataDir(), 'github'); }
  async load() { this.token = await fs.readFile(path.join(this.dir, 'token'), 'utf8').then(t => t.trim(), () => ''); }
  state() { return { token: !!this.token }; }
  async setToken(t: unknown) {
    const v = typeof t === 'string' ? t.trim() : '';
    if (v && !/^[A-Za-z0-9_]{20,255}$/.test(v)) throw new VaultError(400, 'This does not look like a token of GitHub. It is made on github.com under Settings, Developer settings, with the right to read and write issues.');
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    if (v) await fs.writeFile(path.join(this.dir, 'token'), v + '\n', { mode: 0o600 }); else await fs.rm(path.join(this.dir, 'token'), { force: true });
    this.token = v;
    return this.state();
  }
  private async ask(base: string, method: string, p: string, body?: unknown): Promise<unknown> {
    const r = await fetch(base + p, { method, redirect: 'error', signal: AbortSignal.timeout(30_000), body: body === undefined ? undefined : JSON.stringify(body),
      headers: { authorization: `Bearer ${this.token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'InkMap', ...(body !== undefined && { 'content-type': 'application/json' }) } })
      .catch(() => { throw new VaultError(502, 'GitHub could not be reached. Is this computer online?'); });
    if (r.status === 401) throw new VaultError(401, 'GitHub does not accept the token. Give a new one in Settings.');
    if (r.status === 403 || r.status === 429) throw new VaultError(403, r.headers.get('x-ratelimit-remaining') === '0' ? 'GitHub answers no more requests for now. Try again in an hour.' : 'GitHub refuses this. The token needs the right to read and write the issues of this repository.');
    if (r.status === 404) throw new VaultError(404, 'GitHub knows no such repository, or the token may not see it.');
    if (r.status === 410) throw new VaultError(409, 'This repository has its issues turned off.');
    if (!r.ok) throw new VaultError(502, `GitHub answered ${r.status}`);
    return r.json().catch(() => null);
  }
  /** Bring the issues of a project and of its repository in step, and say what was done. */
  async sync(vault: Vault, key: unknown): Promise<GitHubResult> {
    if (!this.token) throw new VaultError(409, 'Give a token of GitHub first, on the computer where InkMap runs: Settings, Notes, GitHub.');
    if (this.busy) throw new VaultError(409, 'A sync with GitHub is running already');
    this.busy = true;
    try { return await this.run(vault, String(key ?? '')); } finally { this.busy = false; }
  }
  private async run(vault: Vault, key: string): Promise<GitHubResult> {
    let p = (await vault.shelf()).projects.find(x => x.key === key);
    if (!p?.github) throw new VaultError(400, 'Name the repository of this project first, under “Project…”');
    const base = apiBase(p), repo = `/repos/${p.github.repo}`, out: GitHubResult = { made: 0, sent: 0, pulled: 0, pushed: 0, conflicts: 0, missing: 0, errors: [] };
    const remotes: Remote[] = [];
    for (let page = 1; page <= 50; page++) {
      const got = await this.ask(base, 'GET', `${repo}/issues?state=all&per_page=100&page=${page}`);
      if (!Array.isArray(got)) break;
      for (const g of got) { const r = remoteOf(g); if (r) remotes.push(r); }
      if (got.length < 100) break;
    }
    const file = path.join(this.dir, `${p.key}-${createHash('sha256').update(`${base}\n${p.github.repo}\n${vault.root}`).digest('hex').slice(0, 16)}.json`);
    const snaps: Record<string, Snap> = await fs.readFile(file, 'utf8').then(t => JSON.parse(t) ?? {}, () => ({}));
    const issues = issuesOf(p, (await vault.index()).notes), locals: Local[] = issues.map(i => ({ path: i.path, key: i.key, title: i.title, done: p!.done.includes(i.status), type: i.type, github: i.github }));
    const plan = planSync(locals, remotes, snaps, { push: p.github.push === true });
    out.conflicts = plan.conflicts; out.missing = plan.missing;
    const edit = async (id: string, f: (md: string) => string) => { const n = await vault.read(id), next = f(n.md); if (next !== n.md) await vault.save(id, n.rev, next); };
    // How each pair stands once this is over, to tell next time which side has changed.
    const now = new Map<number, Snap>();
    for (const l of locals) { const r = l.github ? remotes.find(x => x.number === l.github) : undefined; if (r) now.set(r.number, { ghTitle: r.title, ghState: r.state, localTitle: l.title, localDone: l.done }); }
    let next = nextNumber(p, issues);
    for (const a of plan.actions) {
      try {
        if (a.do === 'make-local') {
          const r = a.remote, done = r.state === 'closed', made = newIssue(p, next, { title: r.title, type: typeOf(r.labels), status: done ? p.done[0] : p.statuses[0], assignee: r.assignee, text: r.body });
          const created = await vault.create(made.path, setProp(done ? moved(p, made.md, p.done[0]) : made.md, 'github', r.number), undefined, true);
          next++; out.made++;
          now.set(r.number, { ghTitle: r.title, ghState: r.state, localTitle: created.path.slice(p.folder.length + 1 + made.key.length + 1), localDone: done });
        } else if (a.do === 'make-remote') {
          const l = a.local, n = await vault.read(l.path), got = remoteOf(await this.ask(base, 'POST', `${repo}/issues`, { title: l.title, body: pageText(n.md).trim(), ...(l.type !== 'task' && { labels: [l.type] }) }));
          if (!got) throw new VaultError(502, 'GitHub did not say which number the new issue got');
          await edit(l.path, md => setProp(md, 'github', got.number));
          if (l.done) await this.ask(base, 'PATCH', `${repo}/issues/${got.number}`, { state: 'closed' });
          out.sent++; now.set(got.number, { ghTitle: got.title, ghState: l.done ? 'closed' : 'open', localTitle: l.title, localDone: l.done });
        } else if (a.do === 'pull') {
          const s = now.get(a.remote.number)!; let at = a.local.path;
          if (a.title !== undefined) { const name = issueTitle(a.title); if (name !== a.local.title) at = (await vault.rename(at, `${p.folder}/${a.local.key} ${name}`)).path; s.localTitle = name; }
          if (a.done !== undefined) { const to = a.done ? p.done[0] : p.statuses[0]; await edit(at, md => moved(p!, md, to)); s.localDone = a.done; }
          out.pulled++;
        } else {
          await this.ask(base, 'PATCH', `${repo}/issues/${a.remote.number}`, { ...(a.title !== undefined && { title: a.title }), ...(a.state && { state: a.state }) });
          const s = now.get(a.remote.number)!; if (a.title !== undefined) s.ghTitle = a.title; if (a.state) s.ghState = a.state;
          out.pushed++;
        }
      } catch (e) {
        const what = a.do === 'make-local' ? `#${a.remote.number}` : a.local.key;
        out.errors.push(`${what}: ${e instanceof Error ? e.message : String(e)}`);
        // A token that is refused will be refused for the rest as well.
        if (e instanceof VaultError && (e.status === 401 || e.status === 403)) break;
      }
    }
    if (next !== p.next) { p = { ...p, next }; await vault.saveShelf({ projects: (await vault.shelf()).projects.map(x => (x.key === key ? { ...x, next: Math.max(x.next, next) } : x)) }); }
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    await fs.writeFile(file, JSON.stringify(Object.fromEntries(now)), { mode: 0o600 });
    return out;
  }
}
