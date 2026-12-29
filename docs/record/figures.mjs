// Draws the diagrams of docs/how-it-works.md as SVG files. Where a figure shows what InkMap computes (strokes, lines of
// writing, corrections), its own code makes it, so a figure cannot promise something else.
import fs from 'node:fs';
import path from 'node:path';
import { bounds, compact, eraseStroke, outline, pathData, recognize, shapePath } from '../../src/ink.ts';
import { groupLines } from '../../src/lines.ts';
import { corrections } from '../../src/proof.ts';
import { Cutter, RATE } from '../../src/spoken.ts';
import { CD, polar, SECTOR } from '../../src/cdimage.ts';
import { draw, plan } from '../../src/disc.ts';
import { ink, write } from './letters.mjs';

const OUT = process.env.MEDIA ?? path.join(path.dirname(new URL(import.meta.url).pathname), '../media');
const C = { ink: '#17203a', blue: '#1f56d8', red: '#cc2f3f', green: '#0f7f58', orange: '#c9660a', violet: '#7a3cc4', grey: '#6b7488', line: '#cfd6df' }, TINT = { blue: '#e9effd', red: '#fcebed', green: '#e6f4ee', orange: '#fdf1e4', violet: '#f2eafa', grey: '#f1f3f6', ink: '#fff' };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const text = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size ?? 14}" fill="${C[o.c] ?? o.c ?? C.ink}"${o.bold ? ' font-weight="600"' : ''}${o.mid ? ' text-anchor="middle"' : o.end ? ' text-anchor="end"' : ''}${o.mono ? ' font-family="ui-monospace,Menlo,Consolas,monospace"' : ''}${o.strike ? ' text-decoration="line-through"' : ''}>${esc(s)}</text>`;
/** A box with a title and lines below it. */
const box = (x, y, w, h, title, lines = [], c = 'ink', o = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="${TINT[c]}" stroke="${C[c]}" stroke-width="1.6"${o.dash ? ' stroke-dasharray="6 5"' : ''}/>` +
  text(x + w / 2, y + (lines.length || o.top ? 25 : h / 2 + 5), title, { bold: true, mid: true, size: 15 }) + lines.map((l, i) => text(x + w / 2, y + 46 + i * 18, l, { mid: true, size: 12.5, c: 'grey', mono: o.mono })).join('');
/** The head of an arrow. Drawn as a shape, since not every program that shows SVG knows markers. */
const tip = ([x, y], [a, b], c) => { const w = Math.atan2(y - b, x - a), q = d => `${(x - 11 * Math.cos(w + d)).toFixed(1)} ${(y - 11 * Math.sin(w + d)).toFixed(1)}`; return `<path d="M${x} ${y}L${q(.42)}L${q(-.42)}Z" fill="${c}"/>`; };
/** An arrow along points, with words at a place. */
const arrow = (p, words, at, o = {}) => `<path d="M${p.map(q => q.join(' ')).join('L')}" fill="none" stroke="${C[o.c ?? 'ink']}" stroke-width="1.7" ${o.dash ? ' stroke-dasharray="6 5"' : ''}/>` + tip(p.at(-1), p.at(-2), C[o.c ?? 'ink']) + (o.both ? tip(p[0], p[1], C[o.c ?? 'ink']) : '') + (words ? [].concat(words).map((l, i) => text(at[0], at[1] + i * 16, l, { size: 12.5, c: o.c ?? 'grey', mid: !o.left })).join('') : '');
function save(name, w, h, title, body) {
  fs.writeFileSync(path.join(OUT, name + '.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif"><title>${esc(title)}</title><rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="12" fill="#fff" stroke="${C.line}"/>${body}</svg>\n`);
  console.log(name + '.svg');
}

