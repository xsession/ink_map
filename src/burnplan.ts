/**
 * What the disc writer asks the burning programs of the system to do, and how it reads what they answer.
 * Nothing here touches a drive: these are the command lines and the readers of their output, kept apart so that
 * they can be tested without a disc. The programs are wodim (cdrecord), growisofs, genisoimage, cdrdao, readom,
 * dvd+rw-mediainfo, dvd+rw-format, isoinfo, dd and eject.
 */

export interface Drive { /** Such as /dev/sr0. */ dev: string; cdR: boolean; cdRw: boolean; dvdR: boolean; dvdRam: boolean; readDvd: boolean; tray: boolean }
export interface Media {
  /** What kind of disc, as the drive names it: CD-R, DVD+R, BD-RE … Empty when no disc is in. */
  kind: string; family: '' | 'cd' | 'dvd' | 'bd';
  /** blank, appendable or complete; empty when it could not be told. */
  status: string; rewritable: boolean;
  /** Bytes that are on it, and bytes that still fit; -1 where unknown. */
  used: number; free: number;
}
export type Task =
  | { do: 'image'; dev: string; image: string; family: 'cd' | 'dvd' | 'bd'; speed?: number; simulate?: boolean }
  | { do: 'audio'; dev: string; /** A .cue file, or .wav files in the order of the tracks. */ files: string[]; speed?: number; simulate?: boolean }
  | { do: 'files'; dev: string; family: 'dvd' | 'bd'; items: Graft[]; label: string; speed?: number; simulate?: boolean }
  | { do: 'make'; out: string; items: Graft[]; label: string }
  | { do: 'read'; dev: string; out: string }
  | { do: 'blank'; dev: string; kind: string; whole?: boolean }
  | { do: 'eject'; dev: string };
/** A file or folder to put on a disc, and the name it gets there. */
export interface Graft { path: string; as: string }
export interface Step { name: string; program: string; args: string[]; /** Which reader understands its output. */ reads: 'wodim' | 'growisofs' | 'genisoimage' | 'dd' | 'cdrdao' | 'none' }

