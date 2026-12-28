import { diff3Merge } from 'node-diff3';
import type { Board, Item } from '../src/types.ts';

/** Combine two edits of one text. Null when both changed the same lines. */
export function mergeText(base: string, mine: string, theirs: string): string | null {
  const parts = diff3Merge(mine.split('\n'), base.split('\n'), theirs.split('\n'), { excludeFalseConflicts: true });
  const out: string[] = [];
  for (const p of parts) { if (!p.ok) return null; out.push(...p.ok); }
  return out.join('\n');
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Combine two edits of one canvas, item by item. An edit beats a deletion; if both changed one item, mine wins. */
export function mergeBoard(base: Board, mine: Board, theirs: Board): Board {
  const by = (b: Board) => new Map(b.items.map(i => [i.id, i])), B = by(base), M = by(mine), T = by(theirs);
  const pick = (id: string): Item | undefined => {
    const b = B.get(id), m = M.get(id), t = T.get(id);
    if (same(m, b)) return t;
    if (same(t, b)) return m;
    return m ?? t;
  };
  const ids = [...new Set([...theirs.items, ...mine.items].map(i => i.id))];
  const items = ids.map(pick).filter((i): i is Item => !!i), kept = new Set(items.map(i => i.id));
  const out: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)]) as Set<keyof Board>) out[k] = same(mine[k], base[k]) ? theirs[k] : mine[k];
  // Both sides may have recorded something; keep all of it, except what one side removed.
  const ab = new Set(base.audio?.map(r => r.id)), mr = mine.audio ?? [], tr = theirs.audio ?? [], has = (l: typeof mr, id: string) => l.some(r => r.id === id);
  const audio = [...mr.filter(r => has(tr, r.id) || !ab.has(r.id)), ...tr.filter(r => !has(mr, r.id) && !ab.has(r.id))];
  if (audio.length) out.audio = audio; else delete out.audio;
  return { ...out, items: items.filter(i => i.t !== 'edge' || (kept.has(i.from) && kept.has(i.to))) } as Board;
}
