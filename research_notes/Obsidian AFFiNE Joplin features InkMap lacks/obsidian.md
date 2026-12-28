# Obsidian: features InkMap lacks (state as of 28 December 2026)

Conventions. **Real** = InkMap has nothing. **Partial** = something is there, stated in the row. **Deliberate** = follows from InkMap's local, single-user, ink-first design. "Baseline" = `inkmap_today.md`. "Source check" = a quick read-only text search of InkMap's `src/`, `server/`, `electron/` for features the baseline does not mention. It did not cover `wysiwyg/` (the CKEditor bundle), so it is good evidence, not proof. The gap verdicts are this researcher's judgement; the Obsidian facts are cited. Most pages were read through a summarising fetch tool, so wording is paraphrased.

## What does each missing feature do, since which version, and is it core, paid or community? (with gap verdicts)

### Takeaway
The largest gaps are Bases (editable database views over note properties), the typed Properties editor under it, phone apps with quick and voice capture, and Publish/shared vaults. Around these sit many small, free core text features (block links, callouts, Mermaid, aliases, hover preview, split panes). Obsidian itself still has no live co-editing and no built-in PDF annotation.

### Cited Findings

**A. Structured data: Properties and Bases (core, free)**

| Feature | What it does | Since / status | Gap |
|---|---|---|---|
| Properties editor | Form on top of YAML front matter. Types: text, list, number, checkbox, date, date & time, tags. A type applies to that name across the vault. No nested properties, no bulk edit in the Properties view — [Help](https://obsidian.md/help/properties) | 1.4, Aug 2023 — [Roadmap](https://obsidian.md/roadmap/) | Partial: front matter tags are read; baseline says no page properties editor |
| Date/time picker, rename across vault | Calendar and time list for date properties; date format, first weekday, 24-hour settings — [1.16.2](https://obsidian.md/changelog/2026-12-22-desktop-v1.16.2/). Property rename from the Properties view — [Help](https://obsidian.md/help/properties) | Picker 1.16, Dec 2026 | Real |
| Bases | Views that edit, sort and filter notes by property. Data stays in the Markdown files; the view is a `.base` file or a code block in a note — [Help](https://obsidian.md/help/bases) | 1.9, Aug 2025 — [Roadmap](https://obsidian.md/roadmap/) | Real (baseline: no databases over notes). Table sorting in a page is not the same thing |
| Bases layouts | Table, list, cards, kanban, map — [Help](https://obsidian.md/help/bases) | List and map 1.10 (Nov 2025); kanban 1.14 (Oct 2026) — [Roadmap](https://obsidian.md/roadmap/) | Real |
| Bases filters, formulas, summaries | and/or/not filters for all views or one view; computed columns; summaries such as average, sum, median, earliest, filled, unique; grouping; row limit; `this` refers to the embedding note or, in the sidebar, the active note — [Syntax](https://obsidian.md/help/bases/syntax) | Grouping, summaries and plugin API 1.10; search inside a base 1.12 — [Roadmap](https://obsidian.md/roadmap/) | Real. Only sums on "=" exist, within one page |

**B. Linking, reading and writing (core, free)**

| Feature | What it does | Since | Gap |
|---|---|---|---|
| Block links and block embeds | `[[Note#^id]]` points to one paragraph, list item or quote; `![[Note#^id]]` embeds it — [Links](https://obsidian.md/help/links), [Syntax](https://obsidian.md/help/obsidian-flavored-markdown) | 0.9.5, Oct 2020 — [Roadmap](https://obsidian.md/roadmap/) | Partial: heading links and whole-note embeds exist; source check found no block IDs |
| Aliases | Extra names for a note, usable in links — [Links](https://obsidian.md/help/links) | 0.9.16, Nov 2020 — [Roadmap](https://obsidian.md/roadmap/) | Partial: `[[Note\|text]]` display text works; no alias property found |
| Unlinked mentions | Backlinks pane also lists places that name the note without linking — [Core plugins](https://obsidian.md/help/plugins) | Start version not confirmed | Partial: backlinks panel exists; none found in source |
| Outgoing links pane | All links from the active note — [Core plugins](https://obsidian.md/help/plugins) | 0.12.4, May 2021 — [Roadmap](https://obsidian.md/roadmap/) | Real, small |
| Hover page preview | Shows a linked note on hover — [Links](https://obsidian.md/help/links) | Core plugin; start version not confirmed | Real (none found in source) |
| Graph with filters | Search filter, tags, attachments, orphans, colour groups by query, force settings, time-lapse, local graph with depth — [Graph](https://obsidian.md/help/plugins/graph) | Local graph 0.8.3; filters 0.9.0; groups 0.11.0 — [Roadmap](https://obsidian.md/roadmap/) | Partial: a hand-arranged note map exists, which this automatic graph does not offer; no filters |
| Callouts | `> [!note]` coloured boxes — [Syntax](https://obsidian.md/help/obsidian-flavored-markdown) | 0.14.0, Mar 2022 — [Roadmap](https://obsidian.md/roadmap/) | Real (none in source outside `wysiwyg/`) |
| Mermaid diagrams | Flowcharts and similar from a code block; since 1.15 themed, with zoom and pan — [Changelog](https://obsidian.md/changelog/) | 0.7.6, Jul 2020; redone 1.15, Nov 2026 — [Roadmap](https://obsidian.md/roadmap/) | Real in core (baseline: diagrams only through plugins) |
| Footnotes and footnotes view | `[^id]`; a pane lists them — [Syntax](https://obsidian.md/help/obsidian-flavored-markdown), [Core plugins](https://obsidian.md/help/plugins) | Syntax 0.5.1 — [Roadmap](https://obsidian.md/roadmap/) | Real (none found in source) |
| `%%comments%%` | Text hidden in reading view — [Roadmap](https://obsidian.md/roadmap/) | 0.10.12, Feb 2021 | Real, small |
| Slash commands | Type `/` for a command — [Core plugins](https://obsidian.md/help/plugins) | 0.12.17, Oct 2021 — [Roadmap](https://obsidian.md/roadmap/) | Partial: command list exists; no `/` menu found |
| Note composer | Merge notes, or extract a part into a new note — [Core plugins](https://obsidian.md/help/plugins). Merge of several selected notes since 1.16 — [1.16.2](https://obsidian.md/changelog/2026-12-22-desktop-v1.16.2/). Links in extracted text are corrected since 1.13 — [1.13.0](https://obsidian.md/changelog/2026-05-28-desktop-v1.13.0/) | 0.12.6, Jun 2021 — [Roadmap](https://obsidian.md/roadmap/) | Real (only conflict-copy merging in baseline) |
| Tabs, split panes, stacked tabs, pop-out windows, saved workspaces | Several notes side by side; named layouts | Splits 0.5.0, workspaces 0.9.3, pop-outs 0.15, tabs 1.0 — [Roadmap](https://obsidian.md/roadmap/) | Real as far as the source check shows; live previews of other notes on the canvas partly fill it |
| Default template for blank notes | Applied to any new blank note, including from unresolved links — [1.16.2](https://obsidian.md/changelog/2026-12-22-desktop-v1.16.2/) | 1.16, Dec 2026 | Partial: templates with variables exist |
| Bookmarks | Saved notes, headings, searches — [Core plugins](https://obsidian.md/help/plugins) | 1.2, Mar 2023 — [Roadmap](https://obsidian.md/roadmap/) | Partial: favourites and canvas saved spots exist; no saved searches in baseline |
| Slides | Note as a presentation — [Core plugins](https://obsidian.md/help/plugins) | Start version not confirmed | Real (baseline). Laser pointer already exists |
| Word count, random note, unique (time-coded) note | Small core plugins — [Core plugins](https://obsidian.md/help/plugins) | Random note 0.5.2 — [Roadmap](https://obsidian.md/roadmap/) | Real, small |
| Vim mode | Vim keys in the editor | 0.5.0, May 2020 — [Roadmap](https://obsidian.md/roadmap/) | Real, niche. Not found in source |
| CSS snippets and community themes | User styling | Themes 0.6.3; snippets 0.9.18 — [Roadmap](https://obsidian.md/roadmap/) | Probably real; not in baseline, not confirmed in source |
| Web viewer | Web links open inside the app — [Core plugins](https://obsidian.md/help/plugins) | 1.8, Dec 2024 — [Roadmap](https://obsidian.md/roadmap/); mobile 1.15.1 — [Changelog](https://obsidian.md/changelog/) | Real; hard in a browser client |

**C. Search (core, free)**

| Feature | What it does | Since | Gap |
|---|---|---|---|
| Operators | `file:`, `path:`, `content:`, `tag:`, `line:`, `block:`, `section:`, `task-todo:`, `[property:value]`, OR, exclusion, regex — [Search](https://obsidian.md/help/plugins/search) | Start versions not confirmed | Partial: full-text search is broader (see below), but no operators are listed in the baseline |
| Saved query inside a note | A `query` code block shows live results — [Search](https://obsidian.md/help/plugins/search) | 0.10.2, Dec 2020 — [Roadmap](https://obsidian.md/roadmap/) | Real |
| Relevance order, accents ignored | "cafe" finds "café" | 1.15.1, Nov 2026 — [Roadmap](https://obsidian.md/roadmap/) | Not confirmed either way for InkMap |

**D. Canvas (core, free, since 1.1, Dec 2022 — [Roadmap](https://obsidian.md/roadmap/))**

- Cards hold text, notes (optionally narrowed to a heading or block), media, live web pages and bases. Named groups can have a background image. Connections have labels, colours and none/one/two-way arrows. There is align, distribute and arrange-in-grid, read-only mode, and embedding a canvas in a note — [Canvas](https://obsidian.md/help/plugins/canvas). **Partial.** InkMap's canvas has cards, links, pictures, PDFs and note previews. Clear lacks against the baseline: live web page cards and database cards. Named groups, link labels and align/distribute are not mentioned in the baseline and were not confirmed.
- Files use the open JSON Canvas format — [Canvas](https://obsidian.md/help/plugins/canvas); published March 2024 — [Roadmap](https://obsidian.md/roadmap/). **Real, interoperability only:** the baseline lists no `.canvas` import or export.
- Obsidian's canvas export is PNG, desktop only — [Canvas](https://obsidian.md/help/plugins/canvas). InkMap is **ahead** (PDF, PNG, SVG).

**E. Mobile (free iOS and Android apps since July 2021 — [Roadmap](https://obsidian.md/roadmap/))**

| Feature | What it does | Since | Gap |
|---|---|---|---|
| Phone and tablet apps | Work on a vault on the device | Jul 2021; native look on phones 1.16; iPad native look still in progress — [Roadmap](https://obsidian.md/roadmap/) | Real. Browser over the local network needs the PC to be on |
| Quick Capture | Note from lock screen, widget, Control Center or Shortcuts without waiting for the vault; target can be a new, daily or chosen note — [Changelog](https://obsidian.md/changelog/) | iOS 1.14, Oct 2026; Android 1.16, Dec 2026 — [Roadmap](https://obsidian.md/roadmap/) | Real |
| Voice Capture | Live transcription, optional audio kept. iOS needs iOS 26 — [Changelog](https://obsidian.md/changelog/). Android 13+; 22 more languages (page names Indonesian, Turkish, Vietnamese and Polish among them) — [1.16.2 mobile](https://obsidian.md/changelog/2026-12-22-mobile-v1.16.2/) | iOS 1.15, Android 1.16 | Partial: InkMap records and syncs sound with ink, but baseline has no speech-to-text |
| Scan to PDF or images | Phone camera scanner — [1.16.2 mobile](https://obsidian.md/changelog/2026-12-22-mobile-v1.16.2/) | 1.16, Dec 2026 | Partial or real: no camera scanning in baseline; text in pictures is searchable |
| Drawing | Pen, marker, eraser; saved as an image. Stylus support not mentioned — [1.16.2 mobile](https://obsidian.md/changelog/2026-12-22-mobile-v1.16.2/) | 1.16, Dec 2026 | No gap: InkMap is far ahead |
| Share sheet, widgets, Siri/Shortcuts | Send from other apps to a chosen vault, folder and template; home and lock screen widgets | Widgets, Siri 1.11 (Jan 2026); share sheet 1.13 (Jul 2026) — [Roadmap](https://obsidian.md/roadmap/) | Real |

**F. Sync, sharing, publishing**

| Feature | What it does | Status | Gap |
|---|---|---|---|
| Obsidian Sync | End-to-end encrypted sync, version history, shared vaults. From $4/user/month billed yearly, $5 monthly — [Pricing](https://obsidian.md/pricing). Standard: 1 vault, 1 GB, 5 MB per file, 1 month history. Plus: 10 vaults, 10-100 GB, 200 MB per file, 12 months. Unlimited devices — [Plans](https://obsidian.md/help/sync/plans) | Paid; Dec 2020 — [Roadmap](https://obsidian.md/roadmap/) | Partial / deliberate: WebDAV sync with three-way merge plus vault encryption, no hosted service |
| Shared vaults | Up to 20 users, each paying for Sync. Same rights as the owner except inviting. **No live co-editing**; changes merge at sync — [Collaborate](https://obsidian.md/help/sync/collaborate) | Paid; 0.14.10, May 2022 — [Roadmap](https://obsidian.md/roadmap/) | Real / deliberate (one user) |
| Live multiplayer | Not in Obsidian yet: "Multiplayer" is Planned — [Roadmap](https://obsidian.md/roadmap/); the survey page says collaboration is planned for 2027 — [Survey](https://obsidian.md/2026/) | Not shipped | **Not a gap against Obsidian** |
| Publish | Chosen notes become a website with graph and text search, $8/site/month yearly, $10 monthly — [Pricing](https://obsidian.md/pricing). Custom domain, permalinks, SEO, collaborators — [Publish](https://obsidian.md/help/publish). Passwords cover the whole site, not single notes — [Security](https://obsidian.md/help/publish/security). 50 MB per file, plain-text search only, few community plugins — [Limits](https://obsidian.md/help/publish/limitations). Canvas and Bases are not supported yet (Planned) — [Roadmap](https://obsidian.md/roadmap/) | Paid; Sep 2020 | Real (baseline). A static website export would be the local equivalent |
| Headless client | Sync and Publish from the command line with no desktop app; Node 22+; open beta — [Headless](https://obsidian.md/help/headless) | Feb 2026 — [Roadmap](https://obsidian.md/roadmap/) | Mostly deliberate: InkMap is already a server |

**G. Web Clipper and import (free, official)**

- Web Clipper is an extension for Chromium browsers, Edge, Firefox (also mobile) and Safari (macOS, iOS, iPadOS). It has per-site templates, variables, filters and logic, a page highlighter, a reader view, and Interpreter (plain-language prompts over the page) — [Help](https://obsidian.md/help/web-clipper). Highlights reappear when the page is revisited and export to JSON — [Highlighter](https://obsidian.md/help/web-clipper/highlight). Launched Nov 2024; template logic Feb 2026; Reader Mar 2026 — [Roadmap](https://obsidian.md/roadmap/). **Partial:** InkMap has a bookmarklet. Its own source contains a message that a website may not allow clipping, a limit an extension would normally avoid (the last clause is inference).
- The Importer reads Notion, Airtable, OneNote, Evernote, Apple Notes, Apple Journal, Google Keep, Bear, Craft, Roam, Logseq, Samsung Notes, Tomboy/Gnote, plus HTML, CSV, Markdown and Textbundle — [Help](https://obsidian.md/help/import). It is an official plugin, launched July 2023 — [Roadmap](https://obsidian.md/roadmap/). **Partial:** InkMap reads Word, ODT, RTF, HTML, MHT, Markdown and PDF, but no other note app's format.

**H. Automation and extension**

| Feature | What it does | Status | Gap |
|---|---|---|---|
| CLI | Files, search, links, properties, tasks, tags, templates, bases, history, sync, publish, plugins, developer commands. Needs the app running (starts it if closed) — [CLI](https://obsidian.md/help/cli) | Free; 1.12, Feb 2026 — [Roadmap](https://obsidian.md/roadmap/) | Partial: MCP server and local HTTP API cover agents, no shell command in baseline |
| URI scheme | `obsidian://` open, new (append/prepend, under a heading), daily, unique, search, capture; x-callback-url — [URI](https://obsidian.md/help/uri). Confirmation prompts came in 1.13 — [1.13.0](https://obsidian.md/changelog/2026-05-28-desktop-v1.13.0/); the dialog was removed again in August — [1.13.6](https://obsidian.md/changelog/2026-08-10-desktop-v1.13.6/) | Free; 0.8.15, Sep 2020 | Real for a system-wide link scheme |
| Plugin and theme store | In-app directory; each version scanned, with a safety scorecard; permission disclosure announced but not shipped at the May post — [Blog](https://obsidian.md/blog/future-of-plugins/) | Site May 2026 | Partial: sandboxed plugins, no store (baseline). InkMap's sandbox is a deliberate difference |
| MCP | Obsidian's own MCP is only "Active" (in work); official agent skills shipped Nov 2026 — [Roadmap](https://obsidian.md/roadmap/) | Not shipped | No gap: InkMap already has an MCP server and assistant |
| Open one Markdown file from outside the vault | "Open with" integration, macOS Quick Look — [1.14.4](https://obsidian.md/changelog/2026-10-05-desktop-v1.14.4/) | 1.14, Oct 2026 | Real, small |
| Attachment cleanup | Offer to delete attachments with their note — [1.12.4](https://obsidian.md/changelog/2026-02-27-desktop-v1.12.4/) | 1.12, Feb 2026 | Not confirmed for InkMap |

**I. Where InkMap is already ahead (so not gaps)**
- PDF annotation is still only Planned in Obsidian — [Roadmap](https://obsidian.md/roadmap/). InkMap writes on PDF pages.
- Obsidian has no built-in AI — [Survey](https://obsidian.md/2026/). InkMap has an assistant.
- The core plugin list contains no handwriting search, find-and-replace over all notes, reading aloud, tasks list or calendar journal — [Core plugins](https://obsidian.md/help/plugins). InkMap has all of these (baseline).
- Multi-colour highlights came to Obsidian only in 1.14, six colours via an emoji prefix inside `==…==` — [1.14.4](https://obsidian.md/changelog/2026-10-05-desktop-v1.14.4/). The baseline says InkMap has highlights; whether typed text offers several colours was not checked. If it does not read the emoji prefix, coloured highlights from an Obsidian vault would show the emoji (inference).

### Inferences
- Ranked by breadth of use and fit: (1) Properties editor plus table/kanban/calendar views, (2) phone capture, at least an installable web app that queues notes, (3) block links, aliases, unlinked mentions, hover preview, (4) callouts, Mermaid, footnotes, (5) browser extension with templates, (6) static site export, (7) importers, (8) graph filters, (9) split view.
- Usage supports that order. About two in three survey respondents regularly use Backlinks, Search and Properties; Bases is about as common as Tags and twice as common as Graph view — [Survey](https://obsidian.md/2026/). 85% use Obsidian on both desktop and mobile — [Survey](https://obsidian.md/2026/). The sample is self-selected and engaged (the page says so).
- Sharing splits users: about half collaborate or want to, few do; 449 respondents already publish, about a third want to, about half are not interested — [Survey](https://obsidian.md/2026/).
- `.base` files and the emoji highlight syntax matter for people who open an existing Obsidian vault in InkMap.

### Gaps
- Items marked "source check" rest on a text search, not on running the app. `wysiwyg/` was not searched and may offer footnotes or similar.
- Exact start versions of unlinked mentions, page preview, slides and search operators were not found.
- The pricing page shows only the starting Sync price; the Plus price was not on the pages read.
- The Headless page does not say whether a paid plan is needed; it drives Sync and Publish, which are paid.
- The survey page gives no list of requested features, and mixes 3,785 and 3,801 as respondent totals.

## Which of the most installed community plugins fill needs the app does not cover?

### Takeaway
Of the most downloaded plugins, the ones pointing at real InkMap gaps are database/query tools (Dataview), rich task management (Tasks, TaskNotes), Kanban, scripted templates and capture (Templater, QuickAdd), Git, and flashcards. Several others (Excalidraw, Calendar, Omnisearch, Remotely Save, Copilot) cover needs InkMap largely meets.

### Cited Findings
All counts are cumulative **downloads**, not active users, from Obsidian's own [community-plugin-stats.json](https://raw.githubusercontent.com/obsidianmd/obsidian-releases/HEAD/community-plugin-stats.json), read 28 December 2026, 00:47 UTC (last commit 00:14 UTC that day; 12,300 entries). [ObsidianStats](https://www.obsidianstats.com/most-downloaded) shows the same order for the top 25 with near-identical numbers. Function descriptions are general knowledge unless linked. "Updated" is the date in the statistics file.

**Pointing at a gap**

| Rank | Plugin | Downloads | Updated | Need | InkMap |
|---|---|---|---|---|---|
| 2 | Templater | 6,470,606 | 2026-11-09 | Templates with scripts and prompts | Partial: templates with variables |
| 3 | Dataview | 5,580,195 | 2025-04-07 | Queries over notes and properties | Real (Bases now covers much of it in core) |
| 5 | Tasks | 4,845,626 | 2026-12-27 | Due dates, repeats, task queries | Partial: tasks list with due dates (`@2026-12-31`, source check); no repeats found |
| 6 | Git | 3,681,022 | 2026-12-18 | Commit and push the vault | Partial: history, backups, WebDAV |
| 10 | TaskNotes | 3,094,661 | 2026-12-08 | One note per task, with views | Real |
| 11, 19 | Style Settings; Minimal Theme Settings | 2,955,395; 1,946,033 | 2024-08-24; 2026-07-31 | Theme adjustment | Real, low priority |
| 12 | Kanban | 2,914,831 | 2024-05-31 | Markdown boards | Real (Bases kanban is now core) |
| 13 | QuickAdd | 2,505,473 | 2026-12-25 | One-key capture and macros | Partial |
| 18 | Importer (official) | 2,022,344 | 2026-11-12 | Moving in from other apps | Partial, see G |
| 22 | Linter | 1,363,157 | 2026-10-31 | Tidies Markdown | Real, niche |
| 23 | Smart Connections | 1,306,250 | 2026-08-06 | Related notes by meaning | Real as far as baseline shows (assistant, but no semantic search named) |
| 29 | Advanced Canvas | 1,080,680 | 2026-12-19 | More canvas shapes, presentations | Partial |
| 30 | Admonition | 1,039,833 | 2026-10-19 | Callout boxes | Real |
| 32 | Day Planner | 940,670 | 2026-07-31 | Time-blocked day | Real |
| 33 | Mind Map | 938,515 | 2020-12-13 | Outline as mind map | Real |
| 36 | Advanced Slides | 846,164 | 2023-02-15 | Presentations | Real |
| 41 | Zotero Integration | 676,759 | 2024-08-11 | Citations and PDF notes | Real |
| 42 | Various Complements | 666,911 | 2026-12-12 | Word completion | Real, niche |
| 67 | Reminder | 391,261 | 2026-12-23 | Notifications for tasks | Real (README says no reminders) |
| 72 | Tracker | 378,271 | 2026-02-21 | Charts of habits and values | Real |
| 102 | Relay | 240,707 | 2026-11-26 | Shared live editing | Real / deliberate |
| 171 | Share Note | 128,674 | 2026-10-16 | Publish one note by link | Real / deliberate |

- Spaced Repetition: about 603k downloads on its [directory page](https://community.obsidian.md/plugins/obsidian-spaced-repetition) (figure from a search result snapshot, undated). It is **missing from the statistics file** read on 28 December, reason unknown, so do not compare it exactly. Real gap (baseline).

**Popular, but mostly covered by InkMap** (same source): Excalidraw 9,507,556 (rank 1; ink and canvas; its diagram library is not matched); Copilot 4,928,081 and Claudian 3,108,274 (AI; assistant exists); Advanced Tables 3,488,641 (grid editor); Calendar 3,383,599 (journal calendar); Remotely Save 2,470,978 and Self-hosted LiveSync 1,242,576 (WebDAV covers the basic case); Editing Toolbar 2,363,627; Omnisearch 2,254,564 and Text Extractor 357,479 (PDF and picture text search); Tag Wrangler 1,194,292 (tag rename exists in InkMap's source; Obsidian made it core in 1.16); PDF++ 944,962 and Annotator 626,066 (writing on PDFs; linking to a selected PDF passage is not in the baseline); Highlightr 765,183.

- 94% of survey respondents use community plugins; 6-15 is the most common number — [Survey](https://obsidian.md/2026/).

### Inferences
- Obsidian's core has been absorbing plugin territory in 2025-26: Bases (Dataview, Kanban), tag renaming (Tag Wrangler), colour highlights (Highlightr). Building the core idea once is likely better value than copying several plugins.
- High totals can be old: Mind Map (2020), Calendar (2021), Advanced Slides (2023) have not been updated for years, so their counts show past interest and not present use.

### Gaps
- No active-install numbers are published in the sources read; downloads include updates or reinstalls to an unknown degree.
- Total directory size differs by source: 12,300 entries in the statistics file; "over 8,000 projects" in the [October post](https://obsidian.md/blog/2026-obsidian-october/) (seen in a search result only). The file may count removed plugins.

## What did Obsidian add during 2026?

### Takeaway
2026 went mainly to mobile capture and a native phone interface, automation (CLI, headless client, agent skills), Bases (search, kanban, group control), and a reviewed plugin directory. The current public version is 1.16.2, released 22 December 2026.

### Cited Findings
Monthly placing from the [Roadmap](https://obsidian.md/roadmap/) unless another link is given.

- **January (1.11):** mobile interface refresh, lock and home screen widgets, Siri and Shortcuts, keychain for plugin secrets.
- **February (1.12):** CLI, search in Bases, headless Sync client, Web Clipper template logic. Also drag-to-resize images, attachment cleanup, and canvas links counted in backlinks and graph — [1.12.4](https://obsidian.md/changelog/2026-02-27-desktop-v1.12.4/).
- **March:** Reader view in Web Clipper.
- **May:** Community directory with automated review of every version — [Blog](https://obsidian.md/blog/future-of-plugins/). Sync audits by Cure53 and Trail of Bits published 13 May — [Blog index](https://obsidian.md/blog/).
- **July (1.13; early access 28 May):** settings in their own window with search and keyboard control, URI confirmation (removed again in 1.13.6, August), folder import by drag — [1.13.0](https://obsidian.md/changelog/2026-05-28-desktop-v1.13.0/); image zoom and resize, iOS share sheet.
- **August:** Airtable import.
- **October (1.14, public 5 October):** open single Markdown files outside the vault, macOS Quick Look, kanban for Bases, group reorder/hide/collapse, six highlight colours — [1.14.4](https://obsidian.md/changelog/2026-10-05-desktop-v1.14.4/); iOS Quick Capture.
- **27 October:** highlight colours and faster Mermaid on Publish sites — [Changelog](https://obsidian.md/changelog/).
- **November (1.15 on 2 November, 1.15.1 on 12 November):** new Mermaid rendering, mobile PDF export, iOS voice capture, append or prepend under a heading from URI and CLI, relevance sorting, accent-insensitive search, mobile web viewer — [Changelog](https://obsidian.md/changelog/). Official agent skills; the [skills repository](https://raw.githubusercontent.com/obsidianmd/obsidian-skills/main/README.md) covers Markdown, Bases, JSON Canvas and the CLI (from a search result).
- **December (1.16, public 22 December), desktop:** date picker, default note template, tag rename and drag nesting, merge several notes, copy settings from another vault, pinned commands, `#invert` for images in dark mode — [1.16.2 desktop](https://obsidian.md/changelog/2026-12-22-desktop-v1.16.2/).
- **December, mobile:** native phone interface, swipe between tabs, scanner, drawing, Android quick and voice capture — [Changelog](https://obsidian.md/changelog/), [1.16.2 mobile](https://obsidian.md/changelog/2026-12-22-mobile-v1.16.2/).
- **26 December:** State of Obsidian 2026 survey results — [Blog index](https://obsidian.md/blog/).
- **Not shipped.** Active: background Sync on mobile, MCP, native iPad interface, Obsidian for Work. Planned: Apple Watch capture, calendar view for Bases, Bases and Canvas on Publish, hiding Markdown syntax entirely, multiplayer, notifications API, PDF annotation — [Roadmap](https://obsidian.md/roadmap/).

### Inferences
- InkMap already has, in some form, four items Obsidian only plans or is building: PDF annotation, a fully visual editor, an MCP server and a calendar (for the journal, not for a database).

### Gaps
- Changelog entries before October 2026 were read for only two desktop releases (1.12.4, 1.13.0); 1.11 and other months rest on the roadmap's one-line entries.
- The roadmap lists the State of Obsidian under October while the results post is dated 26 December; October was the survey itself.

## For each gap: real, partial or deliberate? (summary)

### Takeaway
Real: databases, properties editor, phone capture, publishing, block-level and diagram syntax, split view, flashcards. Partial: graph, clipper, importers, tasks, search syntax, automation. Deliberate: hosted sync, shared vaults, unsandboxed plugin store.

### Cited Findings
Evidence and links are in the tables above; the verdicts come from comparing them with the baseline.

| Verdict | Items |
|---|---|
| Real, high value | Bases (table, cards, kanban, map); typed properties; phone app with offline and quick capture; block links and embeds; callouts; Mermaid; hover preview |
| Real, medium | Aliases property; footnotes; merge/extract notes; split view and tabs; embedded queries; spaced repetition (community); reminders (community); slides; static site or single-note sharing; speech-to-text |
| Real, small | Vim; random note; word count; comments syntax; URI scheme; "Open with"; `.canvas` exchange; CSS snippets |
| Partial | Graph filters and local graph; web clipper (bookmarklet only); importers; search operators; tasks (repeats, queries); templates; bookmarks for searches; CLI |
| Deliberate | Hosted sync and accounts; multi-user vaults; open plugin store without a sandbox |
| Not a gap | Live co-editing (Obsidian lacks it), PDF annotation, MCP, built-in assistant, handwriting |

### Inferences
- Properties, table view and kanban share one base (typed front matter plus an index), so they are best treated as one project.

### Gaps
- No effort estimates were researched.
- No independent reviews were used; findings rest on Obsidian's own pages, its statistics file and the baseline.
