/**
 * Keeping the issues of a project in step with the issues of a GitHub repository: what is to be brought in and what
 * is to be sent, worked out from both sides and from what each side looked like when they were last in step. Names
 * and whether an issue is open go both ways; the text of an issue goes along once, when it is made on the other side.
 */
export interface Remote { number: number; title: string; state: 'open' | 'closed'; body: string; labels: string[]; assignee: string }
export interface Local { path: string; key: string; title: string; done: boolean; type: string; github: number }
/** Both sides as they were after the last sync. The name here may differ from the one on GitHub, where it holds signs a note's name cannot. */
export interface Snap { ghTitle: string; ghState: 'open' | 'closed'; localTitle: string; localDone: boolean }
export type Action =
  | { do: 'make-local'; remote: Remote }
  | { do: 'make-remote'; local: Local }
  | { do: 'pull'; local: Local; remote: Remote; title?: string; done?: boolean }
  | { do: 'push'; local: Local; remote: Remote; title?: string; state?: 'open' | 'closed' };

/**
 * What a sync has to do. Where only one side changed since the last time, the other follows. Where both changed the
 * same thing differently, what is here is kept and sent, and the case is counted. An issue here whose number GitHub
 * no longer lists is left alone and counted as missing.
 */
export function planSync(locals: Local[], remotes: Remote[], snaps: Record<string, Snap>, o: { push: boolean }): { actions: Action[]; conflicts: number; missing: number } {
  const actions: Action[] = [], byNumber = new Map(remotes.map(r => [r.number, r])), linked = new Set<number>();
  let conflicts = 0, missing = 0;
  for (const local of locals) {
    if (!local.github) { if (o.push) actions.push({ do: 'make-remote', local }); continue; }
    const remote = byNumber.get(local.github);
    if (!remote) { missing++; continue; }
    if (linked.has(remote.number)) continue;
    linked.add(remote.number);
    const snap = snaps[remote.number], closed = remote.state === 'closed';
    // Joined for the first time: GitHub says whether it is open, and the names are taken as they are.
    if (!snap) { if (closed !== local.done) actions.push({ do: 'pull', local, remote, done: closed }); continue; }
    const pull: { title?: string; done?: boolean } = {}, push: { title?: string; state?: 'open' | 'closed' } = {};
    const nameHere = local.title !== snap.localTitle, nameThere = remote.title !== snap.ghTitle;
    if (nameHere && nameThere && remote.title !== local.title) { conflicts++; push.title = local.title; } else if (nameHere && !nameThere) push.title = local.title; else if (nameThere && !nameHere) pull.title = remote.title;
    const doneHere = local.done !== snap.localDone, doneThere = remote.state !== snap.ghState;
    if (doneHere && doneThere) { if (closed !== local.done) { conflicts++; push.state = local.done ? 'closed' : 'open'; } } else if (doneHere) { if (closed !== local.done) push.state = local.done ? 'closed' : 'open'; } else if (doneThere && closed !== local.done) pull.done = closed;
    if (pull.title !== undefined || pull.done !== undefined) actions.push({ do: 'pull', local, remote, ...pull });
    if (push.title !== undefined || push.state !== undefined) actions.push({ do: 'push', local, remote, ...push });
  }
  for (const remote of remotes) if (!linked.has(remote.number) && !locals.some(l => l.github === remote.number)) actions.push({ do: 'make-local', remote });
  return { actions, conflicts, missing };
}
/** The kind of an issue from the labels GitHub gives it. */
export const typeOf = (labels: string[]) => { const l = labels.map(x => x.toLowerCase()); return l.includes('bug') ? 'bug' : l.includes('epic') ? 'epic' : l.some(x => x === 'story' || x === 'enhancement' || x === 'feature') ? 'story' : 'task'; };
/** One issue as GitHub's answer gives it; pull requests, which GitHub lists among the issues, are none. */
export function remoteOf(v: unknown): Remote | null {
  const i = v as { number?: unknown; title?: unknown; state?: unknown; body?: unknown; labels?: unknown; assignee?: { login?: unknown } | null; pull_request?: unknown } | null;
  if (!i || typeof i !== 'object' || i.pull_request || !Number.isInteger(i.number) || (i.number as number) <= 0 || typeof i.title !== 'string') return null;
  return { number: i.number as number, title: i.title.slice(0, 500), state: i.state === 'closed' ? 'closed' : 'open', body: typeof i.body === 'string' ? i.body.slice(0, 200_000) : '',
    labels: (Array.isArray(i.labels) ? i.labels : []).map(l => (typeof l === 'string' ? l : typeof l?.name === 'string' ? l.name : '')).filter(Boolean).slice(0, 30), assignee: typeof i.assignee?.login === 'string' ? i.assignee.login.slice(0, 60) : '' };
}
