import assert from 'node:assert/strict';
import { test } from 'node:test';
import { differences, emptyStorage, endingOf, explore, folderOf, nameOf, readCatalog, readHeader, readStorage, readTags, search, sizeText, stamp, statistics, statisticsLine, storageStatisticsLine, typeOf, writeCatalog, writeStorage, writeTags, type CatalogMeta, type FileRow } from '../src/katalog.ts';

const meta: CatalogMeta = { name: 'Backup disc', sourcePath: '/media/disc', fileCount: 0, totalFileSize: 0, includeHidden: false, fileType: '', storage: 'Shelf 2', includeSymblinks: false, isFullDevice: true, includeMetadata: false, appVersion: '2.2' };
const files: FileRow[] = [
  { path: '/media/disc/photos/2024/Holiday beach.jpg', size: 4_000_000, date: '2024/07/02 10:11:12' }, { path: '/media/disc/photos/2024/holiday hills.JPG', size: 3_000_000, date: '2024/07/03 09:00:00' },
  { path: '/media/disc/photos/cat.png', size: 500_000, date: '2023/01/05 08:00:00' }, { path: '/media/disc/music/Song one.mp3', size: 6_000_000, date: '2020/02/02 02:02:02' },
  { path: '/media/disc/docs/report final.pdf', size: 120_000, date: '2025/11/30 23:59:59' }, { path: '/media/disc/docs/notes', size: 10, date: '2025/12/01 00:00:00' }, { path: '/media/disc/readme.txt', size: 300, date: '2019/05/05 05:05:05' },
];

