import { promises as fs } from 'node:fs';
import { createHash } from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createReadStream } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { seed } from './seed.ts';
import { fetchModel, modelFile, modelReady } from './model.ts';
import { Ai } from './ai.ts';
import { Assistant } from './assistant.ts';
import { proofread } from './proof.ts';
import { Backups, zip } from './backup.ts';
import { Blog } from './blog.ts';
import { Book } from './book.ts';
import { DiscWriter } from './disc.ts';
import { repoLook, repoZip } from './qrrepo.ts';
import { foldersState, loadFolders, setWork } from './folders.ts';
import { Activity } from './activity.ts';
import { GitHub } from './github.ts';
import { CRAFT_CSP, craftFile, craftState } from './craft.ts';
import { Push } from './push.ts';
import { Chat } from './chat.ts';
import { Live } from './live.ts';
import { Katalog } from './katalog.ts';
import { Burner } from './burn.ts';
import { Idle } from './idle.ts';
import { Lan } from './lan.ts';
import { officeConvert, officeReady, officeSheets, officeToPdf } from './office.ts';
import { gitOf, listFolder, recentFolders, saveFolder, startFolder, usable } from './place.ts';
import { frame, Plugins } from './plugins.ts';
import { cleanUp, LONGEST, Speech } from './speech.ts';
import { dataDir, Sync } from './sync.ts';
import { Tools } from './tools.ts';
import { Vault, VaultError } from './vault.ts';

const { values: opt } = parseArgs({ options: {
  vault: { type: 'string' },
  port: { type: 'string', default: process.env.INKMAP_PORT ?? '4747' },
  lan: { type: 'boolean', default: false },
  'no-examples': { type: 'boolean', default: false },
} });
const port = Number(opt.port);
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const place = startFolder(opt.vault), ai = new Ai(), plugins = new Plugins(), speech = new Speech();
await speech.load();
const blog = new Blog(); await blog.load();
const book = new Book(); await book.load();
const disc = new DiscWriter();
const katalog = new Katalog(); await katalog.load();
const burner = new Burner();
// A chosen folder may be on a disk that is not connected. An empty one made in its place would look like lost notes.
if (place.from === 'saved') { if (!(await fs.stat(place.root).catch(() => null))?.isDirectory()) { console.error(`The notes folder ${place.root} is not there. Connect its disk, or start InkMap with --vault and another folder.`); process.exit(1); } }
else await fs.mkdir(place.root, { recursive: true });
/** Everything that belongs to one notes folder. */
async function enter(root: string) {
  const vault = new Vault(root), sync = new Sync(vault), assistant = new Assistant(ai, vault), idle = new Idle(vault, () => !!sync.state()?.running || assistant.working), backups = new Backups(vault, dataDir());
  await sync.load(); await idle.load(); await backups.load();
  return { vault, sync, assistant, idle, backups, seat: createHash('sha256').update(root).digest('hex').slice(0, 16) };
}
await loadFolders();
const activity = new Activity(); await activity.load();
const github = new GitHub(); await github.load();
const push = new Push(), chat = new Chat(push), live = new Live(push, () => vault);
let { vault, sync, assistant, idle, backups, seat } = await enter(place.root);
if (!opt['no-examples'] && place.from !== 'saved' && (await vault.state()) === 'plain') await seed(vault);
let moving = false;
/** Show the notes of another folder. The present one is left as it is. */
async function moveTo(p: unknown, make: boolean) {
  const root = await usable(p, make);
  if (root === vault.root) return;
  if (moving || sync.state()?.running) throw new VaultError(409, 'Wait until the sync has finished');
  moving = true;
  try {
    const old = { vault, sync, assistant, idle, backups, lan }, next = await enter(root);
    await saveFolder(root, old.vault.root);
    old.sync.stop(); old.idle.stop(); old.assistant.stop(); await old.assistant.clear(); await old.backups.stop();
    // A save that is under way still belongs to the old folder.
    await old.vault.lock(async () => { ({ vault, sync, assistant, idle, backups, seat } = next); old.vault.forget(); });
    await old.lan.close(); lan = newLan(); await lan.load();
  } finally { moving = false; }
}
// One failure nobody caught must not take the notes of everybody else down with it. Files are written whole or not at all, so going on is safe.
process.on('uncaughtException', e => { console.error('InkMap went on after an error:', e); });
process.on('unhandledRejection', e => { console.error('InkMap went on after an error:', e); });
// Leave through 'exit', which also ends a model server that InkMap started.
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => process.exit(0));
const pdfjs = path.join(path.dirname(fileURLToPath(import.meta.resolve('pdfjs-dist/package.json'))));