save('parts', 900, 430, 'The parts of InkMap', [
  `<rect x="20" y="20" width="640" height="390" rx="12" fill="none" stroke="${C.line}" stroke-width="2" stroke-dasharray="7 6"/>`, text(36, 44, 'Your computer', { c: 'grey', size: 13 }),
  box(45, 65, 210, 120, 'Window', ['browser or Electron', 'page, canvas, map', 'reads handwriting'], 'blue'), box(330, 65, 250, 120, 'Server', ['Node.js, only on localhost', 'the only one that touches files', 'one change after the other'], 'green'),
  arrow([[255, 125], [330, 125]], 'JSON', [292, 115], { both: true }),
  box(330, 265, 250, 118, 'Your notes folder', ['Note.md      the page', 'Note.ink.json  the canvas', 'assets/  .inkmap/  .trash/'], 'ink', { mono: true }), arrow([[455, 185], [455, 265]], 'whole files', [500, 230], { both: true }),
  box(45, 265, 210, 118, 'InkMap’s own folder', ['sync password, API keys', 'paired devices, models', 'never inside your notes'], 'grey'), arrow([[355, 185], [355, 225], [150, 225], [150, 265]], '', null, { both: true }),
  box(700, 65, 175, 84, 'Phone, tablet', ['paired, encrypted'], 'orange', { dash: true }), arrow([[700, 107], [580, 107]], 'https', [622, 98], { both: true, c: 'orange' }),
  box(700, 180, 175, 84, 'WebDAV server', ['if you set up sync'], 'orange', { dash: true }), arrow([[580, 160], [640, 160], [640, 222], [700, 222]], '', null, { both: true, c: 'orange' }),
  box(700, 295, 175, 84, 'Language model', ['here or elsewhere'], 'orange', { dash: true }), arrow([[555, 185], [555, 212], [612, 212], [612, 337], [700, 337]], '', null, { both: true, c: 'orange' }),
  text(787, 400, 'dashed: off until you turn it on', { mid: true, size: 12, c: 'orange' }),
].join(''));

