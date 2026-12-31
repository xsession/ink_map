/** Chat: the channels at the left, the messages of one of them, and a field to write in. */
import { ask, h, icon, toast } from './dom.ts';
import { cleanChannels, cleanMessages, GENERAL, parts, shownName, unread, visibleTo, type Channel, type Message } from './chat.ts';
import { means } from './people.ts';

export interface ChatHooks {
  me(): string; setMe(name: string): void; people(): string[];
  /** Open what a message names: a note, or an issue by its key. */
  open(target: string): void;
  /** How many messages wait to be read, for the mark at the sidebar. */
  waiting(n: number): void;
  /** Whether the chat is what the window shows now. */
  shown(): boolean; show(): void; fail(e: unknown): void;
}
const HEAD = { 'x-inkmap': '1', 'content-type': 'application/json' };
async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method, headers: HEAD, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `InkMap answered ${r.status}`);
  return r.json();
}
const day = (ms: number) => new Date(ms).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export class ChatView {
  el = h('section', { cls: 'chat', 'aria-label': 'Chat' });
  private k: ChatHooks;
  private channels: Channel[] = [GENERAL]; private at = localStorage.getItem('inkmap.chat.at') ?? 'general';
  private messages = new Map<string, Message[]>();
  private read: Record<string, number> = (() => { try { return JSON.parse(localStorage.getItem('inkmap.chat.read') ?? '{}') ?? {}; } catch { return {}; } })();
  private loaded = false; private list = h('div', { cls: 'chat-list', role: 'log', 'aria-live': 'polite' }); private draft = '';
  constructor(k: ChatHooks) { this.k = k; }
  private get mine() { return visibleTo(this.channels, this.k.me()); }
  private get channel() { return this.mine.find(c => c.id === this.at) ?? this.mine[0]; }
  private count(c: Channel) { return unread(this.messages.get(c.id) ?? [], this.read[c.id] ?? 0, this.k.me()); }
  private tell() { this.k.waiting(this.mine.reduce((s, c) => s + this.count(c), 0)); }
  private seen(id: string) { const last = this.messages.get(id)?.at(-1)?.at ?? 0; if (last > (this.read[id] ?? 0)) { this.read[id] = last; try { localStorage.setItem('inkmap.chat.read', JSON.stringify(this.read)); } catch { /* storage is full */ } } this.tell(); }

  /** Fetch the channels and their last messages; called at the start and whenever the line to InkMap opens again. */
  async load() {
    try {
      this.channels = cleanChannels((await call<{ channels: Channel[] }>('GET', '/api/chat')).channels);
      await Promise.all(this.mine.slice(0, 40).map(async c => { this.messages.set(c.id, cleanMessages((await call<{ messages: Message[] }>('GET', `/api/chat/messages?channel=${encodeURIComponent(c.id)}`)).messages)); }));
      this.loaded = true;
    } catch (e) { if (this.k.shown()) this.el.replaceChildren(h('div', { cls: 'blog-empty' }, h('h1', {}, 'Chat'), h('p', {}, (e as Error).message))); return; }
    this.tell(); if (this.k.shown()) this.draw();
  }
  show() { if (!this.loaded) void this.load(); else this.draw(); }
  /** News from InkMap. */
  on(e: { t: string; [k: string]: unknown }) {
    if (e.t === 'hello' || e.t === 'channels') { void this.load(); return; }
    if (e.t === 'chat-gone') { const l = this.messages.get(String(e.channel)); if (l) { this.messages.set(String(e.channel), l.filter(m => m.id !== e.id)); this.tell(); if (this.k.shown()) this.draw(); } return; }
    if (e.t !== 'chat') return;
    const id = String(e.channel), m = cleanMessages([e.message])[0], c = this.channels.find(x => x.id === id);
    if (!m) return;
    // The first message of a conversation that was just begun may come before its channel is known here: it is fetched, and the message looked at again.
    if (!c) { if (!e.again) void this.load().then(() => this.on({ ...e, again: true })); return; }
    if (!this.mine.includes(c)) return;
    const l = this.messages.get(id) ?? [], known = l.some(x => x.id === m.id);
    if (known && !e.again) return;
    if (!known) this.messages.set(id, [...l, m].slice(-3000));
    const me = this.k.me(), own = !!me && m.who.toLowerCase() === me.toLowerCase(), here = this.k.shown() && this.channel?.id === id && !document.hidden;
    if (here) { this.seen(id); this.draw(); return; }
    this.tell(); if (this.k.shown()) this.draw();
    // A message to this person alone, or one that names them, is said at once wherever they are.
    if (!own && (c.members || parts(m.text).some(p => p.t === 'mention' && means(p.v, me)))) toast(`${m.who}: ${m.text.slice(0, 120)}`, { label: 'Open the chat', run: () => { this.at = id; this.k.show(); } });
  }
  private async name(): Promise<string> {
    let me = this.k.me();
    if (!me) { me = (await ask({ title: 'Your name, to sign what you write', placeholder: 'Name', ok: 'Use this name' }))?.trim().slice(0, 60) ?? ''; if (me) { this.k.setMe(me); void this.load(); } }
    return me;
  }
  private async send(text: string) {
    const c = this.channel, who = await this.name(); if (!c || !who || !text.trim()) return false;
    try { await call('POST', '/api/chat/send', { channel: c.id, who, text }); return true; } catch (e) { this.k.fail(e); return false; }
  }
  private async add(direct: boolean) {
    const me = await this.name(); if (!me) return;
    try {
      if (direct) {
        const others = this.k.people().filter(p => p.toLowerCase() !== me.toLowerCase());
        const who = (await ask({ title: 'A conversation with whom?', placeholder: 'A name; several with commas between', ok: 'Begin', choices: q => [...others.filter(p => p.toLowerCase().includes(q.toLowerCase())).slice(0, 10).map(p => ({ label: p, value: p })), ...(q && !others.some(p => p.toLowerCase() === q.toLowerCase()) ? [{ label: `With ${q}`, value: q }] : [])] }))?.split(',').map(x => x.trim()).filter(Boolean);
        if (!who?.length) return;
        this.at = (await call<Channel>('POST', '/api/chat/channel', { members: [me, ...who] })).id;
      } else {
        const name = (await ask({ title: 'New channel', placeholder: 'For example: Website, Release 2', ok: 'Create' }))?.trim(); if (!name) return;
        this.at = (await call<Channel>('POST', '/api/chat/channel', { name })).id;
      }
      localStorage.setItem('inkmap.chat.at', this.at); await this.load();
    } catch (e) { this.k.fail(e); }
  }
  private body(m: Message, me: string): HTMLElement {
    return h('p', {}, ...parts(m.text).map(p => p.t === 'text' ? p.v
      : p.t === 'mention' ? h('span', { cls: `mention${means(p.v, me) ? ' me' : ''}` }, `@${p.v}`)
      : p.t === 'url' ? h('a', { href: p.v, target: '_blank', rel: 'noopener noreferrer' }, p.v)
      : h('button', { type: 'button', cls: 'ref', title: p.t === 'note' ? 'Open this note' : 'Open this issue', onclick: () => this.k.open(p.v) }, p.t === 'note' ? p.v : p.v)));
  }
  private draw() {
    const me = this.k.me(), c = this.channel, list = this.messages.get(c?.id ?? '') ?? [];
    const side = h('nav', { cls: 'chat-side', 'aria-label': 'Channels' }, h('h2', {}, 'Channels'),
      ...this.mine.filter(x => !x.members).map(x => this.row(x, me)), h('button', { type: 'button', cls: 'add', onclick: () => void this.add(false) }, icon('plus'), 'New channel…'),
      h('h2', {}, 'Conversations'), ...this.mine.filter(x => x.members).map(x => this.row(x, me)), h('button', { type: 'button', cls: 'add', onclick: () => void this.add(true) }, icon('plus'), 'New conversation…'),
      h('p', { cls: 'muted' }, me ? `You write as ${me}.` : 'Your name is asked for with the first message.'));
    const rows: HTMLElement[] = []; let last = '', by = '', at = 0;
    for (const m of list) {
      const d = day(m.at); if (d !== last) { rows.push(h('div', { cls: 'chat-day' }, d)); last = d; by = ''; }
      const again = by === m.who && m.at - at < 5 * 60_000; by = m.who; at = m.at;
      rows.push(h('div', { cls: `chat-msg${again ? ' again' : ''}` }, again ? null : h('div', { cls: 'chat-who' }, h('b', {}, m.who), h('small', {}, time(m.at))), this.body(m, me),
        h('button', { type: 'button', cls: 'chat-drop', title: 'Remove this message for everybody', 'aria-label': 'Remove this message', onclick: () => void call('POST', '/api/chat/remove', { channel: c!.id, id: m.id }).catch(e => this.k.fail(e)) }, '×')));
    }
    this.list = h('div', { cls: 'chat-list', role: 'log', 'aria-live': 'polite' }, ...(rows.length ? rows : [h('p', { cls: 'muted chat-none' }, c?.members ? 'Nothing was said here yet.' : 'Nothing was said here yet. Messages reach everyone who has InkMap open on this notes folder; [[a note]], the key of an issue such as INK-12, and @a name become links.')]));
    const field = h('textarea', { rows: 2, placeholder: c ? `Write to ${c.members ? shownName(c, me) : c.name}. Enter sends, Shift+Enter begins a new line` : '', 'aria-label': 'Message', value: this.draft, oninput: () => { this.draft = field.value; } });
    const go = async () => { const t = field.value; if (!t.trim()) return; field.value = this.draft = ''; if (!(await this.send(t))) { field.value = this.draft = t; } };
    field.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void go(); } };
    this.el.replaceChildren(side, h('div', { cls: 'chat-main' }, h('header', { cls: 'blog-bar' }, h('h1', {}, c ? (c.members ? shownName(c, me) : c.name) : 'Chat'), c?.members ? h('span', { cls: 'muted' }, `Between ${c.members.join(', ')}. Whoever opens the notes folder itself can read it.`) : null),
      this.list, h('div', { cls: 'chat-new' }, field, h('button', { type: 'button', cls: 'primary', onclick: () => void go() }, 'Send'))));
    this.list.scrollTop = this.list.scrollHeight; if (c) this.seen(c.id);
    if (document.activeElement === document.body) field.focus();
  }
  private row(c: Channel, me: string) {
    const n = c.id === this.channel?.id ? 0 : this.count(c);
    return h('button', { type: 'button', 'aria-current': c.id === this.channel?.id ? 'true' : undefined, onclick: () => { this.at = c.id; localStorage.setItem('inkmap.chat.at', c.id); this.draft = ''; this.draw(); } }, h('span', {}, c.members ? shownName(c, me) : `# ${c.name}`), n ? h('b', { cls: 'chat-count' }, String(n)) : null);
  }
}
