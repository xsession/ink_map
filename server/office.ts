import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { VaultError } from './store.ts';

/** File kinds LibreOffice may open. Formats that are mostly scripts or links are left out. */
const KINDS = new Set(['docx', 'pptx', 'xlsx', 'odt', 'odp', 'ods', 'doc', 'ppt', 'xls', 'rtf', 'csv', 'html', 'pdf']);
/** What each kind of file can be written as. */
const TEXTS = ['docx', 'odt', 'rtf', 'doc'], SHEETS = ['xlsx', 'ods', 'xls', 'csv'], SLIDES = ['pptx', 'odp', 'ppt'];
export const OFFICE_TARGETS = [...TEXTS, ...SHEETS, ...SLIDES];
const PLACES = ['/usr/bin/soffice', '/usr/local/bin/soffice', '/usr/bin/libreoffice', '/opt/libreoffice/program/soffice', '/snap/bin/libreoffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice', 'C:\\Program Files\\LibreOffice\\program\\soffice.exe'];
const first = async (all: string[]) => { for (const p of all) if (await fs.access(p, fs.constants.X_OK).then(() => true, () => false)) return p; return null; };
const run = (file: string, args: string[], ms: number, env = process.env) => new Promise<boolean>(done => {
  const p = execFile(file, args, { timeout: ms, killSignal: 'SIGKILL', maxBuffer: 1 << 20, windowsHide: true, env }, e => done(!e));
  p.stdin?.end();
});