{ // A stroke, from what the pen reports to what is seen.
  const [raw] = write('e', 0, 0, 78, 13), p = ink(raw), kept = compact(p, .6), move = (dx, dy) => `transform="translate(${dx} ${dy})"`;
  const dots = q => { let s = ''; for (let i = 0; i < q.length; i += 3) s += `<circle cx="${q[i]}" cy="${q[i + 1]}" r="${(1.5 + q[i + 2] * 5).toFixed(1)}" fill="${C.blue}" fill-opacity=".75"/>`; return s; };
  const s = { t: 'stroke', id: 'a', tool: 'pen', nib: 'ink', c: 'ink', w: 15, p: kept }, o = outline(s), ring = `<path d="M${o.map(q => q.map(v => v.toFixed(1)).join(' ')).join('L')}Z" fill="${TINT.blue}" stroke="${C.blue}" stroke-width="1.2"/>` + o.filter((_, i) => i % 2 === 0).map(q => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="1.7" fill="${C.blue}"/>`).join('');
  save('stroke', 900, 220, 'From the pen to ink', [
    `<g ${move(75, 50)}>${dots(p)}</g>`, text(110, 165, '1. What the pen says', { mid: true, bold: true }), text(110, 185, `${p.length / 3} points: x, y, pressure`, { mid: true, size: 12.5, c: 'grey' }),
    arrow([[205, 90], [255, 90]]), `<g ${move(305, 50)}>${ring}</g>`, text(340, 165, '2. An outline around them', { mid: true, bold: true }), text(340, 185, 'wider where you press harder', { mid: true, size: 12.5, c: 'grey' }),
    arrow([[435, 90], [485, 90]]), `<g ${move(535, 50)}><path d="${pathData(o)}" fill="${C.ink}"/></g>`, text(570, 165, '3. Filled, with smooth curves', { mid: true, bold: true }), text(570, 185, 'drawn anew at every zoom', { mid: true, size: 12.5, c: 'grey' }),
    box(700, 40, 180, 100, 'Kept in the file', ['the points, without those', 'less than 0.6 px apart'], 'green'), text(790, 165, 'the outline is worked out again', { mid: true, size: 12.5, c: 'grey' }),
  ].join(''));
}
{ // Rubbing out, and rough shapes.
  const wave = Array.from({ length: 30 }, (_, i) => [i * 6, 34 + Math.sin(i / 3.2) * 14]), s = { t: 'stroke', id: 'w', tool: 'pen', nib: 'ball', c: 'ink', w: 6, p: ink(wave) }, cut = eraseStroke(s, 88, 34, 15), draw = (x, c) => `<path d="${pathData(outline(x))}" fill="${c}"/>`;
  const rough = Array.from({ length: 46 }, (_, i) => { const a = -1.5 + i / 45 * 6.45, r = 1 + Math.sin(a * 3) * .07; return [80 + 72 * r * Math.cos(a), 42 + 38 * r * Math.sin(a)]; }), q = ink(rough), clean = recognize(q);
  save('erase-and-shape', 900, 200, 'Rubbing out and clean shapes', [
    `<g transform="translate(40 40)">${draw(s, C.ink)}<circle cx="88" cy="34" r="15" fill="none" stroke="${C.red}" stroke-width="1.6"/></g>`, arrow([[232, 74], [262, 74]]), `<g transform="translate(275 40)">${cut.map((x, i) => draw(x, [C.blue, C.orange][i % 2])).join('')}</g>`,
    text(245, 145, 'The eraser cuts one stroke into two', { mid: true, bold: true }), text(245, 166, 'both keep their colour, width and pressure', { mid: true, size: 12.5, c: 'grey' }),
    `<line x1="482" y1="25" x2="482" y2="175" stroke="${C.line}"/>`, `<g transform="translate(510 32)">${draw({ ...s, p: q, w: 4 }, C.ink)}</g>`, arrow([[690, 74], [720, 74]], 'hold still', [702, 100]), `<g transform="translate(720 32)"><path d="${shapePath({ ...clean, sw: 3 })}" fill="none" stroke="${C.green}" stroke-width="3"/></g>`,
    text(695, 145, `After 0.55 s it is recognised: ${clean.kind}`, { mid: true, bold: true }), text(695, 166, 'the one of line, box and ellipse that lies nearest, or none', { mid: true, size: 12.5, c: 'grey' }),
  ].join(''));
}
{ // Reading handwriting.
  const items = [...write('basil needs sun', 40, 66, 17), ...write('water twice a week', 40, 128, 17)].map((l, i) => ({ id: 's' + i, t: 'stroke', tool: 'pen', nib: 'ball', c: 'ink', w: 3.4, p: ink(l) })), lines = groupLines(items), col = [C.blue, C.orange];
  save('reading', 900, 285, 'How handwriting is found by search', [
    lines.map((l, i) => `<rect x="${l.box.x - 7}" y="${l.box.y - 6}" width="${l.box.w + 14}" height="${l.box.h + 12}" rx="6" fill="none" stroke="${col[i % 2]}" stroke-dasharray="5 4" stroke-width="1.5"/>` + l.strokes.map(s => `<path d="${pathData(outline(s))}" fill="${col[i % 2]}"/>`).join('')).join(''),
    text(200, 200, '1. Strokes side by side make a line', { mid: true, bold: true }), text(200, 220, `${items.length} strokes, ${lines.length} lines; only changed lines are read again`, { mid: true, size: 12.5, c: 'grey' }), arrow([[385, 100], [425, 100]]),
    box(435, 55, 190, 90, 'Picture, 48 high', ['dark on white,', 'even stroke'], 'grey'), arrow([[625, 100], [665, 100]]), box(675, 55, 200, 90, 'Neural network', ['PP-OCRv6 small, 21 MB', 'in your browser'], 'violet'),
    text(655, 200, '2. Each line is read on its own', { mid: true, bold: true }), text(655, 220, 'unsure lines (below 50 %) count as drawings', { mid: true, size: 12.5, c: 'grey' }),
    text(450, 262, '3. The text is kept beside the ink. Search also accepts one wrong letter in words of 4 to 7 letters, two in longer ones.', { mid: true, size: 13 }),
  ].join(''));
}
save('saving', 900, 330, 'What happens when you save', [
  box(30, 40, 170, 86, 'You write', ['half a second of rest'], 'blue'), arrow([[200, 83], [262, 83]]), box(262, 40, 190, 86, 'Window sends', ['the text, and which', 'version it is based on'], 'blue'), arrow([[452, 83], [514, 83]]),
  `<path d="M620 25L742 83L620 141L498 83Z" transform="translate(10 0)" fill="${TINT.green}" stroke="${C.green}" stroke-width="1.6"/>`, text(630, 80, 'Is the file still', { mid: true, size: 13.5, bold: true }), text(630, 98, 'that version?', { mid: true, size: 13.5, bold: true }),
  arrow([[630, 141], [630, 205]], 'yes', [650, 175], { c: 'green', left: true }), arrow([[752, 83], [800, 83], [800, 205]], 'no', [812, 145], { c: 'red', left: true }),
  box(505, 205, 220, 92, 'The file is replaced', ['the old one goes to the', 'history, at most every 10 min'], 'green'), box(745, 205, 130, 92, 'Both stay', ['yours as a', '“conflict” note'], 'red'),
  box(30, 205, 420, 92, 'Why a file is never half written', ['The new text goes into a second file first.', 'Only when it is complete does it take the name of the old one.'], 'grey'), arrow([[505, 251], [450, 251]], '', null, { dash: true, c: 'grey' }),
].join(''));
save('sync', 900, 330, 'Sync compares three versions', [
  box(355, 22, 190, 70, 'Last sync', ['what both sides had then'], 'grey'), box(40, 22, 190, 70, 'This computer', ['“3 parts compost”'], 'blue'), box(670, 22, 190, 70, 'Server', ['“1 part sand”'], 'orange'),
  arrow([[355, 57], [230, 57]], 'changed?', [292, 48], { both: true }), arrow([[545, 57], [670, 57]], 'changed?', [608, 48], { both: true }),
  ...[['Only here', 'is sent', 'blue'], ['Only there', 'is fetched', 'orange'], ['Both, in different lines or strokes', 'are merged', 'green'], ['Both, in the same lines', 'theirs stays, yours becomes a conflict copy', 'red'], ['Deleted on one side only', 'is deleted on the other too', 'grey']]
    .map(([a, b, c], i) => { const y = 122 + i * 37; return `<rect x="90" y="${y}" width="720" height="30" rx="7" fill="${TINT[c]}"/>` + text(108, y + 20, 'Changed: ' + a[0].toLowerCase() + a.slice(1), { size: 13.5, bold: true }) + text(792, y + 20, b, { size: 13.5, end: true, c }); }).join('').replace('Changed: deleted', 'Deleted'),
].join(''));
save('keys', 900, 400, 'The keys of an encrypted vault', [
  box(30, 35, 200, 74, 'Your password', ['at least 8 characters'], 'blue'), box(30, 215, 200, 74, 'Recovery key', ['25 letters, if you made one'], 'orange', { dash: true }),
  arrow([[230, 72], [330, 72]], ['scrypt:', '128 MB, slow'], [280, 45]), arrow([[230, 252], [330, 252]], 'scrypt', [280, 243]), box(330, 35, 180, 74, 'opens', ['a locked copy of'], 'grey'), box(330, 215, 180, 74, 'opens', ['a second copy of'], 'grey'),
  arrow([[510, 72], [560, 72], [560, 145], [620, 145]]), arrow([[510, 252], [560, 252], [560, 178], [620, 178]]), box(620, 120, 250, 84, 'Vault key', ['256 random bits', 'only in memory while unlocked'], 'green'),
  arrow([[745, 204], [745, 262]], ['HKDF, with a new', 'salt for every write'], [755, 228], { left: true }), box(620, 262, 250, 74, 'Key for one file', ['used for one write only'], 'violet'),
  ...(() => { let x = 30; return [['INKV1', 60, 'grey'], ['salt, 32', 90, 'grey'], ['length', 62, 'grey'], ['name, encrypted', 140, 'violet'], ['content, encrypted', 180, 'violet']].map(([t, w, c]) => { const r = `<rect x="${x}" y="322" width="${w}" height="34" fill="${TINT[c]}" stroke="${C[c]}"/>` + text(x + w / 2, 344, t, { mid: true, size: 12.5 }); x += w; return r; }); })(),
  text(30, 378, 'One file on disk, called data/3f/3f9c….bin. Both parts carry an AES-GCM seal, so any change is noticed.', { size: 12.5, c: 'grey' }), arrow([[620, 339], [562, 339]], '', null, { c: 'violet' }),
].join(''));
{ // The pull and push of the map, with the numbers of src/map.ts.
  const push = d => Math.min(24, 90000 / (d * d + 100)) , pull = d => (d - 260) * .05, X = d => 440 + d * .58, Y = f => 130 - f * 4.2, D = Array.from({ length: 131 }, (_, i) => 60 + i * 5), path_ = f => 'M' + D.map(d => `${X(d).toFixed(1)} ${Y(Math.max(-24, Math.min(24, f(d)))).toFixed(1)}`).join('L');
  const zero = D.find(d => pull(d) >= push(d));
  const node = (x, y, t, c) => box(x - 52, y - 24, 104, 48, t, [], c);
  save('map-forces', 900, 270, 'How the map arranges itself', [
    arrow([[162, 80], [268, 80]], '', null, { both: true, c: 'green' }), node(110, 80, 'Basil', 'green'), node(320, 80, 'Herb garden', 'green'), text(215, 70, 'a link pulls', { mid: true, size: 12.5, c: 'green' }), arrow([[110, 104], [110, 158]], '', null, { both: true, c: 'red' }), arrow([[320, 104], [320, 158]], '', null, { both: true, c: 'red' }), text(215, 135, 'all notes push', { mid: true, size: 12.5, c: 'red' }), node(110, 185, 'Pesto', 'ink'), node(320, 185, 'Soil', 'blue'), text(320, 232, 'pinned: does not move', { mid: true, size: 12.5, c: 'blue' }),
    `<path d="M${X(60)} 130H${X(720)}" stroke="${C.line}"/><path d="${path_(d => push(d))}" fill="none" stroke="${C.red}" stroke-width="2"/><path d="${path_(d => -pull(d))}" fill="none" stroke="${C.green}" stroke-width="2"/><path d="${path_(d => push(d) - pull(d))}" fill="none" stroke="${C.ink}" stroke-width="2.4"/>`,
    `<circle cx="${X(zero)}" cy="130" r="5" fill="${C.ink}"/>`, text(X(zero) + 8, 120, 'linked notes rest here', { size: 12.5, bold: true }), text(500, 40, 'push', { c: 'red', size: 12.5 }), text(610, 178, 'pull', { c: 'green', size: 12.5 }), text(880, 252, 'distance →', { end: true, size: 12.5, c: 'grey' }), text(440, 24, 'force', { size: 12.5, c: 'grey' }),
  ].join(''));
}
save('visual-editor', 900, 250, 'How the visual editor leaves your text alone', [
  box(30, 30, 200, 190, 'The page', [], 'ink', { top: true }), ...['# Soil', '| Basil | 1 | 3 |', '%% my note %%', 'Clay holds water.'].map((l, i) => `<rect x="44" y="${72 + i * 35}" width="172" height="28" rx="5" fill="${[TINT.grey, TINT.grey, TINT.orange, TINT.blue][i]}"/>` + text(54, 91 + i * 35, l, { mono: true, size: 12.5 })),
  arrow([[230, 125], [300, 125]], 'in blocks', [265, 115]), box(300, 30, 200, 190, 'Visual editor', [], 'blue', { top: true }), ...['Soil', 'the table', 'Kept as written', 'Clay holds water badly.'].map((l, i) => `<rect x="314" y="${72 + i * 35}" width="172" height="28" rx="5" fill="${[TINT.grey, TINT.grey, TINT.orange, '#cfe0ff'][i]}"/>` + text(324, 91 + i * 35, l, { size: 12.5, bold: i === 0 })),
  arrow([[500, 125], [570, 125]], 'compared', [535, 115]), box(570, 30, 300, 190, 'Saved', [], 'green', { top: true }), ...[['same as before', 'your letters, unchanged'], ['same as before', 'your letters, unchanged'], ['not understood', 'your letters, unchanged'], ['changed', 'written anew']].map(([a, b], i) => text(586, 91 + i * 35, a, { size: 12.5, c: 'grey' }) + text(854, 91 + i * 35, b, { size: 12.5, end: true, bold: i === 3, c: i === 3 ? 'blue' : 'green' })),
].join(''));
save('devices', 900, 300, 'How a phone gets in', [
  box(30, 90, 190, 110, 'Phone', ['in the same network'], 'orange'), box(660, 90, 210, 110, 'InkMap', ['port 4748, off by default'], 'green'),
  ...[['1', 'The certificate, compared by its fingerprint', 'http, holds nothing secret', 'grey', 62], ['2', 'A code of 10 characters, once, within 10 minutes', 'encrypted', 'blue', 118], ['3', 'A random key for this device, 256 bits, as a cookie', 'the computer keeps only its hash', 'blue', 174], ['4', 'Your notes', 'encrypted, while the key is on the list of devices', 'green', 230]]
    .map(([n, a, b, c, y], i) => `<circle cx="252" cy="${y}" r="11" fill="${C[c]}"/>` + text(252, y + 5, n, { mid: true, size: 13, c: '#fff', bold: true }) + text(272, y - 1, a, { size: 13.5, bold: true }) + text(272, y + 16, b, { size: 12.5, c: 'grey' }) + (i === 1 ? arrow([[250, y + 27], [640, y + 27]], '', null, { c }) : arrow([[640, y + 27], [250, y + 27]], '', null, { c }))),
  text(450, 286, 'Addresses outside your own network are turned away before anything else is looked at.', { mid: true, size: 12.5, c: 'grey' }),
].join(''));
save('assistant', 900, 280, 'How the assistant works with your notes', [
  box(30, 40, 180, 80, 'You ask', ['the open note goes along'], 'blue'), arrow([[210, 80], [290, 80]]), box(290, 40, 210, 80, 'Model', ['LM Studio, Ollama, llama.cpp', 'or Claude'], 'violet'), arrow([[500, 80], [600, 80]], 'answer', [550, 70]), box(600, 40, 180, 80, 'You read it', ['and may undo everything'], 'blue'),
  arrow([[350, 120], [350, 190]], 'asks for a tool', [292, 158]), arrow([[440, 190], [440, 120]], 'gets the result', [500, 158]), box(270, 190, 250, 66, 'InkMap runs the tool', ['search, read, write, tag, draw'], 'green'),
  box(600, 170, 270, 86, 'What it cannot do', ['delete notes, reach the web,', 'run programs, see passwords'], 'red'), arrow([[520, 223], [600, 223]], '', null, { dash: true, c: 'red' }),
].join(''));
{ // Dictation: speech cut at its pauses by InkMap's own cutter.
  const loud = t => (t > 2.6 && t < 3.0) || (t > 7.2 && t < 8) || t > 12.3 ? 0 : .05 + .2 * Math.abs(Math.sin(t * 5.1) * Math.sin(t * 1.7 + 1)), T = 13, x = Float32Array.from({ length: T * RATE }, (_, i) => Math.sin(i / 7) * loud(i / RATE)), cutter = new Cutter(), ends = [];
  let sum = 0; for (let i = 0; i < x.length; i += 160) { const p = cutter.add(x.subarray(i, i + 160)); if (p) ends.push(sum += p.length / RATE); }
  const X = t => 40 + t * 26, bars = Array.from({ length: T * 10 }, (_, i) => { const h = Math.max(1.5, loud(i / 10) * 280); return `<rect x="${X(i / 10).toFixed(1)}" y="${(95 - h / 2).toFixed(1)}" width="1.7" height="${h.toFixed(1)}" fill="${i / 10 < ends[0] ? C.blue : C.orange}"/>`; }).join('');
  save('dictation', 900, 250, 'How speech becomes text', [
    text(209, 34, 'Your voice, while you hold the key', { mid: true, bold: true }), bars, `<path d="M${X(ends[0])} 55V140" stroke="${C.red}" stroke-width="1.6" stroke-dasharray="5 4"/>`, text(X(ends[0]), 158, `cut in a pause, at ${ends[0].toFixed(1)} s`, { mid: true, size: 12.5, c: 'red' }),
    arrow([[385, 95], [435, 95]]), box(435, 50, 200, 90, 'Speech model', ['Parakeet Redux, 671 MB', 'on this computer'], 'violet'), arrow([[635, 95], [685, 95]]), box(685, 50, 185, 90, 'At the cursor', ['with punctuation'], 'green'),
    arrow([[535, 140], [535, 180]], '', null, { dash: true, c: 'orange' }), box(435, 180, 200, 52, 'Clean up, if you want', [], 'orange', { dash: true }), arrow([[635, 206], [777, 206], [777, 140]], '', null, { dash: true, c: 'orange' }), text(424, 203, 'a language model on this computer;', { end: true, size: 12.5, c: 'grey' }), text(424, 220, 'its answer must still be what you said', { end: true, size: 12.5, c: 'grey' }),
  ].join(''));
}
{ // Corrections worked out from a corrected text.
  const a = 'The seedlings was planted last week and them need water every two day.', b = 'The seedlings were planted last week and they need water every two days.', list = corrections(a, b); let at = 0, out = '';
  const span = (t, c, more = '') => `<tspan fill="${C[c]}"${more}>${esc(t)}</tspan>`;
  for (const c of list) { out += span(a.slice(at, c.start), 'ink') + span(c.before, 'red', ' text-decoration="line-through"') + ' ' + span(c.after, 'green', ' font-weight="600"'); at = c.end; }
  out = `<text x="40" y="172" font-size="15" xml:space="preserve">${out}${span(a.slice(at), 'ink')}</text>`;
  save('grammar', 900, 245, 'How single corrections are found', [
    text(40, 40, 'You wrote', { size: 12.5, c: 'grey' }), text(40, 62, a, { size: 15 }), text(40, 92, 'The model answers with the whole paragraph, corrected', { size: 12.5, c: 'grey' }), text(40, 114, b, { size: 15 }),
    `<path d="M40 126H860" stroke="${C.line}"/>`, out, text(40, 148, `InkMap compares the two word by word and finds ${list.length} corrections`, { size: 12.5, c: 'grey' }),
    `<rect x="40" y="196" width="820" height="32" rx="7" fill="${TINT.green}"/>`, text(54, 217, 'Links, code, tags, dates and signs of Markdown are fixed: a change there is thrown away, whatever the model did.', { size: 13.5, c: 'green' }),
  ].join(''));
}

{ // A picture on a disc: the track is asked, byte by byte, what the picture shows where that byte lies.
  const p = await plan(new TextEncoder().encode('InkMap on a disc: a note kept as QR codes.'), 'cd', 'coarse'), px = 240, grey = draw(p, px), R = 150, cx = 190, cy = 190, mm = R / 60;
  // The picture, as small squares.
  const cells = []; for (let y = 0; y < px; y += 2) for (let x = 0; x < px; x += 2) if (grey[y * px + x] < 128) cells.push(`M${(cx - R + x * R * 2 / px).toFixed(1)} ${(cy - R + y * R * 2 / px).toFixed(1)}h${(R * 4 / px).toFixed(2)}v${(R * 4 / px).toFixed(2)}h-${(R * 4 / px).toFixed(2)}z`);
  // A disc wound a hundred thousand times less tightly than a real one, so that its turns can be seen.
  const loose = { ...CD, sectors: 60, imageOuter: 60 }, total = loose.sectors * SECTOR, dark = [], light = [], ox = 620;
  for (let b = 0; b < total; b += 16) {
    const [r, a] = polar(loose, b), x = Math.round(px / 2 + r * Math.cos(a) * px / 120), y = Math.round(px / 2 + r * Math.sin(a) * px / 120), on = grey[y * px + x] < 128;
    (on ? dark : light).push(`M${(ox + r * mm * Math.cos(a)).toFixed(1)} ${(cy + r * mm * Math.sin(a)).toFixed(1)}h1.6`);
  }
  const ring = (x, r, fill = 'none') => `<circle cx="${x}" cy="${cy}" r="${r}" fill="${fill}" stroke="${C.line}" stroke-width="1.2"/>`;
  save('disc-track', 900, 420, 'How a picture gets onto a disc', [
    text(cx, 28, 'The picture: codes along a spiral', { mid: true, bold: true }), `<circle cx="${cx}" cy="${cy}" r="${R}" fill="#f6f7f9" stroke="${C.line}"/>`, `<path d="${cells.join('')}" fill="${C.ink}"/>`, ring(cx, 24.5 * mm), ring(cx, 7.5 * mm, '#fff'),
    arrow([[cx + R + 12, cy], [ox - R - 14, cy]], 'asked for every byte', [(cx + ox) / 2, cy - 12]),
    text(ox, 28, 'The track: one long line of bytes', { mid: true, bold: true }), `<circle cx="${ox}" cy="${cy}" r="${R}" fill="#fff" stroke="${C.line}"/>`,
    `<path d="${light.join('')}" stroke="${C.line}" stroke-width="1.6" stroke-linecap="round"/>`, `<path d="${dark.join('')}" stroke="${C.ink}" stroke-width="1.8" stroke-linecap="round"/>`, ring(ox, 7.5 * mm, '#fff'),
    text(ox + R + 14, cy - 34, 'dark byte', { size: 12.5 }), `<rect x="${ox + R + 14}" y="${cy - 26}" width="26" height="6" rx="3" fill="${C.ink}"/>`, text(ox + R + 14, cy + 6, 'light byte', { size: 12.5 }), `<rect x="${ox + R + 14}" y="${cy + 14}" width="26" height="6" rx="3" fill="${C.line}"/>`,
    text(450, 392, 'A real CD has 22,000 turns, 1.6 thousandths of a millimetre apart; here there are a few, so that they can be seen.', { mid: true, size: 12.5, c: 'grey' }),
  ].join(''));
}

save('app', 900, 300, 'InkMap on a computer and as an Android app', [
  text(30, 34, 'On a computer', { c: 'grey', size: 13 }),
  box(30, 48, 170, 84, 'Window', ['page, canvas, map'], 'blue'), arrow([[200, 90], [262, 90]], 'requests', [231, 80], { both: true }), box(262, 48, 190, 84, 'Server', ['Node.js on localhost'], 'ink'),
  arrow([[452, 90], [514, 90]], '', null, { both: true }), box(514, 48, 170, 84, 'Vault code', ['notes, links, history'], 'green'), arrow([[684, 90], [730, 90]], '', null, { both: true }), box(730, 48, 145, 84, 'Notes folder', ['files on disk'], 'ink'),
  text(30, 184, 'In the Android app', { c: 'grey', size: 13 }),
  box(30, 198, 170, 84, 'Window', ['the same'], 'blue'), arrow([[200, 240], [262, 240]], 'requests', [231, 230], { both: true }), box(262, 198, 190, 84, 'Service worker', ['inside the app'], 'orange'),
  arrow([[452, 240], [514, 240]], '', null, { both: true }), box(514, 198, 170, 84, 'Vault code', ['the same'], 'green'), arrow([[684, 240], [730, 240]], '', null, { both: true }), box(730, 198, 145, 84, 'App storage', ['private to the app'], 'orange'),
].join(''));
