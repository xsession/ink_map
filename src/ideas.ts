/**
 * Quick ideas: a short list in the right sidebar for what comes to mind while working on something else. The list is
 * the task lines of one note, `Ideas`, so it is a file like everything else: it is searched, synced and shows among
 * the tasks. An idea can be made an issue on the board of a project.
 */
export const IDEAS = 'Ideas';
export interface Idea { line: number; text: string; done: boolean }
const LINE = /^\s{0,3}[-*+] \[([ xX])\] (.*\S)\s*$/;

/** The ideas of the note, in the order they stand in it. */
export function ideasOf(md: string): Idea[] {
  const out: Idea[] = []; let fence = false;
  md.split('\n').forEach((l, line) => {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; }
    const m = fence ? null : LINE.exec(l);
    if (m) out.push({ line, text: m[2], done: m[1] !== ' ' });
  });
  return out;
}
/** What was typed as one line of an idea, or '' if nothing is left of it. */
export const ideaText = (typed: string) => typed.replace(/\s+/g, ' ').trim().slice(0, 300);
/** The note with one more idea at its end; a note that is not there yet gets its heading. */
export function addIdea(md: string, typed: string): string {
  const text = ideaText(typed); if (!text) return md;
  const base = md.trim() ? md.replace(/\s*$/, '\n') : `# ${IDEAS}\n\n`;
  return `${base}- [ ] ${text}\n`;
}
const at = (md: string, line: number, text: string, f: (l: string) => string | null): string => {
  const lines = md.split('\n'), m = LINE.exec(lines[line] ?? '');
  // The line is only touched while it still says what was shown: the note may have been changed elsewhere meanwhile.
  if (!m || m[2] !== text) return md;
  const next = f(lines[line]); if (next === null) lines.splice(line, 1); else lines[line] = next;
  return lines.join('\n');
};
/** Tick an idea off, or back on. */
export const tickIdea = (md: string, i: Idea, done: boolean) => at(md, i.line, i.text, l => l.replace(/\[[ xX]\]/, done ? '[x]' : '[ ]'));
/** Take an idea out of the note. */
export const dropIdea = (md: string, i: Idea) => at(md, i.line, i.text, () => null);
