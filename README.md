# InkMap

Handwriting-first notes that live as plain files on your own disk, encrypted if you
want.

![A note with its page and its canvas side by side](docs/media/both.png)

**[Tutorial](docs/tutorial.md)**: twelve short lessons with recordings · **[How InkMap works](docs/how-it-works.md)**: the ideas behind it, with
diagrams · **[Tour](docs/media/tour.mp4)**: two minutes of video

Every note has a **page** (Markdown) and a **canvas** (ink, cards, images). The
**map** shows all notes as pictures of their own drawings, joined by links.

| Borrowed from | What InkMap takes |
| --- | --- |
| Rnote | Pressure-sensitive pen, highlighter, partial eraser, lasso, shapes, paper patterns |
| Obsidian | Markdown vault, `[[links]]`, backlinks, tags, graph, quick switcher |
| AFFiNE | One note as page or canvas, cards, connectors, notes placed inside notes |
| Joplin | Notebooks, tasks, search, WebDAV sync, encryption, version history, trash |
| Xournal++ | PDF annotation, making room between lines, hold-a-key tools |

## Run

Needs Node.js 22.18 or newer and a current browser. Chromium is the one tested most.

```bash
npm install
npm start
```

Open http://localhost:4747. Notes go in `~/InkMap`. To collect them in another folder, such as a Git
repository or an existing Obsidian vault, choose it in Settings → Notes folder. InkMap remembers it. It saves
files there and leaves commits to you. Your present notes stay where they are; nothing is moved.

To name a folder for one start only:

```bash
npm start -- --vault /path/to/vault
```

## Documentation

The documentation is in [`docs/`](docs/README.md) and is built into a site by a GitHub Action (see [Develop](#develop)).

| | |
| --- | --- |
| **[Tutorial](docs/tutorial.md)** | Twelve short lessons from the first note to an encrypted vault, each with a recording. |
| **[Manual](docs/manual.md)** | Everything InkMap can do, part by part: page and canvas, diagrams, projects, chat, office files, discs, sync. |
| **[How InkMap works](docs/how-it-works.md)** | The ideas behind ink, saving, search, the map, sync and encryption, with diagrams. |
| **[Reference](docs/reference.md)** | The files InkMap keeps, and its limits. |
| [Window of its own](docs/desktop.md) · [Phones and tablets](docs/devices.md) · [Assistant, skills and MCP](docs/assistant.md) · [Plugins](docs/plugins.md) | The parts that have a page of their own. |

## Develop

```bash
npm run serve   # server on 4747
npm run dev     # client with live reload, in a second terminal
npm test
npm run build   # typecheck and bundle
```

`server/` is a small Node server that owns the files. In `src/`, `ink.ts`
is pure geometry, `render.ts` draws, `board.ts` is the canvas, `editor.ts` the page,
`map.ts` the map, `ocr.ts` and `pdf.ts` handwriting and PDFs, and `main.ts` ties them together. `server/tools.ts` has the
tools that the assistant (`assistant.ts`, `ai.ts`) and the MCP server (`mcp.ts`) share. `visual.ts` and `roundtrip.ts` hold the visual
editor, which `wysiwyg/` builds and `public/wysiwyg/` hosts. `mindmap.ts` and `machine.ts` hold what the two kinds of drawings mean,
`mindmapui.ts` and `machineui.ts` their editors, and `stage.ts` what these share.
`dates.ts` shows dates and `prefs.ts` lists the settings that go into a file. `proof.ts` in both
folders checks spelling and grammar; it follows the checker of Chrono. `grammar.ts` marks mistakes while you write. `dictate.ts` listens, `spoken.ts` cuts the sound at pauses and tidies the text, and `server/speech.ts` runs the model in a process of its own. `electron/main.js` is the window, `electron/spell.js` its spell check.

### The documentation site

`docs/` holds the documentation as Markdown, and `mkdocs.yml` says how it becomes a site. On every push to `main` that
touches them, the workflow `.github/workflows/docs.yml` builds the site with MkDocs and puts it on GitHub Pages; for that,
set *Settings → Pages → Source* of the repository to *GitHub Actions* once. To see the site on your own computer:

```bash
pip install -r docs/requirements.txt
mkdocs serve
```

## Licence

The source of InkMap is under the MIT licence. The visual editor is not: vscode-markdown-wysiwyg is under GPL-3.0 and CKEditor 5 under
GPL-2.0 or later. A built copy of InkMap that contains the visual editor may only be passed on under the terms of the GPL, version 3.
Built without the submodule, it contains neither.

QR codes are read with [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT; ZXing-C++ is Apache-2.0) and drawn with uqr (MIT). Books are compiled with
[typst.ts](https://github.com/Myriad-Dreamin/typst.ts) (Apache-2.0), which contains Typst (Apache-2.0).

Some files are ports of programs under the GNU General Public License and keep it: `src/cdimage.ts`, `src/dvdimage/` and `src/bdimage/` from
Disc Image Studio (GPL-3.0-or-later, with a delay table from CDImage by arduinocelentano), and `src/katalog.ts` and
`server/katalog.ts` from Katalog (GPL-2.0-or-later). InkMap as a whole, which contains them, may therefore only be passed on under the terms of the GPL, version 3;
its text is in `LICENSES/GPL-3.0.txt`. The other files stay under MIT, and InkMap without these files and the views that
use them is under MIT alone.

The icons are from [Lucide](https://lucide.dev) (ISC licence); `scripts/icons.mjs` copies the ones InkMap uses into `src/icons.ts`.
The font is [Inter](https://rsms.me/inter/) (SIL Open Font Licence). The layout follows AFFiNE; none of its code or pictures is used.

Dictation uses [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache-2.0) and the model Parakeet Redux by Moondream, after NVIDIA's Parakeet TDT 0.6B
v3 (CC-BY-4.0). The model is downloaded only when you ask for it.
