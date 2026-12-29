// Films InkMap for the documentation: a real server and a real window, driven by scenes.mjs. Nothing outside a temporary
// folder is read or written, except the pictures in docs/media. See docs/record/README.md.
import { app, BrowserWindow } from 'electron';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeVault } from './sample.mjs';
import { SCENES } from './scenes.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname), ROOT = path.resolve(HERE, '../..'), MEDIA = path.resolve(process.env.MEDIA ?? path.join(HERE, '../media'));
const name = process.env.SCENE, scene = SCENES[name], PORT = Number(process.env.PORT ?? 5960), URL_ = `http://localhost:${PORT}`, FPS = 20;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'inkmap-docs-')), wait = ms => new Promise(r => setTimeout(r, ms));
if (!scene) { console.log('Name a scene with SCENE=. There are: ' + Object.keys(SCENES).join(' ')); app.exit(1); }
if (scene.scale) app.commandLine.appendSwitch('force-device-scale-factor', String(scene.scale));
app.commandLine.appendSwitch('lang', 'en-GB'); app.setPath('userData', path.join(TMP, 'profile'));
makeVault(path.join(TMP, 'vault'), scene.notes);
const data = path.join(TMP, 'data/inkmap'), models = path.join(os.homedir(), '.local/share/inkmap/models');
fs.mkdirSync(data, { recursive: true }); if (fs.existsSync(models)) fs.symlinkSync(models, path.join(data, 'models'));
if (scene.voice) {
  // The sound file VOICE is what the microphone hears. The speech model is found in the folder SPEECH.
  const mic = path.join(TMP, 'mic.wav'); spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', process.env.VOICE ?? '', '-af', 'adelay=500,apad=pad_dur=3', '-ar', '48000', '-ac', '1', '-f', 'wav', mic]);
  for (const [k, v] of [['use-fake-device-for-media-stream'], ['use-fake-ui-for-media-stream'], ['use-file-for-fake-audio-capture', mic + '%noloop']]) app.commandLine.appendSwitch(k, v);
  fs.writeFileSync(path.join(data, 'speech.json'), JSON.stringify({ dir: process.env.SPEECH ?? '' }));
}
const server = spawn('node', [path.join(ROOT, 'server/main.ts'), '--vault', path.join(TMP, 'vault'), '--port', String(PORT), '--no-examples'], { env: { ...process.env, XDG_DATA_HOME: path.join(TMP, 'data') } });
server.stderr.on('data', d => console.log(`[${name}] server: ${d}`));
const done = code => { server.kill(); fs.rmSync(TMP, { recursive: true, force: true }); app.exit(code); };
setTimeout(() => { console.log(`[${name}] took too long`); done(1); }, 150_000);