/** The drives the system knows, from the text of /proc/sys/dev/cdrom/info. */
export function parseDrives(info: string): Drive[] {
  const row = (label: string) => new RegExp(`^${label}:\\s*(.*)$`, 'm').exec(info)?.[1].trim().split(/\s+/).filter(Boolean) ?? [];
  const names = row('drive name'), yes = (label: string, n: number) => row(label)[n] === '1';
  return names.map((name, n) => ({ dev: `/dev/${name}`, cdR: yes('Can write CD-R', n), cdRw: yes('Can write CD-RW', n), dvdR: yes('Can write DVD-R', n), dvdRam: yes('Can write DVD-RAM', n), readDvd: yes('Can read DVD', n), tray: yes('Can open tray', n) }))
    .filter(d => /^\/dev\/[a-z]+\d+$/.test(d.dev));
}
export const canWrite = (d: Drive) => d.cdR || d.cdRw || d.dvdR || d.dvdRam;
const NONE: Media = { kind: '', family: '', status: '', rewritable: false, used: -1, free: -1 };
/** A DVD or Blu-ray, from what dvd+rw-mediainfo prints. Null when it names no such disc. */
export function parseMediaInfo(text: string): Media | null {
  const kind = /Mounted Media:\s*[0-9A-Fa-f]+h,\s*(.+)$/m.exec(text)?.[1].trim();
  if (!kind) return null;
  const status = /Disc status:\s*(\S+)/.exec(text)?.[1].toLowerCase() ?? '', blocks = (re: RegExp) => { const m = re.exec(text); return m ? Number(m[1]) * 2048 : -1; };
  const cap = /READ CAPACITY:\s*(\d+)\*2048/.exec(text), free = blocks(/Free Blocks:\s*(\d+)\*2KB/);
  return { kind, family: /^BD/i.test(kind) ? 'bd' : 'dvd', status, rewritable: /RW|RE|RAM/i.test(kind), used: status === 'blank' ? 0 : cap ? Number(cap[1]) * 2048 : -1, free: status === 'complete' && !/RW|RE|RAM/i.test(kind) ? 0 : free };
}
/** A CD, from what `cdrdao disk-info` prints. Null when it names none. */
export function parseCdInfo(text: string): Media | null {
  const field = (label: string) => new RegExp(`^${label}\\s*:\\s*(.+)$`, 'm').exec(text)?.[1].trim();
  const rw = field('CD-RW'), empty = field('CD-R empty'), total = /Total Capacity\s*:.*\((\d+) blocks/.exec(text), left = /Remaining Capacity\s*:.*\((\d+) blocks/.exec(text), toc = field('Toc Type');
  if (rw === undefined && empty === undefined && toc === undefined) return null;
  // A sector of a CD holds 2048 bytes of data, or 2352 of sound; the smaller number is the safe one.
  const all = total ? Number(total[1]) * 2048 : -1, free = empty === 'yes' ? all : left ? Number(left[1]) * 2048 : empty === 'no' && field('Appendable') === 'no' ? 0 : -1;
  return { kind: rw === 'yes' ? 'CD-RW' : empty !== undefined ? 'CD-R' : 'CD', family: 'cd', status: empty === 'yes' ? 'blank' : field('Appendable') === 'yes' ? 'appendable' : 'complete', rewritable: rw === 'yes', used: empty === 'yes' ? 0 : all >= 0 && free >= 0 ? all - free : -1, free };
}
export const noMedia = (): Media => ({ ...NONE });

const speed = (n?: number) => (n && n > 0 ? [`speed=${Math.round(n)}`] : []);
/** `name=path` for genisoimage and growisofs, with the signs that mean something to them made plain. */
export function graft(g: Graft): string {
  const as = g.as.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').split('/').filter(s => s && s !== '.' && s !== '..').join('/');
  if (!as) throw new Error('Everything on the disc needs a name.');
  const plain = (s: string) => s.replace(/\\/g, '\\\\').replace(/=/g, '\\=');
  return `${plain(as)}=${plain(g.path)}`;
}
/** A volume name as ISO 9660 takes it: 32 letters at most, nothing that ends a line. */
export const label = (s: string) => s.replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 32) || 'INKMAP';
const iso = (items: Graft[], name: string) => ['-R', '-J', '-joliet-long', '-udf', '-V', label(name), '-graft-points', ...items.map(graft)];

/** The programs to run for a task, in order. `temp` is where an image may be made on the way. */
export function steps(t: Task): Step[] {
  if (t.do === 'eject') return [{ name: 'Opening the tray', program: 'eject', args: [t.dev], reads: 'none' }];
  if (t.do === 'make') { if (!t.items.length) throw new Error('Add the files for the image first.'); return [{ name: 'Making the image', program: 'genisoimage', args: ['-o', t.out, ...iso(t.items, t.label)], reads: 'genisoimage' }]; }
  if (t.do === 'read') return [{ name: 'Reading the disc', program: 'dd', args: [`if=${t.dev}`, `of=${t.out}`, 'bs=2048', 'conv=noerror', 'status=progress'], reads: 'dd' }];
  if (t.do === 'blank') {
    const k = t.kind.toUpperCase();
    if (k.startsWith('CD')) return [{ name: 'Erasing the CD-RW', program: 'wodim', args: ['-v', `dev=${t.dev}`, `blank=${t.whole ? 'all' : 'fast'}`], reads: 'wodim' }];
    if (/DVD-RW/.test(k)) return [{ name: 'Erasing the DVD-RW', program: 'dvd+rw-format', args: [t.whole ? '-blank=full' : '-blank', t.dev], reads: 'none' }];
    if (/DVD\+RW|BD-RE|DVD-RAM/.test(k)) return [{ name: 'Formatting the disc', program: 'dvd+rw-format', args: ['-force', t.dev], reads: 'none' }];
    throw new Error('This disc cannot be erased: it can be written once only.');
  }
  if (t.do === 'audio') {
    if (!t.files.length) throw new Error('Add the sound files first.');
    const cue = t.files.length === 1 && /\.cue$/i.test(t.files[0]);
    if (!cue && !t.files.every(f => /\.wav$/i.test(f))) throw new Error('An audio CD is made from one .cue file, or from .wav files with CD sound.');
    return [{ name: t.simulate ? 'Trying it without writing' : 'Writing the audio CD', program: 'wodim', args: ['-v', `dev=${t.dev}`, ...speed(t.speed), ...(t.simulate ? ['-dummy'] : []), '-dao', ...(cue ? [`cuefile=${t.files[0]}`] : ['-audio', '-pad', ...t.files])], reads: 'wodim' }];
  }
  if (t.do === 'image') {
    if (t.family === 'cd') return [{ name: t.simulate ? 'Trying it without writing' : 'Writing the image to the CD', program: 'wodim', args: ['-v', `dev=${t.dev}`, ...speed(t.speed), ...(t.simulate ? ['-dummy'] : []), '-dao', '-data', t.image], reads: 'wodim' }];
    return [{ name: t.simulate ? 'Trying it without writing' : 'Writing the image to the disc', program: 'growisofs', args: ['-dvd-compat', ...(t.speed ? [`-speed=${Math.round(t.speed)}`] : []), ...(t.simulate ? ['-dry-run'] : []), '-Z', `${t.dev}=${t.image}`], reads: 'growisofs' }];
  }
  if (!t.items.length) throw new Error('Add the files for the disc first.');
  return [{ name: t.simulate ? 'Trying it without writing' : 'Writing the files to the disc', program: 'growisofs', args: [...(t.speed ? [`-speed=${Math.round(t.speed)}`] : []), ...(t.simulate ? ['-dry-run'] : []), '-Z', t.dev, ...iso(t.items, t.label)], reads: 'growisofs' }];
}
/** Whether a task writes to a disc or erases one, which cannot be taken back. */
export const writes = (t: Task) => (t.do === 'image' || t.do === 'audio' || t.do === 'files') ? !t.simulate : t.do === 'blank';
/** A command as it could be typed, for showing what will be run. */
export const shown = (s: Step) => [s.program, ...s.args].map(a => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`)).join(' ');

/** How far a program has come, between 0 and 1, from a line it printed. Null where the line tells nothing of it. */
export function progress(reads: Step['reads'], line: string, of = 0): number | null {
  let m: RegExpExecArray | null;
  if (reads === 'wodim') return (m = /Track \d+:\s*(\d+) of\s*(\d+) MB written/.exec(line)) && +m[2] > 0 ? Math.min(1, +m[1] / +m[2]) : null;
  if (reads === 'growisofs') return (m = /^\s*(\d+)\/(\d+)\s*\(\s*([\d.]+)%\)/.exec(line)) && +m[2] > 0 ? Math.min(1, +m[1] / +m[2]) : null;
  if (reads === 'genisoimage') return (m = /^\s*([\d.]+)% done/.exec(line)) ? Math.min(1, +m[1] / 100) : null;
  if (reads === 'cdrdao') return (m = /Wrote (\d+) of (\d+) MB/.exec(line)) && +m[2] > 0 ? Math.min(1, +m[1] / +m[2]) : null;
  if (reads === 'dd') return (m = /^(\d+) bytes/.exec(line)) && of > 0 ? Math.min(1, +m[1] / of) : null;
  return null;
}
/** What a failed program most likely means, in words for the person at the drive. */
export function explain(output: string): string {
  if (/Permission denied|Operation not permitted/i.test(output)) return 'InkMap may not use this drive. On Linux, add yourself to the group “cdrom” and log in again.';
  if (/No disk|no media|medium not present|Cannot load media|no disc/i.test(output)) return 'There is no disc in the drive, or the drive cannot read it.';
  if (/not.*(blank|empty)|already.*(written|formatted)|media is not recognized as recordable|is not appendable/i.test(output)) return 'This disc is not empty, or it cannot be written. Put in an empty one, or erase a rewritable one first.';
  if (/Data does not fit|too large|no space|exceeds|overburn/i.test(output)) return 'This does not fit on the disc.';
  if (/Device or resource busy|is mounted|mounted/i.test(output)) return 'The disc is in use by another program. Close what shows it, or unmount it, and try again.';
  if (/Cannot open SCSI driver|No such device|No such file/i.test(output)) return 'The drive or a file was not found.';
  return '';
}
