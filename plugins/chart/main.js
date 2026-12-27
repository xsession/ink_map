const esc = s => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);

inkmap.block('chart', code => {
  const rows = code.split('\n').flatMap(l => {
    const m = /^(.+?):\s*(-?\d+(?:[.,]\d+)?)\s*(\S*)\s*$/.exec(l);
    return m ? [{ name: m[1].trim(), value: Number(m[2].replace(',', '.')), text: `${m[2]} ${m[3]}`.trim() }] : [];
  });
  if (!rows.length) throw new Error('Write one “Label: number” on each line');
  const t = inkmap.theme, max = Math.max(...rows.map(r => Math.abs(r.value))) || 1;
  const left = Math.min(200, Math.max(...rows.map(r => [...r.name].length)) * 8 + 14), H = rows.length * 34 + 6;
  const bars = rows.map((r, i) => {
    const y = i * 34 + 4, w = Math.abs(r.value) / max * (540 - left);
    return `<text x="${left - 10}" y="${y + 18}" text-anchor="end" fill="${t.text}">${esc(r.name)}</text>`
      + `<rect x="${left}" y="${y}" width="${Math.max(2, w)}" height="26" rx="4" fill="${r.value < 0 ? t.red : t.blue}"/>`
      + `<text x="${left + w + 8}" y="${y + 18}" fill="${t.muted}">${esc(r.text)}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="${H}" viewBox="0 0 640 ${H}" font-family="system-ui, sans-serif" font-size="14">${bars}</svg>`;
});
