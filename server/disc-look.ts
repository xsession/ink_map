/**
 * Draws what a finished track or image will show on the disc: the file is read back the way the disc will hold it,
 * with the ported read-back of each kind of disc. A whole image has gigabytes, so this runs as a program of its own
 * (see DiscWriter.look) and InkMap goes on answering meanwhile.
 */
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { CD, preview, SECTOR } from '../src/cdimage.ts';
import { BD, bdImageSectors, readback } from '../src/bdimage/index.ts';
import { dvdImageSectors, ReadbackRenderer, readbackOptions } from '../src/dvdimage/index.ts';

export type LookKind = 'cd' | 'dvd' | 'bd';
/** Grey values of a square picture `size` across, black where the disc will be dark. */
export function look(file: string, kind: LookKind, size = 2400): { data: Uint8Array; size: number } {
  const fd = openSync(file, 'r');
  try {
    const length = fstatSync(fd).size;
    if (kind === 'cd') {
      // The sound begins after the 44 bytes of the WAV header. It is read through a window that moves along.
      const bytes = length - 44, sectors = Math.floor(bytes / SECTOR), win = Buffer.alloc(16 << 20);
      if (sectors < 1) throw new Error('This is not a track made for a disc.');
      let from = 0, have = 0;
      const at = (i: number) => {
        if (i < 0 || i >= bytes) return -1;
        if (i < from || i >= from + have) { from = Math.max(0, i - (1 << 20)); have = readSync(fd, win, 0, win.length, 44 + from); if (i >= from + have) return -1; }
        return win[i - from];
      };
      return preview(at, bytes, { ...CD, imageOuter: 60, sectors }, size);
    }
    if (length % 2048 || !length) throw new Error('This is not an image made for a disc.');
    const sectors = length / 2048;
    if (kind === 'dvd') {
      const own = { sourceImageOuterRadiusMm: 60, previewSize: size }, o = readbackOptions(sectors === dvdImageSectors(own) ? own : { ...own, totalSectors: sectors });
      const r = new ReadbackRenderer(o), block = new Uint8Array(32768);
      for (let lba = 0; lba + 16 <= sectors; lba += 16) { if (readSync(fd, block, 0, block.length, lba * 2048) < block.length) break; r.add(lba, block); }
      const made = r.finish();
      return { data: made.data, size: made.size };
    }
    const disc = sectors === bdImageSectors() ? BD : { ...BD, totalSectors: sectors }, cluster = new Uint8Array(65536);
    let held = -1;
    // The picture reaches to the edge of the disc, as the one the image was made from did.
    const made = readback(s => {
      if (s < 0 || s >= sectors) return null;
      const c = s >> 5;
      if (c !== held) { cluster.fill(0); readSync(fd, cluster, 0, cluster.length, c * 65536); held = c; }
      return cluster.subarray((s & 31) * 2048, (s & 31) * 2048 + 2048);
    }, disc, size);
    return { data: made.data, size: made.size };
  } finally { closeSync(fd); }
}

if (import.meta.main && process.send) {
  try { const [file, kind, size] = process.argv.slice(2), made = look(file, kind as LookKind, Number(size) || undefined); process.send({ data: made.data, size: made.size }, () => process.exit(0)); }
  catch (e) { process.send({ error: (e as Error).message }, () => process.exit(1)); }
}
