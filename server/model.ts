import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { VaultError, writeAtomic } from './store.ts';
import { dataDir } from './sync.ts';

/** PP-OCRv6 small, by PaddlePaddle, Apache-2.0. Pinned to one revision and checked after download. */
const FROM = 'https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx/resolve/b8f84f0b80c529de40b4fbb3544b84fa7233a513/';
const FILES = {
  'inference.onnx': { size: 21159378, sha256: '5435fd747c9e0efe15a96d0b378d5bd157e9492ed8fd80edf08f30d02fa24634' },
  'inference.yml': { size: 150579, sha256: 'ab078671bb49f06228eadccd34f1bb501e157f7a047095ffb943ba81512c77d1' },
};
const dir = () => path.join(dataDir(), 'models', 'pp-ocrv6-small');
export const modelFile = (name: string) => (name in FILES ? path.join(dir(), name) : null);
export async function modelReady() {
  for (const [n, f] of Object.entries(FILES)) if ((await fs.stat(path.join(dir(), n)).catch(() => null))?.size !== f.size) return false;
  return true;
}
let running: Promise<void> | null = null;
export function fetchModel(): Promise<void> {
  return (running ??= (async () => {
    for (const [name, f] of Object.entries(FILES)) {
      const res = await fetch(FROM + name, { signal: AbortSignal.timeout(600_000) }).catch(() => null);
      if (!res?.ok) throw new VaultError(502, 'The handwriting model could not be downloaded');
      const data = Buffer.from(await res.arrayBuffer());
      if (createHash('sha256').update(data).digest('hex') !== f.sha256) throw new VaultError(502, 'The downloaded model failed its integrity check');
      await writeAtomic(path.join(dir(), name), data);
    }
  })().finally(() => { running = null; }));
}
