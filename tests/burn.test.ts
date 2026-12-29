import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { Burner } from '../server/burn.ts';
import { canWrite, explain, graft, label, parseCdInfo, parseDrives, parseMediaInfo, progress, shown, steps, writes, type Task } from '../src/burnplan.ts';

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
  assert.deepEqual(line({ do: 'files', dev: '/dev/sr1', family: 'dvd', items: [{ path: '/home/me/Photos', as: 'Photos' }, { path: '/x/a=b.txt', as: 'docs/a=b.txt' }], label: 'My disc', simulate: true }),
    [`growisofs -dry-run -Z /dev/sr1 -R -J -joliet-long -udf -V 'My disc' -graft-points Photos=/home/me/Photos 'docs/a\\=b.txt=/x/a\\=b.txt'`]);
  assert.deepEqual(line({ do: 'make', out: '/x/out.iso', items: [{ path: '/x/f', as: '/f/' }], label: '' }), ['genisoimage -o /x/out.iso -R -J -joliet-long -udf -V INKMAP -graft-points f=/x/f']);
  assert.deepEqual(line({ do: 'read', dev: '/dev/sr0', out: '/x/copy.iso' }), ['dd if=/dev/sr0 of=/x/copy.iso bs=2048 conv=noerror status=progress']);
  assert.deepEqual(line({ do: 'blank', dev: '/dev/sr1', kind: 'CD-RW' }), ['wodim -v dev=/dev/sr1 blank=fast']); assert.deepEqual(line({ do: 'blank', dev: '/dev/sr1', kind: 'CD-RW', whole: true }), ['wodim -v dev=/dev/sr1 blank=all']);
  assert.deepEqual(line({ do: 'blank', dev: '/dev/sr1', kind: 'DVD-RW' }), ['dvd+rw-format -blank /dev/sr1']); assert.deepEqual(line({ do: 'blank', dev: '/dev/sr1', kind: 'BD-RE' }), ['dvd+rw-format -force /dev/sr1']);
  assert.throws(() => steps({ do: 'blank', dev: '/dev/sr1', kind: 'DVD+R' }), /written once/); assert.deepEqual(line({ do: 'eject', dev: '/dev/sr1' }), ['eject /dev/sr1']);
  assert.throws(() => steps({ do: 'audio', dev: '/dev/sr1', files: ['/x/a.mp3'] }), /\.cue file, or from \.wav/); assert.throws(() => steps({ do: 'audio', dev: '/dev/sr1', files: [] }), /Add the sound/); assert.throws(() => steps({ do: 'make', out: '/x', items: [], label: '' }), /Add the files/);
  assert.throws(() => graft({ path: '/x', as: '../..' }), /needs a name/); assert.equal(graft({ path: '/a\\b', as: 'x/../y' }), 'x/y=/a\\\\b'); assert.equal(label('  a\nb '.padEnd(60, 'x')).length, 32);
  assert.deepEqual([{ do: 'image', dev: '', image: '', family: 'cd' }, { do: 'image', dev: '', image: '', family: 'cd', simulate: true }, { do: 'blank', dev: '', kind: '' }, { do: 'read', dev: '', out: '' }, { do: 'make', out: '', items: [], label: '' }, { do: 'eject', dev: '' }].map(t => writes(t as Task)), [true, false, true, false, false, false]);
});
test('how far a program is, and what its failure means', () => {
  assert.equal(progress('wodim', 'Track 01:  350 of  700 MB written (fifo 100%) [buf  99%]  16.2x.'), 0.5); assert.equal(progress('wodim', 'Starting to write CD/DVD at speed 16.0'), null);
  assert.equal(progress('growisofs', ' 1175093248/4700372992 (25.0%) @8.0x, remaining 5:20 RBU 100.0% UBU  99.8%'), 0.25); assert.equal(progress('genisoimage', ' 42.50% done, estimate finish Tue Dec 29 12:00:00 2026'), 0.425);
  assert.equal(progress('dd', '1048576000 bytes (1.0 GB, 1000 MiB) copied, 12 s, 87 MB/s', 4194304000), 0.25); assert.equal(progress('dd', '1048576000 bytes copied', 0), null); assert.equal(progress('cdrdao', 'Wrote 70 of 700 MB (Buffers 100%  98%).'), 0.1);
  assert.match(explain('wodim: Permission denied. Cannot open SCSI driver.'), /group “cdrom”/); assert.match(explain(':-( unable to PREVENT MEDIA REMOVAL: medium not present'), /no disc/);
  assert.match(explain('growisofs: media is not recognized as recordable DVD: 10'), /not empty, or it cannot be written/); assert.match(explain(':-( /dev/sr0: 2298496 blocks are free, 3000000 to be written!\nData does not fit'), /does not fit/);
  assert.equal(explain('something else entirely'), '');
});
test('an image is made from files and looked into, and nothing is written without a clear yes', { skip: (!has('genisoimage') || !has('isoinfo')) && 'genisoimage and isoinfo are not installed' }, async () => {
  const info = path.join(tmp, 'info'), src = path.join(tmp, 'src'), out = path.join(tmp, 'out.iso');
  await fs.writeFile(info, INFO); await fs.mkdir(path.join(src, 'sub'), { recursive: true }); await fs.writeFile(path.join(src, 'hello world.txt'), 'hello'); await fs.writeFile(path.join(src, 'sub', 'deep.txt'), 'deep');
  const b = new Burner(info), wait = async () => { for (let i = 0; i < 400 && (await b.state()).job.state === 'working'; i++) await new Promise(r => setTimeout(r, 50)); return (await b.state()).job; };
  const st = await b.state(); assert.deepEqual(st.drives.map(d => d.dev), ['/dev/sr1', '/dev/sr0']); assert.equal(st.job.state, 'idle'); assert.equal(st.tools.genisoimage, true);
  const items = [{ path: src, as: 'Stuff' }, { path: path.join(src, 'hello world.txt'), as: '' }];
  assert.deepEqual(await b.preview({ task: { do: 'make', out, items, label: 'Test disc' } }), { title: 'Making out.iso', writes: false, commands: [`genisoimage -o ${out} -R -J -joliet-long -udf -V 'Test disc' -graft-points Stuff=${src} 'hello world.txt=${path.join(src, 'hello world.txt')}'`] });
  await b.start({ task: { do: 'make', out, items, label: 'Test disc' } });
  const done = await wait(); assert.equal(done.state, 'done', done.error + '\n' + done.log.join('\n')); assert.ok((await fs.stat(out)).size > 300_000);
  const look = await b.look(out); assert.equal(look.label, 'Test disc'); assert.deepEqual(look.files.sort(), ['/Stuff', '/Stuff/hello world.txt', '/Stuff/sub', '/Stuff/sub/deep.txt', '/hello world.txt'].sort());
  await assert.rejects(b.start({ task: { do: 'make', out, items, label: '' } }), /is there already/); await assert.rejects(b.look(path.join(tmp, 'none.iso')), /no such image/); await assert.rejects(b.look(path.join(src, 'hello world.txt')), /not a disc image/);
  // What cannot be taken back needs a drive of this computer that can write, and a clear yes.
  await assert.rejects(b.start({ task: { do: 'image', dev: '/dev/sda', image: out, family: 'dvd' }, confirm: true }), /one of the drives/);
  await assert.rejects(b.start({ task: { do: 'image', dev: '/dev/sr0', image: out, family: 'dvd' }, confirm: true }), /read discs but not write/);
  await assert.rejects(b.start({ task: { do: 'image', dev: '/dev/sr1', image: out, family: 'dvd' } }), /has to be confirmed/); await assert.rejects(b.start({ task: { do: 'blank', dev: '/dev/sr1', kind: 'CD-RW' }, confirm: 'yes' as never }), /has to be confirmed/);
  await assert.rejects(b.start({ task: { do: 'image', dev: '/dev/sr1', image: 'rel.iso', family: 'cd' }, confirm: true }), /whole path/); await assert.rejects(b.start({ task: { do: 'image', dev: '/dev/sr1', image: out, family: 'tape' }, confirm: true }), /CD, a DVD or a Blu-ray/);
  await assert.rejects(b.start({ task: { do: 'files', dev: '/dev/sr1', family: 'dvd', items: [{ path: path.join(tmp, 'gone') }], label: '' }, confirm: true }), /is not there/); await assert.rejects(b.start({}), /No task/); await assert.rejects(b.start({ task: { do: 'explode', dev: '/dev/sr1' } }), /Unknown task|read discs|Say whether/);
  const cd = await b.preview({ task: { do: 'files', dev: '/dev/sr1', family: 'cd', items, label: 'x', speed: 8, simulate: true } }); assert.equal(cd.commands.length, 2); assert.match(cd.commands[0], /^genisoimage -o .*files-\d+\.iso /); assert.match(cd.commands[1], /^wodim -v dev=\/dev\/sr1 speed=8 -dummy -dao -data .*files-\d+\.iso$/); assert.equal(cd.writes, false);
  assert.equal((await b.state()).job.state, 'done', 'a refused task leaves the last one as it was');
});
