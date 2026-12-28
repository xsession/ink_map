# Demand for Obsidian, AFFiNE and Joplin features, and how the missing ones could be built

Counts were read on 28 December 2026 unless another date is given. Baseline: `inkmap_today.md`.

**How to read the numbers**

| Measure | What it is | Reliability |
|---|---|---|
| **Survey** | State of Obsidian 2026: 3,785 valid responses, 1–28 October 2026, published 26 December 2026 | Best source here. Self-selected; the authors say results "lean toward current, engaged users". Obsidian only |
| **Downloads** | Obsidian's plugin statistics file | Good for order of magnitude. Cumulative over years; not users. The Obsidian Hub warned in 2022 that downloads are usually much higher than users |
| **Topic likes** | Obsidian and Joplin forums. "Total" = likes on all posts of a topic; "first post" = likes on the request itself | Weak to medium. Old topics had more time; long threads collect more likes. First-post likes are the cleaner figure |
| **Thumbs-up** | Reactions on GitHub issues | AFFiNE's are very low (top issue 64), so its ranking is mostly noise beyond the first few. Joplin sends many feature requests to its forum, so GitHub undercounts them |

## Which of these have the strongest measured demand, and how reliable is each number?

### Takeaway
Properties and database views over notes have the strongest evidence: two in three surveyed Obsidian users use properties regularly and more than half use Bases. Next come mobile use, tasks with due dates and reminders, web clipping, and publishing or collaboration (large stated interest, small actual use). Graph view, slides, block references and spaced repetition have weaker or narrower evidence.

### Cited Findings

