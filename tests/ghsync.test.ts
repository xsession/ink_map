// What a sync with GitHub brings in and sends, from both sides and from what they were last time.
import assert from 'node:assert/strict';
import test from 'node:test';
import { planSync, remoteOf, typeOf, type Local, type Remote, type Snap } from '../src/ghsync.ts';

const L = (n: number, title: string, done = false, github = n): Local => ({ path: `P/IM-${n} ${title}`, key: `IM-${n}`, title, done, type: 'task', github });
const R = (number: number, title: string, state: 'open' | 'closed' = 'open'): Remote => ({ number, title, state, body: '', labels: [], assignee: '' });
const S = (title: string, done = false, ghTitle = title): Snap => ({ ghTitle, ghState: done ? 'closed' : 'open', localTitle: title, localDone: done });
const brief = (a: ReturnType<typeof planSync>) => a.actions.map(x => (x.do === 'make-local' ? `new here #${x.remote.number}` : x.do === 'make-remote' ? `new there ${x.local.key}` : `${x.do} #${x.remote.number}${'title' in x && x.title !== undefined ? ` name=${x.title}` : ''}${x.do === 'pull' && x.done !== undefined ? ` done=${x.done}` : ''}${x.do === 'push' && x.state ? ` state=${x.state}` : ''}`));

test('what is new on one side is made on the other, and sending can be left off', () => {
  const locals = [L(1, 'Known'), L(2, 'Made here', false, 0)], remotes = [R(1, 'Known'), R(7, 'Made there')], snaps = { 1: S('Known') };
  assert.deepEqual(brief(planSync(locals, remotes, snaps, { push: true })), ['new there IM-2', 'new here #7']);
  assert.deepEqual(brief(planSync(locals, remotes, snaps, { push: false })), ['new here #7']);
  assert.deepEqual(planSync([], [], {}, { push: true }), { actions: [], conflicts: 0, missing: 0 });
});
test('a change on one side goes to the other; where both changed, what is here is kept and the case is counted', () => {
  const snaps = { 1: S('A'), 2: S('B'), 3: S('C'), 4: S('D'), 5: S('E', true), 6: S('F'), 8: S('H a b', false, 'H: a/b') };
  const locals = [L(1, 'A2'), L(2, 'B'), L(3, 'C here'), L(4, 'D', true), L(5, 'E', true), L(6, 'F', true), L(8, 'H a b'), L(9, 'Gone')];
  const remotes = [R(1, 'A'), R(2, 'B2', 'closed'), R(3, 'C there'), R(4, 'D'), R(5, 'E', 'open'), R(6, 'F', 'closed'), R(8, 'H: a/b')];
  const got = planSync(locals, remotes, snaps, { push: true });
  assert.deepEqual(brief(got), ['push #1 name=A2', 'pull #2 name=B2 done=true', 'push #3 name=C here', 'push #4 state=closed', 'pull #5 done=false']);
  // Finished on both sides is no conflict, and a name that only differs by what a note's name cannot hold is left in peace.
  assert.deepEqual([got.conflicts, got.missing], [1, 1]);
  // Both sides opened or closed it differently since last time: what is here is sent.
  assert.deepEqual(brief(planSync([L(1, 'A', true)], [R(1, 'A', 'open')], { 1: { ...S('A'), ghState: 'closed', localDone: false } }, { push: true })), ['push #1 state=closed']);
});
test('issues joined for the first time take from GitHub whether they are open, and nothing else', () => {
  assert.deepEqual(brief(planSync([L(1, 'Name here'), L(2, 'Same', true)], [R(1, 'Name there', 'closed'), R(2, 'Same', 'closed')], {}, { push: true })), ['pull #1 done=true']);
});
test('GitHub’s answers are read with care: pull requests are no issues, and labels tell the kind', () => {
  assert.deepEqual(remoteOf({ number: 5, title: 'T', state: 'closed', body: null, labels: [{ name: 'bug' }, 'ui', 3], assignee: { login: 'anna' } }), { number: 5, title: 'T', state: 'closed', body: '', labels: ['bug', 'ui'], assignee: 'anna' });
  for (const bad of [{ number: 5, title: 'PR', pull_request: {} }, { number: 0, title: 'x' }, { number: 1 }, null, 'x']) assert.equal(remoteOf(bad), null);
  assert.deepEqual([typeOf(['Bug', 'ui']), typeOf(['enhancement']), typeOf(['Epic']), typeOf([])], ['bug', 'story', 'epic', 'task']);
});