test('a catalog file is written as Katalog writes it, and read back the same', () => {
  const text = writeCatalog(meta, files), lines = text.split('\n');
  assert.deepEqual(lines.slice(0, 10), ['<catalogSourcePath>/media/disc', '<catalogFileCount>7', '<catalogTotalFileSize>13620310', '<catalogIncludeHidden>false', '<catalogFileType>', '<catalogStorage>Shelf 2', '<catalogIncludeSymblinks>false', '<catalogIsFullDevice>true', '<catalogIncludeMetadata>false', '<catalogAppVersion>2.2']);
  assert.equal(lines[10], '/media/disc/photos/2024/Holiday beach.jpg\t4000000\t2024/07/02 10:11:12'); assert.ok(text.endsWith('\n'));
  const back = readCatalog(text, 'Backup disc'); assert.deepEqual(back.files, files); assert.deepEqual(back.meta, { ...meta, fileCount: 7, totalFileSize: 13620310 });
  assert.deepEqual(readHeader(text, 'x').fileCount, 7);
  // A catalog made on Windows, an old one without sizes, and one that Katalog itself imported.
  const old = readCatalog('<catalogSourcePath>imported\r\n<catalogFileCount>2\r\n<catalogFileType>Image\r\n<catalogUnknown>x\r\nD:/a/b.png\r\nD:/a/c.png\t12\t2001/01/01 00:00:00\r\n', 'old');
  assert.deepEqual(old.files, [{ path: 'D:/a/b.png', size: 0, date: '' }, { path: 'D:/a/c.png', size: 12, date: '2001/01/01 00:00:00' }]); assert.equal(old.meta.sourcePath, 'imported'); assert.equal(old.meta.fileType, 'Image');
  assert.equal(readCatalog(writeCatalog(meta, [{ path: '/a/tab\there.txt', size: 1, date: '' }]), 'x').files[0].path, '/a/tab here.txt', 'a tab in a name cannot break a line');
  assert.equal(statisticsLine({ ...meta, fileCount: 7, totalFileSize: 99 }, new Date(2026, 11, 29, 8, 5, 3)), '2026-12-29 08:05:03\tBackup disc\t7\t99\tupdate\n'); assert.equal(stamp(new Date(2026, 0, 2, 3, 4, 5)), '2026/01/02 03:04:05');
});
test('names, folders, endings and kinds of files', () => {
  assert.equal(nameOf('/a/b/c.txt'), 'c.txt'); assert.equal(folderOf('/a/b/c.txt'), '/a/b'); assert.equal(folderOf('/c.txt'), '/'); assert.equal(folderOf('c.txt'), '.');
  assert.equal(endingOf('/a/B.JPG'), 'jpg'); assert.equal(endingOf('/a/.hidden'), ''); assert.equal(endingOf('/a.b/c'), '');
  assert.deepEqual(['/x/a.JPG', '/x/a.mp3', '/x/a.mkv', '/x/a.pdf', '/x/a.zip', '/x/a'].map(typeOf), ['Image', 'Audio', 'Video', 'Text', '', '']);
  assert.deepEqual([0, 999, 1000, 1_500_000, 250_000_000, 3.2e12].map(sizeText), ['0 bytes', '999 bytes', '1.0 kB', '1.5 MB', '250 MB', '3.2 TB']);
});
test('search by words, kind, size and date, as Katalog does', () => {
  const cats = [{ name: 'A', files }], names = (c: Parameters<typeof search>[1]) => search(cats, c).rows.map(f => nameOf(f.path));
  assert.deepEqual(names({ text: 'holiday' }), ['Holiday beach.jpg', 'holiday hills.JPG']); assert.deepEqual(names({ text: 'holiday beach' }), ['Holiday beach.jpg']);
  assert.deepEqual(names({ text: 'beach cat', how: 'Any Word' }), ['Holiday beach.jpg', 'cat.png']); assert.deepEqual(names({ text: 'day hi', how: 'Exact Phrase' }), ['holiday hills.JPG']);
  assert.deepEqual(names({ text: 'report', how: 'Begins With' }), ['report final.pdf']); assert.deepEqual(names({ text: 'final', how: 'Begins With' }), []);
  assert.deepEqual(names({ text: '2024', where: 'Folder path only' }), ['Holiday beach.jpg', 'holiday hills.JPG']); assert.deepEqual(names({ text: 'docs report', where: 'Files and Folder paths' }), ['report final.pdf']); assert.deepEqual(names({ text: 'docs' }), []);
  assert.deepEqual(names({ type: 'Image' }), ['Holiday beach.jpg', 'holiday hills.JPG', 'cat.png']); assert.deepEqual(names({ type: 'Text', sizeMin: 1000 }), ['report final.pdf']);
  assert.deepEqual(names({ sizeMin: 3_000_000, sizeMax: 4_000_000 }), ['Holiday beach.jpg', 'holiday hills.JPG']);
  assert.deepEqual(names({ dateMin: '2024/07/03', dateMax: '2025/11/30' }), ['holiday hills.JPG', 'report final.pdf'], 'both days are included');
  const all = search(cats, {}, 3); assert.equal(all.rows.length, 3); assert.equal(all.total, 7); assert.equal(all.size, 13620310); assert.equal(all.rows[0].catalog, 'A');
});
test('duplicates across catalogs, and what two catalogs do not share', () => {
  const b: FileRow[] = [{ path: '/mnt/usb/pics/CAT.png', size: 500_000, date: '2023/01/05 08:00:00' }, { path: '/mnt/usb/Song one.mp3', size: 5_000_000, date: '2021/01/01 00:00:00' }, { path: '/mnt/usb/new.txt', size: 1, date: '2026/01/01 00:00:00' }];
  const cats = [{ name: 'A', files }, { name: 'B', files: b }], dup = (d: NonNullable<Parameters<typeof search>[1]['duplicates']>) => search(cats, { duplicates: d }).rows.map(f => `${f.catalog}:${nameOf(f.path)}`);
  assert.deepEqual(dup({ name: true, size: true }), ['A:cat.png', 'B:CAT.png']); assert.deepEqual(dup({}), ['A:cat.png', 'B:CAT.png'], 'name and size where nothing is said');
  assert.deepEqual(dup({ name: true }), ['A:cat.png', 'B:CAT.png', 'A:Song one.mp3', 'B:Song one.mp3']); assert.deepEqual(dup({ size: true, date: true }), ['A:cat.png', 'B:CAT.png']);
  assert.deepEqual(search(cats, { duplicates: { name: true }, type: 'Audio' }).rows.length, 2, 'duplicates among what the other criteria leave');
  const diff = differences(cats[0], cats[1]).map(f => `${f.catalog}:${nameOf(f.path)}`);
  assert.deepEqual(diff, ['A:Holiday beach.jpg', 'A:holiday hills.JPG', 'A:report final.pdf', 'A:notes', 'A:readme.txt', 'B:new.txt']);
  assert.ok(differences(cats[0], cats[1], { name: true, size: true }).some(f => f.catalog === 'B' && nameOf(f.path) === 'Song one.mp3'), 'the song differs in size');
  assert.deepEqual(differences(cats[0], cats[0]), []);
});
test('looking into a folder, and counting what a catalog holds', () => {
  const top = explore(files, '/media/disc');
  assert.deepEqual(top.folders, [{ name: 'docs', path: '/media/disc/docs', files: 2, size: 120010 }, { name: 'music', path: '/media/disc/music', files: 1, size: 6000000 }, { name: 'photos', path: '/media/disc/photos', files: 3, size: 7500000 }]);
  assert.deepEqual(top.files.map(f => nameOf(f.path)), ['readme.txt']);
  const ph = explore(files, '/media/disc/photos/'); assert.deepEqual(ph.folders.map(f => [f.name, f.files]), [['2024', 2]]); assert.deepEqual(ph.files.map(f => nameOf(f.path)), ['cat.png']);
  assert.deepEqual(explore(files, '/media/dis'), { folders: [], files: [] }, 'a folder is not the beginning of another name');
  const s = statistics(files);
  assert.equal(s.files, 7); assert.equal(s.size, 13620310); assert.deepEqual(s.types.map(t => [t.type, t.files]), [['Image', 3], ['Audio', 1], ['Text', 2], ['Other', 1]]);
  assert.deepEqual(s.endings[0], { ending: 'jpg', files: 2, size: 7000000 }); assert.equal(nameOf(s.largest[0].path), 'Song one.mp3'); assert.equal(s.newest, '2025/12/01 00:00:00'); assert.equal(s.oldest, '2019/05/05 05:05:05');
  assert.deepEqual(statistics([]), { files: 0, size: 0, types: [], endings: [], largest: [], newest: '', oldest: '' });
});