void app.whenReady().then(async () => {
  try {
    for (let i = 0; i < 200 && !(await fetch(URL_ + '/api/status').then(r => r.ok, () => false)); i++) await wait(100);
    const [W, H] = scene.size ?? [1200, 750], w = new BrowserWindow({ width: W, height: H, useContentSize: true, show: false, webPreferences: { offscreen: true } }), web = w.webContents;
    web.setFrameRate(FPS); let last = null, film = null;
    web.on('paint', (_e, _r, img) => { last = img; });
    web.on('console-message', e => { if (e.level === 'error') console.log(`[${name}] page: ${e.message.slice(0, 200)}`); });
    web.on('did-fail-load', (_e, code, why, url) => console.log(`[${name}] could not load ${url}: ${why} (${code})`));
    web.on('render-process-gone', (_e, d) => console.log(`[${name}] the window's process ended: ${d.reason}`));
    const js = code => web.executeJavaScript(`(async()=>{${code}})()`, true);
    const until = async (test, what = test) => { for (let i = 0; i < 100; i++) { if (await js(`return !!(${test})`).catch(() => false)) return; await wait(80); } throw new Error('never: ' + what); };
    // The pointer, and a line that says what is happening, are drawn above everything, dialogs too.
    const SHOW = `const o=document.createElement('div');o.id='doc-over';o.popover='manual';o.innerHTML='<svg width="22" height="26" viewBox="0 0 22 26"><path d="M2 2v19l5-5 4 8 3.4-1.7-3.9-7.6H18z" fill="#17203a" stroke="#fff" stroke-width="1.6"/></svg><p></p>';
      const s=document.createElement('style');s.textContent='#doc-over{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:none!important;pointer-events:none;overflow:hidden}#doc-over::backdrop{display:none}#doc-over svg{position:absolute;left:0;top:0;display:none}#doc-over p{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);margin:0;padding:9px 20px;border-radius:22px;background:#17203af0;color:#fff;font:600 18px system-ui;white-space:nowrap}#doc-over p:empty{display:none}';
      document.head.append(s);document.body.append(o);o.showPopover();window.docTop=()=>{o.hidePopover();o.showPopover()};new MutationObserver(m=>{if(m.some(x=>[...x.addedNodes].some(n=>n.nodeName==='DIALOG'||n.matches?.('.menu,.shop'))))setTimeout(docTop,20)}).observe(document.body,{childList:true,subtree:true});`;
    let at = [W / 2, H / 2], shown = false;
    const send = (type, x, y, o = {}) => web.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1, ...o });
    const point = (x, y) => { at = [x, y]; if (shown) void js(`const c=document.querySelector('#doc-over svg');if(c){c.style.display='block';c.style.transform='translate(${x - 2}px,${y - 2}px)'}`).catch(() => {}); };
    const t = {
      js, until, wait, W, H, vault: path.join(TMP, 'vault'),
      // The words stand above the drawing tools where those are shown.
      say: text => js(`const p=document.querySelector('#doc-over p'),b=[...document.querySelectorAll('.toolbar')].find(x=>x.offsetParent);if(p){p.textContent=${JSON.stringify(text)};p.style.bottom=b&&b.getBoundingClientRect().top>innerHeight/2?innerHeight-b.getBoundingClientRect().top+12+'px':''}`),
      /** Start the page again, with these settings of the device. */
      async open(note, set = {}) {
        if (web.getURL().startsWith('http')) { await wait(700); await js('localStorage.clear();sessionStorage.clear()'); } else { await w.loadURL(URL_ + '/icon.svg'); }
        await js(`localStorage.clear();for(const [k,v] of Object.entries(${JSON.stringify({ look: 'plain', theme: 'light', mode: 'page', reading: '1', ...set })}))localStorage.setItem('inkmap.'+k,v)`);
        await w.loadURL(URL_ + '/?' + Date.now()); web.focus(); await until(`document.querySelectorAll('.tree .note, .tree details, .tree summary').length`, 'the list of notes');
        await js(SHOW); shown = true; if (note) await t.note(note); await wait(500);
      },
      note: async p => { await js(`location.hash=encodeURIComponent(${JSON.stringify(p)});dispatchEvent(new PopStateEvent('popstate',{state:{note:${JSON.stringify(p)}}}))`); await until(`document.querySelector('.title').value===${JSON.stringify(p.split('/').at(-1))}`); await wait(400); },
      box: async el => { const b = await js(`const e=${/^(\[|document)/.test(el) ? el : `document.querySelector(${JSON.stringify(el)})`};if(!e)return null;e.scrollIntoView?.({block:'nearest'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.width,r.height]`); if (!b) throw new Error('not there: ' + el); return b; },
      async move(x, y, ms = 350) { const [a, b] = at, n = Math.max(1, Math.round(ms / 30)); for (let i = 1; i <= n; i++) { const k = i / n, e = k * k * (3 - 2 * k), X = a + (x - a) * e, Y = b + (y - b) * e; send('mouseMove', X, Y); point(X, Y); await wait(30); } },
      async click(el, o = {}) { const [x, y] = Array.isArray(el) ? el : await t.box(el); await t.move(x + (o.dx ?? 0), y + (o.dy ?? 0)); for (let i = 1; i <= (o.times ?? 1); i++) { send('mouseDown', ...at, { clickCount: i, modifiers: o.mod }); send('mouseUp', ...at, { clickCount: i, modifiers: o.mod }); } await wait(o.wait ?? 350); },
      /** Draw along points of the window, `ms` for all of it; `hold` keeps the pen down at the end. */
      async stroke(p, ms = 400, hold = 0) {
        send('mouseMove', ...p[0]); point(...p[0]); send('mouseDown', ...p[0]); const t0 = Date.now();
        for (let i = 1; i < p.length; i++) { send('mouseMove', ...p[i], { modifiers: ['leftButtonDown'] }); if (i % 3 === 0) point(...p[i]); const due = t0 + ms * i / p.length - Date.now(); if (due > 4) await wait(due); }
        if (hold) await wait(hold); send('mouseUp', ...p.at(-1)); point(...p.at(-1)); await wait(40);
      },
      async drag(a, b, ms = 700) { await t.move(...a); await t.stroke(Array.from({ length: 25 }, (_, i) => [a[0] + (b[0] - a[0]) * i / 24, a[1] + (b[1] - a[1]) * i / 24]), ms, 150); await wait(250); },
      async key(k, mod = []) { web.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: mod }); if (!mod.length || mod[0] === 'shift') { if ([...k].length === 1) web.sendInputEvent({ type: 'char', keyCode: k }); else if (k === 'Return' || k === 'Enter') web.sendInputEvent({ type: 'char', keyCode: '\r' }); } web.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: mod }); await wait(120); },
      /** Press a key and keep it down, or let it go. */
      hold: (k, mod, down) => web.sendInputEvent({ type: down ? 'keyDown' : 'keyUp', keyCode: k, modifiers: mod }),
      async type(text, ms = 55) { for (const c of text) { if (c === '\n') await t.key('Return'); else { web.sendInputEvent({ type: 'char', keyCode: c }); await wait(ms); } } },
      /** A still picture, without the pointer unless `o.pointer`; `o.crop` is an element or [x, y, w, h]. */
      async shot(file, o = {}) {
        await js(`const o=document.querySelector('#doc-over');if(o)o.style.visibility='${o.pointer ? 'visible' : 'hidden'}'`); await wait(300);
        const r = o.crop && (Array.isArray(o.crop) ? o.crop : await t.box(o.crop).then(b => [b[0] - b[2] / 2 - (o.pad ?? 0), b[1] - b[3] / 2 - (o.pad ?? 0), b[2] + 2 * (o.pad ?? 0), b[3] + 2 * (o.pad ?? 0)]));
        const img = await web.capturePage(r ? { x: Math.max(0, Math.round(r[0])), y: Math.max(0, Math.round(r[1])), width: Math.round(Math.min(r[2], W)), height: Math.round(Math.min(r[3], H)) } : undefined), out = path.join(MEDIA, file + '.png');
        fs.writeFileSync(out, img.toPNG()); spawnSync('convert', [out, '-strip', '-colors', '200', '-define', 'png:compression-level=9', out]);
        await js(`const o=document.querySelector('#doc-over');if(o)o.style.visibility='visible'`); console.log(`[${name}] ${file}.png ${Math.round(fs.statSync(out).size / 1024)} KB`);
      },
      /** Film `run`. A GIF for the page is made from it, and the film itself is kept for the tour where FILMS says so. */
      async film(file, run, o = {}) {
        const { width, height } = last.getSize(), movie = path.join(process.env.FILMS ?? TMP, file + '.mkv');
        const enc = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${width}x${height}`, '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '6', '-pix_fmt', 'yuv444p', movie], { stdio: ['pipe', 'inherit', 'inherit'] });
        const t0 = Date.now(); let n = 0;
        film = setInterval(() => { const bmp = last.toBitmap(); for (const due = (Date.now() - t0) / 1000 * FPS; n < due; n++) enc.stdin.write(bmp); }, 1000 / FPS);
        try { await run(); await wait(o.rest ?? 1200); } finally { clearInterval(film); enc.stdin.end(); await new Promise(r => enc.on('close', r)); await t.say(''); }
        const out = path.join(MEDIA, file + '.gif'), f = `fps=${o.fps ?? 10},scale=${o.width ?? 880}:-1:flags=lanczos`;
        spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', movie, '-filter_complex', `${f},split[a][b];[a]palettegen=max_colors=${o.colors ?? 96}:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`, out], { stdio: 'inherit' });
        console.log(`[${name}] ${file}.gif ${Math.round(fs.statSync(out).size / 1024)} KB, ${Math.round(n / FPS)} s`);
      },
    };
    try { await scene.run(t); } catch (e) { console.log(`[${name}] the window showed: ${await js(`return location.href+' | '+document.title+' | '+document.body.innerText.slice(0,300).replace(/\\s+/g,' ')`).catch(x => 'nothing (' + x.message + ')')}`); throw e; }
    done(0);
  } catch (e) { console.log(`[${name}] FAILED ${e.stack ?? e}`); done(1); }
});
