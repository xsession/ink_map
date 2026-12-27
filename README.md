# InkMap

Handwriting-first notes that live as plain files on your own disk, encrypted if you
want.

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

- **Hold** at the end of a stroke to turn it into a clean line, box or ellipse. Hold
  Shift while drawing for a straight line.
- **Hold a tool key** to borrow that tool; letting go returns to the last one.
- **Circle ink** with Select, then choose Link. Ctrl+click opens the link.
- With a finger you move the canvas; the hand button in the toolbar lets it draw.
- The pen's eraser end erases and its side button selects.
- Drag a note from the sidebar onto the canvas to place it there.
- `![[Note]]` on a page shows that note's drawing. `$x^2$` and `$$…$$` are formulas.
- `- [ ] call Anna @2027-01-31` is a task with a due date. **Tasks** lists all open ones.
- Tables on a page or card have an *Edit table* grid. You can paste cells from a spreadsheet.
- **Alt+P** lists every command. Settings → Shortcuts changes the keys.

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| V P H E | Select, pen, highlighter, eraser | Ctrl+K | Go to or create a note |
| S T C | Shape, card, connect | Alt+N | New note |
| I | Make room between lines | Ctrl+M | Map |
| 1–6 | Saved pens | Ctrl+E | Edit or read the page |
| Space+drag | Move around | Ctrl+Z / Ctrl+Shift+Z | Undo, redo on the canvas |
| Ctrl+wheel | Zoom | 0 | Fit everything |
| Alt+P | All commands | Alt+A | Assistant |
| Ctrl+Shift+F | Find and replace in all notes | Alt+T | Insert a table |

### Tags, templates and journal

- Write `#work/plans` in the text, or use the tag button above a note, which also works for purely handwritten
  notes. `#work` finds `#work/plans` too. Choose a tag in the sidebar to rename it everywhere.
- Notes in the `Templates` folder are templates, drawings included. In the note menu, *Use for new notes in…* makes a
  notebook, or your journal days or weeks, start from one.
- These are filled in: `{{title}}`, `{{date}}`, `{{date:D MMMM YYYY}}`, `{{time}}`, `{{weekday}}`, `{{week}}`, `{{yesterday}}`,
  `{{tomorrow}}` and `{{prompt:Your question}}`, which asks you.
- **Today** opens the note of the day. The calendar beside it shows each day as a picture of its note, with the number of
  tasks due. Click a week number for a weekly note.

### Assistant, skills and MCP

The assistant (Alt+A) answers from your notes, and can sort, summarise and draw. The model can run on this computer
with LM Studio, Ollama or llama.cpp, or be Claude. Other AI programs can use your notes through an MCP server.
See [docs/assistant.md](docs/assistant.md).

### Plugins

Settings → Plugins turns on *Flashcards* (lines written as `question :: answer`) and *Bar chart* (a code block named
`chart`). [docs/plugins.md](docs/plugins.md) explains how to write one, and what protects you.

### PDFs

Drop a PDF on the canvas, or use Insert, and write on it. Its text is searchable. *Export
canvas as PDF* keeps the original pages and adds your ink as vectors; cards are added as
pictures, and anything beside the pages goes on an extra page.

### Handwriting search

Settings → Handwriting downloads a recognition model once (PP-OCRv6 small, 21 MB,
Apache-2.0). After that everything runs offline in your browser. Hungarian letters,
including ő and ű, are in its alphabet. Search ignores accents and forgives small reading
errors. To get text you can edit, select ink and choose *Turn handwriting into text*.

### Encryption

Settings → Encryption encrypts notes, drawings, attachments, history and names with
AES-256-GCM. The key is protected by your password through scrypt.

- **A forgotten password cannot be recovered**, unless you made a recovery key in Settings and still have it.
- The vault locks after 15 minutes without use. Settings changes that.
- It protects the files on disk and on a sync server while the vault is locked. It does
  not protect against someone using your computer while it is unlocked.
- File sizes, the number of files and change times remain visible.
- Older copies in backups, server version history or browser history are not removed.
- The design uses standard building blocks but has not been audited.

### Sync

Settings → Sync connects a WebDAV folder, such as Nextcloud, over HTTPS. Edits to
different lines or different strokes are merged. If both sides changed the same lines,
your version is kept as a conflict copy. A sync that would delete more than half of the
files asks first. Version history and trash stay on each computer.

To join an encrypted vault from a second computer, start with an empty folder:

```bash
npm start -- --vault /path/to/new-folder --no-examples
```

Syncthing and Git also work on the vault folder. Use one method per vault. When Syncthing sets a copy aside because a
note changed on two devices, the sidebar shows it and lets you keep both, choose one or combine the drawings.

## Files

```
Notebook/Note.md         the page
Notebook/Note.ink.json   the canvas
assets/                  images and PDFs
Templates/  Journal/  Skills/   templates, days and weeks, your own skills
.trash/                  deleted notes
.inkmap/                 history, map positions, encryption key file
data/                    everything, when the vault is encrypted
```

Settings for sync and the assistant, with their password and keys in files only you can read, your plugins and the
handwriting model are in `~/.local/share/inkmap`.

## Limits

- Handwriting recognition makes mistakes, more so with joined-up writing. Its makers report
  61% on English handwriting; there is no published figure for Hungarian.
- Password-protected PDFs have to be saved without the password first.
- No audio recording, reminders or layers. Obsidian plugins do not work.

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
tools that the assistant (`assistant.ts`, `ai.ts`) and the MCP server (`mcp.ts`) share.
