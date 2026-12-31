/**
 * Laying a diagram out by itself as a flow: what an arrow leaves stands before what it reaches, in ranks, and within
 * a rank things stand where their neighbours are, so that arrows cross little.
 */
export interface Node { id: string; w: number; h: number }
/** Where each thing goes, by its upper left corner, for a flow that runs down or to the right. */
export function flow(nodes: Node[], edges: [from: string, to: string][], o: { across?: boolean; gap?: number; between?: number; x?: number; y?: number } = {}): Map<string, { x: number; y: number }> {
  const gap = o.gap ?? 70, between = o.between ?? 40, ids = new Set(nodes.map(n => n.id)), out = new Map<string, { x: number; y: number }>();
  if (!nodes.length) return out;
  const links = edges.filter(([a, b]) => a !== b && ids.has(a) && ids.has(b)), next = new Map<string, string[]>(nodes.map(n => [n.id, []])), prev = new Map<string, string[]>(nodes.map(n => [n.id, []]));
  // Arrows that close a circle are left out of the ranking, so that it ends.
  const state = new Map<string, number>(), kept: [string, string][] = [];
  const walk = (id: string) => { state.set(id, 1); for (const [a, b] of links) { if (a !== id) continue; const s = state.get(b); if (s === 1) continue; kept.push([a, b]); if (!s) walk(b); } state.set(id, 2); };
  // Begin where more arrows leave than arrive: in a circle that is its most likely start.
  const lean = (id: string) => links.filter(l => l[1] === id).length - links.filter(l => l[0] === id).length;
  for (const n of [...nodes].sort((p, q) => lean(p.id) - lean(q.id))) if (!state.get(n.id)) walk(n.id);
  for (const [a, b] of kept) { next.get(a)!.push(b); prev.get(b)!.push(a); }
  // The rank of a thing is the longest way to it.
  const rank = new Map<string, number>(), rankOf = (id: string): number => { const had = rank.get(id); if (had !== undefined) return had; rank.set(id, 0); const r = Math.max(-1, ...prev.get(id)!.map(rankOf)) + 1; rank.set(id, r); return r; };
  for (const n of nodes) rankOf(n.id);
  const rows: Node[][] = []; for (const n of nodes) (rows[rank.get(n.id)!] ??= []).push(n);
  // Within a rank, each stands at the middle of those it is joined to in the rank before, then the same from the other end.
  const place = new Map<string, number>(); rows.forEach(r => r.forEach((n, k) => place.set(n.id, k)));
  const order = (row: Node[], near: Map<string, string[]>) => { const key = (n: Node) => { const l = near.get(n.id)!.map(x => place.get(x)!); return l.length ? l.reduce((s, v) => s + v, 0) / l.length : place.get(n.id)!; }; const sorted = row.map(n => ({ n, k: key(n) })).sort((a, b) => a.k - b.k).map(x => x.n); sorted.forEach((n, k) => place.set(n.id, k)); return sorted; };
  for (let pass = 0; pass < 4; pass++) { for (let r = 1; r < rows.length; r++) rows[r] = order(rows[r], prev); for (let r = rows.length - 2; r >= 0; r--) rows[r] = order(rows[r], next); }
  // Ranks follow each other with a gap; in each, things stand side by side, and every rank is centred on the widest.
  const along = (n: Node) => (o.across ? n.w : n.h), cross = (n: Node) => (o.across ? n.h : n.w);
  const widths = rows.map(r => r.reduce((s, n) => s + cross(n), 0) + between * (r.length - 1)), widest = Math.max(...widths);
  let at = 0;
  rows.forEach((row, r) => {
    const deep = Math.max(...row.map(along)); let c = (widest - widths[r]) / 2;
    for (const n of row) { const a = at + (deep - along(n)) / 2; out.set(n.id, o.across ? { x: (o.x ?? 0) + a, y: (o.y ?? 0) + c } : { x: (o.x ?? 0) + c, y: (o.y ?? 0) + a }); c += cross(n) + between; }
    at += deep + gap;
  });
  return out;
}
