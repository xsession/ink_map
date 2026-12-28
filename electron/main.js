// InkMap in a window of its own. It starts the same local server that "npm start" does and shows its page.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, Menu, session, shell } from 'electron';
import { spelling, textMenu } from './spell.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Everything after the folder of the app is for InkMap; what stands before it is for Electron.
const args = process.argv.slice(process.argv.findIndex((a, i) => i > 0 && path.resolve(a) === root) + 1);
const value = name => { const i = args.findIndex(a => a === name || a.startsWith(name + '=')); return i < 0 ? '' : args[i].includes('=') ? args[i].slice(args[i].indexOf('=') + 1) : args[i + 1] ?? ''; };
let port = Number(value('--port') || process.env.INKMAP_PORT || 4747), server = null, win = null, leaving = false;

// Reading aloud uses the voices of the system.
app.commandLine.appendSwitch('enable-speech-dispatcher');

/** The folder chosen in Settings; see server/place.ts. */
function chosen() { try { const f = JSON.parse(readFileSync(path.join(process.env.XDG_DATA_HOME || path.join(app.getPath('home'), '.local', 'share'), 'inkmap', 'folder.json'), 'utf8')).folder; return typeof f === 'string' && path.isAbsolute(f) ? f : ''; } catch { return ''; } }
const status = async p => { try { const r = await fetch(`http://localhost:${p}/api/status`, { signal: AbortSignal.timeout(1500) }); const s = await r.json(); return typeof s.vault === 'string' && s.state ? s : {}; } catch (e) { return e?.cause?.code === 'ECONNREFUSED' ? null : {}; } };
/** Start the server, or use one that already shows the same vault. Resolves to its address. */
async function serve() {
  const want = value('--vault') || process.env.INKMAP_VAULT || chosen() || path.join(app.getPath('home'), 'InkMap');
  for (let k = 0; ; k++, port++) {
    const s = await status(port);
    if (!s) break;
    if (s.vault === path.resolve(want)) return `http://localhost:${port}`;
    if (k > 20) throw new Error('No free port was found.');
  }
  const rest = args.filter((a, i) => !a.startsWith('--port') && args[i - 1] !== '--port');
  // The Node.js that runs npm also runs the server. It stops when its input closes, so it never outlives this window.
  server = spawn(process.env.INKMAP_NODE || 'node', [path.join(root, 'server', 'main.ts'), ...rest, '--port', String(port)], { cwd: process.cwd(), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, INKMAP_WINDOW: '1' } });
  let said = '';
  return new Promise((ok, no) => {
    server.on('error', () => no(new Error('Node.js was not found. Install version 22.18 or newer from nodejs.org.')));
    server.stdout.on('data', d => { process.stdout.write(d); const m = /http:\/\/localhost:\d+(\/\?key=\w+)?/.exec(said += d); if (m) ok(m[0]); });
    server.stderr.on('data', d => { process.stderr.write(d); said += d; });
    server.on('exit', code => {
      no(new Error(said.trim().split('\n').slice(-6).join('\n') || `The server stopped (${code}).`));
      if (win && !leaving) { dialog.showErrorBox('InkMap', 'InkMap’s server stopped. Start InkMap again; your saved notes are safe.'); leaving = true; app.quit(); }
    });
  });
}

function open(url) {
  const home = new URL(url).origin;
  // Before the window: otherwise Chromium would fetch a dictionary nobody asked for.
  spelling(frame => !!frame && frame === win?.webContents.mainFrame && frame.origin === home);
  win = new BrowserWindow({ width: 1320, height: 880, minWidth: 420, minHeight: 420, title: 'InkMap', backgroundColor: '#e9edf0', icon: path.join(root, 'public', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true, preload: path.join(root, 'electron', 'preload.cjs') } });
  const page = win.webContents, outside = to => { if (/^(https?|mailto):/i.test(to)) void shell.openExternal(to); };
  textMenu(page);
  // Links leave for the browser; the window only ever shows InkMap.
  page.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  page.on('will-navigate', (e, to) => { if (new URL(to).origin !== home) { e.preventDefault(); outside(to); } });
  // Only InkMap's own page may record sound or fill the screen, not a plugin's frame.
  const may = (what, from, main) => main && from === home && ['media', 'fullscreen', 'clipboard-sanitized-write', 'notifications'].includes(what);
  const origin = u => { try { return new URL(u).origin; } catch { return ''; } };
  session.defaultSession.setPermissionRequestHandler((_, what, done, d) => done(may(what, origin(d.requestingUrl), d.isMainFrame) && !d.mediaTypes?.includes('video')));
  session.defaultSession.setPermissionCheckHandler((_, what, from, d) => may(what, origin(from), d.isMainFrame) && d.mediaType !== 'video');
  // Save what is being written, and end a recording, before the window closes.
  win.on('close', e => {
    if (leaving) return;
    e.preventDefault();
    const late = new Promise((_, no) => setTimeout(() => no(new Error('time')), 15000));
    Promise.race([page.executeJavaScript('window.inkmapClose?.()'), late]).then(() => true, () => dialog.showMessageBoxSync(win, { type: 'warning', message: 'The last changes could not be saved.', buttons: ['Keep InkMap open', 'Close anyway'], cancelId: 0 }) === 1)
      .then(ok => { if (ok) { leaving = true; win.destroy(); } });
  });
  win.on('closed', () => { win = null; app.quit(); });
  void win.loadURL(url);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('quit', () => server?.kill());
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { if (win) win.close(); else app.quit(); });
  // Electron is ready only after this file has run to its end, so nothing here may wait for it.
  void app.whenReady().then(async () => {
    // The usual menu would take keys InkMap uses, such as Ctrl+M. A Mac needs one for copy and paste.
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
    try { open(await serve()); } catch (e) { dialog.showErrorBox('InkMap could not start', e.message); app.quit(); }
  });
}