const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript', wasm: 'application/wasm', pdf: 'application/pdf', css: 'text/css', svg: 'image/svg+xml', json: 'application/json',
  webmanifest: 'application/manifest+json', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf', otf: 'font/otf', ico: 'image/x-icon', txt: 'text/plain; charset=utf-8',
  weba: 'audio/webm', ogg: 'audio/ogg', m4a: 'audio/mp4',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif',
};
const MAX_BODY = 200 * 1024 * 1024;

async function body(req: http.IncomingMessage, most = MAX_BODY): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    if ((size += c.length) > most) throw new VaultError(413, `That is too large (${Math.ceil(most / 1024 / 1024)} MB limit)`);
    parts.push(c);
  }
  return Buffer.concat(parts);
}
async function file(res: http.ServerResponse, abs: string, cache: string) {
  const data = await fs.readFile(abs).catch(() => null);
  if (!data) throw new VaultError(404, 'Not found');
  res.writeHead(200, { 'content-type': MIME[path.extname(abs).slice(1).toLowerCase()] ?? 'application/octet-stream', 'cache-control': cache });
  res.end(data);
}

/** What a device that may only read may still send: it asks for something and changes nothing. */
const READS = /^\/api\/(ping|live\/open|activity\/spent|unlock|note-open|proof|katalog\/(search|differences|explore|statistics)|disc\/room|burn\/(look|preview)|qr\/repo)$/;
/** `near` is true for requests from this computer. */
async function api(req: http.IncomingMessage, url: URL, near: boolean, me: { person: string; read: boolean } | null = null): Promise<unknown> {
  const here = () => { if (!near) throw new VaultError(403, 'Change this on the computer where InkMap runs'); };
  // Blog, book, catalogs and disc writer reach files outside the notes. A paired phone or tablet may use them only where that was turned on here.
  const local = () => { if (!near && !lan.tools) throw new VaultError(403, 'On the computer where InkMap runs, turn on “Blog, book, catalogs and disc writer on paired devices” in Settings, Devices'); };
  const q = (k: string) => url.searchParams.get(k) ?? '';
  const route = `${req.method} ${url.pathname}`;
  // A custom header forces a CORS preflight, so other websites cannot write to the vault.
  if (req.method !== 'GET' && req.headers['x-inkmap'] !== '1') throw new VaultError(403, 'Forbidden');
  // A window that still shows another folder must not write its notes into this one.
  const same = () => { const s = req.headers['x-inkmap-vault']; if (s && s !== seat) throw new VaultError(409, 'InkMap has another notes folder open now. Copy what is not saved, then reload this window'); };
  if (route !== 'GET /api/status') same();
  await idle.check();
  // The conversation quotes notes, so it must not outlive the lock.
  if (!assistant.empty && (await vault.state()) === 'locked') await assistant.clear();
  // Asking whether the vault is open must not keep it open, nor must work done while nobody is there.
  if (route !== 'GET /api/status' && !req.headers['x-inkmap-background']) idle.touch();
  if (route === 'POST /api/pdftext') { await vault.addPdfText(q('src'), (await body(req)).toString('utf8')); return {}; }
  if (route === 'POST /api/disc/track') { local(); let items: unknown; try { items = q('files') ? JSON.parse(q('files')) : undefined; } catch { throw new VaultError(400, 'The files for the disc are not a list'); } return disc.begin(await body(req), q('dir'), q('name'), q('grade'), undefined, q('kind') || 'cd', items, { rest: q('rest') || undefined, codes: q('codes') !== '0', ecc: q('ecc') || undefined }); }
  if (route === 'POST /api/blog/picture') { local(); return blog.addPicture(q('name'), await body(req)); }
  if (route === 'POST /api/asset') return { src: await vault.addAsset(req.headers['content-type'] ?? '', await body(req), q('name')) };
  if (route === 'POST /api/sound') { await vault.addSound(q('id'), Number(q('n')), await body(req), { path: q('path'), at: Number(q('at')), type: req.headers['content-type'] ?? '' }); return {}; }
  if (route === 'POST /api/print') { await vault.index(); return { src: await vault.addAsset('application/pdf', await officeToPdf(q('name'), await body(req))) }; }
  // An office file as another kind, and the sheets of a table: the file goes in as it is, and the answer comes back in letters.
  if (route === 'POST /api/office-convert') { await vault.index(); return { data: (await officeConvert(q('name'), await body(req), q('to'), q('as'))).toString('base64') }; }
  if (route === 'POST /api/office-sheets') { await vault.index(); return { sheets: await officeSheets(q('name'), await body(req)) }; }
  if (route === 'POST /api/office-html') { await vault.index(); return { html: (await officeToPdf(q('name'), await body(req), 'html')).toString('utf8') }; }
  if (route === 'POST /api/speech') return { text: await speech.hear(await body(req, LONGEST)) };
  let b: any = {};
  if (req.method !== 'GET') {
    try { b = JSON.parse((await body(req)).toString('utf8')); }
    catch (e) { if (e instanceof VaultError) throw e; throw new VaultError(400, 'Invalid JSON'); }
    same();
    if (b.md !== undefined && typeof b.md !== 'string') throw new VaultError(400, 'Invalid note');
    if (b.board !== undefined && !Array.isArray(b.board?.items)) throw new VaultError(400, 'Invalid canvas');
  }
  switch (route) {
    case 'GET /api/index': return vault.index();
    case 'GET /api/search': return vault.search(q('q'));
    case 'GET /api/note': return vault.read(q('path'));
    case 'POST /api/note': return vault.create(b.path, b.md, b.board, b.unique);
    case 'PUT /api/note': { const r = await vault.save(b.path, b.rev ?? {}, b.md, b.board); if (b.md !== undefined) await live.changed(String(b.path)); return r; }
    case 'POST /api/live/open': return live.open(String(b.client ?? ''), typeof b.path === 'string' ? b.path : '', me?.person || String(b.name ?? ''));
    case 'POST /api/live/join': return live.join(String(b.client ?? ''), String(b.path ?? ''));
    case 'POST /api/live/change': return live.change(String(b.client ?? ''), String(b.path ?? ''), Number(b.version), b.changes);
    case 'POST /api/live/save': await live.save(String(b.path ?? '')); return {};
    case 'GET /api/live/since': return live.since(q('client'), q('path'), Number(q('version')));
    case 'GET /api/chat': return { channels: await chat.channels(vault) };
    case 'GET /api/chat/messages': return chat.messages(vault, q('channel'), Number(q('before')) || Infinity);
    case 'POST /api/chat/channel': return chat.create(vault, b);
    case 'POST /api/chat/send': return chat.send(vault, b.channel, me?.person || b.who, b.text);
    case 'POST /api/chat/remove': await chat.remove(vault, b.channel, b.id); return {};
    case 'POST /api/note-lock': return vault.lockNote(String(b.path), b.password);
    case 'POST /api/note-open': return vault.openNote(String(b.path), String(b.password));
    case 'PUT /api/note-locked': if (typeof b.md !== 'string' || !b.board) throw new VaultError(400, 'Invalid note'); return vault.saveLocked(String(b.path), String(b.password), b.rev ?? {}, b.md, b.board);
    case 'POST /api/note-unlock': return vault.unlockNote(String(b.path), String(b.password));
    case 'PUT /api/backup':
      here();
      await backups.set(String(b.dir ?? ''), Number(b.keep)); return backups.state;
    case 'POST /api/rename': await live.moved(String(b.from), String(b.to)); return vault.rename(b.from, b.to);
    case 'POST /api/trash': await live.moved(String(b.path), ''); await vault.trash(b.path); return {};
    case 'POST /api/ping': return {};
    case 'POST /api/replace': return vault.replace({ find: String(b.find ?? ''), to: String(b.to ?? ''), kind: b.kind === 'tag' ? 'tag' : 'text', matchCase: b.matchCase === true, word: b.word === true }, Array.isArray(b.paths) ? b.paths : undefined);
    case 'GET /api/plugins': return { dir: plugins.dir, list: await plugins.list() };
    case 'PUT /api/plugin': await plugins.set(String(b.id), b.on === true); return {};
    case 'GET /api/plugin-code': return { code: await plugins.code(q('id')) };
    case 'GET /api/plugin-data': return { data: await vault.pluginData(q('id')) };
    case 'PUT /api/plugin-data': await vault.savePluginData(String(b.id), b.data); return {};
    case 'GET /api/ai': return ai.shown();
    case 'PUT /api/ai': {
      // These settings can start a program, so other devices may not change them.
      here();
      await ai.save(b); await assistant.clear(); return ai.shown();
    }
    case 'POST /api/proof': {
      // Notes must not be read out through a locked vault's page, and a closed window stops the model.
      if ((await vault.state()) === 'locked') throw new VaultError(423, 'The vault is locked');
      const gone = new AbortController(), off = () => gone.abort(); req.socket.once('close', off);
      try { return await proofread(ai, b.text, b.languages, AbortSignal.any([gone.signal, AbortSignal.timeout(600_000)])); } finally { req.socket.off('close', off); }
    }
    case 'POST /api/speech-clean': {
      const gone = new AbortController(), off = () => gone.abort(); req.socket.once('close', off);
      try { return await cleanUp(ai, b.text, AbortSignal.any([gone.signal, AbortSignal.timeout(60_000)])); } finally { req.socket.off('close', off); }
    }
    case 'GET /api/speech': return { ...await speech.state(), local: await ai.near() };
    case 'POST /api/speech-log': speech.note(b.lines); return {};
    case 'GET /api/speech-log': here(); return { text: await speech.noted() };
    case 'PUT /api/speech': here(); await speech.use(b.dir); return {};
    case 'POST /api/speech-model': here(); await speech.fetch(); return {};
    case 'GET /api/ai/models': return ai.listed();
    case 'GET /api/ai/nearby': return ai.nearby();
    case 'POST /api/ai/test': return ai.test();
    case 'GET /api/skills': return (await new Tools(vault).skills()).map(({ name, about, own }) => ({ name, about, own }));
    case 'GET /api/assistant': return assistant.poll(Number(q('since')) || 0);
    case 'POST /api/assistant/ask': await assistant.ask(String(b.text ?? ''), typeof b.note === 'string' ? b.note : ''); return {};
    case 'POST /api/assistant/stop': assistant.stop(); return {};
    case 'POST /api/assistant/clear': await assistant.clear(); return {};
    case 'POST /api/assistant/undo': return assistant.undo();
    case 'POST /api/tool': {
      if (b.vault !== vault.root) throw new VaultError(409, `InkMap has another vault open: ${vault.root}`);
      // Reports a locked vault with its own status.
      await vault.index();
      return new Tools(vault).call(String(b.name), b.args);
    }
    case 'GET /api/clashes': return vault.clashes();
    case 'GET /api/clash': return vault.clashed(q('file'));
    case 'POST /api/settle': return vault.settle(b.file, b.how);
    case 'GET /api/map': return vault.layout();
    case 'GET /api/tasks': return vault.tasks();
    case 'GET /api/shelf': return vault.shelf();
    case 'PUT /api/shelf': return vault.saveShelf(b);
    case 'GET /api/marked': return vault.marked();
    case 'GET /api/sounds': return vault.unfinished();
    case 'POST /api/drop-sound': await vault.dropSound(String(b.id)); return {};
    case 'GET /api/versions': return vault.versions(q('path'));
    case 'GET /api/version': return vault.version(q('path'), Number(q('at')));
    case 'POST /api/revert': return vault.revert(b.path, Number(b.at));
    case 'GET /api/trash': return vault.trashed();
    case 'POST /api/restore': return { path: await vault.restore(b) };
    case 'POST /api/empty-trash': return { count: await vault.emptyTrash() };
    case 'GET /api/lan': here(); return lan.state();
    case 'PUT /api/lan': here(); if (typeof b.tools === 'boolean') await lan.setTools(b.tools); if (typeof b.on === 'boolean') await lan.set(b.on); return lan.state();
    case 'POST /api/lan/code': here(); return lan.newCode();
    case 'GET /api/craft': return craftState();
    case 'GET /api/github': return github.state();
    case 'PUT /api/github': here(); return github.setToken(b.token);
    case 'POST /api/github/sync': return github.sync(vault, b.key);
    case 'GET /api/activity': return activity.state();
    case 'PUT /api/activity': here(); return activity.set(b);
    case 'POST /api/activity/beat': return activity.beat(b);
    case 'POST /api/activity/spent': return activity.spent(b.keys, Number(b.days) > 0 && Number(b.days) <= 366 ? Number(b.days) : 30);
    case 'POST /api/lan/device': here(); await lan.setDevice(String(b.id), b); return lan.state();
    case 'POST /api/lan/remove': here(); await lan.remove(String(b.id)); return lan.state();
    case 'GET /api/burn': local(); return burner.state();
    case 'GET /api/burn/media': local(); return burner.media(q('dev'));
    case 'POST /api/disc/room': local(); return disc.room(b.kind, b.items, b.next);
    case 'POST /api/qr/repo': local(); return repoLook(b.dir, b);
    case 'POST /api/folders': if (!near) throw new VaultError(403, 'Folders are chosen on the computer where InkMap runs'); return setWork(b.work);
    case 'POST /api/burn/look': local(); return burner.look(b.image);
    case 'POST /api/burn/preview': local(); return burner.preview(b);
    case 'POST /api/burn/start': local(); return burner.start(b);
    case 'DELETE /api/burn': local(); return burner.cancel();
    case 'GET /api/katalog': local(); return katalog.state();
    case 'PUT /api/katalog': local(); return katalog.choose(b.dir);
    case 'POST /api/katalog/scan': local(); return b.again === true && !b.source ? katalog.update(b.name) : katalog.scan(b, b.again === true);
    case 'POST /api/katalog/remove': local(); return katalog.remove(b.name);
    case 'POST /api/katalog/storage': local(); return b.remove === true ? katalog.removeStorage(b.id) : katalog.saveStorage(b);
    case 'POST /api/katalog/tag': local(); return katalog.tag(b.folder, b.tag, b.remove === true);
    case 'POST /api/katalog/search': local(); return katalog.search(b.criteria ?? {}, b.catalogs);
    case 'POST /api/katalog/differences': local(); return katalog.differences(b.a, b.b, b.by ?? {});
    case 'POST /api/katalog/explore': local(); return katalog.explore(b.name, b.folder);
    case 'POST /api/katalog/statistics': local(); return katalog.statistics(b.name);
    case 'GET /api/disc/track': local(); return disc.state;
    case 'DELETE /api/disc/track': local(); return disc.cancel();
    case 'GET /api/book': local(); return book.state();
    case 'PUT /api/book': local(); return book.choose(b.dir, b.main);
    case 'GET /api/book/file': local(); return book.read(q('path'));
    case 'PUT /api/book/file': local(); return book.write(b.path, b.text, b.mtime, b.fresh === true);
    case 'POST /api/book/compile': local(); return book.compile();
    case 'POST /api/book/pdf': local(); return book.savePdf();
    case 'POST /api/book/commit': local(); return book.commit(b.message);
    case 'POST /api/book/push': local(); return book.push();
    case 'GET /api/blog': local(); return blog.state();
    case 'PUT /api/blog': local(); return blog.choose(b.dir);
    case 'GET /api/blog/post': local(); return blog.read(q('file'));
    case 'PUT /api/blog/post': local(); return blog.write(b.file, b.md, b.mtime, b.fresh === true);
    case 'GET /api/blog/picture': local(); return (await blog.picture(q('src'))) ?? {};
    case 'POST /api/blog/commit': local(); return blog.commit(b.message);
    case 'POST /api/blog/push': local(); return blog.push();
    case 'GET /api/folders': local(); return listFolder(q('path'), q('files') === '1');
    case 'PUT /api/folder': here(); await moveTo(b.path, b.make === true); return {};
    case 'GET /api/folders': local(); return foldersState();
    case 'GET /api/status': return { ...(me && { me }), tools: near || lan.tools, near, vault: vault.root, seat, folder: { git: near ? await gitOf(vault.root) : null, recent: near ? recentFolders(vault.root) : [], given: place.from === 'given' }, state: await vault.state(), model: await modelReady(), office: await officeReady(), backup: backups.state, sync: sync.state(), recovery: !!(await vault.keyFile())?.recovery, autoLock: idle.minutes };
    case 'POST /api/unlock': await vault.unlock(String(b.password)); return {};
    case 'POST /api/lock': vault.forget(); await assistant.clear(); return {};
    case 'POST /api/encrypt': await vault.encrypt(b.password); await sync.forgetBase(); return {};
    case 'POST /api/decrypt': await vault.decrypt(b.password); return {};
    case 'POST /api/password': await vault.changePassword(b.old, b.password); return {};
    case 'POST /api/recovery': return { code: await vault.newRecovery(String(b.password)) };
    case 'POST /api/recover': await vault.recover(String(b.code), b.password); return {};
    case 'PUT /api/autolock': await idle.set(b.minutes); return {};
    case 'POST /api/model': await fetchModel(); return {};
    case 'PUT /api/sync': await sync.configure(b); return {};
    case 'POST /api/sync': return sync.run(b.confirm === true);
    case 'POST /api/sync-off': await sync.disconnect(); return {};
    case 'PUT /api/map': await vault.saveLayout(b); return {};
  }
  throw new VaultError(404, 'Not found');
}

