/**
 * What the disc writer asks the burning programs of the system to do, and how it reads what they answer.
 * Nothing here touches a drive: these are the command lines and the readers of their output, kept apart so that
 * they can be tested without a disc. On Linux the programs are wodim (cdrecord), growisofs, cdrdao, dvd+rw-mediainfo,
 * dvd+rw-format and eject. On Windows the burner that is part of Windows (IMAPI2) is driven through PowerShell.
 * Images are made, read and looked into by InkMap itself (src/iso.ts), the same way on every system.
 */

/** The system InkMap runs on, as far as burning goes. */
export type Os = 'linux' | 'windows' | 'other';

export interface Drive { /** Such as /dev/sr0, or D: on Windows. */ dev: string; /** What the drive calls itself, where that is known. */ name?: string; cdR: boolean; cdRw: boolean; dvdR: boolean; dvdRam: boolean; readDvd: boolean; tray: boolean }
export interface Media {
  /** What kind of disc, as the drive names it: CD-R, DVD+R, BD-RE … Empty when no disc is in. */
  kind: string; family: '' | 'cd' | 'dvd' | 'bd';
  /** blank, appendable or complete; empty when it could not be told. */
  status: string; rewritable: boolean;
  /** Bytes that are on it, and bytes that still fit; -1 where unknown. */
  used: number; free: number;
  /** On a disc that is written in part and not closed: the sector that would be written next. */
  next?: number;
}
export type Task =
  | { do: 'image'; dev: string; image: string; family: 'cd' | 'dvd' | 'bd'; speed?: number; simulate?: boolean; /** Write it after what the disc holds already, instead of onto an empty disc. */ append?: boolean; /** Do not close the disc, so that more can be written onto it later. */ open?: boolean }
  | { do: 'audio'; dev: string; /** A .cue file, or .wav files in the order of the tracks. */ files: string[]; speed?: number; simulate?: boolean; open?: boolean }
  | { do: 'files'; dev: string; family: 'dvd' | 'bd'; items: Graft[]; label: string; speed?: number; simulate?: boolean; open?: boolean }
  | { do: 'make'; out: string; items: Graft[]; label: string }
  | { do: 'read'; dev: string; out: string }
  | { do: 'blank'; dev: string; kind: string; whole?: boolean }
  | { do: 'eject'; dev: string };