test('a folder is listed into a catalog file, brought up to date, searched and taken out again', async () => {
  const { promises: fs } = await import('node:fs'), { tmpdir } = await import('node:os'), path = await import('node:path'), { Katalog, listFiles } = await import('../server/katalog.ts');
  const tmp = await fs.mkdtemp(path.join(tmpdir(), 'inkmap-katalog-')), src = path.join(tmp, 'disc'), col = path.join(tmp, 'collection');
  try {
    for (const [f, text] of Object.entries({ 'a/one.txt': 'x', 'a/b/photo.JPG': 'xxxx', 'a/.secret/key.txt': 'k', '.hidden.txt': 'h', 'song.mp3': 'xxxxxxxx' })) { await fs.mkdir(path.dirname(path.join(src, f)), { recursive: true }); await fs.writeFile(path.join(src, f), text); }
    await fs.symlink(path.join(src, 'a'), path.join(src, 'link')); await fs.mkdir(col);
    const rel = (rows: FileRow[]) => rows.map(f => path.relative(src, f.path).split(path.sep).join('/'));
    assert.deepEqual(rel(await listFiles(src)), ['a/b/photo.JPG', 'a/one.txt', 'song.mp3']);
    assert.deepEqual(rel(await listFiles(src, { includeHidden: true })), ['.hidden.txt', 'a/.secret/key.txt', 'a/b/photo.JPG', 'a/one.txt', 'song.mp3']);
    assert.deepEqual(rel(await listFiles(src, { fileType: 'Image' })), ['a/b/photo.JPG']);
    assert.deepEqual(rel(await listFiles(src, { includeSymblinks: true })).filter(f => f.startsWith('link/')), ['link/b/photo.JPG', 'link/one.txt'], 'a link is followed only when asked');
    const k = new Katalog(path.join(tmp, 'k.json'));
    assert.deepEqual(await k.state(), { dir: '', catalogs: [], storage: [], tags: [], searches: [] }); await assert.rejects(k.scan({ name: 'x', source: src }), /Choose the folder/);
    await k.choose(col);
    for (const bad of ['', '../x', 'a/b', '.hidden', 'x:y', 'ends. ']) await assert.rejects(k.scan({ name: bad, source: src }), /plain name/, bad);
    await assert.rejects(k.scan({ name: 'x', source: 'rel' }), /whole path/); await assert.rejects(k.scan({ name: 'x', source: path.join(tmp, 'gone') }), /not there/);
    let s = await k.scan({ name: 'My disc', source: src, storage: 'box 1' });
    assert.equal(s.catalogs.length, 1); assert.deepEqual([s.catalogs[0].name, s.catalogs[0].fileCount, s.catalogs[0].totalFileSize, s.catalogs[0].storage, s.catalogs[0].sourcePath], ['My disc', 3, 13, 'box 1', src.split(path.sep).join('/')]);
    const text = await fs.readFile(path.join(col, 'My disc.idx'), 'utf8'); assert.ok(text.startsWith(`<catalogSourcePath>${src.split(path.sep).join('/')}\n<catalogFileCount>3\n<catalogTotalFileSize>13\n`));
    assert.match(await fs.readFile(path.join(col, 'statistics_catalog.csv'), 'utf8'), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\tMy disc\t3\t13\tupdate\n$/);
    await assert.rejects(k.scan({ name: 'My disc', source: src }), /already/);
    assert.deepEqual((await k.search({ text: 'photo' })).rows.map(f => [nameOf(f.path), f.catalog]), [['photo.JPG', 'My disc']]);
    assert.deepEqual((await k.explore('My disc', '')).folders.map(f => [f.name, f.files]), [['a', 2]]); assert.equal((await k.statistics('My disc')).files, 3);
    // The device changes; the catalog follows only when it is listed again.
    await fs.writeFile(path.join(src, 'new.txt'), 'nn'); assert.equal((await k.search({ text: 'new' })).total, 0);
    s = await k.update('My disc'); assert.equal(s.catalogs[0].fileCount, 4); assert.equal((await k.search({ text: 'new' })).total, 1); assert.equal(s.catalogs[0].storage, 'box 1', 'its choices are kept');
    await k.scan({ name: 'Copy', source: path.join(src, 'a') }); assert.deepEqual((await k.search({ duplicates: { name: true, size: true } })).rows.map(f => f.catalog), ['Copy', 'My disc', 'Copy', 'My disc']);
    assert.equal((await k.differences('My disc', 'Copy', { name: true })).total, 2); assert.equal((await k.search({ text: 'one' }, ['Copy'])).total, 1);
    s = await k.remove('Copy'); assert.deepEqual(s.catalogs.map(c => c.name), ['My disc']); assert.equal((await fs.readdir(path.join(col, 'removed'))).length, 1, 'the file is kept aside');
    await assert.rejects(k.remove('Copy'), /no longer there/); await assert.rejects(k.statistics('Copy'), /no catalog/);
    // Devices with their room, tags on folders, and the searches that were made.
    s = await k.saveStorage({ name: 'Blue stick', type: 'USB', location: 'drawer', path: src, comment: 'a\tb' });
    assert.equal(s.storage.length, 1); assert.deepEqual([s.storage[0].id, s.storage[0].name, s.storage[0].type, s.storage[0].comment], [1, 'Blue stick', 'USB', 'a b'], 'a tab cannot break the line'); assert.ok(s.storage[0].total > 0 && s.storage[0].free > 0, 'its room is measured');
    assert.match(await fs.readFile(path.join(col, 'storage.csv'), 'utf8'), /^ID\tName\tType\tLocation\tPath\tLabel\tFileSystem\tTotal\tFree\tBrandModel\tSerialNumber\tBuildDate\tContentType\tContainer\tComment\t\n1\tBlue stick\tUSB\tdrawer\t/);
    assert.match(await fs.readFile(path.join(col, 'statistics_storage.csv'), 'utf8'), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\tBlue stick\t\d+\t\d+\t1\tupdate\n$/);
    await assert.rejects(k.saveStorage({ name: 'blue STICK' }), /already/); await assert.rejects(k.saveStorage({ name: ' ' }), /Give the device a name/);
    s = await k.saveStorage({ id: 1, name: 'Blue stick', location: 'shelf' }); assert.equal(s.storage[0].location, 'shelf'); assert.equal(s.storage[0].type, 'USB', 'what is not named stays');
    s = await k.saveStorage({ name: 'Away', path: path.join(tmp, 'not connected') }); assert.deepEqual([s.storage[1].id, s.storage[1].total], [2, 0]); s = await k.removeStorage(2); assert.equal(s.storage.length, 1);
    s = await k.tag(path.join(src, 'a').split(path.sep).join('/') + '/', 'Family'); assert.deepEqual(s.tags, [{ folder: path.join(src, 'a').split(path.sep).join('/'), tag: 'Family' }]); s = await k.tag(s.tags[0].folder, 'Family'); assert.equal(s.tags.length, 1, 'the same tag is not added twice');
    assert.deepEqual((await k.search({ tag: 'Family' })).rows.map(f => nameOf(f.path)).sort(), ['one.txt', 'photo.JPG']); assert.equal((await k.search({ tag: 'Nothing has this' })).total, 0); await assert.rejects(k.tag('', 'x'), /needs a folder/);
    s = await k.state(); assert.deepEqual(s.searches.slice(0, 2), [{ tag: 'Nothing has this' }, { tag: 'Family' }]); assert.ok(!s.searches.some(c => Object.keys(c).length === 0), 'a search for everything is not remembered');
    s = await k.tag(s.tags[0].folder, 'Family', true); assert.deepEqual(s.tags, []);
    const again = new Katalog(path.join(tmp, 'k.json')); await again.load(); assert.equal((await again.state()).catalogs.length, 1);
  } finally { await fs.rm(tmp, { recursive: true, force: true }); }
});

