import { api, ApiError } from './api.ts';
import { h, icon, iconBtn, menu } from './dom.ts';
import type { Entry, Talk } from './types.ts';

interface Opts {
  /** The open note, or an empty text. */
  note(): string;
  before(): Promise<void>;
  /** Notes were changed. */
  after(): Promise<void>;
  render(md: string): HTMLElement;
  settings(): void;
  toggled(on: boolean): void;
  fail(e: unknown): void;
}
const DOES: Record<string, string> = {
  skill: 'Reads the skill', vault_info: 'Looks at the vault', notes_list: 'Lists notes', notes_search: 'Searches for', note_read: 'Reads', note_create: 'Creates', note_append: 'Adds to', note_edit: 'Edits', note_rewrite: 'Rewrites', note_tags: 'Tags', note_move: 'Moves', tasks_list: 'Looks at the tasks', task_set: 'Sets a task in', canvas_map: 'Draws on', card_edit: 'Edits a card in',
};
export function describe(e: Pick<Entry, 'name' | 'args'>): string {
  let a: Record<string, unknown> = {}; try { a = JSON.parse(e.args || '{}') ?? {}; } catch { /* shown as it came */ }
  const what = [a.path ?? a.query ?? a.name ?? a.folder ?? a.tag, a.to && `to ${a.to}`].filter(x => typeof x === 'string' && x).join(' ');
  return `${DOES[e.name ?? ''] ?? e.name}${what ? ' ' + what : ''}`;
}
const IDEAS: [label: string, text: string, note: boolean][] = [
  ['Summarise this note and find its tasks', '/summarise-and-tasks Summarise the open note and list its tasks.', true], ['Draw this note as a map', '/draw-a-map Draw the open note as a map on its canvas.', true],
  ['Make study cards from this note', '/study-cards Make study cards from the open note and add them to it.', true], ['Review my week', '/review-the-week Review my week.', false], ['Suggest an order for my notes', '/organise-notes Look at my notes and suggest a better order. Do not change anything yet.', false],
];

