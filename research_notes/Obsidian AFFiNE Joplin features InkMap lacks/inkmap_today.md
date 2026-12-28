# What InkMap has today (28 December 2026, working tree, partly uncommitted)

Local-first notes app: Node server on the user's machine, browser client, optional Electron window. One user. No accounts, no cloud, no phone app.

- **Files:** each note is `Name.md` plus `Name.ink.json` in plain folders. Other programs may edit them; a clash makes a copy that can be merged side by side.
- **Ink:** pressure pens (fountain, ball, brush, highlighter), own colours, saved pens, eraser, scratch-out, shapes, ruler-straight lines, laser pointer, making room between lines, handwriting search (local OCR, Latin script), replay of a drawing.
- **Canvas per note:** infinite; cards with Markdown, links between cards, pictures (crop, background), PDF pages to write on, office files printed onto the canvas with LibreOffice, live previews of other notes, saved spots, page colour, paper kinds, export to PDF (A4, A5, Letter), PNG, SVG.
- **Page text:** Markdown with live preview (CodeMirror) or a visual editor (CKEditor), tables with grid editor and sorting, LaTeX maths, highlights, tasks, code blocks, folding headings, sums on "=", paste from Word and the web, attachments of any kind.
- **Links:** `[[Note]]`, `[[Note#Heading]]`, embeds `![[Note]]`, backlinks panel, outline panel, visual map of notes that can be arranged by hand.
- **Organisation:** notebooks as folders, subpages, manual order, favourites, colours, tags (nested, front matter), tasks list, markers list ("important", "question", own ones), templates with variables, journal with calendar.
- **Search:** full text over text, ink, PDF text and text in pictures; find and replace over all notes; quick switcher; command list; own keyboard shortcuts.
- **Sound:** recordings that play back in step with ink and typing; reading aloud with system voices.
- **Safety:** encryption of the whole vault, password per note, auto-lock, recovery code, version history, trash, daily zip backups, WebDAV sync (three-way merge).
- **Import/export:** Word, ODT, RTF, HTML, MHT, Markdown, PDF in; zip of a notebook or everything out; web clipper as a bookmarklet.
- **Extending:** sandboxed plugins (blocks, commands, side panel), assistant with a local or hosted model and an MCP server, skills as notes, undo of the assistant's changes.
- **Not there:** live collaboration, sharing or publishing a page, phone or tablet app (tablets use the browser over the local network), databases over notes, plugin store, graph with filters, slides, page properties editor, spaced repetition, diagrams other than through plugins, importers for other note apps' own formats.
