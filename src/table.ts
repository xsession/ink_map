import { answer } from './calc.ts';
import { h } from './dom.ts';
import { formatTable, type Table } from './markdown.ts';
import { confirmBox, modal } from './settings.ts';

export const blankTable = (): Table => ({ head: ['', '', ''], rows: [['', '', ''], ['', '', '']], align: [null, null, null] });
/** Order rows by one column: numbers by size, anything else by the reader's alphabet, empty cells last. */
export function sortRows(rows: string[][], col: number, down = false): string[][] {
  const by = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }), num = (s: string) => { const t = s.replace(/[\s\u00a0€$£%]|Ft$/g, ''); return /^[-+]?\d+([.,]\d+)?$/.test(t) ? Number(t.replace(',', '.')) : NaN; };
  const all = rows.map(r => ({ r, s: (r[col] ?? '').trim() })), nums = all.every(x => !x.s || !Number.isNaN(num(x.s)));
  return all.sort((a, b) => (!a.s || !b.s ? Number(!a.s) - Number(!b.s) : (nums ? num(a.s) - num(b.s) : by.compare(a.s, b.s)) * (down ? -1 : 1))).map(x => x.r);
}
/** Edit a table as a grid. Resolves to its Markdown, to false for "edit as text", or to null if dismissed. */
export async function gridEditor(start: Table, title: string, asText = false): Promise<string | false | null> {
  const cells = [start.head, ...start.rows].map(r => [...r]), align = [...start.align], first = JSON.stringify([cells, align]);
  let sorted = -1, r = 0, c = 0, out: string | false | null = null;
  const grid = h('div', { cls: 'grid' }), current = () => formatTable({ head: cells[0], rows: cells.slice(1), align });
  const at = (y: number, x: number) => grid.querySelectorAll('tr')[y]?.querySelectorAll('input')[x];
  const go = (y: number, x: number) => { r = Math.max(0, Math.min(cells.length - 1, y)); c = Math.max(0, Math.min(align.length - 1, x)); const i = at(r, c); i?.focus(); i?.select(); };
  const addRow = (y: number) => cells.splice(y, 0, align.map(() => '')), addCol = (x: number) => { cells.forEach(row => row.splice(x, 0, '')); align.splice(x, 0, null); };
  const draw = () => {
    grid.replaceChildren(h('table', {}, ...cells.map((row, y) => h('tr', {}, ...row.map((v, x) => {
      const input = h('input', { type: 'text', 'aria-label': y ? `Row ${y}, column ${x + 1}` : `Heading ${x + 1}`, autocomplete: 'off',
        onfocus: () => { r = y; c = x; }, oninput: (e: InputEvent) => {
          if (e.data === '=') { const at = input.selectionStart!, v = answer(input.value.slice(0, at)); if (v) input.setRangeText(v, at, at, 'end'); }
          cells[y][x] = input.value;
        },
        onkeydown: (e: KeyboardEvent) => {
          if (e.isComposing) return;
          if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); if (y === cells.length - 1 && e.key === 'Enter') { addRow(y + 1); draw(); } go(y + 1, x); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); go(y - 1, x); }
          else if (e.key === 'Tab' && !e.shiftKey && y === cells.length - 1 && x === align.length - 1) { e.preventDefault(); addRow(y + 1); draw(); go(y + 1, 0); }
        },
        onpaste: (e: ClipboardEvent) => {
          // Cells copied from a spreadsheet arrive as tab-separated lines.
          const t = (e.clipboardData?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n').replace(/\n$/, '');
          if (!/[\t\n]/.test(t)) return;
          e.preventDefault();
          t.split('\n').forEach((line, dy) => { if (!cells[y + dy]) addRow(y + dy); line.split('\t').forEach((v, dx) => { if (x + dx >= align.length) addCol(x + dx); cells[y + dy][x + dx] = v.trim(); }); });
          draw(); go(y, x);
        } });
      input.value = v; input.style.textAlign = align[x] ?? 'left';
      return h(y ? 'td' : 'th', {}, input);
    })))));
  };
  const act = (label: string, run: () => void) => h('button', { type: 'button', cls: 'txt', onclick: () => { run(); draw(); go(r, c); } }, label);
  draw();
  await modal(title, close => {
    setTimeout(() => go(0, 0));
    return [
      h('div', { cls: 'grid-tools' }, act('Add row', () => addRow(++r)), act('Add column', () => addCol(++c)),
        act('Delete row', () => { if (r && cells.length > 2) cells.splice(r, 1); }), act('Delete column', () => { if (align.length > 1) { cells.forEach(row => row.splice(c, 1)); align.splice(c, 1); } }),
        act('Sort', () => { const down = sorted === c; cells.splice(1, cells.length, ...sortRows(cells.slice(1), c, down)); sorted = down ? -1 : c; }),
        act('Align', () => { const all: (string | null)[] = [null, 'center', 'right']; align[c] = all[(all.indexOf(align[c] === 'left' ? null : align[c]) + 1) % 3]; })),
      grid,
      h('div', { cls: 'row' }, asText && h('button', { type: 'button', onclick: () => { out = false; close(); } }, 'Edit as text'), h('button', { type: 'button', onclick: close }, 'Cancel'), h('button', { type: 'button', cls: 'primary', onclick: () => { out = current(); close(); } }, 'Save table')),
    ];
  }, true, async () => JSON.stringify([cells, align]) === first || confirmBox('Discard your changes?', 'The table was changed but not saved.', 'Discard'));
  return out;
}
