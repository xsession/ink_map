// What is shown in the documentation, one scene for each GIF or set of pictures.
import fs from 'node:fs';
import path from 'node:path';
import { write } from './letters.mjs';

const button = title => `[...document.querySelectorAll('button')].find(b=>b.title?.startsWith(${JSON.stringify(title)})&&b.offsetParent)`;
const word = (text, within = 'button') => `[...document.querySelectorAll(${JSON.stringify(within)})].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&b.getBoundingClientRect().width)`;
const row = name => `[...document.querySelectorAll('.tree .note')].find(b=>b.title===${JSON.stringify(name)}||b.textContent.trim().startsWith(${JSON.stringify(name)}))`;
/** Write by hand on the canvas; x and y are places in the window. */
async function hand(t, text, x, y, size, speed = 1) { for (const l of write(text, x, y, size, 2)) await t.stroke(l, Math.max(50, l.length * 5) / speed); }
const round = (x, y, a, b, turns = 1.02, wobble = .05) => Array.from({ length: 50 }, (_, i) => { const k = -2 + (i / 49) * Math.PI * 2 * turns, r = 1 + Math.sin(k * 3) * wobble; return [x + a * r * Math.cos(k), y + b * r * Math.sin(k)]; });

const topic = text => `[...document.querySelectorAll('.stage [data-topic]')].find(g=>g.querySelector('text')?.textContent===${JSON.stringify(text)})`;
const HERBS = ['Garden/Herb garden', 'Garden/Basil', 'Garden/Thyme', 'Garden/Mint', 'Garden/Soil', 'Kitchen/Summer drinks', 'Kitchen/Pesto'];
const settings = async (t, group) => { await t.js(`${button('Settings')}.click()`); await t.until(`document.querySelector('.settings')`); await t.js(`[...document.querySelectorAll('.settings-head nav button')].find(b=>b.textContent===${JSON.stringify(group)}).click()`); await t.wait(400); };

