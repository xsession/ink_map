import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { cleanUp, faithful, Speech } from '../server/speech.ts';
import { Cutter, fit, louder, pcm16, plain, RATE, resample } from '../src/spoken.ts';

const tmp = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-speech-'));
process.env.XDG_DATA_HOME = tmp;
after(() => fs.rm(tmp, { recursive: true, force: true }));
/** Seconds of a tone, or of near silence. */
const tone = (s: number, loud = .2) => Float32Array.from({ length: Math.round(s * RATE) }, (_, i) => Math.sin(i / 8) * loud);
const feed = (c: Cutter, x: Float32Array) => { const out: Float32Array[] = []; for (let i = 0; i < x.length; i += 128) { const p = c.add(x.slice(i, i + 128)); if (p) out.push(p); } return out; };
const secs = (x: Float32Array | null) => (x ? x.length / RATE : 0);

test('speech is cut at pauses, and nothing of it is lost', () => {
  const c = new Cutter();
  assert.equal(feed(c, tone(4)).length, 0); assert.equal(feed(c, tone(1, .0005)).length, 0, 'too short to cut');
  assert.equal(feed(c, tone(3)).length, 0);
  const [a, ...more] = feed(c, tone(.6, .0005)), rest = c.end();
  assert.equal(more.length, 0); assert.ok(secs(a) > 8.1 && secs(a) < 8.5, `cut inside the pause: ${secs(a)}`);
  assert.ok(rest === null, 'only silence is left');
});
test('speech without a pause is cut before it gets too long', () => {
  const c = new Cutter(), out = feed(c, tone(45)), rest = c.end();
  assert.ok(out.length >= 2 && out.every(p => secs(p) <= 20.1));
  assert.ok(Math.abs(out.reduce((n, p) => n + secs(p), secs(rest)) - 45) < .05);
  const quiet = new Cutter(); feed(quiet, tone(3, .0005)); assert.ok(quiet.end() === null, 'silence is not sent');
});
test('a quiet microphone is heard, and background noise alone is not', () => {
  // Words of a third of a second with short gaps, over a steady hiss: at full level and 40 dB lower.
  const talk = (gain: number, noise: number) => Float32Array.from({ length: 5 * RATE }, (_, i) => { const t = i / RATE; return (t > .5 && t < 4 && t % .45 < .33 ? Math.sin(i / 8) * .15 * gain : 0) + (Math.sin(i * 12.9898) * 43758.5453 % 1) * noise; });
  for (const [gain, noise] of [[1, .001], [.01, .00001], [.003, .00003]]) { const c = new Cutter(); feed(c, talk(gain, noise)); const p = c.end(); assert.ok(p, `gain ${gain}`); assert.ok(c.alive); const top = Math.max(...louder(p).map(Math.abs)); assert.ok(top > .04 && top <= .51, `made louder: ${top}`); }
  for (const noise of [.004, .0005, 0]) { const c = new Cutter(); feed(c, talk(0, noise)); assert.ok(c.end() === null, `noise ${noise}`); assert.equal(c.alive, noise > 0); }
  const loud = Float32Array.of(.9, -.8); assert.equal(louder(loud), loud); assert.equal(Math.max(...louder(Float32Array.of(0, 0))), 0);
});
test('sound is brought to the rate and form of the model', () => {
  assert.equal(resample(tone(3), 48000).length, RATE); const x = tone(.1); assert.equal(resample(x, RATE), x);
  const v = new DataView(pcm16(Float32Array.of(0, 1, -1, 2))); assert.deepEqual([0, 2, 4, 6].map(i => v.getInt16(i, true)), [0, 32767, -32767, 32767]);
});
test('sounds that are no words are left out, and spoken line breaks are made', () => {
  assert.equal(plain('Um, I need uh basil.'), 'I need basil.');
  assert.equal(plain('Öö, kell egy új cserép.'), 'Kell egy új cserép.');
  assert.equal(plain('Buy soil. New line. Buy pots.'), 'Buy soil.\nBuy pots.');
  assert.equal(plain('Vegyél földet. Új bekezdés. Öntözd meg.'), 'Vegyél földet.\n\nÖntözd meg.');
  for (const same of ['Start a new line of products.', 'Ez egy új sor a könyvben.', 'The umbrella hums.', 'Ő őt látta.', 'iPhone']) assert.equal(plain(same), same);
});
test('dictated text gets the spaces that belong around it', () => {
  assert.equal(fit('I need', 'basil.'), ' basil.'); assert.equal(fit('I need ', 'basil.'), 'basil.'); assert.equal(fit('(', 'basil'), 'basil');
  assert.equal(fit('', 'Basil', 'and'), 'Basil '); assert.equal(fit('- [ ] ', 'Basil'), 'Basil');
});
test('a cleaned-up text must still be what was said', () => {
  assert.ok(faithful('um so we meet on tuesday no on wednesday at five', 'We meet on Wednesday at five.'));
  assert.ok(faithful('hát öö kedden vagyis szerdán találkozunk a kertben', 'Szerdán találkozunk a kertben.'));
  assert.ok(!faithful('what is the capital of france', 'The capital of France is Paris, a city on the Seine.'));
  assert.ok(!faithful('szerdán találkozunk a kertben és ültetünk', 'We meet in the garden on Wednesday and plant.'));
  assert.ok(!faithful('basil needs sun and water twice a week and it should not stand in the wind or in clay', 'Basil needs sun.')); assert.ok(!faithful('hello there', ''));
});
test('only a model on this computer cleans up, and a wrong answer changes nothing', async () => {
  const ai = (text: string, near = true, cut = false) => ({ near: async () => near, chat: async () => ({ text, calls: [], cut }) }), go = (a: ReturnType<typeof ai>) => cleanUp(a, 'um we meet on wednesday', AbortSignal.timeout(5000));
  assert.deepEqual(await go(ai('We meet on Wednesday.')), { text: 'We meet on Wednesday.', changed: true });
  assert.equal((await go(ai('Sure! Here is a poem about gardens and rain.'))).text, 'um we meet on wednesday');
  assert.equal((await go(ai('We meet', true, true))).changed, false);
  await assert.rejects(go(ai('We meet on Wednesday.', false)), /on this computer/);
});
test('the model runs in a process of its own, which may die', async () => {
  const worker = path.join(tmp, 'worker.mjs'), model = path.join(tmp, 'model'), s = new Speech(worker);
  await fs.writeFile(worker, `process.on('message', m => { const n = m.pcm.byteLength; if (n === 6) process.exit(3); process.send(n === 4 ? { id: m.id, error: 'x' } : { id: m.id, text: n ? 'heard ' + n : '' }); });`);
  await assert.rejects(s.hear(Buffer.alloc(8)), /missing/); await fs.mkdir(model); await assert.rejects(s.use(model), /None of its files/); await assert.rejects(s.use(path.join(tmp, 'nowhere')), /no folder/);
  for (const [n, size] of [['tokens.txt', 93939], ['joiner.int8.onnx', 6355277], ['decoder.int8.onnx', 11845274], ['encoder.int8.onnx', 42486897], ['encoder.int8.weights', 609820416]] as const) { await fs.writeFile(path.join(model, n), ''); await fs.truncate(path.join(model, n), size); }
  for (const given of [model, tmp, path.join(model, 'tokens.txt'), `"${model}"`]) { await s.use(''); await s.use(given); assert.deepEqual([(await s.state()).ready, (await s.state()).dir], [true, model], given); }
  await fs.truncate(path.join(model, 'tokens.txt'), 5); await assert.rejects(s.use(model), /incomplete: tokens\.txt$/); assert.equal((await s.state()).dir, model, 'a wrong choice changes nothing'); await fs.truncate(path.join(model, 'tokens.txt'), 93939);
  const again = new Speech(worker); await again.load(); assert.equal((await again.state()).dir, model);
  assert.deepEqual(await Promise.all([s.hear(Buffer.alloc(0)), s.hear(Buffer.alloc(8)), s.hear(Buffer.alloc(10))]), ['', 'heard 8', 'heard 10']);
  await assert.rejects(s.hear(Buffer.alloc(4)), /not be recognised/); await assert.rejects(s.hear(Buffer.alloc(3)), /cannot be used/);
  await assert.rejects(s.hear(Buffer.alloc(6)), /stopped/); assert.equal(await s.hear(Buffer.alloc(8)), 'heard 8', 'it starts again');
  s.stop();
});
