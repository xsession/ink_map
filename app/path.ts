/** Node's `path` for paths with `/`, as far as the vault uses it. In the app every path is of this kind. */
export const sep = '/', delimiter = ':';
export function normalize(p: string): string {
  const abs = p.startsWith('/'), out: string[] = [];
  for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') { if (out.length && out.at(-1) !== '..') out.pop(); else if (!abs) out.push('..'); } else out.push(s); }
  return (abs ? '/' : '') + out.join('/') || (abs ? '/' : '.');
}
export const join = (...p: string[]) => normalize(p.filter(Boolean).join('/'));
export function resolve(...p: string[]): string { let out = ''; for (const s of p) { if (!s) continue; out = s.startsWith('/') ? s : `${out}/${s}`; } return normalize(out.startsWith('/') ? out : '/' + out); }
export const isAbsolute = (p: string) => p.startsWith('/');
export function dirname(p: string): string { const n = p.replace(/\/+$/, ''), at = n.lastIndexOf('/'); return !n ? (p.startsWith('/') ? '/' : '.') : at < 0 ? '.' : at === 0 ? '/' : n.slice(0, at); }
export function basename(p: string, ext = ''): string { const n = p.replace(/\/+$/, ''), b = n.slice(n.lastIndexOf('/') + 1); return ext && b.endsWith(ext) && b !== ext ? b.slice(0, -ext.length) : b; }
export function extname(p: string): string { const b = basename(p), at = b.lastIndexOf('.'); return at > 0 ? b.slice(at) : ''; }
export function relative(from: string, to: string): string {
  const a = resolve(from).split('/').filter(Boolean), b = resolve(to).split('/').filter(Boolean); let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return [...a.slice(n).map(() => '..'), ...b.slice(n)].join('/');
}
const path = { sep, delimiter, normalize, join, resolve, isAbsolute, dirname, basename, extname, relative, posix: null as unknown };
path.posix = path;
export default path;
