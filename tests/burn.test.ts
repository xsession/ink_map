import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { Burner } from '../server/burn.ts';
import { canWrite, explain, graft, label, parseCdInfo, parseDrives, parseMediaInfo, parseWindowsDrives, parseWindowsMedia, progress, psMedia, shown, steps, writes, type Task } from '../src/burnplan.ts';
import { readImage } from '../src/iso.ts';

const tmp = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-burn-'));
after(() => fs.rm(tmp, { recursive: true, force: true }));
const has = (program: string) => { try { execFileSync('sh', ['-c', `command -v ${program}`], { stdio: 'ignore' }); return true; } catch { return false; } };
const INFO = `CD-ROM information, Id: cdrom.c 3.20 2003/12/17\n\ndrive name:\t\tsr1\tsr0\ndrive speed:\t\t48\t1\nCan open tray:\t\t1\t1\nCan write CD-R:\t\t1\t0\nCan write CD-RW:\t1\t0\nCan read DVD:\t\t1\t0\nCan write DVD-R:\t1\t0\nCan write DVD-RAM:\t0\t0\n`;

test('the drives of the system, and what each can do', () => {
  const d = parseDrives(INFO);
  assert.deepEqual(d, [{ dev: '/dev/sr1', cdR: true, cdRw: true, dvdR: true, dvdRam: false, readDvd: true, tray: true }, { dev: '/dev/sr0', cdR: false, cdRw: false, dvdR: false, dvdRam: false, readDvd: false, tray: true }]);
  assert.deepEqual(d.map(canWrite), [true, false]); assert.deepEqual(parseDrives(''), []); assert.deepEqual(parseDrives('drive name:\t../etc\n'), [], 'only names of devices');
});
test('the disc in a drive is told from what the programs print', () => {
  const blank = parseMediaInfo('INQUIRY:                [HL-DT-ST][BD-RE  WH16NS40 ][1.02]\n Mounted Media:         41h, BD-R SRM\n Disc status:           blank\n Number of Sessions:    1\n READ TRACK INFORMATION[#1]:\n Free Blocks:           12219392*2KB\n');
  assert.deepEqual(blank, { kind: 'BD-R SRM', family: 'bd', status: 'blank', rewritable: false, used: 0, free: 12219392 * 2048 });
  const full = parseMediaInfo(' Mounted Media:         1Bh, DVD+R\n Disc status:           complete\n Free Blocks:           0*2KB\nREAD CAPACITY:          2295104*2048=4700372992\n');
  assert.deepEqual(full, { kind: 'DVD+R', family: 'dvd', status: 'complete', rewritable: false, used: 4700372992, free: 0 });
  assert.equal(parseMediaInfo(' Mounted Media:         1Ah, DVD+RW\n Disc status:           complete\n Free Blocks:           2295104*2KB\n')!.rewritable, true);
  assert.equal(parseMediaInfo(':-( non-DVD media mounted, exiting...'), null);
  assert.deepEqual(parseCdInfo('CD-RW                : no\nTotal Capacity       : 79:57:72 (359847 blocks, 703/807 MB)\nCD-R medium          : Ritek Co.\nCD-R empty           : yes\n'), { kind: 'CD-R', family: 'cd', status: 'blank', rewritable: false, used: 0, free: 359847 * 2048 });
  const part = parseCdInfo('CD-RW                : yes\nTotal Capacity       : 79:57:72 (359847 blocks, 703/807 MB)\nCD-R empty           : no\nToc Type             : CD-DA or CD-ROM\nAppendable           : yes\nRemaining Capacity   : 40:00:00 (180000 blocks, 351/403 MB)\n')!;
  assert.deepEqual([part.kind, part.status, part.rewritable, part.free, part.used], ['CD-RW', 'appendable', true, 180000 * 2048, 179847 * 2048]);
  assert.equal(parseCdInfo('ERROR: Cannot setup device /dev/sr0: Permission denied'), null);
});
test('each task becomes the command the burning program wants', () => {
  const line = (t: Task) => steps(t).map(shown);
  assert.deepEqual(line({ do: 'image', dev: '/dev/sr1', image: '/home/me/a b.iso', family: 'cd', speed: 16 }), [`wodim -v dev=/dev/sr1 speed=16 -dao -data '/home/me/a b.iso'`]);
  assert.deepEqual(line({ do: 'image', dev: '/dev/sr1', image: '/x/a.iso', family: 'cd', simulate: true }), ['wodim -v dev=/dev/sr1 -dummy -dao -data /x/a.iso']);
  assert.deepEqual(line({ do: 'image', dev: '/dev/sr1', image: '/x/a.iso', family: 'bd', speed: 4 }), ['growisofs -dvd-compat -speed=4 -Z /dev/sr1=/x/a.iso']);
  assert.deepEqual(line({ do: 'audio', dev: '/dev/sr1', files: ['/x/disc.cue'] }), ['wodim -v dev=/dev/sr1 -dao cuefile=/x/disc.cue']);
  assert.deepEqual(line({ do: 'audio', dev: '/dev/sr1', files: ['/x/1.wav', '/x/2.WAV'], speed: 8 }), ['wodim -v dev=/dev/sr1 speed=8 -dao -audio -pad /x/1.wav /x/2.WAV']);
  assert.throws(() => steps({ do: 'files', dev: '/dev/sr1', family: 'dvd', items: [{ path: '/x', as: 'x' }], label: '' }), /from an image/);
  assert.deepEqual(line({ do: 'make', out: '/x/out.iso', items: [{ path: '/x/f', as: 'f' }], label: '' }), ['InkMap writes the image /x/out.iso']);
  assert.deepEqual(line({ do: 'read', dev: '/dev/sr0', out: '/x/copy.iso' }), ['InkMap reads /dev/sr0 into /x/copy.iso']);
  assert.deepEqual(line({ do: 'blank', dev: '/dev/sr1', kind: 'CD-RW' }), ['wodim -v dev=/dev/sr1 blank=fast']); assert.deepEqual(line({ do: 'blank', dev: '/dev/sr1', kind: 'CD-RW', whole: true }), ['wodim -v dev=/dev/sr1 blank=all']);
  assert.deepEqual(line({ do: 'blank', dev: '/dev/sr1', kind: 'DVD-RW' }), ['dvd+rw-format -blank /dev/sr1']); assert.deepEqual(line({ do: 'blank', dev: '/dev/sr1', kind: 'BD-RE' }), ['dvd+rw-format -force /dev/sr1']);
  assert.throws(() => steps({ do: 'blank', dev: '/dev/sr1', kind: 'DVD+R' }), /written once/); assert.throws(() => steps({ do: 'blank', dev: '/dev/sr1', kind: 'CD-R' }), /written once/); assert.deepEqual(line({ do: 'eject', dev: '/dev/sr1' }), ['eject /dev/sr1']);
  assert.throws(() => steps({ do: 'audio', dev: '/dev/sr1', files: ['/x/a.mp3'] }), /\.cue file or \.toc list, or from \.wav/); assert.throws(() => steps({ do: 'audio', dev: '/dev/sr1', files: [] }), /Add the sound/); assert.throws(() => steps({ do: 'make', out: '/x', items: [], label: '' }), /Add the files/);
  assert.throws(() => graft({ path: '/x', as: '../..' }), /needs a name/); assert.equal(graft({ path: '/a\\b', as: 'x/../y' }), 'x/y=/a\\\\b'); assert.equal(label('  a\nb '.padEnd(60, 'x')).length, 32);
  assert.deepEqual([{ do: 'image', dev: '', image: '', family: 'cd' }, { do: 'image', dev: '', image: '', family: 'cd', simulate: true }, { do: 'blank', dev: '', kind: '' }, { do: 'read', dev: '', out: '' }, { do: 'make', out: '', items: [], label: '' }, { do: 'eject', dev: '' }].map(t => writes(t as Task)), [true, false, true, false, false, false]);
});
test('how far a program is, and what its failure means', () => {
  assert.equal(progress('wodim', 'Track 01:  350 of  700 MB written (fifo 100%) [buf  99%]  16.2x.'), 0.5); assert.equal(progress('wodim', 'Starting to write CD/DVD at speed 16.0'), null);
  assert.equal(progress('growisofs', ' 1175093248/4700372992 (25.0%) @8.0x, remaining 5:20 RBU 100.0% UBU  99.8%'), 0.25); assert.equal(progress('cdrdao', 'Wrote 70 of 700 MB (Buffers 100%  98%).'), 0.1); assert.equal(progress('windows', 'Written.'), null);
  assert.match(explain('wodim: Permission denied. Cannot open SCSI driver.'), /group “cdrom”/); assert.match(explain(':-( unable to PREVENT MEDIA REMOVAL: medium not present'), /no disc/);
  assert.match(explain('growisofs: media is not recognized as recordable DVD: 10'), /not empty, or it cannot be written/); assert.match(explain(':-( /dev/sr0: 2298496 blocks are free, 3000000 to be written!\nData does not fit'), /does not fit/);
  assert.match(explain('Exception from HRESULT: 0xC0AA0406'), /burner of Windows refused/); assert.match(explain('EACCES: permission denied, open /dev/sr0'), /may not use this drive/);
  assert.equal(explain('something else entirely'), '');
});
test('on Windows the burner of the system is asked, with every path and letter made safe', () => {
  const win = (t: Task) => steps(t, 'windows');
  const [img] = win({ do: 'image', dev: 'D:', image: String.raw`C:\Users\it's me\a.iso`, family: 'dvd' });
  assert.equal(img.program, 'powershell'); assert.deepEqual(img.args.slice(0, 5), ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command']);
  const script = img.args[5]; assert.ok(script.includes(String.raw`$letter='D:\'`)); assert.ok(script.includes(String.raw`[InkMapStream]::Open('C:\Users\it''s me\a.iso')`), 'a quote in a path cannot end the text'); assert.ok(script.includes('IMAPI2.MsftDiscFormat2Data') && script.includes('$f.Write($s)'));
  assert.match(shown(img), /^powershell \(the burner of Windows\): \$f=New-Object -ComObject IMAPI2\.MsftDiscFormat2Data/);
  assert.ok(win({ do: 'blank', dev: 'E:', kind: 'DVD+RW', whole: true })[0].args[5].includes('$e.FullErase=$true;$e.EraseMedia()')); assert.throws(() => win({ do: 'blank', dev: 'E:', kind: 'DVD+R' }), /written once/);
  assert.ok(win({ do: 'eject', dev: 'E:' })[0].args[5].endsWith('$rec.EjectMedia()')); assert.throws(() => win({ do: 'image', dev: 'D:', image: 'C:\\a.iso', family: 'cd', simulate: true }), /cannot try a burn/);
  const audio = win({ do: 'audio', dev: 'D:', files: ['C:\\t\\1.raw', 'C:\\t\\2.raw'] })[0].args[5]; assert.ok(audio.includes(String.raw`@('C:\t\1.raw','C:\t\2.raw')`) && audio.includes('MsftDiscFormat2TrackAtOnce') && audio.includes('ReleaseMedia'));
  assert.throws(() => win({ do: 'audio', dev: 'D:', files: ['C:\\a.wav'] }), /plain CD sound/); assert.ok(psMedia('F:').includes(String.raw`$letter='F:\'`));
  assert.deepEqual(steps({ do: 'make', out: 'C:\\o.iso', items: [{ path: 'C:\\f', as: 'f' }], label: '' }, 'windows').map(x => x.program), ['inkmap'], 'images are made the same way everywhere');
  assert.throws(() => steps({ do: 'eject', dev: '/dev/disk2' }, 'other'), /Linux and on Windows/); assert.equal(steps({ do: 'read', dev: '/dev/disk2', out: '/x.iso' }, 'other')[0].program, 'inkmap');
  assert.deepEqual(parseWindowsDrives('[{"dev":"D:\\\\","name":"HL-DT-ST BD-RE WH16NS40","profiles":[67,65,27,17,10,9,16,8]},{"dev":"E:\\\\","name":"Reader","profiles":[16,8]},{"dev":"..\\\\x","profiles":[9]}]'),
    [{ dev: 'D:', name: 'HL-DT-ST BD-RE WH16NS40', cdR: true, cdRw: true, dvdR: true, dvdRam: false, readDvd: true, tray: true }, { dev: 'E:', name: 'Reader', cdR: false, cdRw: false, dvdR: false, dvdRam: false, readDvd: true, tray: true }]);
  assert.deepEqual(parseWindowsDrives('{"dev":"d:\\\\","name":"x","profiles":[9]}').map(d => d.dev), ['D:'], 'one drive comes without the brackets'); assert.deepEqual(parseWindowsDrives('not json'), []);
  assert.deepEqual(parseWindowsMedia('{"type":18,"blank":true,"free":25025314816,"total":25025314816}'), { kind: 'BD-R', family: 'bd', status: 'blank', rewritable: false, used: 0, free: 25025314816 });
  assert.deepEqual(parseWindowsMedia('{"type":3,"blank":false,"free":0,"total":736966656}'), { kind: 'CD-RW', family: 'cd', status: 'complete', rewritable: true, used: 736966656, free: 0 }); assert.equal(parseWindowsMedia('{}').kind, '');
});
test('an image is made from files and looked into, and nothing is written without a clear yes', async () => {
  const info = path.join(tmp, 'info'), src = path.join(tmp, 'src'), out = path.join(tmp, 'out.iso');
  await fs.writeFile(info, INFO); await fs.mkdir(path.join(src, 'sub'), { recursive: true }); await fs.writeFile(path.join(src, 'hello world.txt'), 'hello'); await fs.writeFile(path.join(src, 'sub', 'deep.txt'), 'deep');
  const b = new Burner(info, 'linux'), wait = async () => { for (let i = 0; i < 400 && (await b.state()).job.state === 'working'; i++) await new Promise(r => setTimeout(r, 50)); return (await b.state()).job; };
  const st = await b.state(); assert.deepEqual(st.drives.map(d => d.dev), ['/dev/sr1', '/dev/sr0']); assert.equal(st.job.state, 'idle'); assert.equal(st.os, 'linux'); assert.equal(st.able, true);
  const items = [{ path: src, as: 'Stuff' }, { path: path.join(src, 'hello world.txt'), as: '' }];
  assert.deepEqual(await b.preview({ task: { do: 'make', out, items, label: 'Test disc' } }), { title: 'Making out.iso', writes: false, commands: [`InkMap writes the image ${out}`] });
  await b.start({ task: { do: 'make', out, items, label: 'Test disc' } });
  const done = await wait(); assert.equal(done.state, 'done', done.error + '\n' + done.log.join('\n')); assert.match(done.log.at(-1)!, /^3 files, [\d,.\s]+ bytes\.$/);
  const look = await b.look(out); assert.equal(look.label, 'Test disc'); assert.deepEqual(look.files, ['/Stuff', '/Stuff/hello world.txt', '/Stuff/sub', '/Stuff/sub/deep.txt', '/hello world.txt']);
  const img = await fs.readFile(out), deep = (await readImage(async (at, n) => img.subarray(at, at + n))).files.find(f => f.path.endsWith('deep.txt'))!; assert.equal(img.subarray(deep.at, deep.at + deep.size).toString(), 'deep');
  if (has('isoinfo')) assert.equal(execFileSync('isoinfo', ['-J', '-x', '/Stuff/hello world.txt', '-i', out], { encoding: 'utf8' }), 'hello', 'the system reads it too');
  await assert.rejects(b.start({ task: { do: 'make', out, items, label: '' } }), /is there already/); await assert.rejects(b.look(path.join(tmp, 'none.iso')), /no such image/); await assert.rejects(b.look(path.join(src, 'hello world.txt')), /not a disc image/);
  // A disc is read into an image by InkMap itself; here a file stands in for the drive.
  const disc = path.join(tmp, 'sr9'), copy = path.join(tmp, 'copy.iso'); await fs.copyFile(out, disc);
  await fs.writeFile(info, INFO.replace('sr1\tsr0', `sr1\tsr0`)); const reader = new Burner(info, 'linux'); (reader as unknown as { drives: () => Promise<unknown> }).drives = async () => [{ dev: disc, cdR: false, cdRw: false, dvdR: false, dvdRam: false, readDvd: true, tray: true }];
  await reader.start({ task: { do: 'read', dev: disc, out: copy } }); for (let i = 0; i < 400 && (await reader.state()).job.state === 'working'; i++) await new Promise(r => setTimeout(r, 50));
  assert.equal((await reader.state()).job.state, 'done', (await reader.state()).job.error); assert.deepEqual(await fs.readFile(copy), img);
  // What cannot be taken back needs a drive of this computer that can write, and a clear yes.
  await assert.rejects(b.start({ task: { do: 'image', dev: '/dev/sda', image: out, family: 'dvd' }, confirm: true }), /one of the drives/);
  await assert.rejects(b.start({ task: { do: 'image', dev: '/dev/sr0', image: out, family: 'dvd' }, confirm: true }), /read discs but not write/);
  await assert.rejects(b.start({ task: { do: 'image', dev: '/dev/sr1', image: out, family: 'dvd' } }), /has to be confirmed/); await assert.rejects(b.start({ task: { do: 'blank', dev: '/dev/sr1', kind: 'CD-RW' }, confirm: 'yes' as never }), /has to be confirmed/);
  await assert.rejects(b.start({ task: { do: 'image', dev: '/dev/sr1', image: 'rel.iso', family: 'cd' }, confirm: true }), /whole path/); await assert.rejects(b.start({ task: { do: 'image', dev: '/dev/sr1', image: out, family: 'tape' }, confirm: true }), /CD, a DVD or a Blu-ray/);
  await assert.rejects(b.start({ task: { do: 'files', dev: '/dev/sr1', family: 'dvd', items: [{ path: path.join(tmp, 'gone') }], label: '' }, confirm: true }), /is not there/); await assert.rejects(b.start({}), /No task/); await assert.rejects(b.start({ task: { do: 'explode', dev: '/dev/sr1' } }), /Unknown task|read discs|Say whether/);
  const cd = await b.preview({ task: { do: 'files', dev: '/dev/sr1', family: 'cd', items, label: 'x', speed: 8, simulate: true } }); assert.equal(cd.commands.length, 2); assert.match(cd.commands[0], /^InkMap writes the image .*files-\d+\.iso$/); assert.match(cd.commands[1], /^wodim -v dev=\/dev\/sr1 speed=8 -dummy -dao -data .*files-\d+\.iso$/); assert.equal(cd.writes, false);
  const dvd = await b.preview({ task: { do: 'files', dev: '/dev/sr1', family: 'bd', items, label: 'x' } }); assert.match(dvd.commands[1], /^growisofs -dvd-compat -Z \/dev\/sr1=.*files-\d+\.iso$/); assert.equal(dvd.writes, true);
  assert.equal((await b.state()).job.state, 'done', 'a refused task leaves the last one as it was');
  // On a system without a burner, images still work and writing is refused in words.
  const other = new Burner(info, 'other'); assert.deepEqual(await other.drives(), []); assert.equal((await other.state()).able, false);
  const o2 = path.join(tmp, 'other.iso'); await other.start({ task: { do: 'make', out: o2, items, label: 'o' } }); for (let i = 0; i < 400 && (await other.state()).job.state === 'working'; i++) await new Promise(r => setTimeout(r, 50)); assert.equal((await other.look(o2)).files.length, 5);
});

test('a CD with files and sound is burnt by cdrdao from its list, in the folder of the list', () => {
  assert.deepEqual(steps({ do: 'audio', dev: '/dev/sr1', files: ['/home/me/discs/note.toc'], speed: 4 }), [{ name: 'Writing the CD with its files and its sound', program: 'cdrdao', args: ['write', '--device', '/dev/sr1', '--speed', '4', '-n', '/home/me/discs/note.toc'], reads: 'cdrdao', cwd: '/home/me/discs' }]);
  assert.equal(steps({ do: 'audio', dev: '/dev/sr1', files: ['/home/me/discs/note.toc'], simulate: true })[0].args[0], 'simulate');
  assert.throws(() => steps({ do: 'audio', dev: 'D:', files: ['C:\\discs\\note.toc'] }, 'windows'), /cannot write a CD with files and sound together/);
});

test('a disc that is to stay open is not closed by any of the burning programs', () => {
  assert.deepEqual(steps({ do: 'image', dev: '/dev/sr1', image: '/x/a.iso', family: 'dvd', open: true })[0].args, ['-Z', '/dev/sr1=/x/a.iso']);
  assert.deepEqual(steps({ do: 'image', dev: '/dev/sr1', image: '/x/a.iso', family: 'cd', open: true })[0].args, ['-v', 'dev=/dev/sr1', '-multi', '-dao', '-data', '/x/a.iso']);
  assert.ok(steps({ do: 'audio', dev: '/dev/sr1', files: ['/x/a.toc'], open: true })[0].args.includes('--multi'));
  assert.match(steps({ do: 'image', dev: 'D:', image: 'C:\\a.iso', family: 'dvd', open: true }, 'windows')[0].args.at(-1)!, /ForceMediaToBeClosed=\$false/);
  assert.match(steps({ do: 'image', dev: 'D:', image: 'C:\\a.iso', family: 'dvd' }, 'windows')[0].args.at(-1)!, /ForceMediaToBeClosed=\$true/);
});
