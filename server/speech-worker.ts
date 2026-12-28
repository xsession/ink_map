// Runs the speech model for speech.ts. Started with the folder of the model; ends with the server.
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import path from 'node:path';

interface Recognizer { createStream(): { acceptWaveform(w: { samples: Float32Array; sampleRate: number }): void }; decodeAsync(s: unknown): Promise<{ text: string }> }
const dir = process.argv[2], file = (n: string) => path.join(dir, n), RATE = 16000;
const ready = (async () => {
  const sherpa = createRequire(import.meta.url)('sherpa-onnx-node');
  return await sherpa.OfflineRecognizer.createAsync({
    featConfig: { sampleRate: RATE, featureDim: 80 },
    modelConfig: { transducer: { encoder: file('encoder.int8.onnx'), decoder: file('decoder.int8.onnx'), joiner: file('joiner.int8.onnx') }, tokens: file('tokens.txt'), modelType: 'nemo_transducer', provider: 'cpu',
      numThreads: Math.max(1, Math.min(6, Math.floor(availableParallelism() / 2))), debug: 0 },
  }) as Recognizer;
})();
ready.catch(e => { console.error(e); process.exit(1); });
let last: Promise<unknown> = ready;
process.on('message', (m: { id: number; pcm: Uint8Array }) => {
  last = last.then(async () => {
    const r = await ready, n = m.pcm.byteLength >> 1;
    if (!n) return '';
    const view = new DataView(m.pcm.buffer, m.pcm.byteOffset, n * 2), samples = new Float32Array(n);
    for (let i = 0; i < n; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
    const s = r.createStream(); s.acceptWaveform({ samples, sampleRate: RATE });
    return (await r.decodeAsync(s)).text.trim();
  }).then(text => process.send!({ id: m.id, text }), e => process.send!({ id: m.id, error: String(e) }));
});
process.on('disconnect', () => process.exit(0));
