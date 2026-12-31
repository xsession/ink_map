/** People in notes: who is named with an @, who watches a note, and what waits for one person. */
import type { NoteInfo } from './types.ts';

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Words of tasks that begin with @ and name no one. */
const NOT = new Set(['every', 'today', 'tomorrow']);
/**
 * The names written after an @ in a text, folded to plain small letters. `@Anna` names by one word, and
 * `@Anna.Kovacs` or `@Anna_Kovacs` by more. Dates and the words of repeating tasks are no names, nor are addresses.
 */
export function mentionsIn(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(?<![\p{L}\p{N}@.])@(\p{L}[\p{L}\p{N}]*(?:[._-]\p{L}[\p{L}\p{N}]*)*)/gu)) { const w = fold(m[1]); if (!NOT.has(w)) out.add(w); }
  return [...out];
}
/** Whether a name written after an @ means this person: their whole name, or the first word of it. */
export function means(mention: string, person: string): boolean {
  const words = fold(person).split(/\s+/).filter(Boolean), m = fold(mention);
  return words.length > 0 && (m === words[0] || m === words.join('.') || m === words.join('_') || m === words.join('-') || m === words.join(''));
}
/** The notes that name a person, the latest change first. */
export const mentioning = (notes: Iterable<NoteInfo>, me: string) => [...notes].filter(n => n.mentions?.some(m => means(m, me))).sort((a, b) => b.mtime - a.mtime);
/** The notes a person watches that changed after they last looked; `seen` holds when each was last opened here. */
export function changedFor(notes: Iterable<NoteInfo>, me: string, seen: Record<string, number>): NoteInfo[] {
  const who = fold(me);
  return [...notes].filter(n => n.watchers?.some(w => fold(w) === who) && n.mtime > (seen[n.path] ?? 0) + 2000).sort((a, b) => b.mtime - a.mtime);
}
