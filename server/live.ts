/**
 * Notes that are written by several windows at once. Every window says which note it has open. As soon as two have the
 * same one, its text is held here (src/livetext.ts), changes come in one by one and go out to the others, and the
 * file is written a moment after the last change. A note only one window has open is saved as it always was.
 */
import { Shared } from '../src/livetext.ts';
import type { Push } from './push.ts';
import { VaultError, type Vault } from './vault.ts';

interface Session { shared: Shared; saved: string; members: Set<string>; timer: NodeJS.Timeout | null; writing: Promise<void> }
export class Live {
  private push: Push; private vault: () => Vault;
  /** Which note each window has open, and under which name. */
  private at = new Map<string, { path: string; name: string }>();
  private sessions = new Map<string, Session>();
  constructor(push: Push, vault: () => Vault) { this.push = push; this.vault = vault; push.onGone(id => void this.open(id, '', '').catch(() => {})); }
  private here(path: string) { return [...this.at].filter(([, v]) => v.path === path).map(([id, v]) => ({ id, name: v.name })); }
  private tell(path: string) { const peers = this.here(path); for (const p of peers) this.push.send(p.id, { t: 'together', path, peers: peers.map(x => ({ id: x.id, name: x.name })), live: peers.length > 1 || this.sessions.has(path) }); }
  /** A window says which note it has open now; '' for none. Those who share a note are told of each other. */
  async open(client: string, path: string, name: string) {
    const was = this.at.get(client)?.path ?? '';
    // Only a window whose line is open counts: a word from one that has closed meanwhile would leave it listed for ever.
    if (path && this.push.has(client)) this.at.set(client, { path, name: name.slice(0, 60) }); else { this.at.delete(client); path = ''; }
    if (was && was !== path) { await this.leave(client, was); this.tell(was); }
    if (path) this.tell(path);
    return { peers: path ? this.here(path).map(x => ({ id: x.id, name: x.name })) : [] };
  }
  /** Take part in writing a note together: the text as it stands and its number. */
  async join(client: string, path: string) {
    if (!this.push.has(client)) throw new VaultError(409, 'This window has no open line to InkMap');
    let s = this.sessions.get(path);
    if (!s) {
      const n = await this.vault().read(path);
      if (n.locked) throw new VaultError(403, 'A note with its own password is not written together');
      // Someone else may have begun the same session while the note was read.
      s = this.sessions.get(path) ?? { shared: new Shared(n.md), saved: n.md, members: new Set(), timer: null, writing: Promise.resolve() };
      this.sessions.set(path, s);
    }
    s.members.add(client);
    return { text: s.shared.text, version: s.shared.version };
  }
  private async leave(client: string, path: string) {
    const s = this.sessions.get(path); if (!s) return;
    s.members.delete(client);
    if (!s.members.size) { await this.save(path); if (!s.members.size) this.sessions.delete(path); }
  }
  /** A change from a window. `ok` is false if others came first: it will hear of theirs and send again. `gone` if the session is over. */
  change(client: string, path: string, version: number, changes: unknown) {
    const s = this.sessions.get(path);
    if (!s || !s.members.has(client)) return { gone: true };
    const u = s.shared.push(version, client, changes);
    if (!u) return { ok: false, version: s.shared.version };
    for (const m of s.members) this.push.send(m, { t: 'live', path, ...u });
    if (s.timer) clearTimeout(s.timer);
    s.timer = setTimeout(() => void this.save(path).catch(e => console.error(e)), 700);
    return { ok: true, version: u.version };
  }
  /** What a window missed, or `gone` if that cannot be told any more. */
  since(client: string, path: string, version: number) {
    const s = this.sessions.get(path), u = s?.members.has(client) ? s.shared.after(version) : null;
    return u ? { updates: u } : { gone: true };
  }
  /** Write the text of a session into its file now. If the file was changed by something else meanwhile, that is taken into the session. */
  save(path: string): Promise<void> {
    const s = this.sessions.get(path); if (!s) return Promise.resolve();
    if (s.timer) { clearTimeout(s.timer); s.timer = null; }
    return s.writing = s.writing.then(async () => {
      const n = await this.vault().read(path).catch(() => null);
      if (!n) { for (const m of s.members) this.push.send(m, { t: 'live-over', path }); this.sessions.delete(path); return; }
      if (n.md !== s.saved) { this.adopt(path, s, n.md); return; }
      const text = s.shared.text; if (text === s.saved) return;
      const r = await this.vault().save(path, n.rev, text);
      if (!r.conflict) s.saved = text;
    }).catch(e => console.error(e));
  }
  private adopt(path: string, s: Session, text: string) {
    s.saved = text;
    const u = s.shared.replace(text);
    if (u) for (const m of s.members) this.push.send(m, { t: 'live', path, ...u });
  }
  /** A note was saved in the usual way, or renamed, or put away: sessions follow. */
  async changed(path: string) { const s = this.sessions.get(path); if (s) await this.save(path); }
  async moved(from: string, to: string) {
    for (const [p, s] of [...this.sessions]) if (p === from || p.startsWith(from + '/')) { await this.save(p).catch(() => {}); for (const m of s.members) this.push.send(m, { t: 'live-over', path: p }); this.sessions.delete(p); }
    void to;
  }
  async close() { for (const p of [...this.sessions.keys()]) await this.save(p); }
}
