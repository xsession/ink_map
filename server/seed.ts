import type { Item } from '../src/types.ts';
import type { Vault } from './vault.ts';

/** A few linked notes for a brand-new vault. Never touches one that has notes. */
export async function seed(vault: Vault) {
  if ((await vault.index()).notes.length) return;
  const wave: number[] = [];
  for (let i = 0; i <= 60; i++) wave.push(-10 + i * 5.2, 70 + Math.sin(i / 3.2) * 5, 0.35 + 0.3 * Math.sin(i / 9) ** 2);
  const items: Item[] = [
    { id: 'title', t: 'card', x: -20, y: -20, w: 320, h: 80, c: 'ink', text: '# Start drawing\nPick the pen and write anywhere.' },
    { id: 'wave', t: 'stroke', tool: 'pen', c: 'blue', w: 5, p: wave },
    { id: 'hold', t: 'card', x: 400, y: -40, w: 260, h: 90, c: 'orange', text: '**Draw and hold** to turn a rough line, box or circle into a clean one.' },
    { id: 'lasso', t: 'card', x: 400, y: 130, w: 260, h: 90, c: 'green', text: '**Circle some ink** with Select, then link it to a note. It shows up in the map.' },
    { id: 'p1', t: 'note', x: 0, y: 170, w: 240, h: 170, note: 'Linking notes' },
    { id: 'e1', t: 'edge', from: 'title', to: 'hold', c: 'orange' },
    { id: 'e2', t: 'edge', from: 'title', to: 'lasso', c: 'green' },
  ];
  await vault.create('Welcome', `# Welcome to InkMap

Every note has two sides: a **page** for typing and a **canvas** for handwriting.
Switch between them at the top, or show both.

- [ ] Write something by hand on the canvas
- [ ] Open the map to see how notes connect
- [ ] Read [[Linking notes]]

#start
`, { version: 1, paper: 'dots', items, docHidden: true });
  await vault.create('Linking notes', `# Linking notes

Type \`[[\` to link to another note, like [[Welcome]]. A link to a note that
does not exist yet creates it when you open it.

Put a note's drawing inside a page with \`![[Welcome]]\`:

![[Welcome]]

Tags such as #start group notes in the sidebar.
`);
}