const answer = (near: boolean): http.RequestListener => async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('content-security-policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; object-src 'none'; img-src 'self' data: blob: https:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'");
  try {
    // Refusing unknown host names stops DNS-rebinding pages from reading notes.
    const host = (req.headers.host ?? '').replace(/:\d+$/, '');
    if (!/^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) && !(!near && lan.allows(host))) throw new VaultError(403, 'Unknown host');
    const url = new URL(req.url ?? '/', 'http://localhost');
    let me: { person: string; read: boolean } | null = null;
    if (!near) {
      if (url.pathname === '/api/pair') {
        if (req.method !== 'POST' || req.headers['x-inkmap'] !== '1') throw new VaultError(403, 'Forbidden');
        let b: { code?: unknown; name?: unknown }; try { b = JSON.parse((await body(req, 4096)).toString('utf8')) ?? {}; } catch (e) { if (e instanceof VaultError) throw e; throw new VaultError(400, 'Invalid JSON'); }
        res.setHeader('set-cookie', await lan.pair(String(b.code ?? ''), String(b.name ?? '')));
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end('{}'); return;
      }
      // The program itself is no secret; everything else needs a paired device.
      if (!lan.known(req, res) && !/^\/(assets\/[\w.-]+|(pair|capture)\.html|sw\.js|app\.webmanifest|icon[\w-]*\.(png|svg))$/.test(url.pathname)) {
        if (url.pathname === '/' || url.pathname === '/clip') { res.writeHead(302, { location: '/pair.html', 'cache-control': 'no-store' }).end(); return; }
        res.setHeader('x-inkmap-pair', '1'); throw new VaultError(401, 'This device is not paired with InkMap');
      }
      // A device that may only read asks and looks, and changes nothing.
      me = lan.who(req);
      if (me?.read && req.method !== 'GET' && req.method !== 'HEAD' && !READS.test(url.pathname)) throw new VaultError(403, 'This device may only read. That is changed on the computer where InkMap runs, under Settings, Devices.');
    } else if (url.pathname === '/inkmap.crt') { res.writeHead(200, { 'content-type': 'application/x-x509-ca-cert', 'content-disposition': 'attachment; filename="inkmap.crt"', 'cache-control': 'no-store' }).end(await lan.root()); return; }
    if (url.pathname.startsWith('/api/')) {
      const out = JSON.stringify(await api(req, url, near, me));
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(out);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new VaultError(405, 'Method not allowed');
    const p = decodeURIComponent(url.pathname);
    // The pane beside is InkMap in a frame of InkMap. Nothing else may put it in one.
    if (p === '/' && url.searchParams.has('beside')) res.setHeader('content-security-policy', String(res.getHeader('content-security-policy')).replace("frame-ancestors 'none'", "frame-ancestors 'self'"));
    if (p === '/plugin-frame') {
      const f = frame();
      res.writeHead(200, { 'content-type': MIME.html, 'content-security-policy': f.csp, 'cache-control': 'no-store' }).end(f.html);
      return;
    }
    if (p.startsWith('/vault/')) {
      const rel = p.slice(7), shown = /\.(png|jpe?g|webp|gif|avif|svg|pdf|weba|ogg|m4a)$/i.exec(p)?.[1].toLowerCase(), ext = shown ?? (/^assets\/[0-9a-f]{16}\.[a-z0-9]{1,8}$/.test(rel) ? 'file' : undefined), data = ext && (await vault.asset(rel));
      if (!data) throw new VaultError(404, 'Not found');
      if (ext === 'svg') res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'");
      // Files of other kinds are only ever saved, never opened inside InkMap.
      if (!shown) res.setHeader('content-disposition', 'attachment');
      // Decrypted files must not end up in the browser's disk cache.
      res.writeHead(200, { 'content-type': MIME[ext!] ?? 'application/octet-stream', 'cache-control': vault.secret ? 'no-store' : 'private, max-age=3600' }).end(data);
      return;
    }
    if (p === '/book.pdf') {
      if (!near && !lan.tools) throw new VaultError(403, 'The book is read on the computer where InkMap runs');
      if (!book.made) throw new VaultError(404, 'The book is not compiled yet');
      res.writeHead(200, { 'content-type': 'application/pdf', 'cache-control': 'no-store' }).end(book.made); return;
    }
    if (p === '/qr-repo.zip') {
      if (!near && !lan.tools) throw new VaultError(403, 'A folder is packed on the computer where InkMap runs');
      let o: unknown; try { o = JSON.parse(url.searchParams.get('o') ?? '{}'); } catch { o = {}; }
      const most = Math.min(10000, Math.max(1, Number(url.searchParams.get('max')) || 100)) * 1e6;
      res.writeHead(200, { 'content-type': 'application/zip', 'cache-control': 'no-store' }).end(await repoZip(url.searchParams.get('dir'), o, most)); return;
    }
    const craft = /^\/craft\/([a-z]+)\/(.*)$/.exec(p);
    if (craft) {
      // An editor of the Craft family, for the frame InkMap opens it in.
      const f = await craftFile(craft[1], craft[2]);
      if (!f) throw new VaultError(404, 'This editor is not built on the computer where InkMap runs');
      res.writeHead(200, { 'content-type': MIME[f.ext] ?? 'application/octet-stream', 'content-security-policy': CRAFT_CSP, 'cache-control': f.ext === 'html' ? 'no-store' : 'private, max-age=3600' });
      await pipeline(createReadStream(f.file), res); return;
    }
    if (p === '/events') {
      // One open line for each window: what happens is told down it.
      const id = url.searchParams.get('client') ?? '';
      if (!/^[A-Za-z0-9_-]{8,40}$/.test(id) || req.headers['x-inkmap'] !== '1') throw new VaultError(400, 'Invalid request');
      push.open(id, me?.person || (url.searchParams.get('name') ?? '').slice(0, 60), res); return;
    }
    if (p === '/disc-look') {
      if (!near && !lan.tools) throw new VaultError(403, 'A track is read back on the computer where InkMap runs');
      const dev = url.searchParams.get('dev'), w = dev ? await burner.written(dev) : null;
      const grey = w ? await disc.look(w.file, w.kind, url.searchParams.get('grade'), { bytes: w.bytes }) : await disc.look(url.searchParams.get('file'), url.searchParams.get('kind'), url.searchParams.get('grade'));
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' }).end(grey); return;
    }
    if (p === '/export.zip') {
      await idle.check(); await vault.index();
      const dir = url.searchParams.get('notebook');
      res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': 'attachment', 'cache-control': 'no-store' });
      await pipeline(Readable.from(zip(dir === null ? vault.files() : vault.notebook(dir))), res); return;
    }
    if (p.startsWith('/sound/')) { const data = await vault.sound(p.slice(7)); res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' }).end(data); return; }
    if (p.startsWith('/models/')) return await file(res, modelFile(p.slice(8)) ?? '', 'private, max-age=86400');
    if (/^\/pdfjs\/(cmaps|standard_fonts|wasm|iccs)\/[\w.-]+$/.test(p)) return await file(res, path.join(pdfjs, p.slice(7)), 'public, max-age=86400');
    // The visual editor runs in a frame of InkMap's own page, and shows pictures by their place in the vault.
    if (p.startsWith('/wysiwyg/')) res.setHeader('content-security-policy', "default-src 'none'; script-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; form-action 'none'; frame-ancestors 'self'; base-uri 'self'");
    const abs = path.join(dist, path.normalize(p === '/' || p === '/clip' ? '/index.html' : p));
    if (!abs.startsWith(dist + path.sep)) throw new VaultError(404, 'Not found');
    await file(res, abs, p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
  } catch (e) {
    const status = e instanceof VaultError ? e.status : e instanceof URIError ? 400 : 500;
    if (status === 500) console.error(e);
    if (!res.headersSent) res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: status === 500 ? 'The server could not complete that' : (e as Error).message }));
  }
};
const server = http.createServer(answer(true));
const newLan = () => new Lan(vault.root, dataDir(), port + 1, opt.lan!, answer(false));
let lan = newLan();
// Started by the desktop window: end with it, even if it crashes. Open requests, such as a last save, are finished first.
if (process.env.INKMAP_WINDOW) process.stdin.resume().on('close', () => { server.close(() => process.exit()); server.closeIdleConnections(); setTimeout(() => process.exit(), 5000).unref(); });
server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Try: npm start -- --port ${port + 1}` : e);
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => {
  console.log(`InkMap  http://localhost:${port}\nVault   ${vault.root}`);
  void lan.load().then(async () => {
    const l = await lan.state();
    if (!l.running) { if (l.error) console.log(`${l.error}. Other devices cannot connect.`); return; }
    const at = l.hosts[0];
    console.log(`Devices https://${at}:${l.port}  (first time: http://${at}:${l.port} explains the setup)`);
    if (opt.lan) console.log(`Pairing code, valid for 10 minutes: ${lan.newCode().code}`);
  }).catch(e => console.error(e));
});
