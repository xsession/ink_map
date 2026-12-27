# Features users of handwriting and linked-note apps want most

Counts were read on 2026-12-27. GitHub = thumbs-up on the issue. Obsidian/Joplin = likes on the first post. GoodNotes = votes on its feedback boards. **Counts are not comparable across sites**: GoodNotes' audience is far larger, and old issues have had longer to collect votes. Year = when the request was opened.

## Which features are most requested, and in what order should InkMap add them?

### Takeaway
Demand centres on faster pen work (presets, shortcuts), structure (templates, tables, tags or bookmarks on a spot), and tasks. Audio, flashcards and version history draw few votes in the open-source trackers. The ranking below is my judgement: demand x fit x low cost.

### Cited Findings

| # | Feature | Demand evidence | How a good app does it | Effort (my estimate) |
|---|---|---|---|---|
| 1 | **Templates** for new and daily notes, plus default paper | [Obsidian default template, 204, 2020, still active](https://forum.obsidian.md/t/10332); [Xournal++ default background/zoom, 57, shipped 2024-12](https://github.com/xournalpp/xournalpp/issues/1962) | Xournal++ has [page template definitions](https://github.com/xournalpp/xournalpp) | Under 1 day |
| 2 | **Pen presets**, then more pen types | GoodNotes [favourite pens, 1,922](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/9870099--favorites-pens-as-tools); [new pens, 6,732](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/32436316-insert-new-pens-markers); [calligraphy pen, 918](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/49914963-calligraphy-pen) | Request: saved pens act as tools in the toolbar | Presets under 1 day; each new pen 0.5-1 day |
| 3 | **Shortcut remapping and hold-key-for-tool** | Xournal++ [shortcuts, 197, 2019, open: its top open issue](https://github.com/xournalpp/xournalpp/issues/919) and [hold key, 32](https://github.com/xournalpp/xournalpp/issues/2310); [Rnote shortcuts, 36](https://github.com/flxzt/rnote/issues/590) | Request: hold a key for a tool, release to return | Hold-key under 1 day; remapping UI 1-2 days |
| 4 | **Bookmarks / tabs on a canvas spot** | GoodNotes [post-it tabs, 5,082](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/47532266--new-tool-post-it-tabs) and [tags on locations in documents, 3,241](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/3658442-add-tagging-of-documents-and-locations-within-docu); [Xournal++ bookmarks, 24](https://github.com/xournalpp/xournalpp/issues/846) | Request: labelled jump points | About 1 day |
| 5 | **Insert space** (push ink down) | [Xournal++, 28, open](https://github.com/xournalpp/xournalpp/issues/1698), asking to extend its existing tool to PDF content | [Stylus Labs Write](https://www.omgubuntu.co.uk/2017/10/stylus-labs-write-handwriting-notes-app-linux) inserts space and reflows (2017 article) | Under 1 day without reflow |
| 6 | **Task overview, then reminders** | GoodNotes [to-dos, 2,949](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/13974777-todo-management) and [reminders, 1,086](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/19097443-introduce-a-reminder-date-time-feature-within); [Obsidian reminders, 87, 120 posts](https://forum.obsidian.md/t/8850); [AFFiNE, 17, 2025](https://github.com/toeverything/AFFiNE/issues/12708) | GoodNotes request: date and time, optionally linked to Calendar | Overview under 1 day; reminders 1-3 days |
| 7 | **Tables**: easy editing, checkboxes, on canvas | [GoodNotes, 5,458](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/44822932-tables-in-notebooks-whiteboard); [Obsidian checkboxes in tables, 180](https://forum.obsidian.md/t/554) | Not researched | Insert command under 1 day; grid editor 2-4 days |
| 8 | **Shape fill** | [GoodNotes paint bucket, 2,229](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/45057457-paint-bucket-color-fill) | Request: bucket fill | Fill for box/ellipse under 1 day; bucket on free ink is large |
| 9 | **LaTeX** (typed) | AFFiNE [LaTeX, 19, shipped 2024-09](https://github.com/toeverything/AFFiNE/issues/5807), [math and Mermaid, 16, open](https://github.com/toeverything/AFFiNE/issues/7450). [GoodNotes handwriting-to-math, 1,364](https://feedback.goodnotes.com/forums/950440-how-can-we-improve-goodnotes-beta/suggestions/46031800-handwritting-to-math-converter) is a different, harder feature | Xournal++ has a [LaTeX editor with highlighting, but needs a LaTeX install](https://github.com/xournalpp/xournalpp) | Typed math via a library under 1 day; handwritten is large |
| 10 | **Vault-wide replace and tag rename** | Obsidian [search and replace, 268](https://forum.obsidian.md/t/4395); [tag rename/delete, 290](https://forum.obsidian.md/t/567) | The tag request names the Tag Wrangler plugin | 1-2 days with preview; do #11 first |
| 11 | **Version history** | Weak votes: [AFFiNE automatic backup, 12](https://github.com/toeverything/AFFiNE/issues/8399); [Obsidian longer history, 13](https://forum.obsidian.md/t/72694) | Request: [easy comparison and picking changes](https://forum.obsidian.md/t/83732) | Snapshots and restore about 1 day; ink diff 2-3 days |
| 12 | **Ruler / straight highlighter** | [Rnote ruler and protractor, 20](https://github.com/flxzt/rnote/issues/147); [Xournal++ straight highlighter with Shift/Ctrl, 26](https://github.com/xournalpp/xournalpp/issues/1771) | Xournal++ has [set square, compass, snapping](https://github.com/xournalpp/xournalpp); AFFiNE 0.27.5 [snaps connectors to 15 degrees with Shift](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.5) | Shift-straight under 1 day; on-screen ruler 1-2 days |
| 13 | **Layers** | [GoodNotes, 2,526, rolling out to Pro](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/3827377-layers); [Rnote, 24, 2024](https://github.com/flxzt/rnote/issues/1253) | Xournal++ sidebar [hides or edits each layer](https://github.com/xournalpp/xournalpp) | 2-3 days |
| 14 | **Audio synced to ink** | Few votes: [Obsidian timestamped audio, 24](https://forum.obsidian.md/t/6462). Core feature of commercial apps | Notability: [tap a line to hear that moment](https://apps.apple.com/us/app/notability-smarter-ai-notes/id360593530). [Xournal++ also plays audio alongside notes](https://github.com/xournalpp/xournalpp) | 2-4 days |
| 15 | **Flashcards** | [GoodNotes study sets on Windows/Android, 311](https://feedback.goodnotes.com/forums/950440-how-can-we-improve-goodnotes-beta/suggestions/48794906-study-sets-for-windows-and-android); [Obsidian, 23](https://forum.obsidian.md/t/62768) | Notability: [cards from notes, spaced repetition](https://apps.apple.com/us/app/notability-smarter-ai-notes/id360593530) | 2-4 days |

**Small extras**
- Insert date/time: [GoodNotes automatic timestamps, 5,480](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/44818843-automatic-date-time-stamps-for-notes).
- Laser pointer: [Rnote, 21, shipped 2024-12](https://github.com/flxzt/rnote/issues/476); [Xournal++, 19, shipped 2025-08](https://github.com/xournalpp/xournalpp/issues/1778).
- Full screen: [GoodNotes, 1,091](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/18461749-full-screen-mode).
- Manual sorting: [Obsidian, 253](https://forum.obsidian.md/t/1602); [GoodNotes, 1,907](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/5231882--sorting-documents-manual-sorting).

**Demand that supports what InkMap already has or plans**
- Infinite canvas: [Xournal++, 109, open](https://github.com/xournalpp/xournalpp/issues/1174); [Saber, 77, open](https://github.com/saber-notes/saber/issues/88).
- Drawing in a linked-notes app: Obsidian [Canvas pen support, 188](https://forum.obsidian.md/t/50245) and [stylus sketching, 166](https://forum.obsidian.md/t/3090), both open; [Joplin, 42](https://discourse.joplinapp.org/t/69).
- PDF annotation: [Rnote, 60](https://github.com/flxzt/rnote/issues/153); [Obsidian, 118](https://forum.obsidian.md/t/31015).
- Handwriting recognition: [Saber, 39](https://github.com/saber-notes/saber/issues/711); [Xournal++, 25](https://github.com/xournalpp/xournalpp/issues/2152).

**Recent competitor changes**
- Joplin 3.7 (2026) added [whiteboards with cards and labelled arrows, semantic search (beta) and Obsidian import](https://discourse.joplinapp.org/t/50794); the post mentions no freehand drawing there.
- Rnote [closed its highlighter-over-PDF request (53) as completed in 2026-10](https://github.com/flxzt/rnote/issues/449).

### Inferences
- Freehand ink inside linked Markdown notes is InkMap's clearest advantage: long requested, still open in Obsidian core.
- Version history ranks low on votes, but bulk edits (#10) are risky without it. Build it earlier than its votes suggest.

### Gaps
- Web clipper has modest support ([Obsidian, 32](https://forum.obsidian.md/t/94932)). Plugins and image OCR were not measured.
- Vote totals miss users who left or never posted.

## What do users say they would miss when leaving GoodNotes, Notability, OneNote or Samsung Notes?

### Takeaway
Direct evidence is thin. The clearest complaint is not being able to write directly on the note page, followed by weak handwriting recognition and weak organisation. Treat this section as anecdotes.

### Cited Findings
- **OneNote to Joplin (2025):** a user says the lack of drawing directly on pages is "the only thing that stops me"; another says it is a common criticism from readers. A reply notes text cannot reflow under ink — [Joplin forum](https://discourse.joplinapp.org/t/45307)
- **OneNote to Obsidian (2026-09):** a user wants ink in the note "like how OneNote works" and sees Excalidraw as outside it — [Obsidian forum](https://forum.obsidian.md/t/118217)
- **OneNote to Xournal++ (2020, older):** wants touch-friendly UI, sections/tabs, and device sync; 36 thumbs-up, closed as not planned — [issue 2000](https://github.com/xournalpp/xournalpp/issues/2000)
- **OneNote to Joplin (2022, older):** cites missing handwriting and file embeds — [Hacker News](https://news.ycombinator.com/item?id=33626891)
- **Rnote (2023, older):** called the best open-source option but lacking handwriting recognition — [Hacker News](https://news.ycombinator.com/item?id=38105573)
- **GoodNotes (2023, older):** the "killer feature app" that would decide an iPad over a Linux tablet; no specific feature named — [Hacker News](https://news.ycombinator.com/item?id=37173271)
- **Saber reviewers (undated):** report missing cut/copy/paste, erasing that cannot be undone, and no moving content between pages — [AlternativeTo](https://alternativeto.net/software/saber-handwritten-notes/about/)
- **OneNote-only extra:** Ink Replay redraws strokes in order, Windows only; a related feature syncs ink with audio — [Microsoft](https://support.microsoft.com/en-US/OneNote/onenote-help-and-learning/ink-replay)

### Inferences
- Basics (undo, clipboard, pen latency, palm rejection) matter before extras. Excalidraw's [pen tracking issue](https://github.com/zsviczian/obsidian-excalidraw-plugin/issues/2773) (2026-05) collects many lag, palm and eraser reports.

### Gaps
- No usable Reddit threads found, and nothing first-hand from Samsung Notes or Notability switchers.

## Which are cheap wins and which are large?

### Takeaway
About eight items fit in under a day each. Audio on a tablet is blocked by something other than coding time: the plain-HTTP `--lan` mode.

### Cited Findings
Effort is my estimate from reading the InkMap repository, not a sourced figure. Facts checked in the code (local, no URL):
- Strokes store only x, y, pressure (`src/types.ts`), with no time.
- Shapes have no fill field.
- Paper is one of dots, grid, lines, plain.
- `README.md` says `--lan` uses plain HTTP.
- `marked` is the Markdown library.

### Inferences
- **Under 1 day each:** templates; pen presets; hold-key tools; insert space; shape fill; typed math; task overview; Shift-straight strokes. Also date/time insert, laser and full screen (an hour or two each).
- **1-3 days:** bookmarks; version history; vault-wide replace; shortcut remapping; ruler; layers; reminders.
- **Large (several days or more):** audio synced to ink; flashcards; table grid editor; handwritten math; paint bucket on free ink; plugins.
- **Audio and notifications (from general web knowledge, not checked here):** browsers allow microphone and notifications only on secure origins. They would work on localhost but not on a tablet over plain-HTTP `--lan`, so HTTPS comes first.
- Audio sync also needs an optional start time per stroke. Adding that field early is cheap and would let future notes support replay.
- `marked` renders Markdown tables by default, so tables lack easy editing, not display.

### Gaps
- No estimate was tested with a prototype.