/** The conversation beside the note. The server does the work; this shows it. */
export class AssistantPanel {
  el = h('aside', { cls: 'talk', 'aria-label': 'Assistant', hidden: true });
  private log = h('div', { cls: 'log' });
  private input = h('textarea', { placeholder: 'Ask about your notes', 'aria-label': 'Message', maxlength: '20000', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); void this.send(); } } });
  private go = h('button', { cls: 'primary', title: 'Send', 'aria-label': 'Send' }, icon('send'));
  private undo = h('button', { type: 'button', cls: 'txt', hidden: true, onclick: () => void this.act(async () => { await api.undoAssistant(); await this.poll(); }) }, 'Undo its changes');
  private shown = new Map<number, HTMLElement>();
  private talk: Talk | null = null;
  private timer = 0;
  private busy: Promise<void> | null = null;
  private o: Opts;
  constructor(o: Opts) {
    this.o = o;
    this.el.append(h('header', {}, h('b', {}, 'Assistant'), h('button', { type: 'button', cls: 'txt', onclick: () => void this.act(async () => { await api.assistant('clear'); await this.poll(); this.input.focus(); }) }, 'New'), iconBtn('gear', 'Assistant settings', () => o.settings()), iconBtn('close', 'Close', () => this.toggle(false))),
      this.log, h('form', { onsubmit: (e: Event) => { e.preventDefault(); void (this.talk?.working ? this.act(() => api.assistant('stop').then(() => {})) : this.send()); } }, this.input,
        h('div', { cls: 'row' }, h('span', {}, h('button', { type: 'button', cls: 'txt', onclick: (e: Event) => void this.act(() => this.pickSkill(e.currentTarget as HTMLElement)) }, 'Skills'), this.undo), this.go)));
  }
  private async act(f: () => Promise<void>) { try { await f(); } catch (e) { if (!(e instanceof ApiError)) console.error(e); this.o.fail(e); } }
  toggle(on = !!this.el.hidden) {
    this.el.hidden = !on; localStorage.setItem('inkmap.talk', on ? '1' : '0'); this.o.toggled(on); clearTimeout(this.timer);
    if (on) { void this.act(() => this.poll()); this.input.focus(); }
  }
  start() { if (localStorage.getItem('inkmap.talk') === '1' && innerWidth >= 800 && this.el.hidden) { this.el.hidden = false; this.o.toggled(true); } if (!this.el.hidden) void this.act(() => this.poll()); }
  restart() { if (!this.el.hidden) void this.act(() => this.poll()); }
  /** Nothing said may stay on screen behind the lock. */
  forget() { clearTimeout(this.timer); this.talk = null; this.shown.clear(); this.log.replaceChildren(); this.input.value = ''; this.undo.hidden = true; }

  private async send() {
    const text = this.input.value.trim();
    if (!text || this.talk?.working) return;
    await this.act(async () => { await this.o.before(); await api.askAssistant(text, this.o.note()); this.input.value = ''; await this.poll(); this.log.scrollTop = this.log.scrollHeight; });
  }
  private async pickSkill(at: HTMLElement) {
    const all = await api.skills();
    menu(at, all.map(k => ({ label: k.name.replaceAll('-', ' ') + (k.own ? ' (yours)' : ''), run: () => { this.input.value = `/${k.name} ${this.input.value.replace(/^\/\S+\s*/, '')}`; this.input.focus(); } })));
  }
  private poll(): Promise<void> { return (this.busy ??= this.update().finally(() => { this.busy = null; })); }
  private async update() {
    clearTimeout(this.timer);
    const was = this.talk, t = await api.talk(was?.version ?? 0);
    if (this.el.hidden && !t.working) { this.talk = null; this.shown.clear(); this.log.replaceChildren(); return; }
    const low = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 60;
    if (t.fresh) { this.shown.clear(); this.log.replaceChildren(); }
    this.talk = t;
    for (const e of t.entries) { const el = this.draw(e), old = this.shown.get(e.id); if (old) { if (old.querySelector('details')?.open) el.querySelector('details')?.setAttribute('open', ''); old.replaceWith(el); } else { this.log.querySelector('.ideas')?.remove(); this.log.append(el); } this.shown.set(e.id, el); }
    if (!this.shown.size) this.log.replaceChildren(this.empty(t.on));
    if (low) this.log.scrollTop = this.log.scrollHeight;
    this.undo.hidden = !t.undo; this.input.disabled = !t.on;
    if (this.go.title !== (t.working ? 'Stop' : 'Send')) { this.go.title = t.working ? 'Stop' : 'Send'; this.go.setAttribute('aria-label', this.go.title); this.go.replaceChildren(icon(t.working ? 'stop' : 'send')); }
    if (was && t.changes !== was.changes) await this.o.after();
    if (t.working) this.timer = window.setTimeout(() => void this.act(() => this.poll()), 300);
  }
  private empty(on: boolean) {
    if (!on) return h('div', { cls: 'ideas' }, h('p', {}, 'Ask about your notes, or let a language model sort, summarise and draw. Choose first where the model runs. It can be this computer.'), h('button', { type: 'button', cls: 'primary', onclick: () => this.o.settings() }, 'Choose a model'));
    return h('div', { cls: 'ideas' }, ...IDEAS.filter(i => !i[2] || this.o.note()).map(([label, text]) => h('button', { type: 'button', onclick: () => { this.input.value = text; void this.send(); } }, label)));
  }
  private draw(e: Entry): HTMLElement {
    if (e.kind === 'user') return h('div', { cls: 'me' }, e.text);
    if (e.kind === 'problem') return h('p', { cls: 'error', role: 'alert' }, e.text);
    if (e.kind === 'note') return h('p', { cls: 'aside' }, e.text);
    if (e.kind === 'tool') { const ok = e.state === 'done' ? '✓ ' : e.state === 'failed' ? '✗ ' : '… '; return h('div', {}, h('details', { cls: e.state === 'failed' ? 'failed' : '' }, h('summary', {}, ok + describe(e)), h('pre', {}, `${e.args || '{}'}\n\n${e.result ?? ''}`))); }
    return h('div', {}, !!e.thinking && h('details', {}, h('summary', {}, e.state === 'running' && !e.text ? 'Thinking…' : 'Thoughts'), h('pre', {}, e.thinking)), e.text ? this.o.render(e.text) : e.state === 'running' && !e.thinking && h('p', { cls: 'aside' }, 'Working…'));
  }
}
