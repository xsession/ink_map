/**
 * Writing one text together. The server holds the text and gives every change a number. A device sends its change
 * together with the number it has seen; if others came first, the server refuses it, the device takes theirs in,
 * moves its own change to where it now belongs, and sends it again. So all end up with the same text, and nobody's
 * typing is thrown away. Changes are those of CodeMirror, which knows how to move one change past another.
 */
import { ChangeSet, Text } from '@codemirror/state';

export const toText = (s: string) => Text.of(s.split('\n'));
export type Piece = { from: number; to: number; insert: string };
/** The one stretch in which two texts differ, or null if they are the same. Halves of a pair of surrogates stay together. */
export function diff(a: string, b: string): Piece | null {
  if (a === b) return null;
  let from = 0; const most = Math.min(a.length, b.length);
  while (from < most && a.charCodeAt(from) === b.charCodeAt(from)) from++;
  let end = 0; while (end < most - from && a.charCodeAt(a.length - 1 - end) === b.charCodeAt(b.length - 1 - end)) end++;
  const low = (c: number) => c >= 0xdc00 && c <= 0xdfff, high = (c: number) => c >= 0xd800 && c <= 0xdbff;
  if (from > 0 && high(a.charCodeAt(from - 1)) && (low(a.charCodeAt(from)) || low(b.charCodeAt(from)))) from--;
  if (end > 0 && low(a.charCodeAt(a.length - end)) && a.length - end - 1 >= from) end--;
  return { from, to: a.length - end, insert: b.slice(from, b.length - end) };
}
export type Update = { version: number; client: string; changes: unknown };

/** The text as the server holds it, with the changes that led to it. */
export class Shared {
  doc: Text; version = 0;
  /** The changes after version `since`, to catch up a device that missed some. */
  private log: Update[] = []; private since = 0;
  constructor(text: string) { this.doc = toText(text); }
  get text() { return this.doc.toString(); }
  /** Take a change made on the given version. It is refused, with null, if the text has moved on since or the change does not fit. */
  push(version: number, client: string, changes: unknown): Update | null {
    if (version !== this.version) return null;
    let set: ChangeSet;
    try { set = ChangeSet.fromJSON(changes); if (set.length !== this.doc.length) return null; this.doc = set.apply(this.doc); } catch { return null; }
    const u = { version: ++this.version, client, changes: set.toJSON() };
    this.log.push(u); if (this.log.length > 400) { this.log.splice(0, 200); this.since = this.log[0].version - 1; }
    return u;
  }
  /** Replace the whole text, as a change like any other: used when the file was changed by something else. */
  replace(text: string, client = 'server'): Update | null {
    const d = diff(this.text, text);
    return d ? this.push(this.version, client, ChangeSet.of(d, this.doc.length).toJSON()) : null;
  }
  /** The changes after a version, or null if that is too long ago to tell. */
  after(version: number): Update[] | null { return version < this.since || version > this.version ? null : this.log.filter(u => u.version > version); }
}

/**
 * The text as one device has it: what the server confirmed, a change that was sent and not yet answered, and what was
 * typed since.
 */
export class Mine {
  version: number; client: string;
  private base: Text; private sent: ChangeSet | null = null; private typed: ChangeSet | null = null;
  /** The sent change was refused or lost: it goes out again once this device has caught up. */
  private again = false;
  constructor(text: string, version: number, client: string) { this.base = toText(text); this.version = version; this.client = client; }
  /** The text as this device shows it. */
  get text() { let t = this.base; if (this.sent) t = this.sent.apply(t); if (this.typed) t = this.typed.apply(t); return t.toString(); }
  get busy() { return !!this.sent || !!this.typed; }
  /** The text here was changed to this. */
  local(text: string) {
    const now = this.text, d = diff(now, text); if (!d) return;
    const c = ChangeSet.of(d, now.length);
    this.typed = this.typed ? this.typed.compose(c) : c;
  }
  /** What is to be sent now, if anything: one change at a time is on its way. */
  toSend(): { version: number; changes: unknown } | null {
    if (this.sent) { if (!this.again) return null; this.again = false; return { version: this.version, changes: this.sent.toJSON() }; }
    if (!this.typed) return null;
    this.sent = this.typed; this.typed = null;
    return { version: this.version, changes: this.sent.toJSON() };
  }
  /** The server did not take what was sent: it is sent again when the changes of the others are in. */
  refused() { if (this.sent) this.again = true; }
  /**
   * A change the server numbered. Returns what it does to the text shown here, as a change to apply, or null if the
   * text here stays as it is (it was this device's own). Throws if a number was skipped.
   */
  receive(u: Update): ChangeSet | null {
    if (u.version <= this.version) return null;
    if (u.version !== this.version + 1) throw new Error('A change is missing');
    this.version = u.version;
    if (u.client === this.client && this.sent) { this.base = this.sent.apply(this.base); this.sent = null; this.again = false; return null; }
    let theirs = ChangeSet.fromJSON(u.changes);
    this.base = theirs.apply(this.base);
    // Theirs came first: what is on its way and what was typed move past it, and it moves past them to reach the text shown.
    if (this.sent) { const mine = this.sent.map(theirs, true); theirs = theirs.map(this.sent); this.sent = mine; this.again = true; }
    if (this.typed) { const mine = this.typed.map(theirs, true); theirs = theirs.map(this.typed); this.typed = mine; }
    return theirs;
  }
}
