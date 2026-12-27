# InkMap

Handwriting-first notes that live as plain files on your own disk.

Every note has a **page** (Markdown) and a **canvas** (ink, cards, images). The
**map** shows all notes as pictures of their own drawings, joined by links.

| Borrowed from | What InkMap takes |
| --- | --- |
| Rnote | Pressure-sensitive pen, highlighter, partial eraser, lasso, shapes, paper patterns |
| Obsidian | Markdown vault, `[[links]]`, backlinks, tags, graph, quick switcher |
| AFFiNE | One note as page or canvas, cards, connectors, notes placed inside notes |
| Joplin | Notebooks, task counts, search, trash, conflict copies |

## Run

Needs Node.js 22.18 or newer and a Chromium-based browser or Firefox.

```bash
npm install
npm start
```

Open http://localhost:4747. Notes go in `~/InkMap`. To use another folder, such as
an existing Obsidian vault:

```bash
npm start -- --vault /path/to/vault
```

### Draw on a tablet

```bash
npm start -- --lan
```

Open the printed `Tablet` link on a device in the same network. The link contains a
key that changes at every start. Traffic is plain HTTP, so use it only on a network
you trust.

## Things to know

- **Hold** at the end of a stroke to turn it into a clean line, box or ellipse.
- **Circle ink** with Select, then choose Link. Ctrl+click opens the link.
- With a finger you move the canvas; the hand button in the toolbar lets it draw.
- The pen's eraser end erases and its side button selects.
- Drag a note from the sidebar onto the canvas to place it there.
- `![[Note]]` on a page shows that note's drawing.

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| V P H E | Select, pen, highlighter, eraser | Ctrl+K | Go to or create a note |
| S T C | Shape, card, connect | Alt+N | New note |
| Space+drag | Move around | Ctrl+M | Map |
| Ctrl+wheel | Zoom | Ctrl+E | Edit or read the page |
| 0 | Fit everything | Ctrl+Z / Ctrl+Shift+Z | Undo, redo on the canvas |

## Files

```
Notebook/Note.md         the page
Notebook/Note.ink.json   the canvas
assets/                  images
.trash/                  deleted notes
.inkmap/map.json         positions of notes you moved on the map
```

There is no built-in sync, but a folder tool such as Syncthing works. If a note
changed on disk while you were editing it, InkMap keeps both versions.

## Limits

- Handwriting is not recognised as text. Give ink a caption to find it by search.
- No PDF import and no encryption.
- Exported SVGs hold cards as embedded HTML, which browsers show but some editors do
  not. Use PNG there.

## Develop

```bash
npm run serve   # server on 4747
npm run dev     # client with live reload, in a second terminal
npm test
npm run build   # typecheck and bundle
```

`server/` is a dependency-free Node server that owns the files. In `src/`, `ink.ts`
is pure geometry, `render.ts` draws, `board.ts` is the canvas, `editor.ts` the page,
`map.ts` the map and `main.ts` ties them together.
