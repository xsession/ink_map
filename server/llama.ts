import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import type { AiSettings } from '../src/types.ts';
import { VaultError } from './store.ts';

/** Model files in a folder and up to three folders below it. */
export async function modelFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (d: string, depth: number) => {
    for (const e of await fs.readdir(d, { withFileTypes: true }).catch(() => [])) {
      const abs = path.join(d, e.name), piece = /-(\d{5})-of-\d{5}\.gguf$/i.exec(e.name);
      if (e.isDirectory() && depth < 3 && !e.name.startsWith('.')) await walk(abs, depth + 1);
      // Vision parts and later pieces of a split file cannot be started.
      else if (/\.gguf$/i.test(e.name) && !/^mmproj/i.test(e.name) && !(piece && Number(piece[1]) !== 1)) out.push(path.relative(dir, abs));
    }
  };
  if (dir) await walk(dir, 0);
  return out.sort();
}
const freePort = () => new Promise<number>((ok, no) => { const s = createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)); }); });

/** llama.cpp's own server, run by InkMap for as long as InkMap runs. */
export class Llama {
  log: string[] = [];
  url = '';
  key = '';
  private child: ChildProcess | null = null;
  private used = '';
  private guarded = false;
  get running() { return !!this.child; }
  stop() { this.child?.kill(); this.child = null; this.used = ''; }
  async ensure(s: AiSettings, signal: AbortSignal): Promise<void> {
    const want = JSON.stringify([s.llamaBinary, s.modelsDir, s.llamaModel, s.context, s.gpuLayers]);
    if (this.child && this.used === want) return;
    this.stop();
    if (!s.llamaModel) throw new VaultError(400, 'Choose a model file first: Settings › Assistant');
    const file = path.join(s.modelsDir, s.llamaModel);
    if (!(await fs.stat(file).catch(() => null))?.isFile()) throw new VaultError(400, `The model file is gone: ${file}`);
    const port = await freePort(); this.key = randomBytes(16).toString('hex'); this.url = `http://127.0.0.1:${port}`; this.log = [];
    const child = spawn(s.llamaBinary || 'llama-server', ['-m', file, '--host', '127.0.0.1', '--port', String(port), '-c', String(s.context), '--jinja', ...(s.gpuLayers === null ? [] : ['-ngl', String(s.gpuLayers)])], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, LLAMA_API_KEY: this.key } });
    let gone = '';
    const note = (d: Buffer) => { this.log = [...this.log, ...d.toString().split('\n').filter(Boolean)].slice(-200); };
    child.stdout.on('data', note); child.stderr.on('data', note);
    child.on('error', (e: NodeJS.ErrnoException) => { gone = e.code === 'ENOENT' ? 'llama-server was not found. Give its full path in Settings › Assistant' : e.message; });
    child.on('exit', code => { gone ||= `llama.cpp stopped (code ${code}). Settings › Assistant shows its log; often the graphics card has too little memory`; if (this.child === child) { this.child = null; this.used = ''; } });
    this.child = child; this.used = want;
    if (!this.guarded) { this.guarded = true; process.on('exit', () => this.child?.kill('SIGKILL')); }
    for (;;) {
      if (signal.aborted) { this.stop(); return; }
      if (gone) { if (this.child === child) this.stop(); throw new VaultError(502, gone); }
      if ((await fetch(this.url + '/health').catch(() => null))?.ok) return;
      await new Promise(r => setTimeout(r, 300));
    }
  }
}