/** A file or folder to put on a disc, and the name it gets there. */
export interface Graft { path: string; as: string }
export interface Step { name: string; /** A program of the system, or `inkmap` for what InkMap does itself: `args` then name the work and its files. */ program: string; args: string[]; /** Which reader understands its output. */ reads: 'wodim' | 'growisofs' | 'cdrdao' | 'windows' | 'none'; /** The folder to run it in, where the program looks for files beside the one it is given. */ cwd?: string }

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
  // Every track of the disc names where it would be written next; the last one is where the disc goes on.
  const next = [...text.matchAll(/Next Writable Address:\s*(\d+)\*2KB/g)].at(-1);
  return { kind, family: /^BD/i.test(kind) ? 'bd' : 'dvd', status, rewritable: /RW|RE|RAM/i.test(kind), used: status === 'blank' ? 0 : cap ? Number(cap[1]) * 2048 : -1, free: status === 'complete' && !/RW|RE|RAM/i.test(kind) ? 0 : free, ...(status === 'appendable' && next && { next: Number(next[1]) }) };
}
/** A CD, from what `cdrdao disk-info` prints. Null when it names none. */
export function parseCdInfo(text: string): Media | null {
  const field = (label: string) => new RegExp(`^${label}\\s*:\\s*(.+)$`, 'm').exec(text)?.[1].trim();
  const rw = field('CD-RW'), empty = field('CD-R empty'), total = /Total Capacity\s*:.*\((\d+) blocks/.exec(text), left = /Remaining Capacity\s*:.*\((\d+) blocks/.exec(text), toc = field('Toc Type');
  if (rw === undefined && empty === undefined && toc === undefined) return null;
  // A sector of a CD holds 2048 bytes of data, or 2352 of sound; the smaller number is the safe one.
  const all = total ? Number(total[1]) * 2048 : -1, free = empty === 'yes' ? all : left ? Number(left[1]) * 2048 : empty === 'no' && field('Appendable') === 'no' ? 0 : -1;
  // Where a new session would begin, as a sector; where cdrdao does not say, it is what the disc holds less what is left.
  const said = /^Start of new session\s*:\s*(\d+)\s*\(/m.exec(text), next = said ? Number(said[1]) : total && left ? Number(total[1]) - Number(left[1]) : undefined, open = empty !== 'yes' && field('Appendable') === 'yes';
  return { kind: rw === 'yes' ? 'CD-RW' : empty !== undefined ? 'CD-R' : 'CD', family: 'cd', status: empty === 'yes' ? 'blank' : open ? 'appendable' : 'complete', rewritable: rw === 'yes', used: empty === 'yes' ? 0 : all >= 0 && free >= 0 ? all - free : -1, free, ...(open && next !== undefined && { next }) };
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

/** A text inside single quotes of PowerShell. */
const ps = (v: string) => `'${v.replace(/'/g, "''")}'`;
/** The lines every PowerShell task begins with: find the recorder of a drive letter, and open files as streams without loading them. */
const PS_HEAD = (dev: string) => `$ErrorActionPreference='Stop';$letter=${ps(dev.replace(/\\$/, '') + '\\')};$rec=$null;foreach($id in (New-Object -ComObject IMAPI2.MsftDiscMaster2)){$r=New-Object -ComObject IMAPI2.MsftDiscRecorder2;$r.InitializeDiscRecorder($id);if(@($r.VolumePathNames) -contains $letter){$rec=$r}};if(-not $rec){throw 'No recorder for this drive'};`;
const PS_STREAM = `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;using System.Runtime.InteropServices.ComTypes;public static class InkMapStream{[DllImport("shlwapi.dll",CharSet=CharSet.Unicode,PreserveSig=false)]static extern void SHCreateStreamOnFileEx(string f,uint mode,uint attrs,bool create,IStream t,out IStream s);public static IStream Open(string f){IStream s;SHCreateStreamOnFileEx(f,0x20,0,false,null,out s);return s;}}';`;
const powershell = (name: string, script: string): Step => ({ name, program: 'powershell', args: ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], reads: 'windows' });
/** What InkMap asks PowerShell for the drives: one line of JSON. */
export const PS_DRIVES = `$ErrorActionPreference='Stop';$out=@();foreach($id in (New-Object -ComObject IMAPI2.MsftDiscMaster2)){$r=New-Object -ComObject IMAPI2.MsftDiscRecorder2;$r.InitializeDiscRecorder($id);$out+=[pscustomobject]@{dev=(@($r.VolumePathNames)|Select-Object -First 1);name=("$($r.VendorId) $($r.ProductId)").Trim();profiles=@($r.SupportedProfiles)}};ConvertTo-Json -Compress -InputObject @($out)`;
/** What InkMap asks PowerShell for the disc in a drive: one line of JSON. */
export const psMedia = (dev: string) => `${PS_HEAD(dev)}$f=New-Object -ComObject IMAPI2.MsftDiscFormat2Data;$f.Recorder=$rec;$f.ClientName='InkMap';if(-not $f.IsCurrentMediaSupported($rec)){'{}'}else{ConvertTo-Json -Compress -InputObject ([pscustomobject]@{type=[int]$f.CurrentPhysicalMediaType;blank=[bool]$f.MediaHeuristicallyBlank;free=[double]$f.FreeSectorsOnMedia*2048;total=[double]$f.TotalSectorsOnMedia*2048})}`;
/** The drives of Windows, from the JSON that `PS_DRIVES` prints. The numbers are the kinds of disc a drive writes. */
export function parseWindowsDrives(json: string): Drive[] {
  let rows: unknown; try { rows = JSON.parse(json.trim() || '[]'); } catch { return []; }
  return (Array.isArray(rows) ? rows : [rows]).flatMap((r): Drive[] => {
    const o = r as { dev?: unknown; name?: unknown; profiles?: unknown }, dev = String(o.dev ?? '').replace(/\\$/, ''), p = new Set(Array.isArray(o.profiles) ? o.profiles.map(Number) : []);
    return /^[A-Za-z]:$/.test(dev) ? [{ dev: dev.toUpperCase(), name: String(o.name ?? ''), cdR: p.has(0x09), cdRw: p.has(0x0a), dvdR: p.has(0x11) || p.has(0x1b) || p.has(0x41) || p.has(0x43), dvdRam: p.has(0x12), readDvd: p.has(0x10), tray: true }] : [];
  });
}
/** The kinds of disc as Windows numbers them (IMAPI_MEDIA_PHYSICAL_TYPE). */
const WINDOWS_MEDIA: Record<number, [string, Media['family'], boolean]> = { 1: ['CD-ROM', 'cd', false], 2: ['CD-R', 'cd', false], 3: ['CD-RW', 'cd', true], 4: ['DVD-ROM', 'dvd', false], 5: ['DVD-RAM', 'dvd', true], 6: ['DVD+R', 'dvd', false], 7: ['DVD+RW', 'dvd', true], 8: ['DVD+R DL', 'dvd', false],
  9: ['DVD-R', 'dvd', false], 10: ['DVD-RW', 'dvd', true], 11: ['DVD-R DL', 'dvd', false], 13: ['DVD+RW DL', 'dvd', true], 17: ['BD-ROM', 'bd', false], 18: ['BD-R', 'bd', false], 19: ['BD-RE', 'bd', true] };
export function parseWindowsMedia(json: string): Media {
  let o: { type?: number; blank?: boolean; free?: number; total?: number }; try { o = JSON.parse(json.trim() || '{}'); } catch { return noMedia(); }
  const k = WINDOWS_MEDIA[Number(o.type)]; if (!k) return noMedia();
  const total = Number(o.total) || 0, free = Number(o.free) || 0;
  return { kind: k[0], family: k[1], status: o.blank ? 'blank' : free > 0 ? 'appendable' : 'complete', rewritable: k[2], used: o.blank ? 0 : Math.max(0, total - free), free };
}
function windowsSteps(t: Exclude<Task, { do: 'make' } | { do: 'read' }>): Step[] {
  if ('simulate' in t && t.simulate) throw new Error('Windows cannot try a burn without writing. Take the tick away to write the disc.');
  const head = PS_HEAD(t.dev);
  if (t.do === 'eject') return [powershell('Opening the tray', `${head}$rec.EjectMedia()`)];
  if (t.do === 'blank') { if (!/RW|RE|RAM/i.test(t.kind)) throw new Error('This disc cannot be erased: it can be written once only.'); return [powershell('Erasing the disc', `${head}$e=New-Object -ComObject IMAPI2.MsftDiscFormat2Erase;$e.Recorder=$rec;$e.ClientName='InkMap';$e.FullErase=$${t.whole ? 'true' : 'false'};$e.EraseMedia();'Erased.'`)]; }
  if (t.do === 'image' && t.append) throw new Error('The burner of Windows cannot write onto the rest of a disc that is written in part.');
  if (t.do === 'image') return [powershell('Writing the image to the disc', `${head}${PS_STREAM}$f=New-Object -ComObject IMAPI2.MsftDiscFormat2Data;$f.Recorder=$rec;$f.ClientName='InkMap';$f.ForceMediaToBeClosed=$${t.open ? 'false' : 'true'};if(-not $f.IsCurrentMediaSupported($rec)){throw 'media is not recognized as recordable'};$s=[InkMapStream]::Open(${ps(t.image)});$f.Write($s);'Written.'`)];
  if (t.do === 'audio') {
    if (!t.files.length) throw new Error('Add the sound files first.');
    if (t.files.length === 1 && /\.toc$/i.test(t.files[0])) throw new Error('The burner of Windows cannot write a CD with files and sound together. Burn the .cue file beside this list with a program that burns CUE sheets.');
    if (!t.files.every(f => /\.raw$/i.test(f))) throw new Error('For Windows the sound is first written as plain CD sound without a header; InkMap does that itself.');
    // Each file is one track of plain CD sound: 2352 bytes for every 75th of a second.
    return [powershell('Writing the audio CD', `${head}${PS_STREAM}$f=New-Object -ComObject IMAPI2.MsftDiscFormat2TrackAtOnce;$f.Recorder=$rec;$f.ClientName='InkMap';$f.PrepareMedia();try{foreach($p in @(${t.files.map(ps).join(',')})){$f.AddAudioTrack([InkMapStream]::Open($p));"Track written: $p"}}finally{$f.ReleaseMedia()};'Written.'`)];
  }
  throw new Error('Files are written from an image, which InkMap makes first.');
}

/**
 * The work for a task, in order. Making an image and reading a disc are done by InkMap itself on every system;
 * files are always put on a disc by way of an image, which the caller makes first and names as `image`.
 */
export function steps(t: Task, os: Os = 'linux'): Step[] {
  if (t.do === 'make') { if (!t.items.length) throw new Error('Add the files for the image first.'); return [{ name: 'Making the image', program: 'inkmap', args: ['make', t.out], reads: 'none' }]; }
  if (t.do === 'read') return [{ name: 'Reading the disc', program: 'inkmap', args: ['read', t.dev, t.out], reads: 'none' }];
  if (t.do === 'files') throw new Error('Files are written from an image, which InkMap makes first.');
  if (os === 'windows') return windowsSteps(t);
  if (os !== 'linux') throw new Error('Discs can be written on Linux and on Windows. On this system InkMap makes, reads and looks into images only.');
  if (t.do === 'eject') return [{ name: 'Opening the tray', program: 'eject', args: [t.dev], reads: 'none' }];
  if (t.do === 'blank') {
    const k = t.kind.toUpperCase();
    if (k.startsWith('CD')) { if (!/RW/.test(k)) throw new Error('This disc cannot be erased: it can be written once only.'); return [{ name: 'Erasing the CD-RW', program: 'wodim', args: ['-v', `dev=${t.dev}`, `blank=${t.whole ? 'all' : 'fast'}`], reads: 'wodim' }]; }
    if (/DVD-RW/.test(k)) return [{ name: 'Erasing the DVD-RW', program: 'dvd+rw-format', args: [t.whole ? '-blank=full' : '-blank', t.dev], reads: 'none' }];
    if (/DVD\+RW|BD-RE|DVD-RAM/.test(k)) return [{ name: 'Formatting the disc', program: 'dvd+rw-format', args: ['-force', t.dev], reads: 'none' }];
    throw new Error('This disc cannot be erased: it can be written once only.');
  }
  if (t.do === 'audio') {
    if (!t.files.length) throw new Error('Add the sound files first.');
    const cue = t.files.length === 1 && /\.cue$/i.test(t.files[0]);
    // A CD with files and sound, as "Disc copy as QR codes" writes it with files: cdrdao burns it from its list, in which the files are named as they lie beside it.
    if (t.files.length === 1 && /\.toc$/i.test(t.files[0])) {
      const at = Math.max(t.files[0].lastIndexOf('/'), t.files[0].lastIndexOf('\\'));
      return [{ name: t.simulate ? 'Trying it without writing' : 'Writing the CD with its files and its sound', program: 'cdrdao', args: [t.simulate ? 'simulate' : 'write', '--device', t.dev, ...(t.speed ? ['--speed', String(Math.round(t.speed))] : []), ...(t.open ? ['--multi'] : []), '-n', t.files[0]], reads: 'cdrdao', ...(at > 0 && { cwd: t.files[0].slice(0, at) }) }];
    }
    if (!cue && !t.files.every(f => /\.wav$/i.test(f))) throw new Error('An audio CD is made from one .cue file or .toc list, or from .wav files with CD sound.');
    return [{ name: t.simulate ? 'Trying it without writing' : 'Writing the audio CD', program: 'wodim', args: ['-v', `dev=${t.dev}`, ...speed(t.speed), ...(t.simulate ? ['-dummy'] : []), ...(t.open ? ['-multi'] : []), '-dao', ...(cue ? [`cuefile=${t.files[0]}`] : ['-audio', '-pad', ...t.files])], reads: 'wodim' }];
  }
  if (t.append) {
    if (t.family === 'cd') throw new Error('On a CD the rest is written as a track of sound, from its .toc list under “Audio CD”.');
    return [{ name: t.simulate ? 'Trying it without writing' : 'Writing onto the rest of the disc', program: 'growisofs', args: [...(t.open ? [] : ['-dvd-compat']), ...(t.speed ? [`-speed=${Math.round(t.speed)}`] : []), ...(t.simulate ? ['-dry-run'] : []), '-M', `${t.dev}=${t.image}`], reads: 'growisofs' }];
  }
  if (t.family === 'cd') return [{ name: t.simulate ? 'Trying it without writing' : 'Writing the image to the CD', program: 'wodim', args: ['-v', `dev=${t.dev}`, ...speed(t.speed), ...(t.simulate ? ['-dummy'] : []), ...(t.open ? ['-multi'] : []), '-dao', '-data', t.image], reads: 'wodim' }];
  return [{ name: t.simulate ? 'Trying it without writing' : 'Writing the image to the disc', program: 'growisofs', args: [...(t.open ? [] : ['-dvd-compat']), ...(t.speed ? [`-speed=${Math.round(t.speed)}`] : []), ...(t.simulate ? ['-dry-run'] : []), '-Z', `${t.dev}=${t.image}`], reads: 'growisofs' }];
}
/** Whether a task writes to a disc or erases one, which cannot be taken back. */
export const writes = (t: Task) => (t.do === 'image' || t.do === 'audio' || t.do === 'files') ? !t.simulate : t.do === 'blank';
/** A command as it could be typed, for showing what will be run. */
export const shown = (s: Step) => (s.program === 'inkmap' ? (s.args[0] === 'make' ? `InkMap writes the image ${s.args[1]}` : `InkMap reads ${s.args[1]} into ${s.args[2]}`) : s.program === 'powershell' ? `powershell (the burner of Windows): ${s.args.at(-1)!.replace(/^.*?(\$[fe]=New-Object)/, '$1').slice(0, 400)}` : shownPlain(s));
const shownPlain = (s: Step) => [s.program, ...s.args].map(a => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`)).join(' ');

/** How far a program has come, between 0 and 1, from a line it printed. Null where the line tells nothing of it. */
export function progress(reads: Step['reads'], line: string): number | null {
  let m: RegExpExecArray | null;
  if (reads === 'wodim') return (m = /Track \d+:\s*(\d+) of\s*(\d+) MB written/.exec(line)) && +m[2] > 0 ? Math.min(1, +m[1] / +m[2]) : null;
  if (reads === 'growisofs') return (m = /^\s*(\d+)\/(\d+)\s*\(\s*([\d.]+)%\)/.exec(line)) && +m[2] > 0 ? Math.min(1, +m[1] / +m[2]) : null;
  if (reads === 'cdrdao') return (m = /Wrote (\d+) of (\d+) MB/.exec(line)) && +m[2] > 0 ? Math.min(1, +m[1] / +m[2]) : null;
  return null;
}
/** What a failed program most likely means, in words for the person at the drive. */
export function explain(output: string): string {
  if (/Permission denied|Operation not permitted|EACCES|EPERM|Access is denied/i.test(output)) return 'InkMap may not use this drive. On Linux, add yourself to the group “cdrom” and log in again; on Windows, start InkMap as an administrator to read a disc into an image.';
  if (/0xC0AA0|IMAPI|Retrieving the COM class factory/i.test(output)) return 'The burner of Windows refused. Is the disc empty and of a kind this drive writes? If another program has the drive open, close it.';
  if (/No disk|no media|medium not present|Cannot load media|no disc/i.test(output)) return 'There is no disc in the drive, or the drive cannot read it.';
  if (/not.*(blank|empty)|already.*(written|formatted)|media is not recognized as recordable|is not appendable/i.test(output)) return 'This disc is not empty, or it cannot be written. Put in an empty one, or erase a rewritable one first.';
  if (/Data does not fit|too large|no space|exceeds|overburn/i.test(output)) return 'This does not fit on the disc.';
  if (/Device or resource busy|is mounted|mounted/i.test(output)) return 'The disc is in use by another program. Close what shows it, or unmount it, and try again.';
  if (/Cannot open SCSI driver|No such device|No such file/i.test(output)) return 'The drive or a file was not found.';
  return '';
}