/** Settings of a throwaway profile: no macros, no active content, nothing fetched by a document. */
const item = (at: string, name: string, value: string) => `<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="${name}" oor:op="fuse"><value>${value}</value></prop></item>`.replace('Security/Scripting', at);
const PROFILE = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
${item('Security/Scripting', 'MacroSecurityLevel', '3')}${item('Security/Scripting', 'DisableMacrosExecution', 'true')}${item('Security/Scripting', 'DisableActiveContent', 'true')}${item('Security/Scripting', 'BlockUntrustedRefererLinks', 'true')}
</oor:items>`;

export async function officeReady(): Promise<boolean> { return !!(await first(PLACES)); }
/** What a file really is, by its first bytes, so a script cannot pose as a document. */
function plausible(ext: string, d: Buffer): boolean {
  if (/^(docx|pptx|xlsx|odt|odp|ods)$/.test(ext)) return d.subarray(0, 4).equals(Buffer.from('PK\x03\x04'));
  if (/^(doc|ppt|xls)$/.test(ext)) return d.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex'));
  if (ext === 'rtf') return d.subarray(0, 5).toString() === '{\\rtf';
  if (ext === 'pdf') return d.subarray(0, 5).toString() === '%PDF-';
  return !d.subarray(0, 4096).includes(0);
}
let queue: Promise<unknown> = Promise.resolve();
/** Print an office document to PDF with the LibreOffice installed on this computer. */
export function officeToPdf(name: string, data: Buffer, to: 'pdf' | 'html' = 'pdf'): Promise<Buffer> {
  const job = queue.then(() => convert(name, data, to));
  queue = job.catch(() => {});
  return job as Promise<Buffer>;
}
/**
 * Write a document as another kind of office file: a text as Word, OpenDocument or RTF, a table as Excel, OpenDocument
 * or CSV, slides as PowerPoint or OpenDocument. A page of HTML counts as a text, or with `as: 'sheet'` as a table; a PDF
 * counts as slides, one for each of its pages.
 */
export function officeConvert(name: string, data: Buffer, to: string, as?: string): Promise<Buffer> {
  const ext = /\.([a-z]+)$/i.exec(name)?.[1].toLowerCase() ?? '', kind = ext === 'pdf' ? 'slides' : ext === 'html' ? (as === 'sheet' ? 'sheet' : 'text') : SHEETS.includes(ext) ? 'sheet' : SLIDES.includes(ext) ? 'slides' : 'text';
  if (!(kind === 'text' ? TEXTS : kind === 'sheet' ? SHEETS : SLIDES).includes(to)) throw new VaultError(400, `A ${kind === 'text' ? 'text' : kind === 'sheet' ? 'table' : 'set of slides'} cannot be written as .${String(to).slice(0, 8)}`);
  const job = queue.then(() => convert(name, data, to, ext === 'html' ? (kind === 'sheet' ? 'HTML (StarCalc)' : 'HTML (StarWriter)') : ext === 'pdf' ? 'impress_pdf_import' : undefined));
  queue = job.catch(() => {});
  return job as Promise<Buffer>;
}
/** Every sheet of a spreadsheet as CSV, by the name of the sheet. */
export function officeSheets(name: string, data: Buffer): Promise<{ name: string; csv: string }[]> {
  const job = queue.then(() => convert(name, data, 'csv-all'));
  queue = job.catch(() => {});
  return job as Promise<{ name: string; csv: string }[]>;
}
async function convert(name: string, data: Buffer, to: string, infilter?: string): Promise<Buffer | { name: string; csv: string }[]> {
  const ext = /\.([a-z]+)$/i.exec(name)?.[1].toLowerCase() ?? '';
  if (!KINDS.has(ext) || !plausible(ext, data)) throw new VaultError(415, 'This is not a document that can be read');
  const office = await first(PLACES);
  if (!office) throw new VaultError(501, 'Printing office files needs LibreOffice on the computer where InkMap runs');
  // Prefer memory over disk, since the vault may be encrypted.
  const base = (await fs.access('/dev/shm', fs.constants.W_OK).then(() => true, () => false)) ? '/dev/shm' : tmpdir(), dir = await fs.mkdtemp(path.join(base, 'inkmap-print-'));
  try {
    await fs.mkdir(path.join(dir, 'profile', 'user'), { recursive: true });
    await fs.writeFile(path.join(dir, 'profile', 'user', 'registrymodifications.xcu'), PROFILE);
    await fs.writeFile(path.join(dir, `in.${ext}`), data);
    // The CSV of every sheet: comma, quotes, UTF-8, as shown, and the last word asks for one file for each sheet.
    const target = to === 'html' ? 'html:HTML (StarWriter):EmbedImages' : to === 'csv-all' ? 'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false,-1' : to === 'csv' ? 'csv:Text - txt - csv (StarCalc):44,34,76,1,,0,false,true,false,false,false' : to;
    const args = [`-env:UserInstallation=${pathToFileURL(path.join(dir, 'profile'))}`, '--headless', '--norestore', '--nologo', ...(infilter ? [`--infilter=${infilter}`] : []), '--convert-to', target, '--outdir', dir, path.join(dir, `in.${ext}`)];
    // Where it is available, Bubblewrap takes away the network and everything but this folder.
    const cage = await first(['/usr/bin/bwrap']), home = { ...process.env, HOME: dir, TMPDIR: dir };
    const walls = ['--ro-bind', '/usr', '/usr', '--ro-bind', '/etc', '/etc', ...(await links()), '--ro-bind-try', '/opt', '/opt', '--ro-bind-try', '/var/lib/libreoffice', '/var/lib/libreoffice', '--dev', '/dev', '--proc', '/proc', '--tmpfs', '/tmp', '--bind', dir, dir, '--unshare-all', '--die-with-parent', '--new-session'];
    // Some systems have Bubblewrap but forbid it; then the profile's settings have to do.
    const caged = cage && (await run(cage, [...walls, 'true'], 5000, home));
    if (caged) await run(cage, [...walls, office, ...args], 90_000, home); else await run(office, args, 90_000, home);
    if (to === 'csv-all') {
      const made = (await fs.readdir(dir)).filter(f => /^in(-.*)?\.csv$/i.test(f) && !(ext === 'csv' && f === 'in.csv')).sort(), sheets: { name: string; csv: string }[] = [];
      for (const f of made.slice(0, 60)) sheets.push({ name: f === 'in.csv' ? 'Sheet' : f.slice(3, -4), csv: (await fs.readFile(path.join(dir, f), 'utf8')).slice(0, 4_000_000) });
      if (!sheets.length && ext === 'csv') sheets.push({ name: 'Sheet', csv: data.toString('utf8').slice(0, 4_000_000) });
      if (!sheets.length) throw new VaultError(422, 'LibreOffice could not read this table');
      return sheets;
    }
    const out = await fs.readFile(path.join(dir, 'in.' + to)).catch(() => null);
    if (!out) throw new VaultError(422, to === 'pdf' || to === 'html' ? 'LibreOffice could not print this file' : `LibreOffice could not write this as .${to}`);
    return out;
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}
/** /lib and friends are links into /usr on most systems, real folders on some. */
async function links() {
  const out: string[] = [];
  for (const p of ['/lib', '/lib64', '/bin', '/sbin']) { const l = await fs.readlink(p).catch(() => null); if (l) out.push('--symlink', l, p); else out.push('--ro-bind-try', p, p); }
  return out;
}
