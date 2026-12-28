/** Works out sums typed in the text, without running them as code. */
const FN: Record<string, (x: number) => number> = { sqrt: Math.sqrt, abs: Math.abs, sin: x => Math.sin(x), cos: x => Math.cos(x), tan: x => Math.tan(x), asin: Math.asin, acos: Math.acos, atan: Math.atan, ln: Math.log, log: Math.log10, exp: Math.exp, round: Math.round, floor: Math.floor, ceil: Math.ceil, deg: x => x * 180 / Math.PI, rad: x => x * Math.PI / 180 };
const CONST: Record<string, number> = { pi: Math.PI, 'π': Math.PI, e: Math.E };
const TOKEN = /\s*(?:(\d+(?:[.,]\d+)?|[.,]\d+)|([a-zπ]+)|([-+−*×·/÷^%()!]))/iy;

/** Value of a whole expression, or null if it is not one. */
export function evaluate(s: string): number | null {
  const t: (number | string)[] = [];
  TOKEN.lastIndex = 0;
  for (let at = 0; s.slice(at).trim(); at = TOKEN.lastIndex) {
    const m = TOKEN.exec(s);
    if (!m) return null;
    t.push(m[1] !== undefined ? Number(m[1].replace(',', '.')) : m[2] !== undefined ? m[2].toLowerCase() : ({ '−': '-', '×': '*', '·': '*', '÷': '/' })[m[3]] ?? m[3]);
  }
  let i = 0, deep = 0;
  const bad = () => { throw new Error(); };
  const atom = (): number => {
    if (++deep > 200) bad();
    const x = t[i++];
    let v: number;
    if (typeof x === 'number') v = x;
    else if (x === '(') { v = sum(); if (t[i++] !== ')') bad(); }
    else if (Object.hasOwn(CONST, x)) v = CONST[x];
    else if (Object.hasOwn(FN, x) && t[i] === '(') { i++; v = FN[x](sum()); if (t[i++] !== ')') bad(); }
    else return bad() as never;
    for (;; i++) {
      if (t[i] === '!') { if (!Number.isInteger(v) || v < 0 || v > 170) bad(); let f = 1; for (let k = 2; k <= v; k++) f *= k; v = f; }
      // "%" is a percentage at the end of a number, and a remainder between two.
      else if (t[i] === '%' && !(typeof t[i + 1] === 'number' || t[i + 1] === '(')) v /= 100;
      else break;
    }
    deep--;
    return v;
  };
  const power = (): number => { const v = atom(); if (t[i] !== '^') return v; i++; return v ** unary(); };
  const unary = (): number => { if (t[i] === '-') { i++; return -unary(); } if (t[i] === '+') { i++; return unary(); } return power(); };
  const product = (): number => { let v = unary(); while (t[i] === '*' || t[i] === '/' || t[i] === '%') { const o = t[i++], r = unary(); v = o === '*' ? v * r : o === '/' ? v / r : v % r; } return v; };
  function sum(): number { let v = product(); while (t[i] === '+' || t[i] === '-') v = t[i++] === '+' ? v + product() : v - product(); return v; }
  try { const v = sum(); return i === t.length && Number.isFinite(v) ? v : null; } catch { return null; }
}
/** The answer to a sum that ends the text, such as "Total 3*4=", or null. */
export function answer(before: string): string | null {
  const m = /([\d.,\s+\-−*×·/÷^%()!a-zπ]+)=$/i.exec(before);
  if (!m || /[=<>!]=$/.test(before)) return null;
  const from = before.length - m[0].length, body = m[1];
  // Take the longest ending that is a sum: in "Room 4 costs 3*4=" that is "3*4".
  for (let k = 0; k < body.length; k++) {
    if (k ? !/[\s:]/.test(body[k - 1]) || /\s/.test(body[k]) : from > 0 && /[\p{L}\p{N}_/.]/u.test(before[from - 1])) continue;
    const x = body.slice(k);
    if (!/[+\-−*×·/÷^%!(]/.test(x.trim().slice(1)) || /^\s*\d{1,4}[-./]\d{1,2}[-./]\d{1,4}\s*$/.test(x)) continue;
    const v = evaluate(x);
    if (v === null) continue;
    const n = Number(v.toPrecision(12)), s = Math.abs(n) >= 1e15 || (n && Math.abs(n) < 1e-6) ? String(n) : String(Math.round(n * 1e10) / 1e10);
    return /\d,\d/.test(x) ? s.replace('.', ',') : s;
  }
  return null;
}
