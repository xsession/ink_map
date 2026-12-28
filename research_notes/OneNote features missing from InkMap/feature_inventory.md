# OneNote feature inventory compared with InkMap (December 2026)

**How to read this.** Status: HAS / PARTLY / MISSING, judged from InkMap's README, docs and a read-only look at `src/` and `server/`; none was tested by running the app. Win = OneNote desktop on Windows.
Sources marked † were seen only as search extracts, not opened. "No source" = listed from the brief, not confirmed.
Main sources: [S] [shortcut list](https://support.microsoft.com/en-us/office/keyboard-shortcuts-in-onenote-44b8b3f4-c274-4bcc-a089-e80fdcc87950), [E] [platform table for education](https://support.microsoft.com/en-us/education/onenote/comparing-educational-features-onenote-class-notebook-across-platforms-devices) (undated), [O] [advanced options](https://support.microsoft.com/en-us/onenote/onenote-options-advanced), [D] [data protection by platform](https://support.microsoft.com/en-us/onenote/onenote-platform-data-protection-recovery). Shortcuts are Windows.

## Organisation

### Takeaway
InkMap covers nesting, links, templates and quick finding. It lacks manual order, subpages, colours, favourites, per-section locking and quick or docked capture.

### Cited Findings

| Feature | What OneNote does | Platforms | InkMap |
|---|---|---|---|
| Notebooks, sections, section groups | Groups hold sections, like folders, and collapse — [Organize notes](https://support.microsoft.com/en-us/onenote/organize-your-notes)† | Win documented | HAS (nested folders, collapsible) |
| Subpages | Indent/outdent page Ctrl+Alt+] / [; new subpage Ctrl+Shift+Alt+N; collapse group Ctrl+Shift+* — [S] | Win | MISSING |
| Page order | Alt+Shift+Up/Down or drag — [S]; no automatic alphabetical sort — [Support](https://support.microsoft.com/en-au/office/sort-pages-or-sections-alphabetically-9d5b2817-fc40-4199-9120-80aab89180f3)† | Win | MISSING (no manual order or sort choice) |
| Notebook/section/page colours | Colour can be changed — [Support](https://support.microsoft.com/en-us/office/change-the-color-of-notebooks-sections-or-pages-in-onenote-for-ipad-or-iphone-2a319f36-1526-4725-b7be-856711a8e74b)† | iPad, iPhone (no page colour on iPhone) | PARTLY (map colours notebooks automatically; no choice) |
| Page templates | Insert > Page Templates, by category; only for pages without notes — [Apply](https://support.microsoft.com/en-us/onenote/apply-a-onenote-template-to-a-page)†. Save own from the Paper Size pane — [Create](https://support.microsoft.com/en-us/onenote/create-or-customize-page-templates)† | Win — [E] | HAS (own templates, defaults per notebook, variables); no ready-made gallery |
| Section password | Per section, not notebook; cannot be recovered; locked sections drop out of tag summaries — [Support](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/protect-your-notes-with-a-password)†. Auto-lock 1 minute to 1 day, or on leaving — [O]; Ctrl+Alt+L locks all — [S] | All — [E] | PARTLY (whole vault with auto-lock and recovery key; no single notebook) |
| Quick Note | Small window, Ctrl+Shift+M or Alt+Win+N — [S] | Win | PARTLY (Alt+N inside the app; no global capture or inbox) |
| Dock to Desktop | Sidebar on any screen edge, stays on top — [Tech Community](https://techcommunity.microsoft.com/blog/microsoft_365blog/get-the-most-out-of-onenote-with-these-little-known-features/4403602); Ctrl+Alt+D — [S] | Win | MISSING |
| Linked notes | Notes taken while docked link to the web page, document or page in view, with snippets and thumbnails — [O] | Win | MISSING |
| Wiki links | Typing `[[ ]]` links to a page or section; unknown name gets a dashed underline and creates the page on click — [O] | Win | HAS, plus backlinks |
| Link to paragraph | Right-click paragraph handle > Copy Link to Paragraph — [Support](https://support.microsoft.com/en-us/office/create-links-to-notebooks-sections-pages-and-paragraphs-35a2c5e3-87fd-400a-a4f5-ef82e778c208)† | Win | MISSING (links reach notes only) |
| Back/forward, tabs, windows | Visited pages Alt+Left/Right; new window Ctrl+M — [S] | Win | PARTLY (browser can open a second tab; back/forward not verified) |
| Search | All Ctrl+E, page Ctrl+F, scope choice, results pane — [S] | Win | HAS for all notes, handwriting and PDF text; no scope choice seen |

### Inferences
- Subpages, manual order, favourites and colours could share one small order/metadata file. InkMap already has a recent list: its switcher sorts by change time.

### Gaps
- Pinned/favourite and recent pages, and hover page previews: no reliable source found for current OneNote.

## Capture and structured content

### Takeaway
This is the widest gap: audio, note tags with a summary, arbitrary attachments, table sorting and calculation, and web/screen clipping.

### Cited Findings

| Feature | What OneNote does | Platforms | InkMap |
|---|---|---|---|
| Audio recording | Notes written while recording are linked; See Playback moves to the notes of that moment — [Support](https://support.microsoft.com/en-us/office/record-audio-or-video-notes-b90fa4a2-253b-47ec-99bd-c9b368268465)†. Play Ctrl+Alt+P, stop Ctrl+Alt+S, ±10 s Ctrl+Alt+Y/U — [S] | All — [E] | MISSING |
| Video recording | Home > Record Video — same page† | Win — [E] | MISSING |
| Audio search | Finds spoken words; must be switched on under Options > Audio & Video — [Support](https://support.microsoft.com/en-US/OneNote/onenote-help-and-learning/search-notes-in-onenote)† | Win options path | MISSING |
| Transcribe | Transcript with speakers, speed control, click a time to jump, ink replays in step. One new transcript per page; accepts wav, mp4, m4a, mp3; needs subscription and internet — [Insider blog](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/transcribe-and-ink-experience-in-onenote-on-windows/4217122) | Win | MISSING |
| Dictation | Speech to text with voice commands; many languages, some in preview — [Support](https://support.microsoft.com/en-us/onenote/dictate-your-notes-in-onenote)† | Not verified | MISSING |
| Screen clipping | Win+Shift+S, then Ctrl+V — [S] | Win | PARTLY (paste an image; no own clip button) |
| Web Clipper | Full page or region as picture; article as editable text with highlighting and font choice; PDF page range; YouTube; choose section, add note — [Support](https://support.microsoft.com/en-us/onenote/getting-started-with-the-onenote-web-clipper) | Edge, Chrome | MISSING |
| File attachments | Copies any files onto the page; the copy does not follow the original — [Support](https://support.microsoft.com/en-us/office/basic-tasks-in-onenote-on-windows-2eee07df-9f05-4d5f-9806-afcadb2d80b9) | Win documented | PARTLY (images and PDF only; server refuses other types) |
| File printout | Alt+N, O — [S]; long ones can span pages, can sit in background — [O]; "Send to OneNote" printer on Win, web, Mac — [E] | See left | PARTLY (PDF pages; no Office files or printer) |
| Embedded web content | Embeds YouTube, Forms, GeoGebra — [E] | Not Android | MISSING |
| Stickers | Alt+N, S — [S] | Win, web, Mac, iPad — [E] | MISSING (images work) |
| Date/time stamp | Date Alt+Shift+D, time Alt+Shift+T, both Alt+Shift+F — [S] | Win | PARTLY (template variables; no insert command) |
| Typed equations | Alt+= — [S] | Win documented | HAS (LaTeX) |
| Pasted MathML | Renders on the page — [Geeky Gadgets, Oct 2026](https://www.geeky-gadgets.com/new-microsoft-onenote-features/) (secondary) | Not stated | MISSING |
| Math Assistant | Ink to maths with stroke correction, solve with steps, 2D graphs — [Create](https://support.microsoft.com/en-us/education/onenote/create-math-equations-using-ink-or-text-with-math-assistant-in-onenote)†, [Solve](https://support.microsoft.com/en-us/office/solve-math-equations-with-math-assistant-in-onenote-1b37bb8d-ecd1-40d7-8d0f-5e6e46547441)†, [Graph](https://support.microsoft.com/en-us/onenote/draw-graphs-of-math-functions-with-math-assistant-in-onenote)†. Practice quiz up to 20 questions, availability contradictory — [Quiz](https://support.microsoft.com/en-us/education/onenote/generate-a-practice-math-quiz-with-math-assistant-in-onenote)† | Win, web, iPad; not Mac — [E] | MISSING |
| Calculator in text | `1+1=` then Enter or Space; can be turned off — [O]. No spaces; + - * / % ^ !, SQRT(15), trigonometry, logs, ABS, mod — [Support](https://support.microsoft.com/en-US/OneNote/onenote-help-and-learning/insert-and-calculate-simple-math-equations-in-onenote)† | Win | MISSING |
| Tables: editing | Tab after text starts one; Ctrl+Enter row below; Ctrl+Alt+R/E column right/left — [S] | Win | HAS (grid editor, spreadsheet paste, alignment) |
| Tables: sort, header row | Layout > Sort, whole table or selected rows — [Support](https://support.microsoft.com/en-us/onenote/sort-table-data-in-onenote)† | Win | MISSING |
| Tables: to Excel | Becomes an embedded sheet with live preview; needs Excel — [Support](https://support.microsoft.com/en-us/office/convert-a-onenote-table-to-an-excel-worksheet-f693d0ec-aad7-4441-9596-e5e1e641935d)† | Win | MISSING (no CSV export) |
| Tables: merge cells | In Insider preview, July 2025 — [Education blog](https://techcommunity.microsoft.com/blog/educationblog/whats-new-in-onenote-for-edu---back-to-school-2025/4443047) | Win, Mac | MISSING (Markdown tables cannot) |
| Note tags | On a paragraph: Ctrl+1 To Do, 2 Important, 3 Question, 4 Remember, 5 Definition, 6 Highlight, 7 Contact, 8 Address, 9 Phone; Ctrl+0 removes — [S] | All; Android phone "coming soon" — [E] | PARTLY (checkboxes; `#tags` belong to the note) |
| Custom tags | Name and icon — [Tech Community](https://techcommunity.microsoft.com/t5/office-365-blog/custom-tags-available-soon-in-onenote/ba-p/302898)† | Win, web, Mac — [E]; [2025 blog](https://techcommunity.microsoft.com/blog/microsoft_365blog/get-the-most-out-of-onenote-with-these-little-known-features/4403602) says Windows only | PARTLY (any `#tag`, no icon) |
| Find Tags | Pane lists tagged notes; click to jump; Create Summary Page — [Support](https://support.microsoft.com/en-au/office/search-for-tagged-notes-in-onenote-7077a645-65ed-498f-ad94-61d6274efe79)† | Tag search: Win, Mac — [E] | PARTLY (Tasks lists checkboxes only) |
| Outlook tasks | Ctrl+Shift+1–5: today, tomorrow, this week, next week, no date — [S] | Win | PARTLY (own tasks with `@date`; no reminders) |
| Meeting details | Inserts from Outlook | Win, web, Mac, iPad — [E] | MISSING |
| Email a page | Ctrl+Shift+E — [S]; can attach original — [O] | Win | MISSING |

### Inferences
- InkMap already stores when each stroke began (`at`, set in `src/board.ts`), a base for both audio sync and replay.
- Paragraph tags could be plain Markdown markers, listed in a view like Tasks.

### Gaps
- Current in-app camera scanning on iPad/Android, and dictation platforms: not verified.
- Table formulas: none found. Whether the calculator works inside cells was not confirmed.

## Ink and page appearance

### Takeaway
InkMap matches the basics: pressure, lasso, both erasers, hold-to-shape, ink to text. Missing are pen kinds, ruler, laser pointer, replay, gestures, page colour and size.

### Cited Findings

| Feature | What OneNote does | Platforms | InkMap |
|---|---|---|---|
| Pens | Thicknesses, custom colours, effect pens (Galaxy, Rainbow, Lava) — [Drawing Tools](https://support.microsoft.com/en-US/OneNote/onenote-help-and-learning/learn-more-about-drawing-tools). Effect colours on Win and iPad only — [E]. Up to 15 pens† | See left | PARTLY (one pen kind, six colours, six saved pens; no free colour) |
| Fountain and brush pen | Added October 2024 — [Insider blog](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/unleash-your-creativity-with-new-pen-tools-in-onenote/4261197)† | Win | MISSING as separate kinds |
| Highlighter | Five thicknesses — [Drawing Tools] above | Not stated | HAS |
| Erasers | Whole stroke, or point eraser in several sizes — [Drawing Tools] above | Not stated | PARTLY (both kinds; no size choice) |
| Lasso | Freeform selection of ink — [Drawing Tools] above | Not stated | HAS |
| Multi-tap selection | Each tap widens: word, line, paragraph, page — [O] | Win | MISSING |
| Scratch-out | Scribbling over ink erases it — [O] | Win | MISSING |
| Ink to shape | Ink to Shape button — [Support](https://support.microsoft.com/en-us/onenote/convert-your-ink-to-shapes-and-math-equations)†; draw and hold — [O] | Win, iPad — [E] | HAS (line, box, ellipse; no triangle) |
| Ink to text | Lasso > Ink to Text, text sized like the writing — [Support](https://support.microsoft.com/en-US/OneNote/onenote-help-and-learning/convert-your-ink-to-text-shape-and-math-equations)† | Not stated | HAS (makes a card, leaves ink) |
| Ink to Text Pen | Converts while writing; US English only at launch in 2023 — [Insider blog](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/introducing-the-ink-to-text-pen-tool-in-word-onenote-and-powerpoint-for-windows/4222008)† | Win | MISSING |
| Ink replay | Plays strokes in order — [Support](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/ink-replay)† | Win | MISSING |
| Ruler | Straight lines at any angle; rotates with two fingers — [Drawing Tools] above | Win | PARTLY (Shift for straight) |
| Laser pointer | Six colours — [Drawing Tools] above | Win, Microsoft 365 | MISSING |
| Ink moves with picture or PDF | Option — [O] | Win | MISSING (not automatic) |
| Rule lines, grid | Toggle Ctrl+Shift+R — [S]; Win, web, Mac, iPad — [E] | See left | HAS (dots, grid, lines, plain; one spacing) |
| Page colour | View > Page Color, or No Color — [Style notes](https://support.microsoft.com/en-us/office/style-your-notes-240b3a6c-a194-4a14-917f-6a1a9515e8ae)† | Win, Mac, iPad | MISSING |
| Paper size, margins | View > Paper Size pane — [Support](https://support.microsoft.com/en-us/onenote/create-or-customize-page-templates)† | Win | MISSING (unbounded canvas) |
| Picture as background | Right-click > Set Picture as Background; it can then not be selected — [Support](https://support.microsoft.com/en-US/OneNote/onenote-help-and-learning/insert-a-picture-on-a-page)† | Win, Mac | PARTLY (PDF pages act as background; pictures do not) |
| Full page view | F11 — [S] | Win | PARTLY (browser full screen; no focus mode) |
| Crop picture | Handles or arrow keys — [Geeky Gadgets, Jan 2026](https://www.geeky-gadgets.com/latest-onenote-update-2026/) (secondary) | Not stated | MISSING |

### Inferences
- Pen kinds, scratch-out, laser and replay build on data InkMap already keeps (pressure, stroke order).

### Gaps
- Handwriting straightening: no Microsoft source confirms it in OneNote. Do not claim it exists.
- Pencil with tilt: not confirmed. Mac and Android pen lists: not found.

## Reading, output, safety and Copilot

### Takeaway
InkMap has history, trash, sync and an assistant. Missing are read aloud, text in pictures, foldable text, dated backups and wider export.

### Cited Findings

| Feature | What OneNote does | Platforms | InkMap |
|---|---|---|---|
| Immersive Reader | Read aloud from a clicked word, syllables, parts of speech, picture dictionary, translation by word or document — [Support](https://support.microsoft.com/en-us/topic/use-immersive-reader-for-onenote-10712138-b4ed-4513-958d-d9a1b3038170)†; line focus of 1, 3 or 5 lines — [Support](https://support.microsoft.com/en-au/education/onenote/use-line-focus-in-immersive-reader-for-office-for-the-web-and-onenote)† | All but Android — [E] | MISSING |
| Spelling | F7; thesaurus Shift+F7 — [S]; language for a whole page or as default — [Insider blog](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/more-control-over-proofing-language-in-onenote-on-windows/4477228) | Win | PARTLY (browser spell check; no language choice) |
| Text in pictures | Searchable; Copy Text from Picture — [Support](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/copy-text-from-pictures-and-file-printouts-using-ocr-in-onenote)†; can be turned off — [O] | Win; Mac has [its own page](https://support.microsoft.com/en-us/office/copy-text-from-inserted-pictures-in-onenote-for-mac-b840c9a0-6f25-423c-bbb5-f240cc07d4db)†, though a 2025 blog says Windows only | MISSING (its recogniser reads strokes; captions by hand) |
| Collapsible outline | Collapse/expand heading Alt+Shift+- / =; show levels Alt+Shift+1–9, all with 0 — [S] | Win | MISSING |
| Text styles | Headings Ctrl+Alt+1–6, highlight Ctrl+Alt+H, format painter — [S] | Win | PARTLY (Markdown; no highlight, no formatting keys) |
| Move paragraphs | Alt+Shift+Up/Down — [S] | Win | HAS (editor's standard keys; not tested) |
| Export | Page, section or notebook as OneNote section, Word, PDF, XPS, web page. Mac, iPad, iPhone, Android: page to PDF. Web: notebook export with personal accounts — [D] | See left | PARTLY (canvas PDF/PNG/SVG, page by print; no docx or whole notebook) |
| Page versions | History: restore, filter by time or author, delete — [Tech Community](https://techcommunity.microsoft.com/blog/microsoft_365blog/get-the-most-out-of-onenote-with-these-little-known-features/4403602) | Win, Mac, web | HAS |
| Recycle bin | 60 days — [D] | Win, Mac, iPad, web ([E] also lists iPhone and Android tablet) | HAS |
| Backups | Win daily, kept 2 weeks; Mac weekly, last 2 — [D]. iOS automatic from March 2026 — [MC1235123](https://mc.merill.net/message/MC1235123)† | Not web, Android | MISSING (history per note, no dated full copy) |
| Sharing, live editing | Live sync — [E]; mark unread Ctrl+Q — [S]; versions by author, above | All | MISSING by design (single user; WebDAV merge) |
| Class Notebook | Distribute pages, review work — [E] | Win, web, Mac, iPad | MISSING, out of scope |
| Copilot, general | Summarise, to-do lists, rewrite — [Support](https://support.microsoft.com/en-us/onenote/welcome-to-copilot-in-onenote)† | Licence needed | HAS (local or Claude) |
| Copilot, new | Searches page to all open notebooks; reads ink, printouts and embedded PDF/Office files; "Chat only" or "Allow editing"; creates Word, Excel, PowerPoint, infographics, draft mail — [Insider blog, Dec 2026](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/do-more-in-the-refreshed-onenote/4580408) | Win, iPad preview | PARTLY (searches, edits, undo; no Office output) |
| Text suggestions | Grey prediction, Tab accepts — [O] | Win | MISSING |

### Inferences
- InkMap is ahead on some points: undo of assistant changes is documented, while [Office Watch](https://office-watch.com/2026/onenote-checkboxes-copilot/) found no statement from Microsoft on undoing bulk edits. Graph map, backlinks and offline models are not in the OneNote sources read.
- The recogniser InkMap uses for ink might also read pictures; needs a test.

### Gaps
- Whether OneNote has translation outside Immersive Reader now: not checked.

## What changed in 2025 and 2026

### Takeaway
Additions centred on Copilot, tables, proofing and a visual refresh. Microsoft retired old entry points: the Windows 10 app, email capture, Lens, and Loop on the web.

### Cited Findings

**Removed or retired**
- Email to me@onenote.com ended March 2025; replaced by Send to OneNote in Outlook — [MC1011145](https://mc.merill.net/message/MC1011145)†
- OneNote for Windows 10: support ended 14 October 2025; read-only, with export — [Support](https://support.microsoft.com/onenote/what-is-happening-to-onenote-for-windows-10)
- Microsoft Lens: retired from January 2026, last scans 9 March 2026; OneDrive scanning suggested instead — [Support](https://support.microsoft.com/en-us/lens/)†, [Thurrott](https://www.thurrott.com/cloud/331644/microsoft-lens-app-to-be-retired-on-march-9)†
- Loop components in OneNote for the web: mid-September 2026; they become links, Windows keeps them — [MC1454385](https://mc.merill.net/message/MC1454385)

**Added**
- 2025: merged table cells (preview, July); paste text only with Ctrl+Shift+V on Win, Mac, web; Class Notebook built into Win and Mac — [Education blog](https://techcommunity.microsoft.com/blog/educationblog/whats-new-in-onenote-for-edu---back-to-school-2025/4443047)
- January 2026: page-wide proofing language, expected generally available by month end — [Insider blog](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/more-control-over-proofing-language-in-onenote-on-windows/4477228)
- January 2026: Copilot Chat on the open page, picture crop, sensitivity labels on sections, round to-do tag — [Geeky Gadgets](https://www.geeky-gadgets.com/latest-onenote-update-2026/) (secondary)
- Autumn 2026: Copilot Notebooks for more business and education users, with infographics and study guides (flashcards, quizzes); MathML paste — [Geeky Gadgets](https://www.geeky-gadgets.com/new-microsoft-onenote-features/) (secondary)
- October 2026 (planned): multimodal recording in Copilot Notebooks on Windows — [MC1405506](https://mc.merill.net/message/MC1405506)†

**In preview or announced, not generally available**
- Visual refresh for Insiders on Win and iPad; Aptos font and new tag icons, square checkbox again, also reaching Mac, iPhone, Android — [Insider blog](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/do-more-in-the-refreshed-onenote/4580408)
- New Copilot: worldwide for eligible business users January 2027, Win and iPad — [Office Watch](https://office-watch.com/2026/onenote-checkboxes-copilot/), citing MC1559641
- Dark mode on the web: January 2027 — same article

### Inferences
- **Best missing candidates for a local, pen-first app** (my judgement): 1. paragraph tags with a Find Tags view; 2. audio synced to ink; 3. favourites, manual order, subpages; 4. calculator, table sort, date stamp; 5. pen kinds, eraser sizes, scratch-out, laser, replay; 6. text in pictures; 7. any file as attachment; 8. foldable headings and links to headings; 9. page colour, locked background picture, focus mode; 10. read aloud; 11. notebook export and dated backup.
- **Poor fit:** Outlook, Loop, Class Notebook, sensitivity labels, live co-editing.

### Gaps
- The Microsoft 365 roadmap was not read directly, so this list may miss smaller 2025–2026 releases, mainly on Mac, web and Android.