test('devices and tags are kept as Katalog keeps them', () => {
  const d = { ...emptyStorage(3, 'Disc 3'), type: 'DVD', location: 'box', path: '/media/disc', total: 4_700_000_000, free: 100, comment: 'a\nb' }, text = writeStorage([d, emptyStorage(4, 'Stick')]);
  assert.equal(text.split('\n')[0], 'ID\tName\tType\tLocation\tPath\tLabel\tFileSystem\tTotal\tFree\tBrandModel\tSerialNumber\tBuildDate\tContentType\tContainer\tComment\t');
  assert.equal(text.split('\n')[1], '3\tDisc 3\tDVD\tbox\t/media/disc\t\t\t4700000000\t100\t\t\t\t\t\ta b');
  assert.deepEqual(readStorage(text), [{ ...d, comment: 'a b' }, emptyStorage(4, 'Stick')]); assert.deepEqual(readStorage(''), []); assert.deepEqual(readStorage('ID\tName\t\n\n7\tOld\r\n').map(x => [x.id, x.name]), [[7, 'Old']]);
  assert.equal(storageStatisticsLine(d, new Date(2026, 0, 2, 3, 4, 5)), '2026-01-02 03:04:05\tDisc 3\t100\t4700000000\t3\tupdate\n');
  const tags = [{ folder: '/media/disc/photos', tag: 'Family' }, { folder: 'D:/music', tag: 'To sort' }];
  assert.equal(writeTags(tags), '/media/disc/photos\tFamily\nD:/music\tTo sort\n'); assert.deepEqual(readTags(writeTags(tags) + 'broken line\n\tno folder\n'), tags);
  const cats = [{ name: 'A', files }];
  assert.deepEqual(search(cats, { tag: 'Family' }, 100, [{ folder: '/media/disc/photos/', tag: 'Family' }, { folder: '/media/disc/docs', tag: 'Work' }]).rows.map(f => nameOf(f.path)), ['Holiday beach.jpg', 'holiday hills.JPG', 'cat.png']);
  assert.equal(search(cats, { tag: 'Family' }, 100, [{ folder: '/media/disc/photo', tag: 'Family' }]).total, 0, 'a folder is not the beginning of another name');
});
