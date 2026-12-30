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
/**
 * `from` is the sector of the disc at which the file begins: the sound of a mixed CD, or a picture made for the rest
 * of a disc. A DVD or Blu-ray image says itself whether files lie before the picture: it then begins as a disc of
 * files, whose length is written in it.
 */
export function look(file: string, kind: LookKind, size = 2400, from = 0, bytes = 0): { data: Uint8Array; size: number } {
  const fd = openSync(file, 'r');
  try {
    // A drive does not tell its length as a file does, so the bytes on its disc are given.
    const length = bytes || fstatSync(fd).size;
    if (kind === 'cd') {
      // The sound begins after the 44 bytes of the WAV header. It is read through a window that moves along.
      const bytes = length - 44, sectors = Math.floor(bytes / SECTOR) + from, win = Buffer.alloc(16 << 20);
      if (sectors <= from) throw new Error('This is not a track made for a disc.');
      let held = 0, have = 0;
      const at = (i: number) => {
        if (i < 0 || i >= bytes) return -1;
        if (i < held || i >= held + have) { held = Math.max(0, i - (1 << 20)); have = readSync(fd, win, 0, win.length, 44 + held); if (i >= held + have) return -1; }
        return win[i - held];
      };
      return preview(at, bytes, { ...CD, imageOuter: 60, sectors }, size, size > 2400 ? 16 : 48, true, true, from);
    }
    if (length % 2048 || !length) throw new Error('This is not an image made for a disc.');
    const sectors = length / 2048 + from, head = new Uint8Array(2048), step = kind === 'dvd' ? 16 : 32;
    // The first list of a disc of files is in sector 16, and holds the count of the sectors the files take.
    const files = !from && sectors > 16 && readSync(fd, head, 0, 2048, 16 * 2048) === 2048 && head[0] === 1 && String.fromCharCode(...head.subarray(1, 6)) === 'CD001' ? new DataView(head.buffer).getUint32(80, true) : 0;
    const start = Math.min(sectors, Math.ceil(Math.max(files, from) / step) * step);
    if (kind === 'dvd') {
      const own = { sourceImageOuterRadiusMm: 60, previewSize: size }, o = readbackOptions({ ...(sectors === dvdImageSectors(own) ? own : { ...own, totalSectors: sectors }), startSector: start });
      const r = new ReadbackRenderer(o), block = new Uint8Array(32768);
      for (let lba = start; lba + 16 <= sectors; lba += 16) { if (readSync(fd, block, 0, block.length, (lba - from) * 2048) < block.length) break; r.add(lba, block); }
      const made = r.finish();
      return { data: made.data, size: made.size };
    }
    const disc = sectors === bdImageSectors() ? BD : { ...BD, totalSectors: sectors }, cluster = new Uint8Array(65536);
    let held = -1;
    // The picture reaches to the edge of the disc, as the one the image was made from did.
    const made = readback(s => {
      if (s < from || s >= sectors) return null;
      const c = s >> 5;
      if (c !== held) { const at = c * 65536 - from * 2048; cluster.fill(0); if (at >= 0) readSync(fd, cluster, 0, cluster.length, at); else readSync(fd, cluster, -at, cluster.length + at, 0); held = c; }
      return cluster.subarray((s & 31) * 2048, (s & 31) * 2048 + 2048);
    }, disc, size, start);
    return { data: made.data, size: made.size };
  } finally { closeSync(fd); }
}

if (import.meta.main && process.send) {
  try { const [file, kind, from, size, bytes] = process.argv.slice(2), made = look(file, kind as LookKind, Number(size) || undefined, Number(from) || 0, Number(bytes) || 0); process.send({ data: made.data, size: made.size }, () => process.exit(0)); }
  catch (e) { process.send({ error: (e as Error).message }, () => process.exit(1)); }
}
