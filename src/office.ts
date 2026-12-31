/**
 * Office files in and out of notes: a spreadsheet becomes tables in a note, the tables of a note become a spreadsheet,
 * and a note becomes the page of HTML that LibreOffice turns into a Word document.
 */
/** The rows of a CSV text: commas between cells, quotes around cells that hold commas, quotes or line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cell = '', quoted = false, any = false;
  const t = text.replace(/^\ufeff/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; continue; }
    if (c === '"') { quoted = true; any = true; }
    else if (c === ',') { row.push(cell); cell = ''; any = true; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; if (any || cell) { row.push(cell); rows.push(row); } else rows.push([]); row = []; cell = ''; any = false; }
    else { cell += c; any = true; }
  }
  if (any || cell) { row.push(cell); rows.push(row); }
  // Empty lines at the end say nothing.
  while (rows.length && rows.at(-1)!.every(c => !c.trim())) rows.pop();
  return rows;
}
export function toCsv(rows: string[][]): string { return rows.map(r => r.map(c => (/[",\n\r]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\r\n') + '\r\n'; }
const cellMd = (c: string) => c.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>').trim();
/** Rows as a Markdown table; the first row is its head. Rows beyond `most` are left out, and the count of them is given. */
export function tableMd(rows: string[][], most = 2000): { md: string; left: number } {
  const width = Math.max(0, ...rows.map(r => r.length));
  if (!width) return { md: '', left: 0 };
  // Columns that are empty all the way down at the right end are dropped.
  let used = width; while (used > 1 && rows.every(r => !(r[used - 1] ?? '').trim())) used--;
  const line = (r: string[]) => `| ${Array.from({ length: used }, (_, k) => cellMd(r[k] ?? '')).join(' | ')} |`, shown = rows.slice(0, most + 1);
  return { md: [line(shown[0]), `| ${Array.from({ length: used }, () => '---').join(' | ')} |`, ...shown.slice(1).map(line)].join('\n'), left: Math.max(0, rows.length - shown.length) };
}
/** The sheets of a spreadsheet as the text of a note: a heading and a table for each sheet that holds something. */
export function sheetsToMarkdown(sheets: { name: string; csv: string }[]): string {
  const out: string[] = [];
  for (const s of sheets) {
    const { md, left } = tableMd(parseCsv(s.csv)); if (!md) continue;
    if (sheets.length > 1 || s.name !== 'Sheet') out.push(`## ${s.name.replace(/[#\n]/g, ' ').trim() || 'Sheet'}`);
    out.push(md); if (left) out.push(`*${left} more rows are in the file and were not brought in.*`);
  }
  return out.join('\n\n') + (out.length ? '\n' : '');
}
/** The tables of a Markdown text, each as its rows, with the heading that stands above it if there is one. */
export function tablesOf(md: string): { name: string; rows: string[][] }[] {
  const out: { name: string; rows: string[][] }[] = [], lines = md.split('\n'), cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n').replace(/\\\\/g, '\\'));
  let name = '', fence = false;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; continue; }
    if (fence) continue;
    const h = /^#{1,6}\s+(.+?)\s*#*$/.exec(l); if (h) { name = h[1]; continue; }
    if (l.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      const rows = [cells(l)]; i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
      i--; out.push({ name, rows }); name = '';
    }
  }
  return out;
}
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/** Tables as a page of HTML that a spreadsheet program reads: one under the other, each under its name. A cell that is a number stays one. */
export function tablesHtml(tables: { name: string; rows: string[][] }[]): string {
  const body = tables.map(t => `${t.name ? `<table><tr><td><b>${esc(t.name)}</b></td></tr></table>` : ''}<table border="1">${t.rows.map((r, k) => `<tr>${r.map(c => (k === 0 ? `<th>${esc(c)}</th>` : `<td>${esc(c).replace(/\n/g, '<br>')}</td>`)).join('')}</tr>`).join('')}</table><br>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"></head><body>${body}</body></html>`;
}
/** A note as a page of HTML for a word processor: its name as the title, plain type, tables with lines. */
export function noteHtml(title: string, body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Liberation Sans,Arial,sans-serif;font-size:11pt;line-height:1.4}h1{font-size:20pt}h2{font-size:15pt}h3{font-size:12.5pt}table{border-collapse:collapse}td,th{border:1px solid #888;padding:3pt 6pt;text-align:left}pre,code{font-family:Liberation Mono,Courier New,monospace;font-size:10pt}blockquote{margin-left:14pt;padding-left:8pt;border-left:3px solid #999;color:#444}img{max-width:100%}</style></head><body>${body}</body></html>`;
}
