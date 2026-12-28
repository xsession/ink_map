import type Anthropic from '@anthropic-ai/sdk';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { homedir } from 'node:os';
import path from 'node:path';
import type { AiSettings, AiShown, ModelRow, Provider } from '../src/types.ts';
import { Llama, modelFiles } from './llama.ts';
import { VaultError, writeAtomic } from './store.ts';
import { dataDir } from './sync.ts';
import type { Schema } from './tools.ts';

export const PROVIDERS: Provider[] = ['off', 'network', 'llamacpp', 'ollama', 'claude'];
const CLAUDE = ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-fable-5-2'];
const DEFAULTS: AiSettings = { provider: 'off', netUrl: 'http://127.0.0.1:1234', netModel: '', ollamaUrl: 'http://127.0.0.1:11434', ollamaModel: '', claudeModel: CLAUDE[0], context: 32768, temperature: 0.3, maxSteps: 30, instructions: '', mayChange: true, llamaBinary: '', modelsDir: '', llamaModel: '', gpuLayers: null };
interface Held extends AiSettings { netKey?: string; claudeKey?: string }
const LIMITS = { context: [4096, 1048576], maxSteps: [1, 200], gpuLayers: [0, 999], temperature: [0, 2] } as const;

export interface Call { id: string; name: string; args: string }
/** `raw` is Claude's own answer, which must go back exactly as it came. */
export interface Message { role: 'system' | 'user' | 'assistant' | 'tool'; text: string; calls?: Call[]; id?: string; failed?: boolean; raw?: Anthropic.Beta.BetaContentBlockParam[] }
export interface Offered { name: string; description: string; schema: Schema }
export interface Reply { text: string; calls: Call[]; cut: boolean; raw?: Message['raw'] }
type Tell = (kind: 'text' | 'thinking', piece: string) => void;
export class ModelError extends Error {}

/** A server's address without a closing slash and without /v1, which is added here. */
function address(v: string): string {
  let u: URL;
  try { u = new URL(v.trim()); } catch { throw new VaultError(400, 'An address looks like http://127.0.0.1:1234'); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.search || u.hash) throw new VaultError(400, 'Give only the address, such as http://127.0.0.1:1234. A key has its own field');
  return (u.origin + u.pathname).replace(/\/+$/, '').replace(/\/v1$/, '');
}

/** The lines of an answer as they come. Redirects are not followed, so a key goes to the chosen server only. */
async function* lines(base: string, route: string, o: { body?: unknown; key?: string; signal?: AbortSignal; timeout?: number } = {}): AsyncGenerator<string> {
  const data = o.body === undefined ? undefined : JSON.stringify(o.body), url = new URL(base + route);
  try {
    const res = await new Promise<http.IncomingMessage>((ok, no) => {
      const req = (url.protocol === 'https:' ? https : http).request(url, { method: data ? 'POST' : 'GET', signal: o.signal, timeout: o.timeout ?? 900_000, headers: { 'content-type': 'application/json', ...(data && { 'content-length': Buffer.byteLength(data) }), ...(o.key && { authorization: `Bearer ${o.key}` }) } }, ok);
      req.on('timeout', () => req.destroy(new ModelError(`${base} did not answer in time`))); req.on('error', no); req.end(data);
    });
    let rest = ''; res.setEncoding('utf8');
    if (res.statusCode !== 200) {
      for await (const c of res) if ((rest += c).length > 65536) break;
      let why = ''; try { const e = JSON.parse(rest).error; why = typeof e === 'string' ? e : e?.message; } catch { /* no JSON */ }
      throw new ModelError(why ? String(why).slice(0, 400) : `${base} answered with HTTP ${res.statusCode}`);
    }
    for await (const c of res) { const all = (rest + c).split('\n'); rest = all.pop()!; for (const l of all) yield l.replace(/\r$/, ''); }
    if (rest) yield rest;
  } catch (e) {
    if (e instanceof ModelError) throw e;
    if (o.signal?.aborted) return;
    const code = (e as NodeJS.ErrnoException).code;
    throw new ModelError(code === 'ECONNREFUSED' ? `Nothing answers at ${base}. Is the server running?` : `${base}: ${(e as Error).message || code}`);
  }
}
async function json(base: string, route: string, key?: string, timeout = 8000): Promise<any> {
  let all = ''; for await (const l of lines(base, route, { key, timeout })) all += l + '\n';
  try { return JSON.parse(all); } catch { throw new ModelError(`${base} does not answer like a model server`); }
}

