// Office files: tables between a spreadsheet and a note, and conversions by the LibreOffice of this computer.
import assert from 'node:assert/strict';
import test from 'node:test';
import { noteHtml, parseCsv, sheetsToMarkdown, tableMd, tablesHtml, tablesOf, toCsv } from '../src/office.ts';
import { officeConvert, officeReady, officeSheets } from '../server/office.ts';

test('CSV is read with its quotes, commas and line breaks, and written back the same', () => {
  const rows = parseCsv('\ufeffName,Note,Sum\r\n"Kovács, Anna","said ""hello""\nand left",12.5\n,,\nBéla,,7\n\n\n');
  assert.deepEqual(rows, [['Name', 'Note', 'Sum'], ['Kovács, Anna', 'said "hello"\nand left', '12.5'], ['', '', ''], ['Béla', '', '7']]);
  assert.deepEqual(parseCsv(toCsv(rows)), rows); assert.deepEqual(parseCsv(''), []); assert.deepEqual(parseCsv('one'), [['one']]);
});
test('a spreadsheet becomes tables in a note, and the tables of a note become a spreadsheet again', () => {
  const md = sheetsToMarkdown([{ name: 'Budget 2027', csv: 'Item,Cost,\nRoof | tiles,1200,\n"Two\nlines",3,\n' }, { name: 'Empty', csv: '' }, { name: 'Other', csv: 'a\n1\n' }]);
  assert.equal(md, '## Budget 2027\n\n| Item | Cost |\n| --- | --- |\n| Roof \\| tiles | 1200 |\n| Two<br>lines | 3 |\n\n## Other\n\n| a |\n| --- |\n| 1 |\n');
  assert.equal(sheetsToMarkdown([{ name: 'Sheet', csv: 'x,y\n1,2\n' }]), '| x | y |\n| --- | --- |\n| 1 | 2 |\n', 'one sheet without a name of its own needs no heading');
  assert.deepEqual(tableMd([['h'], ['1'], ['2'], ['3']], 2), { md: '| h |\n| --- |\n| 1 |\n| 2 |', left: 1 }); assert.deepEqual(tableMd([]), { md: '', left: 0 });
  const back = tablesOf(`# Plan\n\nText | with a bar, no table.\n\n${md}\n\`\`\`\n| not | a table |\n| --- | --- |\n\`\`\`\n`);
  assert.deepEqual(back, [{ name: 'Budget 2027', rows: [['Item', 'Cost'], ['Roof | tiles', '1200'], ['Two\nlines', '3']] }, { name: 'Other', rows: [['a'], ['1']] }]);
  const html = tablesHtml(back); assert.match(html, /<b>Budget 2027<\/b>/); assert.match(html, /<th>Item<\/th><th>Cost<\/th>/); assert.match(html, /<td>Roof \| tiles<\/td><td>1200<\/td>/); assert.match(html, /Two<br>lines/);
  assert.match(noteHtml('A <b>', '<p>x</p>'), /<title>A &#60;b&#62;<\/title>.*<body><p>x<\/p><\/body>/s);
});
test('LibreOffice writes a note as Word, tables as Excel and pages as slides, and reads them back', { skip: !(await officeReady()) && 'LibreOffice is not installed here' }, async () => {
  const zip = (b: Buffer) => b.subarray(0, 2).toString() === 'PK';
  // A note as Word and back to what it says.
  const docx = await officeConvert('note.html', Buffer.from(noteHtml('Plan', '<h1>Plan</h1><p>Árvíztűrő tükörfúrógép</p><table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>')), 'docx');
  assert.ok(zip(docx) && docx.length > 2000, 'a .docx is a zip');
  const odt = await officeConvert('note.docx', docx, 'odt'); assert.ok(zip(odt));
  assert.match((await officeConvert('note.docx', docx, 'rtf')).subarray(0, 6).toString(), /^\{\\rtf/);
  // Tables as Excel, and every sheet read back.
  const xlsx = await officeConvert('tables.html', Buffer.from(tablesHtml([{ name: '', rows: [['Item', 'Cost'], ['Roof, tiles', '1200'], ['Paint', '80.5']] }])), 'xlsx', 'sheet');
  assert.ok(zip(xlsx)); const sheets = await officeSheets('tables.xlsx', xlsx);
  assert.equal(sheets.length, 1); assert.deepEqual(parseCsv(sheets[0].csv).filter(r => r.some(Boolean)), [['Item', 'Cost'], ['Roof, tiles', '1200'], ['Paint', '80.5']]);
  assert.deepEqual((await officeSheets('plain.csv', Buffer.from('x,y\n1,2\n'))).map(s => parseCsv(s.csv)), [[['x', 'y'], ['1', '2']]]);
  // Pages as slides: a PDF of two pages becomes a presentation.
  const { officeToPdf } = await import('../server/office.ts'), pdf = await officeToPdf('two.html', Buffer.from(noteHtml('Two', '<h1>One</h1><p style="page-break-before:always">Two</p>')));
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-'); const pptx = await officeConvert('slides.pdf', pdf, 'pptx'); assert.ok(zip(pptx) && pptx.length > 5000, 'a .pptx is a zip');
  assert.ok(zip(await officeConvert('slides.pptx', pptx, 'odp')));
  // What does not fit is refused before anything is started.
  assert.throws(() => officeConvert('note.html', Buffer.from('<p>x</p>'), 'pptx'), /cannot be written as \.pptx/); assert.throws(() => officeConvert('t.xlsx', xlsx, 'docx'), /table cannot be written/);
  await assert.rejects(officeConvert('fake.docx', Buffer.from('not a zip at all'), 'odt'), /not a document/);
});
