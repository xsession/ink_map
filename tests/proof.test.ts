import { test } from 'node:test';
import assert from 'node:assert/strict';
import { corrections, partsOf, reader, take, tidy, type Correction } from '../src/proof.ts';
import { answerText, proofread } from '../server/proof.ts';

const say = (l: Correction[] | null) => l?.map(c => `${c.before}>${c.after}`);
test('single corrections come from a corrected text, in any language', () => {
  const a = 'Teh cat sat on the mat, and it were happy.', c = corrections(a, 'The cat sat on the mat, and it was happy.')!;
  assert.deepEqual(say(c), ['Teh>The', 'were>was']); assert.deepEqual(c.map(x => x.kind), ['spelling', 'grammar']); assert.equal(take(a, c).md, 'The cat sat on the mat, and it was happy.');
  const hu = 'Tegnap elmentem a bolba és vettem kenyeret, then I wnet home.'; assert.deepEqual(say(corrections(hu, 'Tegnap elmentem a boltba, és vettem kenyeret, then I went home.')), ['bolba>boltba,', 'wnet>went']);
  assert.deepEqual(corrections(a, a), []); assert.equal(corrections('One two three four five six seven', 'Sure! Here you can find something else entirely'), null);
});
test('signs of Markdown, links, code, names and line breaks stay whatever the model does', () => {
  const md = '- [ ] **teh** plan in [[Teh Note|teh]] and `teh code`, see [teh link](http://x.y/teh) #teh @2026-12-31  \n| teh | b |\n|---|---|\n# Teh head';
  const all = '* [x] *the* plan in [[The Note|the]] and `the code`, see [the link](http://x.y/the) #the @2027-01-01\n| the | b |\n|--|--|\n## The head';
  assert.equal(take(md, corrections(md, all)!).md, md.replace('[teh link]', '[the link]').replace('| teh |', '| the |').replace('# Teh head', '# The head'));
  // Where only the word changed, it is corrected inside its signs.
  const bold = '**teh** and _teh_, ==teh=='; assert.equal(take(bold, corrections(bold, '**the** and _the_, ==the==')!).md, '**the** and _the_, ==the==');
  const crlf = 'one teh\r\ntwo\r\n'; assert.equal(take(crlf, corrections(crlf, 'one the\n\ntwo')!).md, 'one the\r\ntwo\r\n');
});
test('taking one correction moves the others', () => {
  const md = 'aa bbb cc ddd ee', [x, y, z] = corrections(md, 'aaaa bbb c ddd eee')!, r = take(md, [x], [y, z]);
  assert.equal(r.md, 'aaaa bbb cc ddd ee'); assert.equal(take(r.md, r.rest).md, 'aaaa bbb c ddd eee');
});
test('a page is cut into parts of plain writing', () => {
  const md = '---\ntitle: Teh\n---\nFirst text.\n\n```js\nteh code\n```\nSecond text.\n\n$$\nteh = 1\n$$\n<div>\n\n> quoted text\n\n' + 'Long sentence number one. '.repeat(300) + '\n';
  const parts = partsOf(md); for (const p of parts) { assert.equal(md.slice(p.at, p.at + p.text.length), p.text); assert.ok(p.text.length <= 2500 && p.text === p.text.trimEnd() && !/^\n/.test(p.text)); }
  const all = parts.map(p => p.text).join('\n'); assert.doesNotMatch(all, /Teh|teh|div/); for (const s of ['First text.', 'Second text.', '> quoted text']) assert.ok(all.includes(s)); assert.equal(all.match(/Long sentence number one\./g)!.length, 300);
  assert.deepEqual(partsOf('```\nabc\n```\n12 34\n'), []); assert.deepEqual(partsOf(''), []);
});
test('the server asks for the chosen languages and tidies the answer', async () => {
  let asked = ''; const ai = (text: string, cut = false) => ({ chat: async (m: { text: string }[]) => { asked = m.map(x => x.text).join('\n'); return { text, calls: [], cut }; } }), sig = new AbortController().signal;
  assert.deepEqual(await proofread(ai('<text>\nHi the\n</text>'), 'Hi teh', ['hu', 'en-GB', 'x"; bad', 5], sig), { corrected: 'Hi the' }); assert.match(asked, /written in Hungarian or British English;/);
  await proofread(ai('x'), 'x', [], sig); assert.match(asked, /Find out which language/); assert.equal(answerText('```\nabc\n```', 'abd'), 'abc');
  await assert.rejects(proofread(ai('x', true), 'x', [], sig), /did not finish/); await assert.rejects(proofread(ai(''), 'x', [], sig), /no answer/); await assert.rejects(proofread(ai('x'), 'x'.repeat(6001), [], sig), /At most/); await assert.rejects(proofread(ai('x'), 7, [], sig), /no text/);
});
test('while writing, each paragraph is read alone and a missing full stop is no mistake', () => {
  const md = '# Plan\n\nOne teh.\nSame paragraph.\n\n- teh list\n\n```\ncode here\n```\n';
  assert.deepEqual(partsOf(md, 1500, true).map(p => p.text), ['# Plan', 'One teh.\nSame paragraph.', '- teh list']); assert.equal(partsOf(md).length, 1);
  const t = 'we wnet to the see', c = corrections(t, 'we went to the sea.')!; assert.deepEqual(say(tidy(t, c)), ['wnet>went', 'see>sea']);
  assert.deepEqual(tidy('buy milk and bread', corrections('buy milk and bread', 'buy milk and bread.')!), []);
  const q = 'They was here .'; assert.deepEqual(tidy(q, corrections(q, 'They were here.')!), corrections(q, 'They were here.'));
});
test('it is said where the text goes', () => {
  const a = { ollamaUrl: 'http://localhost:11434', netUrl: 'http://10.0.0.5:1234' };
  assert.match(reader({ ...a, provider: 'ollama' }), /stays/); assert.match(reader({ ...a, provider: 'llamacpp' }), /stays/); assert.match(reader({ ...a, provider: 'network' }), /sent to http:\/\/10/); assert.match(reader({ ...a, provider: 'claude' }), /Anthropic/);
});