/** Splits text at <think> and </think>, so thoughts are shown apart from the answer. */
export class Thoughts {
  text = '';
  private inside = false;
  private rest = '';
  private tell: Tell;
  constructor(tell: Tell) { this.tell = tell; }
  add(piece: string, end = false) {
    this.rest += piece;
    while (this.rest) {
      const mark = this.inside ? '</think>' : '<think>', at = this.rest.indexOf(mark);
      if (at >= 0) { this.say(this.rest.slice(0, at)); this.rest = this.rest.slice(at + mark.length); this.inside = !this.inside; continue; }
      let keep = 0;
      if (!end) for (let k = Math.min(mark.length - 1, this.rest.length); k && !keep; k--) if (this.rest.endsWith(mark.slice(0, k))) keep = k;
      const cut = this.rest.length - keep;
      this.say(this.rest.slice(0, cut)); this.rest = this.rest.slice(cut);
      return;
    }
  }
  private say(s: string) { if (!s) return; if (!this.inside) this.text += s; this.tell(this.inside ? 'thinking' : 'text', s); }
}
const callId = () => `call_${randomUUID().slice(0, 10)}`;
/** Tool calls that a server left in the text, in the two ways Qwen models write them. */
export function callsInText(text: string): { text: string; calls: Call[] } {
  const calls: Call[] = [];
  const rest = text.replace(/<tool_call>([\s\S]*?)(?:<\/tool_call>|$)/g, (all, inside: string) => {
    const f = /^\s*<function=([\w.-]+)>([\s\S]*?)(?:<\/function>|$)/.exec(inside);
    if (f) { calls.push({ id: callId(), name: f[1], args: JSON.stringify(Object.fromEntries([...f[2].matchAll(/<parameter=([\w.-]+)>\n?([\s\S]*?)\n?<\/parameter>/g)].map(m => [m[1], m[2]]))) }); return ''; }
    try { const x = JSON.parse(inside); if (typeof x.name !== 'string') return all; calls.push({ id: callId(), name: x.name, args: typeof x.arguments === 'string' ? x.arguments : JSON.stringify(x.arguments ?? {}) }); return ''; } catch { return all; }
  });
  return calls.length ? { text: rest.trim(), calls } : { text, calls };
}
const object = (s: string): Record<string, unknown> => { try { const v = JSON.parse(s || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; } };

export class Ai {
  llama = new Llama();
  private file: string;
  private held: Held | null = null;
  constructor(file = path.join(dataDir(), 'ai.json')) { this.file = file; }

  // ---- settings --------------------------------------------------------------
  async settings(): Promise<Held> {
    if (this.held) return this.held;
    let raw: Record<string, unknown> = {};
    try { raw = JSON.parse(await fs.readFile(this.file, 'utf8')); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.error('The assistant’s settings could not be read:', (e as Error).message); }
    return (this.held = { ...DEFAULTS, ...raw });
  }
  /** Whether the chosen model runs on this computer. */
  async near(): Promise<boolean> {
    const s = await this.settings(), here = (u: string) => /^(localhost|127(\.\d+){3}|\[::1\])$/.test(new URL(u).hostname);
    return s.provider === 'llamacpp' || (s.provider === 'network' && here(s.netUrl)) || (s.provider === 'ollama' && here(s.ollamaUrl));
  }
  async shown(): Promise<AiShown> { const { netKey, claudeKey, ...s } = await this.settings(); return { ...s, netKeySaved: !!netKey, claudeKeySaved: !!claudeKey, claudeModels: CLAUDE, log: this.llama.log.slice(-60) }; }
  /** A key: text keeps it, null removes it, empty text leaves it as it is. */
  async save(b: Record<string, unknown>): Promise<void> {
    const was = await this.settings(), next = { ...was } as Record<string, unknown>;
    for (const [k, v] of Object.entries(b)) {
      if (k === 'netKey' || k === 'claudeKey') {
        const key = typeof v === 'string' ? v.trim() : '';
        if (v === null) delete next[k]; else if (/[^\x21-\x7e]/.test(key)) throw new VaultError(400, 'A key has no spaces or special letters'); else if (key) next[k] = key;
      } else if (!Object.hasOwn(DEFAULTS, k)) throw new VaultError(400, `Unknown setting ${k}`);
      else if (k === 'provider') { if (!PROVIDERS.includes(v as Provider)) throw new VaultError(400, 'Unknown provider'); next[k] = v; }
      else if (k === 'claudeModel') { if (!CLAUDE.includes(v as string)) throw new VaultError(400, 'Unknown model'); next[k] = v; }
      else if (k === 'netUrl' || k === 'ollamaUrl') next[k] = address(String(v || DEFAULTS[k]));
      else if (k === 'mayChange') next[k] = v === true;
      else if (k in LIMITS) {
        if (v === null && k === 'gpuLayers') { next[k] = null; continue; }
        const [lo, hi] = LIMITS[k as keyof typeof LIMITS];
        if (typeof v !== 'number' || !(v >= lo && v <= hi) || (k !== 'temperature' && !Number.isInteger(v))) throw new VaultError(400, `${k} must be from ${lo} to ${hi}`);
        next[k] = v;
      } else {
        const t = String(v ?? '').trim();
        if (t.length > 8000) throw new VaultError(400, 'At most 8000 characters');
        if ((k === 'llamaBinary' || k === 'modelsDir') && t && !path.isAbsolute(t)) throw new VaultError(400, 'Give the full path');
        next[k] = t;
      }
    }
    // A saved key belongs to the server it was given for.
    if (next.netUrl !== was.netUrl && !b.netKey) delete next.netKey;
    await writeAtomic(this.file, JSON.stringify(next, null, 2), 0o600);
    this.held = next as unknown as Held;
    if (next.provider !== 'llamacpp') this.llama.stop();
  }

  // ---- models ----------------------------------------------------------------
  async models(): Promise<ModelRow[]> {
    const s = await this.settings();
    if (s.provider === 'claude') return CLAUDE.map(id => ({ id }));
    if (s.provider === 'llamacpp') return (await modelFiles(s.modelsDir)).map(id => ({ id }));
    if (s.provider === 'ollama') return ((await json(s.ollamaUrl, '/api/tags')).models ?? []).map((m: any) => ({ id: m.name }));
    if (s.provider !== 'network') return [];
    // LM Studio says more here than the common interface does.
    const rows = await json(s.netUrl, '/api/v0/models', s.netKey).then(r => (Array.isArray(r.data) ? r.data : null)).catch(() => null);
    if (rows) return rows.filter((m: any) => ['llm', 'vlm', undefined].includes(m.type)).map((m: any) => ({ id: m.id, loaded: m.state === 'loaded', context: m.loaded_context_length ?? undefined, tools: (m.capabilities ?? []).includes('tool_use') }));
    return ((await json(s.netUrl, '/v1/models', s.netKey)).data ?? []).map((m: any) => ({ id: m.id, context: m.meta?.n_ctx }));
  }
  async listed(): Promise<ModelRow[]> { try { return await this.models(); } catch (e) { if (e instanceof ModelError) throw new VaultError(502, e.message); throw e; } }
  /** Model servers that answer on this computer. */
  async nearby(): Promise<string[]> {
    const own = await fs.readFile(path.join(homedir(), '.lmstudio', '.internal', 'http-server-config.json'), 'utf8').then(r => Number(JSON.parse(r).port)).catch(() => 0);
    const found = await Promise.all([...new Set([own, 1234, 1235, 8080, 8000])].filter(p => p > 0 && p < 65536).map(async p => { const u = `http://127.0.0.1:${p}`; return Array.isArray((await json(u, '/v1/models', undefined, 1500).catch(() => null))?.data) ? u : ''; }));
    return found.filter(Boolean);
  }
  private static pick(rows: ModelRow[]): string { return (rows.find(m => m.loaded) ?? rows.find(m => m.tools) ?? rows[0])?.id ?? ''; }
  /** How many characters fit, with a quarter left for the answer. */
  async room(): Promise<number> {
    const s = await this.settings();
    if (s.provider === 'claude') return 1_800_000;
    let tokens = s.context;
    if (s.provider === 'network') {
      const rows = await this.models(), id = s.netModel || Ai.pick(rows);
      if (!rows.length) throw new ModelError(`${s.netUrl} has no model. Load one there`);
      tokens = rows.find(m => m.id === id)?.context ?? tokens;
      if (tokens < 8000) throw new ModelError(`The model is loaded with a context of only ${tokens} tokens. Load it with 16384 or more`);
    }
    return tokens * 0.72 * 3;
  }

  // ---- one answer --------------------------------------------------------------
  async chat(messages: Message[], tools: Offered[], o: { tell?: Tell; signal: AbortSignal; brief?: boolean; most?: number }): Promise<Reply> {
    const s = await this.settings(), tell = o.tell ?? (() => {});
    if (s.provider === 'off') throw new ModelError('No model is chosen. Settings › Assistant');
    if (s.provider === 'claude') return this.claude(s, messages, tools, tell, o.signal);
    if (s.provider === 'llamacpp') await this.llama.ensure(s, o.signal);
    if (o.signal.aborted) return { text: '', calls: [], cut: false };
    const r = await (s.provider === 'ollama' ? this.ollama : this.openai).call(this, s, messages, tools, tell, o);
    // Half a call must not be done.
    if (o.signal.aborted) return { ...r, calls: [] };
    return r.calls.length ? r : { ...r, ...callsInText(r.text) };
  }
  private async openai(s: Held, messages: Message[], tools: Offered[], tell: Tell, o: { signal: AbortSignal; brief?: boolean; most?: number }): Promise<Reply> {
    const own = s.provider === 'llamacpp', base = own ? this.llama.url : s.netUrl, model = own ? 'local' : s.netModel || Ai.pick(await this.models());
    const body = { model, stream: true, max_tokens: o.most ?? 4096, temperature: s.temperature, ...(o.brief && { chat_template_kwargs: { enable_thinking: false } }),
      messages: messages.map(m => (m.role === 'tool' ? { role: 'tool', tool_call_id: m.id, content: m.text } : m.calls?.length ? { role: 'assistant', content: m.text || null, tool_calls: m.calls.map(c => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args } })) } : { role: m.role, content: m.text })),
      ...(tools.length && { tools: tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } })) }) };
    const thoughts = new Thoughts(tell), parts = new Map<number, Call>(); let cut = false, ended = false;
    for await (const l of lines(base, '/v1/chat/completions', { body, key: own ? this.llama.key : s.netKey, signal: o.signal })) {
      if (!l.startsWith('data:')) continue;
      const d = l.slice(5).trim();
      if (d === '[DONE]') { ended = true; break; }
      let p: any; try { p = JSON.parse(d); } catch { continue; }
      if (p.error) throw new ModelError(String(p.error.message ?? p.error).slice(0, 400));
      for (const c of p.choices ?? []) {
        const x = c.delta ?? {}, thought = x.reasoning_content ?? x.reasoning;
        if (thought) tell('thinking', thought);
        if (x.content) thoughts.add(x.content);
        for (const t of x.tool_calls ?? []) { const i = t.index ?? parts.size, h = parts.get(i) ?? { id: '', name: '', args: '' }; h.id = t.id || h.id; h.name += t.function?.name ?? ''; h.args += t.function?.arguments ?? ''; parts.set(i, h); }
        if (c.finish_reason) { ended = true; cut = c.finish_reason === 'length'; }
      }
    }
    if (!ended && !o.signal.aborted) throw new ModelError('The answer broke off: the server closed the connection');
    thoughts.add('', true);
    return { text: thoughts.text.trim(), cut, calls: [...parts].sort((a, b) => a[0] - b[0]).flatMap(([, c]) => (c.name ? [{ ...c, id: c.id || callId() }] : [])) };
  }
  private async ollama(s: Held, messages: Message[], tools: Offered[], tell: Tell, o: { signal: AbortSignal; brief?: boolean; most?: number }): Promise<Reply> {
    const names = new Map(messages.flatMap(m => (m.calls ?? []).map(c => [c.id, c.name] as const)));
    const body = { model: s.ollamaModel || Ai.pick(await this.models()), stream: true, ...(o.brief && { think: false }), options: { num_ctx: s.context, num_predict: o.most ?? 4096, temperature: s.temperature },
      messages: messages.map(m => (m.role === 'tool' ? { role: 'tool', tool_name: names.get(m.id!) ?? '', content: m.text } : { role: m.role, content: m.text, ...(m.calls?.length && { tool_calls: m.calls.map(c => ({ function: { name: c.name, arguments: object(c.args) } })) }) })),
      ...(tools.length && { tools: tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } })) }) };
    const thoughts = new Thoughts(tell), calls: Call[] = []; let cut = false, ended = false;
    for await (const l of lines(s.ollamaUrl, '/api/chat', { body, signal: o.signal })) {
      let p: any; try { p = JSON.parse(l); } catch { continue; }
      if (p.error) throw new ModelError(String(p.error).slice(0, 400));
      if (p.message?.thinking) tell('thinking', p.message.thinking);
      if (p.message?.content) thoughts.add(p.message.content);
      for (const c of p.message?.tool_calls ?? []) calls.push({ id: callId(), name: c.function?.name ?? '', args: JSON.stringify(c.function?.arguments ?? {}) });
      if (p.done) { ended = true; cut = p.done_reason === 'length'; }
    }
    if (!ended && !o.signal.aborted) throw new ModelError('The answer broke off: the server closed the connection');
    thoughts.add('', true);
    return { text: thoughts.text.trim(), calls, cut };
  }
  private async claude(s: Held, messages: Message[], tools: Offered[], tell: Tell, signal: AbortSignal): Promise<Reply> {
    // Loaded on first use: it is large, and most starts of InkMap never need it.
    const { default: Claude } = await import('@anthropic-ai/sdk');
    const out: Anthropic.Beta.BetaMessageParam[] = [];
    for (const m of messages) {
      if (m.role === 'system') continue;
      if (m.role === 'tool') {
        const block: Anthropic.Beta.BetaToolResultBlockParam = { type: 'tool_result', tool_use_id: m.id!, content: m.text, ...(m.failed && { is_error: true }) }, last = out.at(-1);
        // The results of one answer go back together.
        if (last?.role === 'user' && Array.isArray(last.content)) last.content.push(block); else out.push({ role: 'user', content: [block] });
      } else if (m.role === 'assistant') out.push({ role: 'assistant', content: m.raw ?? [...(m.text ? [{ type: 'text' as const, text: m.text }] : []), ...(m.calls ?? []).map(c => ({ type: 'tool_use' as const, id: c.id, name: c.name, input: object(c.args) }))] });
      else out.push({ role: 'user', content: m.text });
    }
    try {
      // Without a saved key the SDK looks for ANTHROPIC_API_KEY or a sign-in made with `ant auth login`.
      const client = new Claude(s.claudeKey ? { apiKey: s.claudeKey, authToken: null } : {}), fallback = s.claudeModel !== 'claude-haiku-5-5';
      const stream = client.beta.messages.stream({
        model: s.claudeModel, max_tokens: 32000, system: messages.find(m => m.role === 'system')?.text, messages: out, cache_control: { type: 'ephemeral' },
        thinking: { type: 'adaptive', display: 'summarized' }, output_config: { effort: 'medium' },
        ...(tools.length && { tools: tools.map(t => ({ name: t.name, description: t.description, input_schema: t.schema as unknown as Anthropic.Beta.BetaTool.InputSchema })) }),
        // If a safety check stops the model by mistake, another one answers instead.
        ...(fallback && { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
      }, { signal });
      stream.on('text', t => tell('text', t)); stream.on('thinking', t => tell('thinking', t));
      const r = await stream.finalMessage();
      if (r.stop_reason === 'refusal') throw new ModelError('Claude declined to answer this');
      // The SDK adds a field of its own to text, which the API would refuse.
      let blocks = r.content.map((b): Anthropic.Beta.BetaContentBlock => { if (b.type !== 'text') return b; const { parsed_output, ...rest } = b as typeof b & { parsed_output?: unknown }; return rest as Anthropic.Beta.BetaTextBlock; });
      const turn = blocks.findLastIndex(b => b.type === 'fallback');
      if (turn >= 0) blocks = blocks.filter((b, i) => i >= turn || b.type === 'text' || b.type === 'fallback');
      const text = blocks.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('').trim();
      if (r.stop_reason === 'max_tokens') return { text, calls: [], cut: true };
      const calls = r.stop_reason === 'tool_use' ? blocks.flatMap(b => (b.type === 'tool_use' ? [{ id: b.id, name: b.name, args: JSON.stringify(b.input ?? {}) }] : [])) : [];
      return { text, calls, cut: false, raw: blocks as Anthropic.Beta.BetaContentBlockParam[] };
    } catch (e) {
      if (signal.aborted || e instanceof Claude.APIUserAbortError) return { text: '', calls: [], cut: false };
      if (e instanceof ModelError) throw e;
      if (e instanceof Claude.AuthenticationError) throw new ModelError('Claude did not accept the key or sign-in');
      if (e instanceof Claude.RateLimitError) throw new ModelError('Claude is at your account’s limit. Wait a little and ask again');
      if (e instanceof Claude.APIConnectionError) throw new ModelError('Claude cannot be reached. Is this computer online?');
      if (e instanceof Claude.APIError) throw new ModelError(`Claude: ${e.message}`.slice(0, 400));
      if (e instanceof Claude.AnthropicError) throw new ModelError('Claude needs a sign-in (`ant auth login`) or an API key. Settings › Assistant');
      throw e;
    }
  }
  /** Ask the model to use a tool, since that is what the assistant needs. */
  async test(signal = AbortSignal.timeout(300_000)): Promise<{ seconds: number; note: string }> {
    const at = Date.now(), tool: Offered = { name: 'add', description: 'Add two numbers.', schema: { type: 'object', properties: { a: { type: 'integer' }, b: { type: 'integer' } }, required: ['a', 'b'] } };
    try {
      await this.room();
      const r = await this.chat([{ role: 'system', text: 'Use the tool for every calculation.' }, { role: 'user', text: 'What is 17 + 25? Use the tool add.' }], [tool], { signal, most: 2048 });
      if (signal.aborted) throw new ModelError('The model did not answer within five minutes');
      return { seconds: Math.round((Date.now() - at) / 100) / 10, note: r.calls.some(c => c.name === 'add') ? '' : 'It answered but did not use the tool it was given. The assistant needs a model that can call tools.' };
    } catch (e) { if (e instanceof ModelError) throw new VaultError(502, e.message); throw e; }
  }
}
