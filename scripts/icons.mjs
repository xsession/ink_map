// Writes src/icons.ts: the drawings of the icons InkMap uses, taken from Lucide (https://lucide.dev, ISC licence).
// Run it after changing the list: node scripts/icons.mjs
import fs from 'node:fs';
import path from 'node:path';

/** InkMap's name for an icon, and the Lucide icon that stands for it. */
const ICONS = {
  // tools of the canvas
  select: 'mouse-pointer-2', pen: 'pen', marker: 'highlighter', eraser: 'eraser', shape: 'shapes', card: 'sticky-note', connect: 'spline', room: 'unfold-vertical', laser: 'flashlight',
  rect: 'rectangle-horizontal', ellipse: 'circle', line: 'slash', arrow: 'move-up-right', fill: 'paint-bucket', paper: 'grid-3x3', finger: 'hand', fit: 'maximize', place: 'map-pin', keep: 'download',
  label: 'captions', extract: 'file-output', crop: 'crop', image: 'image', text: 'type', undo: 'undo-2', redo: 'redo-2',
  // the window
  menu: 'panel-left', plus: 'plus', search: 'search', map: 'waypoints', journal: 'calendar-days', calendar: 'calendar', tasks: 'list-checks', target: 'target', theme: 'sun-moon', links: 'link', more: 'ellipsis',
  open: 'arrow-up-right', close: 'x', prev: 'chevron-left', next: 'chevron-right', command: 'command', gear: 'settings', sync: 'refresh-cw', trash: 'trash-2', lock: 'lock', history: 'history', folder: 'folder',
  filter: 'list-filter', both: 'columns-2', pick: 'chevrons-up-down', import: 'import', minus: 'minus', bell: 'bell', warn: 'triangle-alert', check: 'check',
  // notes and what is in them
  note: 'file', doc: 'file-text', template: 'layout-template', copy: 'copy', clip: 'paperclip', star: 'star', pin: 'pin', tag: 'tag', props: 'sliders-horizontal', views: 'table-properties', table: 'table', list: 'list',
  number: 'hash', qr: 'qr-code', disc: 'disc-3', catalog: 'hard-drive', blog: 'newspaper', book: 'book-open-text', scan: 'scan-line', replace: 'replace', spell: 'spell-check', mind: 'network', states: 'workflow', plugin: 'puzzle',
  // writing
  bold: 'bold', italic: 'italic', underline: 'underline', strike: 'strikethrough', code: 'code', codeblock: 'square-code', numbered: 'list-ordered', quote: 'text-quote', rule: 'minus', h1: 'heading-1', h2: 'heading-2',
  notelink: 'brackets', weblink: 'globe',
  // sound and the assistant
  mic: 'mic', dictate: 'speech', play: 'play', pause: 'pause', stop: 'square', back10: 'rotate-ccw', on10: 'rotate-cw', speak: 'volume-2', ai: 'sparkles', send: 'arrow-up',
};
const root = path.join(import.meta.dirname, '..'), from = path.join(root, 'node_modules/lucide-static/icons');
const rows = Object.entries(ICONS).map(([name, lucide]) => {
  const file = path.join(from, lucide + '.svg');
  if (!fs.existsSync(file)) throw new Error(`Lucide has no icon "${lucide}" (for ${name})`);
  const inner = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(fs.readFileSync(file, 'utf8'))[1].replace(/\s*\n\s*/g, '').replace(/ \/>/g, '/>');
  if (/<(?!\/?(path|circle|rect|line|polyline|polygon|ellipse)\b)/.test(inner) || /\son\w+=|href/i.test(inner)) throw new Error(`"${lucide}" holds more than plain shapes`);
  return `  ${/^\w+$/.test(name) ? name : `'${name}'`}: '${inner}',`;
});
fs.writeFileSync(path.join(root, 'src/icons.ts'), `// Made by scripts/icons.mjs; do not change by hand. The drawings are from Lucide (https://lucide.dev), ISC licence:
// Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2026 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2026.
/** What stands inside the <svg> of each icon, on a grid of 24 by 24. */
export const ICONS: Record<string, string> = {
${rows.join('\n')}
};
`);
console.log(`${rows.length} icons`);