**Survey: features used regularly (3,762 answered)** — [survey data](https://obsidian.md/2026/data/aggregates.json), [report](https://obsidian.md/2026/)
- Backlinks 68.4%; Search 66.1%; **Properties 65.8%**; Command palette 57.5%; Tags 54.4%; **Bases 53.7%**; Daily notes 51.3%; Templates 46.1%; Quick switcher 36.9%; **Web Clipper 34.7%**; **Graph view 24.2%**; Canvas 21.4%; Bookmarks 20.3%; CLI 12.6%.
- Bases only launched in full on 18 August 2025 — [roadmap data](https://obsidian.md/2026/data/roadmap.json).

**Survey: other questions** — [survey data](https://obsidian.md/2026/data/aggregates.json), [report](https://obsidian.md/2026/)
- Mobile: 85% use both desktop and mobile. Android 47.8%, iOS 43.3%. But only 6.7% have a phone or tablet as main platform, and 10 people are mobile only.
- Collaboration: 6.3% do it, 43.7% would like to, 50% not interested. Those who want it name family or a partner (64.5%), coworkers (58.5%), friends (53.6%).
- Publishing: 11.9% do it, 36.3% are interested, 51.8% not. Of the 449 who publish, 44.3% use a static site generator and 32.3% Obsidian Publish.
- Vaults: 48.7% actively use more than one (2: 29.1%; 3–5: 17.0%; more: 2.6%).
- Tasks: 55.1% use Obsidian for projects or tasks; 36.0% also use a separate task tool.
- Flashcards: 15.7% use a separate flashcard app such as Anki. 45.6% use Obsidian for study.
- Most liked: local-first 91.1%, Markdown 81.9%, privacy and ownership 80.2%.

**Survey: biggest frustration, free text sorted into topics by Obsidian (2,848 answers; one answer can count in several topics)** — [topic counts](https://obsidian.md/2026/data/painpoint-topics.json)
- Largest topics: Editor and Markdown 401; Mobile 343; Core features 314; Sync 288; Missing features 277; Community plugins 252; Learning and workflow 236; Search and navigation 215.
- Relevant sub-topics: Bases 146; multi-user editing 124; **tasks, calendar and reminders 114**; learning curve 112; **search quality 111**; tabs, switcher and workspaces 71; properties and dates 68; links, embeds and blocks 66; sharing notes 58; tables 55; graph view 43; publishing features 43.

**Survey: plugins relied on most (up to 3 each, 3,400 answered)** — [plugin counts](https://obsidian.md/2026/data/plugins-top.json), [survey data](https://obsidian.md/2026/data/aggregates.json)
- Templater 802; Dataview 517; Calendar 367; Tasks 351; Omnisearch 337; Excalidraw 326; TaskNotes 170; Kanban 96; Advanced Canvas 59; Spaced Repetition 37; Importer 26.

**Obsidian plugin downloads** — [statistics file](https://github.com/obsidianmd/obsidian-releases/blob/master/community-plugin-stats.json)

| Area | Plugins and downloads |
|---|---|
| Databases, boards | Dataview 5,580,195; Kanban 2,914,831; Metadata Menu 377,707; Calendar Bases 142,188 |
| Due dates, recurring tasks | Tasks 4,845,626; TaskNotes 3,094,661 |
| Reminders | Reminder 391,261 |
| Diagrams | Excalidraw 9,507,556 (drawing, not text diagrams); Mermaid Tools 389,801; Draw.io 226,591 |
| Importers | Importer 2,022,344 |
| Slides | Advanced Slides 846,164; Marp Slides 60,094. Advanced Canvas (1,080,680) also offers presentations but is mainly a canvas plugin |
| Search | Omnisearch 2,254,564 |
| Publishing | Webpage HTML Export 168,667; Share Note 128,674; Digital Garden 104,626 |
| Live collaboration | Relay 240,707 |
| Graph | Juggl 144,206; Extended Graph 98,142; 3D Graph 93,428 |
| Spaced repetition | Flashcards (Anki) 81,878. The best-known Spaced Repetition plugin is **absent from the file**, so this undercounts |
| Block references | Copy Block Link 74,396 (block links are built in) |

**Obsidian forum** (first-post likes / total likes / participants)
- Edit embedded notes in place: 281 / 1,082 / not read — [topic](https://forum.obsidian.md/t/15339)
- Obsidian for web: 281 / 963 / 168 — [topic](https://forum.obsidian.md/t/2049)
- Several windows of one vault (done): 269 / 706 / 111 — [topic](https://forum.obsidian.md/t/837)
- IDE-style tab behaviour: 242 / 679 / 125 — [topic](https://forum.obsidian.md/t/46671)
- Insert, rename and remove properties in bulk: 211 / 432 / 52 — [topic](https://forum.obsidian.md/t/63806)
- Date display in properties: 202 / 681 / 111 — [topic](https://forum.obsidian.md/t/64139)
- Link types and link metadata: 187 / 826 / 96 — [topic](https://forum.obsidian.md/t/6994)
- Same settings across vaults: 159 / 605 / 112 — [topic](https://forum.obsidian.md/t/41789)
- Saved graph filters (done): 159 / 345 / 71 — [topic](https://forum.obsidian.md/t/8131)
- Block reference (done in 2020): 143 / 845 / 76 — [topic](https://forum.obsidian.md/t/674)
- Filter the graph (done): 124 / 453 / 95 — [topic](https://forum.obsidian.md/t/88)
- Bases calendar view: 97 / 179 / 18 — [topic](https://forum.obsidian.md/t/104383)
- Bases kanban view: 89 / 238 / 37 — [topic](https://forum.obsidian.md/t/101593); shipped 5 October 2026 — [roadmap data](https://obsidian.md/2026/data/roadmap.json)
- Reminders and notifications: 87 / 559 / 114, still active on 27 December 2026 — [topic](https://forum.obsidian.md/t/8850)
- Search operators for links: 62 / 120 / 28 — [topic](https://forum.obsidian.md/t/11567); for dates: 39 / 141 / 36 — [topic](https://forum.obsidian.md/t/5289)
- Live team editing: 44 / 105 / 26, but 44,491 views — [topic](https://forum.obsidian.md/t/6058)
- Flashcards, spaced repetition: 23 / 54 / 10 — [topic](https://forum.obsidian.md/t/62768)

**Joplin** (thumbs-up; many old issues are closed because they were built or moved)
- Spell check 361 ([#275](https://github.com/laurent22/joplin/issues/275)); hierarchical tags 121 ([#375](https://github.com/laurent22/joplin/issues/375)); stylus support 100 ([#582](https://github.com/laurent22/joplin/issues/582)); **several instances 92** ([#591](https://github.com/laurent22/joplin/issues/591)); **kanban or board view 44** ([#3567](https://github.com/laurent22/joplin/issues/3567)); PlantUML 29 ([#1458](https://github.com/laurent22/joplin/issues/1458)); note sharing 28 ([#1085](https://github.com/laurent22/joplin/issues/1085)); Mermaid 28 ([#163](https://github.com/laurent22/joplin/issues/163)); web clipper 20 ([#135](https://github.com/laurent22/joplin/issues/135)); open in new tab 16 ([#1424](https://github.com/laurent22/joplin/issues/1424)); tag intersection search 12 ([#602](https://github.com/laurent22/joplin/issues/602)).
- Forum, total likes: opening several notes at once 166 ([topic](https://discourse.joplinapp.org/t/1055)); search 152 ([topic](https://discourse.joplinapp.org/t/35787), started by the Joplin team, 41 participants); repeated alarm 94 ([topic](https://discourse.joplinapp.org/t/4178)); sharing notes 69 ([topic](https://discourse.joplinapp.org/t/67)); tabs 46 ([topic](https://discourse.joplinapp.org/t/11084)); kanban 37 ([topic](https://discourse.joplinapp.org/t/7342)).
- Plugin downloads: Note Tabs 85,475; YesYouKan (kanban) 40,521; Link Graph UI 26,176; an older Kanban 25,105; Draw.io 24,322 — [plugin statistics](https://github.com/joplin/plugins/blob/master/stats.json)
- Polls: one 2021 thread had only 17 voters. A forum admin called polls misleading and pointed to GitHub thumbs-up instead. Both read from search summaries, not on the pages — [evaluation thread](https://discourse.joplinapp.org/t/5240), [admin's view](https://discourse.joplinapp.org/t/25903)

**AFFiNE** (thumbs-up)
- Connect to a self-hosted server 64 ([#2646](https://github.com/toeverything/AFFiNE/issues/2646)); Notion-like columns 56 ([#7479](https://github.com/toeverything/AFFiNE/issues/7479)); copy as Markdown 29 ([#12983](https://github.com/toeverything/AFFiNE/issues/12983)); mobile version 22 ([#6517](https://github.com/toeverything/AFFiNE/issues/6517)); calendar integration 21 ([#7607](https://github.com/toeverything/AFFiNE/issues/7607)); Mermaid 18 ([#12932](https://github.com/toeverything/AFFiNE/issues/12932)) and 16 ([#7450](https://github.com/toeverything/AFFiNE/issues/7450)); draw.io 18 ([#12785](https://github.com/toeverything/AFFiNE/issues/12785)); **task reminders 17** ([#12708](https://github.com/toeverything/AFFiNE/issues/12708)); public share with edit rights 17 ([#13517](https://github.com/toeverything/AFFiNE/issues/13517)); computed table cells 13 ([#13732](https://github.com/toeverything/AFFiNE/issues/13732)); sync with a Markdown folder 10 ([#14118](https://github.com/toeverything/AFFiNE/issues/14118)).

**Clipper extensions, Firefox only** (average daily users)
- Obsidian Web Clipper 67,176 — [add-on data](https://addons.mozilla.org/api/v5/addons/addon/web-clipper-obsidian/)
- Joplin Web Clipper 12,992 — [add-on data](https://addons.mozilla.org/api/v5/addons/addon/joplin-web-clipper/)

### Inferences
- Rough order by weight of evidence:

| Tier | Candidates | Why |
|---|---|---|
| Strong | Property editor; tables and boards over notes; phone and tablet use; due dates and recurring tasks | Survey use and downloads (or issues) agree |
| Medium to strong | Browser clipper; multiple vaults; search operators; reminders; tabs and split panes | Good survey or forum evidence, or regular use |
| Medium, mostly stated interest | Publishing; live collaboration | Over a third say they want it; 6–12% do it |
| Medium, one-time use | Importers | High downloads, but only 26 people named Importer as essential, as expected for a tool used once |
| Narrow or unclear | Diagrams from text; graph filters; slides; block references; spaced repetition | Lower counts, or evidence that is old or indirect |

- For a one-user app, collaboration demand counts for less than its percentage suggests.
- Existing strengths already cover some of the top Obsidian and Joplin requests: find and replace over all notes, a visual editor, PDF annotation, pen drawing, encryption.

### Gaps
- **No counted evidence was found for:** block references after 2020, slides beyond downloads, search operators beyond two small topics, or demand for any single import format.
- The survey covers Obsidian only. No comparable survey was found for AFFiNE or Joplin.
- Chrome Web Store user numbers were not read (a consent page stood in the way).
- GitHub "closed" can mean built, moved or declined; this was not checked issue by issue.

## What do people who leave one of these apps name as the reason?

### Takeaway
No counted study of leavers was found; everything here is anecdote. The recurring reasons are setup and plugin upkeep (Obsidian), sync and the mobile app (Joplin), and lost edits, slow large pages and self-hosting trouble (AFFiNE).

### Cited Findings

**Obsidian**
- Forum thread of about 20 posts, August 2024: about 3 posters name plugins and tinkering, 2 name editing and images, 1 the weaker mobile app. Moves were to Apple Notes and UpNote — [Mac Power Users](https://talk.macpowerusers.com/t/i-think-ive-grown-tired-of-obsidian/38162)
- Single Hacker News comments: slow start on Android ([2024](https://news.ycombinator.com/item?id=40260094)); learning curve ([2025](https://news.ycombinator.com/item?id=44050855)); better block support in Logseq without plugins ([2025](https://news.ycombinator.com/item?id=44656589)); rendering and speed on Linux ([2026](https://news.ycombinator.com/item?id=46574974)); wanting open source ([2026](https://news.ycombinator.com/item?id=47826607)).
- Current users' frustrations point the same way: learning curve 112, slow mobile start and lag 134, plugins that should be core features 93, sync conflicts and data loss 88, not open source 51 — [topic counts](https://obsidian.md/2026/data/painpoint-topics.json)
- Counter-evidence: 97% of survey respondents are satisfied — [report](https://obsidian.md/2026/)

**Joplin**
- One user left in November 2022 because Android dropped local folder sync, other sync methods were slow or stuck, and long notes were slow. He moved to plain text files with Syncthing — [ctrl.blog](https://www.ctrl.blog/entry/joplin-notes-sync/)
- One user moved to Obsidian for plugins, sync, plain files instead of a database, and a mobile app equal to the desktop (2023) — [Hacker News](https://news.ycombinator.com/item?id=36612356)
- "The greatest drawback" thread, April 2023, first page: slow note entry on mobile (5 posters), no mobile plugins (2), no background sync (1). These are complaints, not departures — [Joplin forum](https://discourse.joplinapp.org/t/30597)

**AFFiNE**
- April 2026: hours of edits lost after a failed sync without a warning. A maintainer blamed Safari's storage; the reporter had also seen it in Brave. Closed as not planned — [#14846](https://github.com/toeverything/AFFiNE/issues/14846)
- A comparison site lists data loss, slow large documents, limited mobile use and self-hosting friction. It is a marketing company with no counts, so treat as weak — [CheckThat.ai](https://checkthat.ai/brands/affine/alternatives)

### Inferences
- Reasons for leaving are mostly about reliability, speed and upkeep, not a missing feature. Features that work without setup answer the most common Obsidian complaint.
- Plain files and local storage are a reason to stay (91.1% like local-first), so new features should not move data out of the Markdown files.

### Gaps
- No survey of former users was found for any of the three apps. The survey reached current Obsidian users only.
- Reddit was not read directly.

## For each candidate: which open-source part would do it, and how hard is it?

### Takeaway
Most candidates need little outside code, because the hard part is agreeing on a Markdown form. Copying Obsidian's existing conventions (YAML properties, `^block-id`, Tasks symbols, `.base` files) keeps notes portable. Live collaboration and native phone apps are the two large items.

### Cited Findings

**Libraries** (version, licence and last release from npm; "gzip" is the browser file from jsDelivr compressed locally; weekly downloads from npm)

| Library | Use | Licence | Version, last release | Size | Weekly downloads |
|---|---|---|---|---|---|
| [yaml](https://www.npmjs.com/package/yaml) | Properties; can edit YAML while keeping comments (from general knowledge) | ISC | 2.9.1, Sep 2026 | 686 kB unpacked | 313 M |
| [js-yaml](https://www.npmjs.com/package/js-yaml) | Properties | MIT | 5.6.1, Dec 2026 | 1.7 MB unpacked | 393 M |
| [@tanstack/table-core](https://www.npmjs.com/package/@tanstack/table-core) | Table logic without UI | MIT | 9.3.8, Dec 2026 | 1.0 MB unpacked | 40 M |
| [tabulator-tables](https://www.npmjs.com/package/tabulator-tables) | Ready-made table | MIT | 6.7.1, Oct 2026 | 104 kB gzip | 232 k |
| [sortablejs](https://www.npmjs.com/package/sortablejs) | Dragging cards on a board | MIT | 1.15.7, Feb 2026 | 15 kB gzip | 5.3 M |
| [mermaid](https://www.npmjs.com/package/mermaid) | Diagrams from text | MIT | 13.0.0, Dec 2026 | 938 kB gzip all-in-one | 30 M |
| [cytoscape](https://www.npmjs.com/package/cytoscape) | Graph | MIT | 3.35.1, Dec 2026 | 139 kB gzip | 29 M |
| [force-graph](https://www.npmjs.com/package/force-graph) | Graph on canvas | MIT | 1.52.1, Nov 2026 | 75 kB gzip | 1.4 M |
| [d3-force](https://www.npmjs.com/package/d3-force) | Graph layout only | ISC | 3.0.1, Nov 2026 | 54 kB unpacked | 41 M |
| [reveal.js](https://www.npmjs.com/package/reveal.js) | Slides | MIT | 6.0.2, Sep 2026 | 31 kB gzip (script only) | 274 k |
| [@marp-team/marp-core](https://www.npmjs.com/package/@marp-team/marp-core) | Slides from Markdown | MIT | 4.4.0, Jul 2026 | 279 kB unpacked, 7 dependencies | 253 k |
| [yjs](https://www.npmjs.com/package/yjs) | Merging live edits | MIT | 13.6.33, Sep 2026 | 2.3 MB unpacked | 19 M |
| [y-codemirror.next](https://www.npmjs.com/package/y-codemirror.next) | Yjs for CodeMirror 6 | MIT | 0.3.6, Aug 2026 | 12 MB unpacked | 622 k |
| [@hocuspocus/server](https://www.npmjs.com/package/@hocuspocus/server) | Yjs server on Node | MIT | 4.11.0, Dec 2026 | 868 kB unpacked | 2.9 M |
| [rrule](https://www.npmjs.com/package/rrule) | Repeat rules | BSD-3-Clause | 2.8.1, **Nov 2023** | 14 kB gzip | 4.9 M |
| [chrono-node](https://www.npmjs.com/package/chrono-node) | "Next Friday" to a date | MIT | 2.10.3, Oct 2026 | 3.2 MB unpacked | 4.4 M |
| [node-notifier](https://www.npmjs.com/package/node-notifier) | Desktop notifications from Node | MIT | 12.1.0, Oct 2026 | 6.2 MB unpacked | 5.2 M |
| [web-push](https://www.npmjs.com/package/web-push) | Push to browsers | MPL-2.0 | 4.0.0, Nov 2026 | 48 kB unpacked | not read |
| [ts-fsrs](https://www.npmjs.com/package/ts-fsrs) | Review scheduling | MIT | 6.0.1, Nov 2026 | 40 kB gzip | 689 k |
| [sax](https://www.npmjs.com/package/sax) | Streaming XML for ENEX | BlueOak-1.0.0 | 2.0.1, Dec 2026 | 619 kB unpacked | 136 M |
| [turndown](https://www.npmjs.com/package/turndown) | HTML to Markdown | MIT | 7.2.5, Nov 2026 | 193 kB unpacked | 17 M |
| [tar-stream](https://www.npmjs.com/package/tar-stream) | Reading JEX | MIT | 3.3.0, Nov 2026 | 34 kB unpacked | 153 M |
| [fflate](https://www.npmjs.com/package/fflate) | Zip (Notion exports) | MIT | 0.8.4, Dec 2026 | 13 kB gzip | 186 M |
| [defuddle](https://www.npmjs.com/package/defuddle) | Finds the article in a page | MIT | 0.19.13, Nov 2026 | 2.8 MB unpacked | not read |
| [@mozilla/readability](https://www.npmjs.com/package/@mozilla/readability) | Same | Apache-2.0 | 0.6.0, Mar 2025 | 154 kB unpacked | not read |
| [wxt](https://www.npmjs.com/package/wxt) | Extension build tool on Vite | MIT | 0.21.5, Oct 2026 | 358 kB unpacked | not read |
| [@capacitor/core](https://www.npmjs.com/package/@capacitor/core) | Web app in a phone shell | MIT | 9.2.1, Dec 2026 | 384 kB unpacked | not read |
| [vite-plugin-pwa](https://www.npmjs.com/package/vite-plugin-pwa) | Installable web app | MIT | 2.0.0, Oct 2026 | 241 kB unpacked | not read |
| [liqe](https://www.npmjs.com/package/liqe) | Parses search queries | BSD-3-Clause | 3.8.12, Dec 2026 | 173 kB unpacked | 64 k |
| [dockview](https://www.npmjs.com/package/dockview) | Tabs and split panes, usable without a framework | MIT | 8.11.1, Dec 2026 | 111 kB gzip | 1.1 M |

Parts to avoid or check first:
- [golden-layout](https://www.npmjs.com/package/golden-layout): last release September 2022.
- [single-file-cli](https://www.npmjs.com/package/single-file-cli) is AGPL-3.0-or-later, which matters if it is bundled.
- [markmap-lib](https://www.npmjs.com/package/markmap-lib): the current version is marked deprecated on npm.
- AFFiNE's own editor blocks ([@blocksuite/affine](https://www.npmjs.com/package/@blocksuite/affine)): last npm release July 2025, though the [repository](https://github.com/toeverything/blocksuite) is active. npm says MIT, GitHub says MPL-2.0.

**Formats and rules that matter**
- Bases are `.base` files in YAML, or a code block in a note. Property values stay in each note's YAML front matter — [Bases syntax](https://obsidian.md/help/bases/syntax)
- Block links are `[[Note#^id]]` with ` ^id` at the end of the block. Obsidian says they are not standard Markdown and do not work elsewhere — [Internal links](https://obsidian.md/help/links)
- Obsidian search has `file:`, `path:`, `tag:`, `line:`, `block:`, `section:`, `task:`, `task-todo:`, `task-done:`, and `[property:value]`. A `query` code block embeds a search in a note — [Search](https://obsidian.md/help/plugins/search)
- The Tasks plugin stores due date, repeat rule and done date as emoji signs in the task line — [Tasks format](https://publish.obsidian.md/tasks/Reference/Task+Formats/Tasks+Emoji+Format)
- Mermaid defaults to `strict`, which gives inert SVG without click scripts. The module build loads each diagram type on demand — [Mermaid usage](https://mermaid.js.org/config/usage.html)
- iPhone and iPad push needs iOS 16.4, the app added to the Home Screen, and a tap to ask permission — [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
- **Plain `http` on a local network address is not a secure context**; only HTTPS and localhost are — [MDN](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts)
- JEX is a tar file with one Markdown file per item, metadata lines at the end, `:/id` links and a `todo_due` field — [unofficial description](https://bitoffdev.github.io/sovereign-note/joplin/jex.html)
- ENEX is XML with attachments embedded and referenced by `en-media` tags — [Evernote](https://evernote.com/blog/how-evernotes-xml-export-format-works)
- [Obsidian Importer](https://github.com/obsidianmd/obsidian-importer) (MIT, active) converts Evernote, Notion, OneNote, Apple Notes, Keep, Roam, Logseq and more, and is tested on real export files. [Yarle](https://github.com/akosbalasko/yarle) (MIT, last push March 2026) converts ENEX to Markdown.
- [Obsidian Web Clipper](https://github.com/obsidianmd/obsidian-clipper) is MIT and active (last push November 2026).
- [Quartz](https://github.com/jackyzha0/quartz) (MIT, active) turns a Markdown vault into a website.

### Inferences
Effort is my own relative estimate from the baseline description, not measured. No code was read.

| Candidate | Parts | What is hard with plain Markdown | Effort |
|---|---|---|---|
| Property editor | `yaml` | Keep key order, comments and unknown keys; guess types; both editors must leave front matter alone; outside edits at the same time | Small to medium |
| Tables and boards over notes | Own index plus own view, or Tabulator; SortableJS | Reading is easy. Writing a cell or moving a card rewrites a note, so it must use the existing conflict handling. Needs a property index and a filter language. A subset of `.base` files would be portable; the full formula language is much more | Medium (large with formulas) |
| Block references | None needed | Other apps show `^id` as text; ids must survive the visual editor, moves and copies. The existing `[[Note#Heading]]` code is a base | Small to medium |
| Graph with filters | Extend the current map, or force-graph | Little: tags, folders and links are already known. Large vaults need canvas drawing | Small |
| Diagrams (Mermaid) | mermaid | Format is just a code block. Size (load on demand), drawing in both editors, in export and on canvas cards; keep `strict` | Small |
| Slides | reveal.js or Marp | `---` is also a horizontal rule, so a mode per note is needed. Presenting saved canvas spots needs no format at all | Small to medium |
| Publish a page | Existing HTML output, or Quartz | Links to private notes, embeds and ink (as SVG) must be handled so nothing private leaks. Static export is easy; a hosted link needs a server and access rules | Small (static file), medium (site), large (hosted) |
| Live collaboration | Yjs, y-codemirror.next, Hocuspocus | The file and the shared document are two sources of truth; outside edits must be merged in. Ink JSON, the second editor, accounts, rights and whole-vault encryption all need answers | Large |
| Due dates, reminders | chrono-node; browser or Electron notifications; node-notifier | A date syntax in the task line (Tasks signs are the widest used). Reminders fire only while the server runs; phones need HTTPS | Small on desktop, medium with phones |
| Recurring tasks | rrule (stale) or a few own rules | Ticking a task must add the next line without breaking the list; repeat "when done" and by calendar differ | Small to medium |
| Spaced repetition | ts-fsrs | Card syntax in text is easy. The review state changes often, so it fits a side file, but that needs stable ids (block references help) | Medium |
| Obsidian vault import | Mostly a copy | Same link style; `.canvas`, `.base`, callouts and attachment paths need mapping | Small |
| Joplin JEX import | tar-stream | Turn `:/id` links into note names; clean names; tags; dates | Small to medium |
| Evernote ENEX import | sax, turndown | Large files, attachments, tables and check boxes; internal links are unreliable (not verified) | Medium |
| Notion import | fflate, turndown | Ids in file names, databases as CSV: best after databases exist | Medium |
| Phone and tablet | vite-plugin-pwa first; Capacitor later | An installable web app needs HTTPS on the local network, which is the real obstacle. Offline use needs a copy and sync on the device | Medium (web app), large (native, offline) |
| Browser extension clipper | wxt, defuddle | Little: output is Markdown. Pairing with the local server needs a token; store publishing is separate work. A template for Obsidian's MIT clipper is a shortcut to check | Small to medium |
| Search operators, saved searches | liqe or a small own parser | Little; property search shares the index with databases. A `query` block is a portable way to save a search | Small |
| Split panes and tabs | dockview | Not a file problem. Two views of one note must share state, and code that assumes one open note must change | Medium |
| Multiple vaults | None needed | Server paths, index, lock state, sync and backups must be per vault. Simplest: one server process per vault with a switcher | Small to medium |

- **Order that reuses work:** a property index first. It serves the property editor, tables and boards, search operators, graph filters and due dates. Block ids then serve block references and spaced repetition.
- **HTTPS on the local network** unlocks three things at once: an installable tablet app, offline pages and push reminders.

### Gaps
- Sizes labelled "unpacked" are npm package sizes, not what a browser loads. Real bundle sizes were not measured.
- rrule: no release since November 2023; whether the project is abandoned was not checked.
- How ENEX handles links between notes was not confirmed. No official JEX specification was found.
- Whether Obsidian Web Clipper or Obsidian Importer can be reused outside Obsidian was not tested.
- Effort ratings assume the baseline file is right about the present structure.
