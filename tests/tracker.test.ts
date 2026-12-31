// Projects and issues: keys, the board, the backlog with its sprints, and what is stored.
import assert from 'node:assert/strict';
import test from 'node:test';
import { propsOf } from '../src/props.ts';
import { backlog, blockers, burndown, byUrgency, cleanProjects, columns, completeSprint, daysTo, filterIssues, issuesOf, keyFrom, moved, moveRefused, newIssue, newProject, nextNumber, progress, rankBetween, tally, velocity } from '../src/tracker.ts';
import type { NoteInfo } from '../src/types.ts';

const note = (path: string, props: NoteInfo['props']): NoteInfo => ({ path, mtime: 1, tags: [], links: [], strokes: 0, items: 0, sound: 0, excerpt: '', done: 0, tasks: 0, props });
const P = { ...newProject('Ink Map', 'Work/InkMap'), sprints: [{ name: 'Sprint 1', state: 'active' as const }, { name: 'Sprint 0', state: 'done' as const }, { name: 'Sprint 2', state: 'planned' as const }] };
const NOTES = [
  note('Work/InkMap/IM-1 Arrows', { key: 'IM-1', type: 'story', status: 'Done', priority: 'high', sprint: 'Sprint 1', estimate: 3, assignee: 'Anna' }),
  note('Work/InkMap/IM-2 Árvíztűrő hiba', { key: 'IM-2', type: 'bug', status: 'In progress', priority: 'highest', sprint: 'Sprint 1', estimate: 5, epic: 'IM-4' }),
  note('Work/InkMap/IM-3 Later', { key: 'IM-3', status: 'Nonsense', sprint: 'Sprint 0' }),
  note('Work/InkMap/IM-4 Big thing', { key: 'IM-4', type: 'epic' }),
  note('Work/InkMap/IM-10 Old and done', { key: 'IM-10', status: 'Done', sprint: 'Sprint 0' }),
  note('Work/InkMap/Notes of a meeting', { status: 'Done' }), note('Work/Other/IM-9 Elsewhere', { key: 'IM-9' }), note('Work/InkMap/XY-1 Foreign', { key: 'XY-1' }),
];

