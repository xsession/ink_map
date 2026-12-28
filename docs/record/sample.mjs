// The notes seen in the documentation: a small herb garden. All of it is made up.
import fs from 'node:fs';
import path from 'node:path';
import { ink, write } from './letters.mjs';

let n = 0;
const id = () => `s${(n++).toString(36)}`;
const pen = (text, x, y, size, c = 'ink', w = 4) => write(text, x, y, size).map(l => ({ id: id(), t: 'stroke', tool: 'pen', nib: 'ball', c, w, p: ink(l) }));
const line = (pts, c, w = 4, more = {}) => ({ id: id(), t: 'stroke', tool: 'pen', nib: 'ball', c, w, p: ink(pts), ...more });
const curve = (f, a, z, steps = 40) => Array.from({ length: steps + 1 }, (_, i) => f(a + ((z - a) * i) / steps));
const board = (items, more = {}) => JSON.stringify({ version: 1, paper: 'dots', items, docHidden: true, ...more });
/** A sprig with leaves, standing on x, y. */
function plant(x, y, h, c = 'green', leaves = 4) {
  const stem = t => [x + Math.sin(t * 2.2) * h * .09, y - t * h], out = [line(curve(stem, 0, 1), c)];
  for (let i = 1; i <= leaves; i++) for (const s of [-1, 1]) {
    const [a, b] = stem(i / leaves), l = h * .3 * (1.15 - i / leaves * .5);
    out.push(line([...curve(t => [a + s * l * t, b - l * .55 * t - Math.sin(t * Math.PI) * l * .3], 0, 1, 12), ...curve(t => [a + s * l * (1 - t), b - l * .55 * (1 - t) + Math.sin(t * Math.PI) * l * .22], 0, 1, 12)], c));
  }
  return out;
}
const sun = (x, y, r) => [line(curve(t => [x + r * Math.cos(t), y + r * Math.sin(t)], 0, 6.5), 'orange'), ...Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4 + .2; return line(curve(t => [x + Math.cos(a) * t, y + Math.sin(a) * t], r * 1.35, r * 1.8, 6), 'orange'); })];
const card = (key, x, y, w, h, text, c) => ({ id: key, t: 'card', x, y, w, h, text, c });

