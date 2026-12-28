/** HTML from other programs (OneNote, Word, web pages) to Markdown. The input is only parsed, never shown. */
const BLOCK = /^(P|DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER|FIGURE|FIGCAPTION|ADDRESS|ASIDE|DL|DT|DD|CENTER|BODY)$/, SKIP = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HEAD|TITLE|META|LINK|SVG|IFRAME|OBJECT|BUTTON|SELECT|NAV|FORM)$/i;
const esc = (s: string) => s.replace(/([\\`*[\]])/g, '\\$1').replace(/(^|\s)([#_])(?=\S)/g, '$1\\$2').replace(/<(?=[a-z/!])/gi, '\\<');

/** `image` stores a picture and returns its new address, or null to leave it out. */
export async function toMarkdown(html: string, image: (src: string) => Promise<string | null>, base = ''): Promise<string> {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const abs = (u: string) => { try { return new URL(u, base || undefined).href; } catch { return u; } };
  const wrap = (s: string, m: string) => { const t = s.trim(); return t ? s.slice(0, s.indexOf(t)) + m + t + m + s.slice(s.indexOf(t) + t.length) : s; };
  const inline = async (n: Node): Promise<string> => {
    if (n.nodeType === 3) return esc((n.nodeValue ?? '').replace(/[\s\u00a0]+/g, ' '));
    if (!(n instanceof HTMLElement) || SKIP.test(n.tagName)) return '';
    if (n.tagName === 'BR') return '\n';
    if (n.tagName === 'IMG') { const s = n.getAttribute('src'), to = s && (await image(/^data:/.test(s) ? s : abs(s))); return to ? `![${esc(n.getAttribute('alt') ?? '').replace(/\s+/g, ' ')}](${to})` : ''; }
    if (n.tagName === 'CODE' || n.tagName === 'KBD') { const t = (n.textContent ?? '').replace(/\s+/g, ' '); return t.includes('`') ? `\`\` ${t} \`\`` : t && `\`${t}\``; }
    if (n.tagName === 'INPUT') return '';
    let s = ''; for (const k of n.childNodes) s += BLOCK.test((k as Element).tagName ?? '') ? ' ' + (await inline(k)) : await inline(k);
    const css = n.style, bold = /^(B|STRONG)$/.test(n.tagName) || /^(bold|[6-9]00)$/.test(css.fontWeight), it = /^(I|EM)$/.test(n.tagName) || css.fontStyle === 'italic';
    // Google Docs wraps everything in <b style="font-weight:normal">.
    if (bold && !/^(normal|400)$/.test(css.fontWeight)) s = wrap(s, '**');
    if (it) s = wrap(s, '*');
    if (/^(S|DEL|STRIKE)$/.test(n.tagName) || /line-through/.test(css.textDecoration)) s = wrap(s, '~~');
    if (n.tagName === 'MARK') s = wrap(s, '==');
    if (n.tagName === 'A') { const to = n.getAttribute('href') ?? '', t = s.trim(); if (t && /^(https?:|mailto:)/i.test(abs(to))) return `[${t.replace(/\n/g, ' ')}](${abs(to).replace(/[()\s]/g, encodeURIComponent)})`; }
    return s;
  };
  const list = async (el: Element, pad: string): Promise<string> => {
    const out: string[] = []; let k = Number(el.getAttribute('start')) || 1;
    for (const li of el.children) {
      // OneNote and Google put nested lists beside the entries instead of inside them.
      if (/^(UL|OL)$/.test(li.tagName)) { out.push(await list(li, pad + '  ')); continue; }
      const box = li.querySelector(':scope > input[type=checkbox], :scope > label > input[type=checkbox], :scope > p > input[type=checkbox]') as HTMLInputElement | null, mark = el.tagName === 'OL' ? `${k++}. ` : '- ' + (box ? (box.hasAttribute('checked') ? '[x] ' : '[ ] ') : '');
      let text = ''; const subs: string[] = [];
      for (const c of li.childNodes) { if (/^(UL|OL)$/.test((c as Element).tagName ?? '')) subs.push(await list(c as Element, pad + ' '.repeat(mark.startsWith('-') ? 2 : mark.length))); else text += (BLOCK.test((c as Element).tagName ?? '') && text.trim() ? ' ' : '') + (await inline(c)); }
      out.push(pad + mark + text.trim().replace(/\n+/g, ' '), ...subs);
    }
    return out.filter(Boolean).join('\n');
  };
  const table = async (t: HTMLTableElement): Promise<string> => {
    const rows: string[][] = [];
    for (const r of t.rows) { const row: string[] = []; for (const c of r.cells) { row.push((await inline(c)).trim().replace(/\s*\n\s*/g, '<br>').replace(/\|/g, '\\|')); for (let k = 1; k < Math.min(c.colSpan, 50); k++) row.push(''); } rows.push(row); }
    const w = Math.max(0, ...rows.map(r => r.length));
    if (!w) return '';
    const line = (r: string[]) => `| ${Array.from({ length: w }, (_, k) => r[k] ?? '').join(' | ')} |`;
    return [line(rows[0]), line(Array(w).fill('---')), ...rows.slice(1).map(line)].join('\n');
  };
  const blocks = async (el: Node): Promise<string[]> => {
    const out: string[] = []; let run = '';
    const flush = () => { const t = run.replace(/[^\S\n]*\n[^\S\n]*/g, '\n').trim(); if (t) out.push(t); run = ''; };
    for (const n of el.childNodes) {
      const tag = (n as Element).tagName ?? '';
      if (SKIP.test(tag)) continue;
      const head = /^H([1-6])$/.exec(tag);
      if (head) { flush(); const t = (await inline(n)).replace(/\s+/g, ' ').replace(/\*\*/g, '').trim(); if (t) out.push('#'.repeat(Number(head[1])) + ' ' + t); }
      else if (tag === 'UL' || tag === 'OL') { flush(); out.push(await list(n as Element, '')); }
      else if (tag === 'PRE') { flush(); const t = (n.textContent ?? '').replace(/\n$/, ''), f = '`'.repeat(Math.max(3, ...[...t.matchAll(/`+/g)].map(m => m[0].length + 1))); out.push(`${f}\n${t}\n${f}`); }
      else if (tag === 'HR') { flush(); out.push('---'); }
      else if (tag === 'BLOCKQUOTE') { flush(); out.push((await blocks(n)).join('\n\n').replace(/^/gm, '> ')); }
      else if (tag === 'TABLE') {
        flush(); const t = n as HTMLTableElement;
        // Pages and mails lay text out in one-cell tables.
        if (t.rows.length === 1 && t.rows[0].cells.length === 1) out.push(...(await blocks(t.rows[0].cells[0]))); else out.push(await table(t));
      } else if (BLOCK.test(tag)) { flush(); out.push(...(await blocks(n))); }
      else if ((n as Element).querySelector?.('p,div,ul,ol,table,h1,h2,h3,pre,blockquote')) { flush(); out.push(...(await blocks(n))); }
      else run += await inline(n);
    }
    flush();
    return out.filter(s => s.trim());
  };
  return (await blocks(doc.body)).join('\n\n').replace(/\n{3,}/g, '\n\n');
}

/** Open a .mht file, a mail-like bundle OneNote exports: its page and its pictures by address. */
export function readMht(raw: Uint8Array): { html: string; parts: Map<string, Blob> } {
  const text = new TextDecoder('latin1').decode(raw), mark = /boundary="?([^";\r\n]+)"?/i.exec(text)?.[1], parts = new Map<string, Blob>();
  let html = '';
  for (const p of mark ? text.split('--' + mark).slice(1) : [text]) {
    const cut = /\r?\n\r?\n/.exec(p);
    if (!cut) continue;
    const head = p.slice(0, cut.index), body = p.slice(cut.index + cut[0].length), get = (k: string) => new RegExp(`^${k}:\\s*(.+)`, 'im').exec(head)?.[1].trim() ?? '';
    const type = get('Content-Type').split(';')[0].toLowerCase(), how = get('Content-Transfer-Encoding').toLowerCase();
    const plain = how === 'base64' ? atob(body.replace(/[^A-Za-z0-9+/=]/g, '')) : how === 'quoted-printable' ? body.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))) : body;
    const bytes = Uint8Array.from(plain, c => c.charCodeAt(0));
    if (type === 'text/html' && !html) { const set = /charset="?([\w-]+)/i.exec(get('Content-Type') + head)?.[1] ?? 'utf-8'; try { html = new TextDecoder(set).decode(bytes); } catch { html = new TextDecoder().decode(bytes); } }
    else for (const k of [get('Content-Location'), get('Content-ID').replace(/^<|>$/g, '')]) if (k) parts.set(k, new Blob([bytes], { type }));
  }
  return { html, parts };
}
