import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { frontList, frontTags, pageText, parseTags, replacer, setFrontList } from '../src/links.ts';
import { dayName, fill, formatDate, journalDate, questions, templateFor, weekName } from '../src/templates.ts';
import { Vault } from '../server/vault.ts';

test('page properties are read in every common form and changed without touching the rest', () => {
  for (const f of ['tags: a, b/c', 'tags: [a, "b/c"]', "tags:\n  - a\n  - 'b/c'", 'Tags: [ a,b/c ]']) assert.deepEqual(frontTags(`---\nx: 1\n${f}\ny: 2\n---\nText`), ['a', 'b/c'], f);
  const md = '---\nx: 1\ntags:\n  - a\ny: 2\n---\nText';
  assert.equal(setFrontList(md, 'tags', ['a', 'ő']), '---\nx: 1\ntags: [a, ő]\ny: 2\n---\nText'); assert.equal(setFrontList(md, 'tags', []), '---\nx: 1\ny: 2\n---\nText');
  assert.equal(setFrontList('Text', 'tags', ['a']), '---\ntags: [a]\n---\nText'); assert.equal(setFrontList('---\ntags: [a]\n---\nText', 'tags', []), 'Text'); assert.equal(setFrontList('', 'tags', ['a']), '---\ntags: [a]\n---\n');
  assert.equal(pageText('---\ntags: [a]\n---'), ''); assert.equal(pageText('Text\n---\nmore\n---\n'), 'Text\n---\nmore\n---\n');
  const odd = ['A, B', '*', '- x', 'q"r']; assert.deepEqual(frontList(setFrontList('t', 'template-for', odd), 'template-for'), odd);
  assert.deepEqual(parseTags('---\ntags: [Work, two words]\n# note\n---\n#home').sort(), ['home', 'work']);
});
test('renaming a tag also covers page properties and merges doubles', () => {
  const r = replacer({ kind: 'tag', find: 'a', to: 'b' })('---\ntags: [a, b, a/x, ab]\n---\n#a text');
  assert.equal(r.text, '---\ntags: [b, b/x, ab]\n---\n#b text'); assert.equal(r.count, 3);
});
test('weeks and journal names follow ISO 8601 across years', () => {
  assert.equal(weekName(new Date(2026, 11, 31)), '2026-W53'); assert.equal(weekName(new Date(2027, 0, 3)), '2026-W53'); assert.equal(weekName(new Date(2027, 0, 4)), '2027-W01'); assert.equal(weekName(new Date(2024, 11, 30)), '2025-W01');
  for (let d = new Date(2023, 11, 1); d < new Date(2028, 1, 1); d.setDate(d.getDate() + 1)) { const mon = journalDate(`Journal/${weekName(d)}`)!; assert.equal(weekName(mon), weekName(d)); assert.equal(mon.getDay(), 1); assert.equal(dayName(journalDate(`Journal/${dayName(d)}`)!), dayName(d)); }
  for (const p of ['Journal/2026-02-30', 'Journal/2025-W53', 'Journal/x', '2026-01-01', 'A/Journal/2026-01-01']) assert.equal(journalDate(p), null, p);
});
test('templates fill dates, titles and answers, and leave unknown names', () => {
  const date = new Date(2026, 11, 31, 9, 5), o = { title: 'T$&', date, answers: new Map([['Who?', 'Anna']]) };
  assert.equal(fill('{{title}} {{date}} {{ time }} {{yesterday}} {{tomorrow}} {{week}} {{prompt:Who?}} {{other}} {{date:D.M.YY [Day] H}}', o), 'T$& 2026-12-31 09:05 2026-12-30 2027-01-01 2026-W53 Anna {{other}} 31.12.26 Day 9');
  assert.equal(formatDate(date, 'GGGG-[W]WW'), '2026-W53'); assert.deepEqual(questions('{{prompt:A}} {{prompt: A }} {{prompt}}'), ['A', 'Text']);
});
test('the closest notebook decides the template', () => {
  const all = [{ path: 'T/W', uses: ['Work'] }, { path: 'T/M', uses: ['Work/Meetings', 'journal days'] }, { path: 'T/All', uses: ['*'] }];
  assert.equal(templateFor('Work/Meetings/2026', all), 'T/M'); assert.equal(templateFor('work/x', all), 'T/W'); assert.equal(templateFor('', all), 'T/All'); assert.equal(templateFor('journal days', all), 'T/M'); assert.equal(templateFor('journal weeks', all), null);
});
test('search narrows by tag, and the index knows what templates are for', async t => {
  const d = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-test-')); t.after(() => fs.rm(d, { recursive: true, force: true }));
  const v = new Vault(d); await v.create('A', 'bridge #work/plans'); await v.create('B', '---\ntags: [Tető]\n---\nbridge'); await v.create('Templates/X', '---\ntemplate-for: [Work, "*"]\n---\nHi');
  assert.deepEqual((await v.search('#work bridge')).map(h => h.path), ['A']); assert.deepEqual((await v.search('#teto')).map(h => h.path), ['B']); assert.equal((await v.search('#wor')).length, 0);
  const x = (await v.index()).notes.find(n => n.path === 'Templates/X')!; assert.deepEqual(x.uses, ['Work', '*']); assert.equal(x.excerpt, 'Hi');
});
