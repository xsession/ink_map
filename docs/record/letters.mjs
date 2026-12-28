// Letters made of single lines, as a pen writes them. A letter is 10 high, taller ones begin at -7, and y grows downwards.
const L = {
  a: '8,2 5,0 1,2 0,6 2,10 5,9 8,4 8,1 8,8 10,10', b: '1,-7 1,3 1,9 1,5 4,1 8,2 8,8 4,10 1,8', c: '8,2 5,0 1,2 0,6 2,9 5,10 8,8', d: '8,3 5,0 1,2 0,6 2,10 6,9 8,5 8,-7 8,8 9.5,10',
  e: '0,5 4,5 8,4 7,1 4,0 1,2 0,6 2,9 5,10 8,8', f: '7,-6 5,-7 3,-4 3,10|0,1 6,1', g: '8,2 5,0 1,2 0,5 2,9 5,9 8,4 8,1 8,12 6,16 2,16 0,14', h: '1,-7 1,10 1,5 4,1 7,2 7,10',
  i: '1,0 1,10|1,-4 1.4,-3.6', j: '3,0 3,13 1,16 -1,15|3,-4 3.4,-3.6', k: '1,-7 1,10|7,0 1,6 7,10', l: '1,-7 1,8 3,10', m: '1,0 1,10 1,4 4,0 6,2 6,10 6,4 9,0 11,2 11,10', n: '1,0 1,10 1,4 4,0 7,2 7,10',
  o: '5,0 1,2 0,6 2,10 6,10 8,6 7,1 4,0', p: '1,0 1,16 1,4 4,0 8,2 8,7 5,10 1,8', q: '8,2 5,0 1,2 0,6 2,10 6,9 8,4 8,1 8,16', r: '1,0 1,10 1,4 4,0 6,1', s: '7,1 4,0 1,1 2,4 6,6 7,8 4,10 0,9',
  t: '3,-5 3,8 5,10 7,9|0,0 6,0', u: '1,0 1,7 3,10 6,8 7,4 7,0 7,8 9,10', v: '0,0 2,5 4,10 6,5 8,0', w: '0,0 3,10 6,2 9,10 12,0', x: '0,0 7,10|7,0 0,10', y: '0,0 4,9|8,0 4,9 2,14 0,16', z: '0,0 7,0 0,10 8,10',
  B: '1,-7 1,10|1,-7 6,-6 7,-3 5,1 1,1 6,2 8,5 6,9 1,10', H: '1,-7 1,10|9,-7 9,10|1,1 9,1', M: '0,10 1,-7 6,5 11,-7 12,10', S: '8,-5 5,-7 1,-5 1,-1 5,1 8,4 7,8 4,10 0,8', T: '0,-7 10,-7|5,-7 5,10', W: '0,-7 3,10 7,-3 11,10 14,-7',
  P: '1,-7 1,10|1,-7 6,-6 8,-3 6,1 1,2', F: '1,-7 1,10|1,-7 8,-7|1,1 6,1', 1: '1,-4 4,-7 4,10', 2: '0,-4 3,-7 7,-6 7,-2 0,10 8,10', 3: '0,-6 4,-7 7,-4 3,1 7,3 7,8 3,10 0,8', '.': '1,9.4 1.4,10', ',': '2,9 1,12', '-': '1,5 7,5', '?': '0,-4 3,-7 7,-5 6,-1 3,2 3,5|3,9.4 3.4,10', '!': '1,-7 1,5|1,9.4 1.4,10',
};
/** Points on a smooth line through the given ones. */
function smooth(p, step) {
  const out = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i - 1] ?? p[i], b = p[i], c = p[i + 1], d = p[i + 2] ?? c, n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, f = j => { const m0 = (c[j] - a[j]) * .36, m1 = (d[j] - b[j]) * .36; return (2 * t ** 3 - 3 * t * t + 1) * b[j] + (t ** 3 - 2 * t * t + t) * m0 + (3 * t * t - 2 * t ** 3) * c[j] + (t ** 3 - t * t) * m1; };
      out.push([f(0), f(1)]);
    }
  }
  return [...out, p.at(-1)];
}
/** Always the same for the same word, so that pictures can be made again. */
const random = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647 - .5;
/** The lines of a text written by hand from x, y (the top of its small letters). `size` is the height of a small letter. */
export function write(text, x, y, size = 20, step = 1.6) {
  const z = size / 10, out = [], r = random([...text].reduce((n, c) => n * 31 % 99991 + c.charCodeAt(0), 7));
  let at = 0;
  for (const c of text) {
    const l = L[c] ?? L[c.toLowerCase()]; if (c === ' ' || !l) { at += 9; continue; }
    let w = 0; const up = r() * .9, big = 1 + r() * .08;
    for (const s of l.split('|')) {
      const p = s.split(' ').map(q => q.split(',').map(Number)); w = Math.max(w, ...p.map(q => q[0]));
      out.push(smooth(p.map(([a, b]) => [a * big + r() * .5, b * big + up + r() * .5]), step / z).map(([a, b]) => [x + (at + a - b * .12) * z, y + b * z]));
    }
    at += w + 3.4;
  }
  return out;
}
/** Flat x, y, pressure as InkMap keeps them, pressed harder on the way down. */
export const ink = line => line.flatMap(([x, y], i) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round((.5 + Math.max(-.22, Math.min(.25, (y - (line[i - 1]?.[1] ?? y)) * .12))) * 100) / 100]);
