/** What the book view knows about Typst and about the files of a book, kept apart from the window so that it can be tested alone. */
import type { BookState } from './types.ts';

const WORDS = new Set(['let', 'set', 'show', 'import', 'include', 'if', 'else', 'for', 'while', 'in', 'return', 'break', 'continue', 'context', 'as', 'and', 'or', 'not', 'none', 'auto', 'true', 'false']);
interface Mode { comment: number; raw: number; math: boolean }
/** Enough of Typst to tell headings, code, strings, comments and formulas apart while writing. */
export const typstMode = {
  name: 'typst',
  startState: (): Mode => ({ comment: 0, raw: 0, math: false }),
  token(s: { sol(): boolean; eol(): boolean; match(p: RegExp | string): RegExpMatchArray | boolean | null; next(): string | void; skipToEnd(): void; peek(): string | undefined; current(): string }, st: Mode): string | null {
    if (st.comment) { while (!s.eol()) { if (s.match('*/')) { st.comment--; if (!st.comment) break; } else if (s.match('/*')) st.comment++; else s.next(); } return 'comment'; }
    if (st.raw) { while (!s.eol()) { const m = s.match(/^`+/) as RegExpMatchArray | null; if (m) { if (m[0].length >= st.raw) { st.raw = 0; break; } } else s.next(); } return 'monospace'; }
    if (st.math) { while (!s.eol()) { const c = s.next(); if (c === '\\') s.next(); else if (c === '$') { st.math = false; break; } } return 'atom'; }
    if (s.sol() && s.match(/^\s*=+\s/)) { s.skipToEnd(); return 'heading'; }
    if (s.match('//')) { s.skipToEnd(); return 'comment'; }
    if (s.match('/*')) { st.comment = 1; return 'comment'; }
    const ticks = s.match(/^`+/) as RegExpMatchArray | null;
    if (ticks) { if (ticks[0].length !== 2) st.raw = ticks[0].length; return 'monospace'; }
    if (s.match('"')) { while (!s.eol()) { const c = s.next(); if (c === '\\') s.next(); else if (c === '"') break; } return 'string'; }
    if (s.match('$')) { st.math = true; return 'atom'; }
    const word = s.match(/^#[\p{L}_][\p{L}\p{N}_-]*/u) as RegExpMatchArray | null;
    if (word) return WORDS.has(word[0].slice(1)) ? 'keyword' : 'variableName';
    if (s.match(/^<[\p{L}\p{N}_:.-]+>/u)) return 'labelName';
    if (s.match(/^@[\p{L}\p{N}_:.-]+/u)) return 'link';
    if (s.match(/^\*[^*\n]+\*/)) return 'strong';
    if (s.match(/^_[^_\s][^_\n]*_/)) return 'emphasis';
    if (s.match(/^\\./)) return 'escape';
    s.next(); s.match(/^[^/`"$#<@*_\\]+/);
    return null;
  },
};
/** The files as folders inside folders. */
export interface Branch { name: string; path: string; text: boolean; kids?: Branch[] }
export function tree(files: BookState['files']): Branch[] {
  const root: Branch = { name: '', path: '', text: false, kids: [] };
  for (const f of files) {
    let at = root; const parts = f.path.split('/');
    parts.forEach((name, n) => {
      const path = parts.slice(0, n + 1).join('/');
      if (n === parts.length - 1) { at.kids!.push({ name, path, text: f.text }); return; }
      let next = at.kids!.find(k => k.kids && k.name === name);
      if (!next) at.kids!.push((next = { name, path, text: false, kids: [] }));
      at = next;
    });
  }
  return root.kids!;
}