export const SCENES = {
  // ---- pictures ----
  first: { scale: 1.5, async run(t) {
    await t.open('Garden/Herb garden'); await t.shot('page');
    await t.open('Garden/Herb garden', { mode: 'canvas' }); await t.key('0'); await t.wait(500);
    await t.open('Garden/Herb garden', { mode: 'both' }); await t.shot('both');
    await t.open('Garden/Herb garden', { mode: 'both', look: 'dense', theme: 'dark' }); await t.shot('dense');
    await t.open('Garden/Overview'); await t.until(`document.querySelector('.base td, .base .cell')`); await t.shot('view');
  } },
  more: { scale: 1.5, async run(t) {
    await t.open('Garden/Year'); await t.until(`document.querySelector('.drawn svg')`);
    await t.note('Garden/Watering'); await t.until(`document.querySelector('.drawn svg')`); await t.shot('machine');
    await t.js(`${word('Tasks')}.click()`); await t.wait(700); await t.shot('tasks');
    await t.open('Garden/Herb garden'); await t.key('M', ['control']); await t.wait(3500); await t.shot('map');
    await t.open('Garden/Herb garden'); await settings(t, 'Look');
    await t.js(`const i=document.querySelector('.settings-head input');i.value='dictionary';i.dispatchEvent(new Event('input'))`); await t.shot('settings-search');
  } },
  phone: { scale: 2, size: [390, 760], notes: HERBS, async run(t) {
    await t.open('Garden/Herb garden', { mode: 'canvas', side: '0' }); await t.key('0'); await t.wait(500); await t.shot('phone-note');
    await t.js(`setTimeout(()=>location.href='/capture.html',10)`); await t.wait(1500); await t.js(`const a=document.querySelector('textarea');a.focus();a.value='Ask the neighbours for mint cuttings';a.dispatchEvent(new Event('input',{bubbles:true}))`); await t.shot('phone-quick');
  } },
  // The page in parts on the canvas, the copies for paper and discs, and the views for a blog, a book, catalogs and discs.
  tools: { scale: 1.5, notes: HERBS, async run(t) {
    const api = (method, url, body) => t.js(`const r=await fetch(${JSON.stringify(url)},{method:${JSON.stringify(method)},headers:{'x-inkmap':'1','content-type':'application/json'},body:${body === undefined ? 'undefined' : JSON.stringify(JSON.stringify(body))}});return r.json()`);
    const side = async name => { if (!(await t.js(`return !!${word(name)}`))) { await t.js(`${word('More')}.click()`); await t.wait(300); } await t.js(`${word(name)}.click()`); };
    const base = path.dirname(t.vault), put = (file, text) => { fs.mkdirSync(path.dirname(path.join(base, file)), { recursive: true }); fs.writeFileSync(path.join(base, file), text); };
    await t.open('Garden/Herb garden');
    // A page in three parts, each a note on the canvas, and a frame of the canvas shown in the page.
    const md = '# Bed plan\n\nThree beds behind the house, planted new every spring.\n\n<!-- note:part0002 -->\n## What goes where\n\n- basil in the sun, by the wall\n- marigolds beside it, against the flies\n- mint in a pot of its own\n\n![[#^frame001]]\n\n<!-- note:part0003 -->\n## To do\n\n- [ ] loosen the soil\n- [ ] sow the basil indoors\n';
    const items = [{ id: 'doc00001', t: 'doc', x: 0, y: 0, w: 400, h: 110 }, { id: 'doc00002', t: 'doc', part: 'part0002', x: 0, y: 150, w: 400, h: 330 }, { id: 'doc00003', t: 'doc', part: 'part0003', x: 440, y: 300, w: 300, h: 150, c: 'yellow' },
      { id: 'frame001', t: 'shape', kind: 'rect', frame: true, label: 'Beds', x: 440, y: 20, w: 300, h: 230, c: 'ink', sw: 1.5 }, { id: 'bed1', t: 'shape', kind: 'rect', x: 470, y: 60, w: 100, h: 130, c: 'green', sw: 2.5, fill: true }, { id: 'bed2', t: 'shape', kind: 'ellipse', x: 610, y: 80, w: 90, h: 90, c: 'orange', sw: 2.5, fill: true }, { id: 'bedc', t: 'card', x: 470, y: 200, w: 240, h: 40, text: 'Basil left, marigolds right', c: 'yellow' }];
    await api('POST', '/api/note', { path: 'Garden/Bed plan', md, board: { version: 1, paper: 'dots', items } });
    await t.open('Garden/Bed plan', { mode: 'both' }); await t.wait(600); await t.key('0'); await t.wait(900); await t.shot('interlock');
    // What the canvas added for the new parts is saved before the window moves on; a window with unsaved work does not let go.
    await t.wait(1500); await t.until(`!/Saving/.test(document.querySelector('.status')?.textContent ?? '')`, 'the note to be saved'); await t.wait(600);
    // Paper and disc copies.
    await t.open('Garden/Basil');
    await t.js(`${button('Note actions')}.click()`); await t.wait(200); await t.js(`${word('Paper copy as QR codes…', '[role=menuitem]')}.click()`); await t.until(`document.querySelector('dialog[open] .paper-sizes')`); await t.wait(900); await t.shot('paper', { crop: 'dialog[open]', pad: 14 });
    await t.js(`document.querySelector('dialog[open] .modal-head button').click()`); await t.wait(200);
    await t.js(`${button('Note actions')}.click()`); await t.wait(200); await t.js(`${word('Disc copy as QR codes…', '[role=menuitem]')}.click()`); await t.until(`document.querySelector('dialog[open] .disc-view')`); await t.wait(1500); await t.shot('disc', { crop: 'dialog[open]', pad: 14 });
    await t.js(`document.querySelector('dialog[open] .modal-head button').click()`); await t.wait(200);
    // A blog: posts as an Astro site keeps them.
    const post = (title, day, cat, draft, body) => `---\ntitle: "${title}"\ndescription: "${body.split(/[.\n]/)[0]}."\npubDate: ${day}\ncategory: "${cat}"\ntags: ["garden", "${cat.toLowerCase()}"]\n${draft ? 'draft: true\n' : ''}readingTime: "3 min"\n---\n\n${body}\n`;
    put('blog/src/content/blog/a-balcony-of-herbs.md', post('A balcony of herbs', '2026-05-12', 'Garden', false, 'Six pots are enough for a summer of cooking.\n\n## What to plant\n\n- basil, in the sun\n- mint, in a pot of its own\n- thyme, where it stays dry\n\nWater in the morning, and pick often: herbs grow bushier for it.'));
    put('blog/src/content/blog/pesto-without-a-recipe.md', post('Pesto without a recipe', '2026-06-03', 'Kitchen', false, 'Basil, oil, nuts, cheese, salt. Taste as you go.'));
    put('blog/src/content/blog/mint-that-took-over.md', post('The mint that took over', '2026-07-20', 'Garden', true, 'A warning about planting mint in open ground.'));
    await api('PUT', '/api/blog', { dir: path.join(base, 'blog') });
    await side('Blog'); await t.until(`document.querySelector('.blog-row')`); await t.js(`[...document.querySelectorAll('.blog-row')].find(b=>b.textContent.includes('balcony')).click()`); await t.until(`document.querySelector('.blog-read h1')`); await t.wait(700); await t.shot('blog');
    // A book in Typst.
    put('book/main.typ', '#set document(title: "A year of herbs", author: "A gardener")\n#set page(paper: "a5", margin: 1.8cm)\n#set heading(numbering: "1.1")\n#set text(size: 11pt)\n\n#align(center)[#text(22pt, weight: "bold")[A year of herbs] \\ #v(6pt) Notes from a balcony]\n#v(1cm)\n#outline(depth: 2)\n#pagebreak()\n\n#import "/chapters/spring.typ": spring\n= Spring\n#spring()\n\n#import "/chapters/summer.typ": summer\n= Summer\n#summer()\n');
    put('book/chapters/spring.typ', '#let spring() = [\n  == Sowing\n  Basil is sown indoors in *March*, in a warm place, and moved out when the nights stay above ten degrees.\n\n  #table(columns: 3, [*Herb*], [*Sow*], [*Out*], [Basil], [March], [May], [Thyme], [April], [May], [Mint], [cuttings], [April])\n\n  == Soil\n  A loose mix with sand keeps the roots dry. $ "water" prop "sun" times "leaf area" $\n]\n');
    put('book/chapters/summer.typ', '#let summer() = [\n  == Watering\n  Water in the morning, at the soil and not on the leaves.\n\n  == Picking\n  Pick the tips, and the plant grows bushier.\n]\n');
    await api('PUT', '/api/book', { dir: path.join(base, 'book') });
    await side('Book'); await t.until(`document.querySelector('.book-page canvas')`, 'the pages of the book'); await t.js(`[...document.querySelectorAll('.book-leaf')].find(b=>b.textContent.includes('spring')).click()`); await t.wait(1200); await t.shot('book');
    // Catalogs of files.
    for (const [f, n2] of [['Holiday 2024/beach.jpg', 4200], ['Holiday 2024/hills.jpg', 3900], ['Holiday 2024/film.mp4', 91000], ['Music/song one.mp3', 6100], ['Music/song two.mp3', 5800], ['Papers/tax 2025.pdf', 240], ['Papers/letter.odt', 31], ['readme.txt', 1]]) put('disc3/' + f, 'x'.repeat(n2));
    put('katalog/.keep', ''); await api('PUT', '/api/katalog', { dir: path.join(base, 'katalog') });
    await api('POST', '/api/katalog/scan', { name: 'Backup disc 3', source: path.join(base, 'disc3'), storage: 'Blue box' }); await api('POST', '/api/katalog/scan', { name: 'Stick', source: path.join(base, 'disc3/Music') });
    await side('Catalogs'); await t.until(`document.querySelector('.katalog-table')`); await t.js(`[...document.querySelectorAll('.katalog [role=tab]')].find(b=>b.textContent==='Statistics').click()`); await t.until(`document.querySelector('.katalog-bar')`); await t.wait(500); await t.shot('catalogs');
    // The disc writer.
    await side('Disc writer'); await t.until(`document.querySelector('.burn-tabs')`); await t.js(`[...document.querySelectorAll('.burn-tabs button')].find(b=>b.textContent.includes('Burn files')).click()`); await t.wait(800); await t.shot('disc-writer');
  } },
  // ---- films ----
  draw: { notes: ['Garden/Balcony', ...HERBS], async run(t) {
    await t.open('Garden/Balcony', { mode: 'canvas' });
    await t.film('draw', async () => {
      await t.say('Write with the pen'); await hand(t, 'balcony', 320, 220, 34, 1.3); await t.wait(300);
      await t.say('Draw roughly and hold still: it becomes clean'); await t.stroke(round(430, 420, 130, 82), 900, 900); await t.wait(500);
      await t.stroke([[600, 420], [640, 418], [690, 423], [740, 419], [790, 421]].flatMap(([x, y], i, a) => i ? Array.from({ length: 8 }, (_, k) => [a[i - 1][0] + (x - a[i - 1][0]) * k / 8, a[i - 1][1] + (y - a[i - 1][1]) * k / 8]) : [[x, y]]), 600, 900); await t.wait(400);
      await hand(t, 'chilli', 830, 408, 28, 1.3); await hand(t, 'pot', 395, 408, 28, 1.3); await t.wait(400);
      await t.say('Scribble over ink to delete it'); const z = Array.from({ length: 60 }, (_, i) => [825 + Math.abs(((i / 59 * 7) % 2) - 1) * 165, 390 + i * .65]); await t.stroke(z, 900); await t.wait(700);
      await t.say(''); await hand(t, 'tomato', 830, 408, 28, 1.3);
    });
  } },
  inklink: { notes: ['Garden/Balcony', ...HERBS], async run(t) {
    await t.open('Garden/Balcony', { mode: 'canvas' }); await hand(t, 'more basil', 420, 330, 34, 3); await t.wait(300);
    await t.film('ink-link', async () => {
      await t.say('Press V and circle the ink'); await t.key('v'); await t.stroke(round(690, 350, 225, 70), 900); await t.wait(600);
      await t.say('Choose Link, then a note'); await t.click(word('Link', '.selbar button')); await t.type('Basil', 90); await t.wait(500); await t.key('Return'); await t.wait(900);
      await t.say('Ctrl+click opens it'); await t.click([610, 350], { mod: ['control'], wait: 1500 });
    });
  } },
  links: { notes: HERBS, async run(t) {
    await t.open('Kitchen/Pesto', { reading: '0', panel: '1' }); await t.js(`document.querySelector('.cm-content').focus()`); await t.key('End', ['control']); await t.type('\n', 5);
    await t.film('links', async () => {
      await t.say('Type [[ and choose a note'); await t.type('The basil comes from the [[', 45); await t.wait(500); await t.type('Her', 160); await t.wait(600); await t.key('Return'); await t.type('.', 40); await t.wait(700);
      await t.say('Ctrl+click opens it'); await t.click(`[...document.querySelectorAll('.cm-wiki')].at(-1)`, { mod: ['control'], wait: 1300 });
      await t.say('Every note lists what points to it'); await t.wait(2200);
    });
  } },
  map: { async run(t) {
    await t.open('Garden/Herb garden');
    await t.film('map', async () => {
      await t.say('Ctrl+M: every note is a picture of its own drawing'); await t.key('M', ['control']); await t.wait(4200);
      await t.say('Drag a note where it belongs; it stays there'); await t.drag([932, 548], [1040, 655], 1100); await t.wait(1800);
    }, { rest: 700, fps: 8 });
  } },
  search: { notes: HERBS, async run(t) {
    await t.open('Garden/Herb garden', { mode: 'canvas' }); await t.wait(9000);
    await t.open('Kitchen/Pesto'); 
    await t.film('search', async () => {
      await t.say('Search finds handwriting too'); await t.click('input[type=search]'); await t.type('twice a week', 90); await t.wait(1600);
      await t.click(`[...document.querySelectorAll('.tree .note, .hits .note, .results button, nav .note')].find(b=>b.textContent.includes('Herb garden'))`, { wait: 1500 }); await t.click(word('Canvas'), { wait: 1600 });
    });
  } },
  now: { notes: HERBS, async run(t) {
    await t.open('Garden/Herb garden');
    await t.film('now', async () => {
      await t.say('Alt+G: choose one thing to do now'); await t.key('G', ['alt']); await t.wait(900); await t.type('Water', 110); await t.wait(500); await t.key('Return'); await t.wait(1300);
      await t.say('It stays on top, with its next small step'); await t.click('.now-bar .step input', { wait: 1500 });
      await t.say('Alt+Q: put a stray thought away'); await t.key('Q', ['alt']); await t.wait(700); await t.type('ask about a rain barrel', 45); await t.key('Return'); await t.wait(1200);
    });
  } },
  mindmap: { notes: ['Garden/Year', ...HERBS], async run(t) {
    await t.open('Garden/Year'); await t.until(`document.querySelector('.drawn svg')`);
    await t.film('mindmap', async () => {
      await t.say('Double-click a mind map to edit it'); await t.click('.drawn svg', { times: 2, wait: 1000 }); await t.until(topic('Summer'));
      await t.say('Tab adds a topic below, Enter one beside it'); await t.click(topic('Summer')); await t.key('Tab'); await t.type('Harvest', 70); await t.key('Tab'); await t.type('Basil', 70); await t.key('Return'); await t.key('Return'); await t.type('Mint', 70); await t.key('Return'); await t.wait(700);
      await t.say('Drag a topic to move it'); const a = await t.box(topic('Turn the soil')), b = await t.box(topic('Winter')); await t.drag(a, b, 1000); await t.wait(900);
      await t.say('Done writes it into the page as a list'); await t.click('.shop .primary', { wait: 1500 });
    });
  } },
  machine: { notes: ['Garden/Watering', 'Garden/Herb garden'], async run(t) {
    await t.open('Garden/Watering'); await t.until(`document.querySelector('.drawn svg')`);
    const b = text => word(text, '.shop button');
    await t.film('machine', async () => {
      await t.say('Open the state machine and choose Try it'); await t.click('.drawn svg', { times: 2, wait: 1200 }); await t.until(b('Try it')); await t.click(b('Try it'), { wait: 900 });
      await t.say('Answer the condition, then send events'); await t.click(`[...document.querySelectorAll('.shop-side fieldset label')].find(l=>l.textContent.includes('has_water')).querySelector('input')`, { wait: 600 }); await t.click(b('DRY'), { wait: 1300 }); await t.click(b('EMPTY'), { wait: 1300 }); await t.click(b('FILLED'), { wait: 1300 });
      await t.say('The log shows which actions ran');
    }, { rest: 2200 });
  } },
  beside: { notes: HERBS, async run(t) {
    await t.open('Garden/Herb garden');
    await t.film('beside', async () => {
      await t.say('Shift+click opens a note beside this one'); await t.click(row('Soil'), { mod: ['shift'], wait: 1800 });
      await t.say('Ctrl+click opens it in a tab'); await t.click(row('Mint'), { mod: ['control'], wait: 1500 }); await t.click(row('Thyme'), { mod: ['control'], wait: 1600 });
    });
  } },
  /** Needs a model: LLAMA is the address of a server that speaks like OpenAI's. */
  dictate: { voice: true, notes: HERBS, async run(t) {
    await t.open('Garden/Basil', { reading: '0' }); await t.js(`document.querySelector('.cm-content').focus();await fetch('/api/speech',{method:'POST',headers:{'x-inkmap':'1'},body:new Blob([])})`); await t.key('End', ['control']); await t.key('Return'); await t.key('Return'); await t.wait(300);
    await t.film('dictate', async () => {
      await t.say('Hold Alt+S and speak'); await t.wait(500);
      t.hold('S', ['alt'], true); await t.until(`document.querySelector('.dictate .said').textContent.startsWith('Speak')`); await t.wait(4500); t.hold('S', ['alt'], false);
      await t.say('Let go: it is written down on this computer'); await t.until(`document.querySelector('.dictate').hidden`); await t.wait(2600);
    });
  } },
  grammar: { notes: ['Garden/Letter', ...HERBS], async run(t) {
    await t.open('Garden/Letter', { reading: '0', grammar: '1', langs: '["en-GB"]' });
    await t.js(`await fetch('/api/ai',{method:'PUT',headers:{'x-inkmap':'1','content-type':'application/json'},body:JSON.stringify({provider:'network',netUrl:${JSON.stringify(process.env.LLAMA ?? 'http://127.0.0.1:1234')}})})`);
    const mark = `document.querySelectorAll('.cm-grammar')`; await t.js(`document.querySelector('.cm-content').focus()`); await t.key('End', ['control']);
    await t.film('grammar', async () => {
      await t.say('Write, and pause for a moment'); await t.type('The seedlings was planted last week and them need water every two day.', 38); await t.until(mark + '.length'); await t.wait(900);
      await t.say('Click a marked place to fix it'); await t.click(mark + '[0]', { wait: 1000 }); await t.click('.cm-fix button', { wait: 700 });
      await t.say('Or press Ctrl+. there'); while (await t.js(`return ${mark}.length`)) { await t.click(`[...${mark}][0]`, { wait: 700 }); await t.key('.', ['control']); await t.wait(500); }
    });
  } },
};