test('a project gets a key from its name, and what is stored is cleaned', () => {
  assert.deepEqual([keyFrom('Ink Map'), keyFrom('website'), keyFrom('Űrhajó építés'), keyFrom('3D printer'), keyFrom('x')], ['IM', 'WEBSI', 'UE', 'DP', 'XP']);
  assert.equal(P.key, 'IM'); assert.deepEqual(P.done, ['Done']);
  const c = cleanProjects([P, { ...P, name: 'twice' }, { key: 'bad key', folder: 'A' }, { key: 'OK', folder: '../out' }, { key: 'AB', folder: ' Notes/ ', statuses: ['A', 'A', 7, 'B'], done: ['Zzz'], next: -4, people: ['Anna', 'Anna', ''], sprints: [{ name: 'S', state: 'odd', from: '2027-01-01', to: 'soon' }, { name: 'S' }, 5] }, 'x', null]);
  assert.equal(c.length, 2); assert.deepEqual(c[0], P);
  assert.deepEqual(c[1], { key: 'AB', name: 'AB', folder: 'Notes', statuses: ['A', 'B'], done: ['B'], next: 1, sprints: [{ name: 'S', state: 'planned', from: '2027-01-01' }], people: ['Anna'] });
  assert.deepEqual(cleanProjects(undefined), []);
});
test('the issues of a project are the notes of its notebook with its key', () => {
  const all = issuesOf(P, NOTES);
  assert.deepEqual(all.map(i => i.key), ['IM-1', 'IM-2', 'IM-3', 'IM-4', 'IM-10']);
  assert.deepEqual([all[1].title, all[1].type, all[1].epic, all[1].estimate], ['Árvíztűrő hiba', 'bug', 'IM-4', 5]);
  // A status the project does not have falls back to the first column; what is missing gets the usual value.
  assert.deepEqual([all[2].status, all[2].type, all[2].priority, all[2].assignee], ['To do', 'task', 'medium', '']);
  assert.equal(nextNumber(P, all), 11); assert.equal(nextNumber({ ...P, next: 40 }, all), 40);
});
test('a new issue is a note with its properties, findable by its key', () => {
  const made = newIssue(P, 11, { title: ' Fix: the "disc" / tray?  ', type: 'bug', status: 'In review', assignee: 'Anna', sprint: 'Sprint 1', text: 'Steps to see it.' }, '2027-01-05');
  assert.equal(made.path, 'Work/InkMap/IM-11 Fix the disc tray');
  assert.deepEqual(propsOf(made.md), { key: 'IM-11', type: 'bug', status: 'In review', priority: 'medium', assignee: 'Anna', sprint: 'Sprint 1', created: '2027-01-05', aliases: ['IM-11'] });
  assert.match(made.md, /Steps to see it\.\n$/);
  const plain = newIssue(P, 12, { title: '...', status: 'No such column' });
  assert.equal(plain.path, 'Work/InkMap/IM-12 Untitled'); assert.equal(propsOf(plain.md).status, 'To do');
  // It reads back as the issue it was made as.
  assert.deepEqual(issuesOf(P, [note(made.path, propsOf(made.md))]).map(i => [i.key, i.title, i.status, i.assignee]), [['IM-11', 'Fix the disc tray', 'In review', 'Anna']]);
});
test('the board, the filters, the backlog and the end of a sprint', () => {
  const all = issuesOf(P, NOTES), cols = columns(P, all);
  assert.deepEqual(cols.map(c => [c.status, c.done, c.issues.map(i => i.n)]), [['To do', false, [3, 4]], ['In progress', false, [2]], ['In review', false, []], ['Done', true, [1, 10]]]);
  assert.deepEqual([...all].sort(byUrgency).map(i => i.n), [1, 2, 3, 4, 10]);
  assert.deepEqual(filterIssues(all, { text: 'arviz' }).map(i => i.n), [2]); assert.deepEqual(filterIssues(all, { assignee: '-' }).map(i => i.n), [2, 3, 4, 10]);
  assert.deepEqual(filterIssues(all, { epic: 'IM-4' }).map(i => i.n), [2, 4]); assert.deepEqual(filterIssues(all, { type: 'bug', assignee: 'Anna' }), []);
  assert.deepEqual(progress(P, all.filter(i => i.sprint === 'Sprint 1')), { all: 2, done: 1, points: 8, pointsDone: 3 });
  // The running sprint first; what a finished sprint left open is in the backlog again, what it finished is not.
  assert.deepEqual(backlog(P, all).map(b => [b.sprint?.name ?? null, b.issues.map(i => i.n)]), [['Sprint 1', [1, 2]], ['Sprint 2', []], [null, [3, 4]]]);
  const end = completeSprint(P, 'Sprint 1', all);
  assert.deepEqual(end.left.map(i => i.n), [2]); assert.equal(end.project.sprints[0].state, 'done');
  const now = new Date(2027, 0, 10, 15);
  assert.deepEqual([daysTo('2027-01-10', now), daysTo('2027-01-08', now), daysTo('2027-02-01', now), daysTo('soon', now)], [0, -2, 22, null]);
});
test('issues are ordered by hand, linked, and moved by the rules of the project', () => {
  assert.deepEqual([rankBetween(1000, 2000), rankBetween(3000), rankBetween(undefined, 1000), rankBetween()], [1500, 4000, 0, 0]);
  const notes = [note('W/AA-1 One', { key: 'AA-1', blocks: ['AA-2', 'AA-3'], rank: 5000 }), note('W/AA-2 Two', { key: 'AA-2', status: 'Doing', relates: 'AA-1, nonsense' }), note('W/AA-3 Three', { key: 'AA-3', rank: 100 })];
  const p = { ...newProject('A', 'W', 'AA'), statuses: ['Open', 'Doing', 'Done'], done: ['Done'], flow: { Open: ['Doing'], Done: [] }, hold: true as const }, all = issuesOf(p, notes);
  // A rank set by hand wins over the number; without one the number decides.
  assert.deepEqual([...all].sort(byUrgency).map(i => i.key), ['AA-3', 'AA-2', 'AA-1']); assert.deepEqual([all[0].blocks, all[1].relates], [['AA-2', 'AA-3'], ['AA-1']]);
  assert.deepEqual(blockers(p, all[1], all).map(i => i.key), ['AA-1']);
  assert.match(moveRefused(p, all[0], 'Done', all), /moves to “Doing”/); assert.equal(moveRefused(p, all[0], 'Doing', all), ''); assert.equal(moveRefused(p, all[0], 'Open', all), '');
  assert.match(moveRefused(p, all[1], 'Done', all), /AA-2 is blocked by AA-1, which is not finished/); assert.equal(moveRefused({ ...p, hold: undefined }, all[1], 'Done', all), '');
  assert.match(moveRefused(p, { ...all[0], status: 'Done' }, 'Open', all), /no other column/);
  // Finishing writes the day; taking it up again removes it.
  const done = moved(p, '---\nkey: AA-2\nstatus: Doing\n---\nText\n', 'Done', '2027-01-07');
  assert.deepEqual(propsOf(done), { key: 'AA-2', status: 'Done', finished: '2027-01-07' }); assert.deepEqual(propsOf(moved(p, done, 'Doing')), { key: 'AA-2', status: 'Doing' });
  // The rules are kept when stored, without what names no column.
  const kept = cleanProjects([{ ...p, flow: { Open: ['Doing', 'Open', 'Gone'], Gone: ['Open'] }, limits: { Doing: 2, Gone: 3, Open: -1 } }])[0];
  assert.deepEqual([kept.flow, kept.limits, kept.hold], [{ Open: ['Doing'] }, { Doing: 2 }, true]);
});
test('a sprint burns down, finished sprints give a velocity, and issues are counted', () => {
  const p = { ...newProject('B', 'W', 'B'), sprints: [{ name: 'S1', state: 'active' as const, from: '2027-01-04', to: '2027-01-08' }, { name: 'S0', state: 'done' as const }] };
  const all = issuesOf(p, [note('W/B-1 a', { key: 'B-1', sprint: 'S1', estimate: 3, status: 'Done', finished: '2027-01-05' }), note('W/B-2 b', { key: 'B-2', sprint: 'S1', estimate: 5 }), note('W/B-3 c', { key: 'B-3', sprint: 'S1', estimate: 2, status: 'Done', finished: '2027-01-06', assignee: 'Anna' }),
    note('W/B-4 d', { key: 'B-4', sprint: 'S0', estimate: 8, status: 'Done' }), note('W/B-5 e', { key: 'B-5', sprint: 'S0', status: 'Done' }), note('W/B-6 epic', { key: 'B-6', sprint: 'S1', type: 'epic', estimate: 40 })]);
  const b = burndown(p, p.sprints[0], all, '2027-01-06')!;
  assert.deepEqual([b.unit, b.total, b.days.length], ['points', 10, 5]); assert.deepEqual(b.left, [10, 7, 5, null, null]); assert.deepEqual(b.ideal, [10, 7.5, 5, 2.5, 0]);
  // Without estimates the issues themselves are counted; without dates there is nothing to draw.
  assert.deepEqual(burndown(p, p.sprints[0], all.map(i => ({ ...i, estimate: 0 })), '2027-01-09')!.left, [3, 2, 1, 1, 1]); assert.equal(burndown(p, p.sprints[1], all), null);
  assert.deepEqual(velocity(p, all), [{ sprint: 'S0', issues: 2, points: 8 }]);
  assert.deepEqual(tally(all, 'status', p.statuses), [['To do', 2], ['In progress', 0], ['In review', 0], ['Done', 4]]); assert.deepEqual(tally(all, 'assignee')[0], ['', 5]);
});