export const NOTES = {
  'Garden/Herb garden': [`---
status: growing
started: 2027-03-14
---
# Herb garden

Three beds behind the house. The plan is on the canvas; what each plant needs is in its own note:
[[Basil]], [[Thyme]] and [[Mint]].

> [!tip] Before you plant
> Read [[Soil]] first. Mint goes into a pot, or it takes over.

- [x] Dig the beds
- [ ] Buy a rain barrel @2027-04-10
- [ ] Water the seedlings @2027-04-02 @every 2 days
  - [ ] Fill the can the evening before

One bed takes $1.2 \\times 0.8 \\times 0.3 = 0.288\\,m^3$ of soil. #garden/plan
`, () => board([
    ...pen('My herb garden', 20, 10, 30, 'ink', 5), ...sun(600, 20, 26),
    { id: 'bed1', t: 'shape', kind: 'rect', x: 20, y: 110, w: 180, h: 130, c: 'green', sw: 2.5 }, { id: 'bed2', t: 'shape', kind: 'rect', x: 230, y: 110, w: 180, h: 130, c: 'green', sw: 2.5 }, { id: 'pot', t: 'shape', kind: 'ellipse', x: 455, y: 110, w: 150, h: 130, c: 'orange', sw: 2.5 },
    ...plant(70, 225, 80), ...plant(145, 225, 88), ...plant(280, 225, 52, 'green', 5), ...plant(355, 225, 58, 'green', 5), ...plant(530, 225, 74, 'green', 3),
    ...pen('basil', 78, 272, 17).map(s => ({ ...s, link: 'Garden/Basil', lg: 'lb' })), ...pen('thyme', 285, 272, 17).map(s => ({ ...s, link: 'Garden/Thyme', lg: 'lt' })), ...pen('mint', 495, 272, 17).map(s => ({ ...s, link: 'Garden/Mint', lg: 'lm' })),
    card('why', 690, 110, 230, 80, '**Mint in a pot.** Its roots spread under everything else.', 'orange'), { id: 'e', t: 'edge', from: 'why', to: 'pot', c: 'orange' },
    ...pen('water twice a week', 30, 350, 20, 'blue'),
  ])],
  'Garden/Basil': [`---
status: growing
sun: full
water: 3
---
# Basil

Likes warmth and hates wet feet. Part of the [[Herb garden]].

- [ ] Pinch out the tips @2027-04-20

#garden/herb
`, () => board([...plant(110, 190, 150, 'green', 5), ...pen('basil needs sun', 30, 240, 20), ...sun(270, 60, 24)])],
  'Garden/Thyme': [`---
status: growing
sun: full
water: 1
---
# Thyme

Dry and sunny. Give it sand, see [[Soil]]. Part of the [[Herb garden]].

#garden/herb
`, () => board([...plant(70, 170, 90, 'green', 6), ...plant(130, 170, 110, 'green', 6), ...pen('dry and sunny', 20, 210, 20)])],
  'Garden/Mint': [`---
status: planned
sun: half
water: 4
---
# Mint

In a pot, always. Part of the [[Herb garden]]; good in [[Summer drinks]].

#garden/herb
`, () => board([...plant(90, 150, 100, 'green', 3), line([[40, 150], [140, 150], [125, 215], [55, 215], [40, 150]], 'orange'), ...pen('keep it in a pot', 10, 255, 20)])],
  'Garden/Soil': [`# Soil

| Plant | Sand | Compost |
| --- | --- | --- |
| Basil | 1 | 3 |
| Thyme | 3 | 1 |
| Mint | 1 | 2 |

Clay holds water too long for [[Thyme]].

#garden
`, () => board([...pen('sand', 40, 40, 18, 'orange'), ...pen('compost', 40, 100, 18), ...pen('clay', 40, 160, 18, 'red'), ...[70, 130, 190].map((y, i) => line(curve(t => [t, y + Math.sin(t / 16) * 3], 20, 220), ['orange', 'ink', 'red'][i]))])],
  'Garden/Watering': [`# Watering

The pump in the shed runs by itself. This is how it decides.

\`\`\`statemachine
machine pump
[*] -> resting
state resting @ 5 6 17 6
  entry / valve_close()
  DRY [has_water()] -> watering
state watering @ 44 6 17 8
  entry / valve_open()
  exit / count_litres()
  WET -> resting
  EMPTY / warn() -> stopped
state stopped @ 25 22 17 6
  entry / valve_close()
  FILLED -> resting
\`\`\`

Belongs to [[Herb garden]].
`],
  'Garden/Year': [`# The year in the garden

\`\`\`mindmap
- Garden year
  - Spring {green}
    - Sow [[Basil]]
    - Turn the soil
  - Summer {orange}
    - Water
    - [[Summer drinks]]
  - Autumn {left red}
    - Dry the [[Thyme]]
  - Winter {left blue}
    - Plan the beds
\`\`\`
`],
  'Garden/Overview': [`# All plants

\`\`\`base
filters:
  and:
    - file.hasTag("garden/herb")
views:
  - type: table
    name: Plants
    order:
      - file.name
      - status
      - sun
      - water
\`\`\`
`],
  'Garden/Balcony': ['# Balcony\n', () => board([])],
  'Garden/Letter': ['# Letter to the neighbours\n\n'],
  'Kitchen/Summer drinks': [`# Summer drinks

Lemon, water and a handful of [[Mint]]. Ice last.

- [ ] Try it with [[Basil]]

#kitchen
`, () => board([line([[60, 40], [75, 170], [145, 170], [160, 40]], 'blue'), line(curve(t => [t, 75 + Math.sin(t / 9) * 3], 66, 154), 'blue'), ...plant(130, 70, 60, 'green', 2), ...pen('lemon and mint', 20, 210, 20)])],
  'Kitchen/Pesto': [`# Pesto

Two handfuls of [[Basil]], nuts, oil, cheese. See also [[Summer drinks]].

#kitchen
`],
};
/** Where somebody has put the notes on the map. */
const PLACES = { 'Garden/Herb garden': [0, 0], 'Garden/Basil': [-60, -220], 'Garden/Thyme': [-330, -130], 'Garden/Soil': [-330, 90], 'Garden/Mint': [270, -120], 'Garden/Year': [-560, -20], 'Garden/Watering': [-120, 230], 'Garden/Overview': [-420, 270], 'Kitchen/Summer drinks': [300, 100], 'Kitchen/Pesto': [130, 250] };
/** Notes that only some scenes need. */
const EXTRA = ['Garden/Balcony', 'Garden/Letter'];
export function makeVault(dir, only = Object.keys(NOTES).filter(k => !EXTRA.includes(k))) {
  fs.rmSync(dir, { recursive: true, force: true });
  for (const k of only) {
    const [md, ink] = NOTES[k], f = path.join(dir, k); fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f + '.md', md); if (ink) fs.writeFileSync(f + '.ink.json', ink());
  }
  fs.mkdirSync(path.join(dir, '.inkmap')); fs.writeFileSync(path.join(dir, '.inkmap/map.json'), JSON.stringify(Object.fromEntries(Object.entries(PLACES).filter(([k]) => only.includes(k)))));
}
