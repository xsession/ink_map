# Joplin features missing from or weaker in the baseline app (state: 28 December 2026)

Baseline = `inkmap_today.md`, taken as fact ("the app" below). All web pages were read on 2026-12-28. Current stable desktop is 3.7.27 (20 Dec 2026); 3.8.6 (18 Dec 2026) is a pre-release — [GitHub releases](https://github.com/laurent22/joplin/releases). Publication of 3.8 is scheduled for 30 Dec 2026 - 5 Jan 2027 — [Release cycle](https://joplinapp.org/help/about/release_cycle).

Tags: **REAL** = the app has nothing equivalent; **PARTIAL** = something is there but weaker; **DIFFERENCE** = follows from a design choice. The tags are the researcher's judgement against the baseline, not claims from the sources.

## What does each missing feature do, since which version, free / paid / plugin, and is it a real gap?

### Takeaway
The clear gaps are to-dos with alarms, phone apps, sharing and publishing, importers for Evernote/OneNote/Obsidian, built-in Mermaid diagrams, a documented local data API, a terminal client and a plugin directory. Encryption, search, journal, OCR, trash, history, MCP and canvas are already covered or are stronger in the app.

### Cited Findings

**To-dos and reminders**
- **REAL (alarms); PARTIAL (tasks: the app has checkbox tasks and a tasks list).** A whole note can be a "to-do" that is ticked off; notes and to-dos convert into each other; completed ones can be hidden or sorted. Free, desktop and mobile — [To-dos](https://joplinapp.org/help/apps/to-dos).
- **REAL.** An alarm (date and time) can be set on any to-do and fires a system notification on Windows, macOS, Linux and mobile. Free — [Notifications](https://joplinapp.org/help/apps/notifications).
- Search can filter on due dates and completion: `due:`, `type:todo`, `iscompleted:0`; e.g. `-due:day+7` for what falls due within seven days. Free — [Search](https://joplinapp.org/help/apps/search).
- No recurring to-dos were found in the docs or desktop changelog; a plugin, Repeating To-Dos (2,653 downloads), fills this — [plugin stats](https://github.com/joplin/plugins/blob/master/stats.json).

**Phone, tablet, terminal, web**
- **REAL.** Android and iOS/iPad apps, free — [Mobile app](https://joplinapp.org/help/apps/mobile). Mobile has a Rich Text editor (beta in 3.4, tables and code blocks in 3.5) — [3.4 via news](https://joplinapp.org/news/), [3.5](https://joplinapp.org/news/20260111-release-3-5) — built-in drawing with a stylus — [Drawing tool](https://joplinapp.org/help/apps/drawing_tool) — biometric lock and voice typing based on whisper.cpp — [Android changelog](https://joplinapp.org/help/about/changelog/android).
- **REAL (phone capture).** "Scan notebook": photograph several pages into one note on mobile. Capture is free; server handwriting transcription, for search, needs Joplin Cloud, or Joplin Server with the transcription service, version >= 3.5 — [Scan notebook](https://joplinapp.org/help/apps/scan_notebook).
- **PARTIAL (the app runs in a browser over the local network).** Joplin Web runs at app.joplincloud.com, stores notes in the browser and works offline; it can sync with a supported target — [Web app](https://joplinapp.org/help/apps/web). The plans page lists the web app as a feature of the paid Cloud plans — [Plans](https://joplinapp.org/plans/).
- **REAL.** Terminal client: full-screen text interface partly based on Vim, plus one-line commands usable in scripts and cron (`joplin sync`, `import`). Free, installed with npm — [Terminal](https://joplinapp.org/help/apps/terminal), [Sync](https://joplinapp.org/help/apps/sync/).

**Sync and encryption**
- **PARTIAL (the app has WebDAV with three-way merge).** Targets: Joplin Cloud, Nextcloud, S3, WebDAV, Dropbox, OneDrive, local folder; background sync. Free except Joplin Cloud — [Sync](https://joplinapp.org/help/apps/sync/). S3 has existed since 1.0.23x (2020) and left beta in 3.3.1 (Feb 2025) — [Desktop changelog](https://joplinapp.org/help/about/changelog/desktop).
- **PARTIAL.** Attachments can be set to download always or later on demand — [Attachments](https://joplinapp.org/help/apps/attachments).
- **DIFFERENCE / mostly covered.** End-to-end encryption on all apps, with one master password synced across devices; the password cannot be recovered — [E2EE](https://joplinapp.org/help/apps/sync/e2ee). The app's vault encryption, auto-lock and recovery code cover the single-user case. Whether its WebDAV copies are encrypted is not stated in the baseline.
- **Not a gap: the app is ahead.** Per-note locking is in progress in Joplin. 3.8 pre-release changelogs list note-lock work — [Desktop changelog](https://joplinapp.org/help/about/changelog/desktop) — but the source has `featureFlag.noteLock` with default `false` and not public — [settings source](https://github.com/laurent22/joplin/blob/dev/packages/lib/models/settings/builtInMetadata.ts); a developer post said it stays off in public builds until finished — [Forum](https://discourse.joplinapp.org/t/local-note-encryption-week-9-10/50559).
- **Not a gap: the app is ahead.** On stable 3.7, a conflict copies the local note to a Conflict notebook to be compared by hand — [Conflict](https://joplinapp.org/help/apps/conflict). 3.8 pre-release merges non-overlapping edits automatically (on by default) and has a merge view behind an off-by-default flag — [Desktop changelog](https://joplinapp.org/help/about/changelog/desktop), [settings source](https://github.com/laurent22/joplin/blob/dev/packages/lib/models/settings/builtInMetadata.ts).

**Sharing (needs Joplin Cloud or Joplin Server)**
- **REAL (deliberate: one user, no accounts).** Publish a note to a web link that updates with the note; anyone with the link can read it — [Publish note](https://joplinapp.org/help/apps/publish_note). Whole-notebook publishing with internal links came in 3.7 — [3.7](https://joplinapp.org/news/20260831-release-3-7/).
- **REAL (same reason).** Share a notebook with other users, who can read and edit; works with E2EE. Changes arrive by sync — [Share notebook](https://joplinapp.org/help/apps/share_notebook). Read-only sharing ("Can view") needs Teams or Server Business (Cloud since 2.12.9, Jul 2023) — [Plans](https://joplinapp.org/plans/), [Desktop changelog](https://joplinapp.org/help/about/changelog/desktop).
- **REAL (deliberate).** Email to Note: forward mail to a personal address and it becomes a note with the subject as title. Pro and above, not Basic; since 2.12.9 (Jul 2023) — [Email to note](https://joplinapp.org/help/apps/email_to_note), [Desktop changelog](https://joplinapp.org/help/about/changelog/desktop).
- Prices: Basic 2.99 EUR/month (2 GB, 10 MB per file), Pro 5.99 (30 GB, 200 MB), Pro 100 GB 9.99, Teams 7.99 per user (min. 2). Sharing a notebook with others starts at Pro; Basic can take part in one — [Plans](https://joplinapp.org/plans/).
- Apps are AGPL-3.0-or-later; `packages/server` has its own Personal Use License — [LICENSE](https://github.com/laurent22/joplin/blob/dev/LICENSE), [Server licence](https://github.com/laurent22/joplin/blob/dev/packages/server/LICENSE.md).

**Web clipper**
- **PARTIAL (the app has a bookmarklet).** Browser extension that talks to the running desktop app. Six modes: simplified page, complete page as Markdown, complete page as HTML, selection, screenshot, URL. Free — [Clipper](https://joplinapp.org/help/apps/clipper), [popup source](https://github.com/laurent22/joplin/blob/dev/packages/app-clipper/popup/src/App.js). Firefox shows 12,992 average daily users; its last update there was 2023-04-11 — [Mozilla add-ons](https://addons.mozilla.org/firefox/addon/joplin-web-clipper/).

**Import and export**
- **REAL.** Evernote ENEX, one file or a folder: notes, tags, attachments, author, location; to Markdown (colours and fonts lost) or HTML (kept). Desktop and terminal, free — [Import/export](https://joplinapp.org/help/apps/import_export).
- **REAL.** OneNote: added 3.2.3 (Nov 2024) — [Desktop changelog](https://joplinapp.org/help/about/changelog/desktop); takes a ZIP from OneDrive (>= 3.5.1) or `.one`/`.onepkg` from the Windows app (>= 3.5.5) — [Import/export](https://joplinapp.org/help/apps/import_export). The 3.6 release says `.onepkg` also works on Linux and macOS and that handwriting/ink import improved — [3.6](https://joplinapp.org/news/20260505-release-3-6). (The help page still says Windows only; the newer release post conflicts with it.)
- **REAL as a dedicated importer; PARTIAL in practice (the app reads Markdown folders and `[[links]]`).** Obsidian vault import, desktop and CLI, 3.7 — [3.7](https://joplinapp.org/news/20260831-release-3-7/).
- **DIFFERENCE.** JEX: one tar file holding notes, notebooks, tags, times and location without loss, re-importable; also "raw" as a folder. HTML and PDF export for a note, notebook or everything — [Import/export](https://joplinapp.org/help/apps/import_export). The app's plain folders plus full zip serve the same purpose; it lists no HTML export.
- **REAL.** Tagged/accessible PDF export (3.6) — [3.6](https://joplinapp.org/news/20260505-release-3-6).

**Editors and Markdown**
- **PARTIAL (the app has maths, highlights, tables, code; diagrams only through plugins).** Built in: Mermaid diagrams, chemical equations (mhchem), ABC music notation (moved from plugin to core in 3.5), Fountain screenplays, footnotes, `[toc]`, sub/superscript, definition lists, abbreviations, emoji codes, extended tables. Free — [Markdown guide](https://joplinapp.org/help/apps/markdown), [3.5](https://joplinapp.org/news/20260111-release-3-5). The baseline does not say whether footnotes, sub/superscript or a table of contents exist in the app: check.
- **REAL (not in baseline).** Vim and Emacs key modes — [Rich text editor page](https://joplinapp.org/help/apps/rich_text_editor).
- **REAL (not in baseline).** Open a note in an external editor (Ctrl+E) — [External editor](https://joplinapp.org/help/apps/external_text_editor). Low value: the app's notes are plain files any editor can open.
- **REAL (not in baseline).** Several note windows: double-click opens a note in a new window, since 3.3.1 (Feb 2025) — [Desktop changelog](https://joplinapp.org/help/about/changelog/desktop).
- **REAL (not in baseline).** Embedded YouTube videos, and links to a time range in audio, video and PDF (3.6) — [3.6](https://joplinapp.org/news/20260505-release-3-6). The app has synced playback for its own recordings only.
- **REAL (not in baseline).** Multi-language spell check — [Desktop changelog](https://joplinapp.org/help/about/changelog/desktop). The browser's own checker may cover this.

**Organisation, search, OCR**
- **PARTIAL (the app has full text over text, ink, PDFs, pictures).** Search filters: exclude, any, title, body, tag, notebook, created, updated, due, attachment type, source URL, location, with wildcards. Free — [Search](https://joplinapp.org/help/apps/search). The baseline names no search filters.
- **REAL.** Semantic search on the device: a roughly 140 MB local model indexes notes by meaning; results mix with keyword results. Desktop only, not Intel Mac; 3.7, beta, free — [Semantic search](https://joplinapp.org/help/apps/ai_semantic_search), [3.7](https://joplinapp.org/news/20260831-release-3-7/).
- **Mostly covered; one REAL item.** OCR of images and PDFs works offline, desktop only, since 2.14.6 (Jan 2024). It does not support handwriting — [OCR](https://joplinapp.org/help/apps/ocr), [Desktop changelog](https://joplinapp.org/help/about/changelog/desktop). The app's local handwriting search is ahead. Missing: saving a scanned PDF as a new PDF with a selectable text layer (3.6) — [OCR](https://joplinapp.org/help/apps/ocr), [3.6](https://joplinapp.org/news/20260505-release-3-6).
- **REAL (not in baseline).** An attachments screen lists files over all notes with search and delete (added on mobile in 3.6) — [3.6](https://joplinapp.org/news/20260505-release-3-6); attachments no longer used by any note are deleted automatically — [Attachments](https://joplinapp.org/help/apps/attachments).
- **REAL (not in baseline).** Profiles: separate note sets with their own sync, desktop and mobile, since 2.8.2 (Apr 2022); manager screen in 3.5 — [Profiles](https://joplinapp.org/help/apps/profiles), [Desktop changelog](https://joplinapp.org/help/about/changelog/desktop), [3.5](https://joplinapp.org/news/20260111-release-3-5). Up to two instances can run at once, since 3.3.3 (Mar 2025) — [Multiple instances](https://joplinapp.org/help/apps/multiple_instances).

**Automation and extension**
- **PARTIAL (the app has an MCP server; no documented HTTP API in the baseline).** Local REST API with a token for notes, folders, resources, tags, revisions, events and search. Free; needs the desktop app running — [Data API](https://joplinapp.org/help/api/references/rest_api), [Clipper](https://joplinapp.org/help/apps/clipper).
- **REAL (not in baseline).** `joplin://` links open a note, notebook or tag from other programs; 3.7 added `getCurrentNote` and `createNote` — [External links](https://joplinapp.org/help/apps/external_links).
- **REAL.** Plugin directory inside the app, with search, install, updates and "recommended" marks; desktop and Android; iOS only allows recommended plugins — [Plugins](https://joplinapp.org/help/apps/plugins). The app's sandboxed plugins have no store.
- **Not a gap.** Joplin's MCP server and AI chat (3.7) match things the app has. Joplin's chat sees only the open note, does not stream and works only in the Markdown editor — [AI chat panel](https://joplinapp.org/help/apps/ai_chat_panel), [MCP](https://joplinapp.org/help/apps/ai_mcp).

**Areas where Joplin has no lead**
- Whiteboards came in 3.7, desktop only: text cards, notes, files, arrows with labels, groups; stored in the open JSONCanvas format — [Whiteboard](https://joplinapp.org/help/apps/whiteboard). The app's inked canvas is wider; reading and writing JSONCanvas would be the only thing to copy.
- On desktop, freehand drawing needs a plugin — [Drawing tool](https://joplinapp.org/help/apps/drawing_tool).
- Templates, backlinks, graph, outline, journal, favourites and automatic backup are plugins in Joplin (next section) and built into the app.

### Inferences
- Best value for a one-user local app: alarms on tasks, ENEX and OneNote import, Mermaid, search filters, a real clipper extension, and a documented local API.
- Publishing, shared notebooks and email to note rest on Joplin's server; copying them would change what the app is.
- "Not in baseline" means the baseline file does not mention the feature. Each should be checked in the code before it is called missing.

### Gaps
- Version that first had alarms, publishing and the clipper: not traced.
- Chrome clipper user count: the store page led to a consent page and was not opened.
- Voice typing on iOS and home-screen widgets: only undated forum posts found; unconfirmed.

## Which most-downloaded plugins fill needs the app does not cover?

### Takeaway
Most top Joplin plugins supply things the app already has. The popular needs it does not cover are note tabs, Kanban boards, diagrams (Draw.io, PlantUML, mind maps), a watched import folder, editor themes, slides and bibliography links.

### Cited Findings
Counts are the sum of `downloadCount` over all versions in the repository file, last committed 2026-12-27, read 2026-12-28. They are downloads, not installs, so updates may count again. The manifest list holds 473 plugins — [stats.json](https://github.com/joplin/plugins/blob/master/stats.json), [manifests.json](https://github.com/joplin/plugins/blob/master/manifests.json).

| Plugin | Downloads | Need | In the app? |
|---|---|---|---|
| Note Tabs | 85,475 | several notes open in tabs | not in baseline |
| YesYouKan | 40,521 | Kanban boards from notes | no |
| Draw.io | 24,322 | diagram editor | no |
| Editor Themes | 22,214 | 70+ editor themes | not in baseline |
| Combine notes | 19,100 | merge several notes into one | not in baseline |
| Note overview | 18,932 | table of notes from a search and chosen fields | no (closest to a database view) |
| Hotfolder | 15,595 | watch a folder, import new files as notes | no |
| Inline Tag Navigator | 13,677 | tags and tasks in paragraphs, table and Kanban views | partial (tags, tasks list) |
| Admonition | 13,323 | callout boxes | not in baseline |
| PlantUML2 | 11,923 | UML diagrams | no |
| JSheets | 9,525 | spreadsheets in notes | partial (grid editor, sums) |
| Kity Minder / Markmap | 9,164 / 8,658 | mind maps | no |
| Csv Import | 7,858 | CSV to table | not in baseline |
| joplin-excalidraw | 7,387 | Excalidraw drawings | covered by ink canvas |
| Event Calendar | 6,350 | event calendar | partial (journal calendar) |
| Email Plugin | 5,870 | fetch mail as notes | no |
| BibTeX / Zotero Link | 4,903 / 4,387 | citations | no |
| RevealJS Integration | 4,419 | slides from notes | no |
| Repeating To-Dos | 2,653 | recurring tasks | no |
| Frontmatter Overview | 2,296 | tables from front matter | no |
| Joplin Anki Sync | 1,450 | two-way sync with Anki | no |

- Top plugins the app already covers: Rich Markdown 125,811, Quick Links 74,182, Templates 71,601, Outline 70,283, Inline TODO 46,031, Backup 36,367, Table Formatter 35,980, Math Mode 35,737, Favorites 35,036, Inline tags 33,393, Jarvis (AI) 31,582, Joplin Calendar 27,397, Link Graph UI 26,176, Journal 24,389, Conflict Resolution 21,745, Freehand Drawing 18,808, Automatic Backlinks 18,058 — [stats.json](https://github.com/joplin/plugins/blob/master/stats.json).
- Spaced repetition is thin: FSRS Review Calendar has 73 downloads, Recall Vault Daily Review 2 — [stats.json](https://github.com/joplin/plugins/blob/master/stats.json).

### Inferences
- Demand in Joplin is high for tabs and Kanban, moderate for diagrams, low for slides and flashcards. Low counts may also reflect plugin age.

### Gaps
- Active installs per plugin are not published in the files read. A few high-count entries have no current manifest (probably removed) and were left out.

## What did Joplin add during 2026?

### Takeaway
Three stable lines: 3.5 (January), 3.6 (May), 3.7 (31 August). The year brought opt-in AI, whiteboards, live Markdown rendering and better importers; 3.8 is still a pre-release.

### Cited Findings
- **3.5, posted 11 Jan:** ABC notation in core, case-insensitive tags, more reliable WebDAV and S3 sync, profile manager, selecting several notebooks, tables and code blocks in the mobile Rich Text editor — [3.5](https://joplinapp.org/news/20260111-release-3-5).
- **3.6, posted 5 May:** Markdown rendered live in the editor by default, front matter shown as a block, YouTube embeds, media time ranges, much better OneNote import, sync status icon and report, checkbox progress in the note list, accessible PDF export, text layer for OCR'd PDFs, attachments screen on mobile — [3.6](https://joplinapp.org/news/20260505-release-3-6).
- **3.7, posted 31 Aug:** AI chat panel (beta), semantic search (beta), AI functions for plugins, MCP server, whiteboards, Obsidian import, whole-notebook publishing, table editor in Markdown, settings search, post-quantum TLS, first parts of a mobile redesign — [3.7](https://joplinapp.org/news/20260831-release-3-7/).
- AI is off by default; choices are Joplin Cloud AI, any OpenAI-compatible or local server, or Anthropic; desktop only — [AI chat](https://joplinapp.org/help/apps/ai_chat). Joplin Cloud AI is included in all Cloud plans as beta — [Plans](https://joplinapp.org/plans/).
- **14 Nov:** Hookmark support on macOS, needs 3.7.21 — [News](https://joplinapp.org/news/20261114-hookmark). **2 Nov:** security review of Joplin Server with over 50 fixes — [News](https://joplinapp.org/news/20261102-joplin-server-security-review).
- **3.8 pre-release (Nov-Dec), not stable:** automatic merge of non-overlapping edits, conflict view (flag), note lock (flag off), Windows ARM64 build, switching off plugins with known security problems — [Desktop changelog](https://joplinapp.org/help/about/changelog/desktop). Android 3.8: share a note as HTML or PDF, print, notebook icons — [Android changelog](https://joplinapp.org/help/about/changelog/android).

### Inferences
- In 2026 Joplin moved toward features the app already had (canvas, live Markdown, MCP, note lock, merging), so those are not reasons to switch.

### Gaps
- Final contents of 3.8 are unknown until it is published.
- Independent 2026 reviews were searched for, but none was opened and checked; findings rest on Joplin's own pages, source code and repository data.

## Summary: real gap, partial gap or deliberate difference?

### Takeaway
See the tag on each item in the first section; this is the short form.

### Cited Findings
- No new facts here; sources are given with each item above.

### Inferences
- **Real:** task alarms; phone apps; ENEX and OneNote import; built-in diagrams; semantic search; plugin directory; terminal client; Kanban; profiles, several windows, tabs, `joplin://`-style links and Vim keys (check the code for these last ones).
- **Partial:** clipper (bookmarklet only); sync targets (WebDAV only); search filters; local API (MCP only); web access (local network only); Obsidian import; extended Markdown.
- **Deliberate:** publishing, shared notebooks, permissions, email to note, cloud accounts; JEX (plain files and zip instead).
- **The app is ahead:** ink and handwriting search on the device, audio in step with ink, per-note password, three-way merge, assistant undo, built-in templates, journal, backlinks and backups.

### Gaps
- Whether the items marked "not in baseline" exist in the app was not tested; running the app was out of scope.
