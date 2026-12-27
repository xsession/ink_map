// A card moves up a box when you know it and back to the first when you do not.
const DAYS = [0, 1, 3, 7, 16, 35, 90];
const day = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5);
const el = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text }, props);
let known = null, queue = [];

async function collect() {
  known ??= (await inkmap.load()) ?? {};
  const cards = new Map();
  for (const n of await inkmap.notes.list()) {
    if (n.path.startsWith('Templates/')) continue;
    const { md, cards: texts } = await inkmap.notes.read(n.path);
    for (const line of [md, ...texts].join('\n').replace(/```[\s\S]*?(```|$)/g, '').split('\n')) {
      const m = /^\s*(?:[-*+]\s+)?(.+?)\s+::\s+(.+?)\s*$/.exec(line);
      if (m) cards.set(m[1], { q: m[1], a: m[2], path: n.path });
    }
  }
  queue = [...cards.values()].filter(c => (known[c.q]?.due ?? 0) <= day());
  return cards.size;
}
async function answer(card, knew) {
  const box = knew ? Math.min(DAYS.length - 1, (known[card.q]?.box ?? 0) + 1) : 0;
  known[card.q] = { box, due: day() + DAYS[box] };
  if (!knew) queue.push(card);
  await inkmap.save(known);
  next();
}
function next() {
  const card = queue.shift();
  if (!card) { document.body.replaceChildren(el('p', 'Done for today.'), el('button', 'Look for new cards', { onclick: show })); return; }
  const show1 = el('button', 'Show answer', { onclick: () => {
    show1.replaceWith(el('p', card.a), el('button', 'I knew it', { onclick: () => answer(card, true) }), ' ', el('button', 'Not yet', { onclick: () => answer(card, false) }));
    document.querySelector('button').focus();
  } });
  document.body.replaceChildren(el('small', `${queue.length + 1} to go · ${card.path}`), el('h2', card.q), show1);
  show1.focus();
}
async function show() {
  document.body.replaceChildren(el('p', 'Looking for cards…'));
  if (await collect()) next();
  else document.body.replaceChildren(el('p', 'No cards yet. Write a line like this on any page:'), el('p', 'capital of Hungary :: Budapest'));
}
inkmap.panel('Flashcards', show);
inkmap.command('practise', 'Practise flashcards', () => inkmap.openPanel());
