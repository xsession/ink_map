# OneNote still leads on capture and structure

InkMap already has what OneNote users say they would miss most: a pen on an endless page, PDF annotation, and handwriting search. What it lacks falls into three groups: **structure** (your own note order, subpages, tags on a paragraph, a password on one notebook), **capture** (audio synced to ink, text in pictures, any file as an attachment, web clipping) and **finish** (editing without visible markup, page sizes for printing, read aloud). User evidence is strongest for markup-free editing, manual order, partial locking and picture text. It is surprisingly thin for synced audio, and I found no counted demand for a tag summary. Nearly everything can be built offline with open-source parts. The exceptions are practical: microphone, camera and screen capture do not work on InkMap's plain-HTTP tablet link, good Hungarian transcription needs a model of roughly 570 MB or more, and faithful Office printouts need LibreOffice installed. Build first: manual order with favourites, paragraph tags, folding, a calculator and table sorting, and picture text. InkMap's status here is **as of commit a9ff810 (28 December 2026)**; some of these features are being built right now, so check the current code before starting any.

## Pen basics match, but three gaps are wide

Status comes from reading InkMap's code and README at that commit, not from running the app. The OneNote side draws mainly on Microsoft's [shortcut list](https://support.microsoft.com/en-us/office/keyboard-shortcuts-in-onenote-44b8b3f4-c274-4bcc-a089-e80fdcc87950) and [platform table](https://support.microsoft.com/en-us/education/onenote/comparing-educational-features-onenote-class-notebook-across-platforms-devices), which is undated. Some Microsoft pages were seen only as search extracts, marked † below. "Windows" often means only that Windows is where the feature is documented.

InkMap already covers nested notebooks, wiki links with backlinks, templates, typed LaTeX, table editing, lasso, both eraser types, hold-to-shape, ink to text, making room between lines, page history and a trash. It also has a graph map and an assistant that runs on local models, neither of which turned up in the OneNote sources.

| Area | OneNote feature | Where in OneNote | InkMap at a9ff810 |
|---|---|---|---|
| Structure | Subpages; manual page order ([shortcuts](https://support.microsoft.com/en-us/office/keyboard-shortcuts-in-onenote-44b8b3f4-c274-4bcc-a089-e80fdcc87950)) | Windows | Missing |
| | Tags on a paragraph, with a pane and [summary page](https://support.microsoft.com/en-au/office/search-for-tagged-notes-in-onenote-7077a645-65ed-498f-ad94-61d6274efe79)† | Tags: all, Android phone "coming soon". Tag search: Windows, Mac | Partly: checkboxes, and `#tags` for whole notes |
| | [Password on one section](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/protect-your-notes-with-a-password)† | All | Partly: whole vault only |
| | Collapsible headings; [link to a paragraph](https://support.microsoft.com/en-us/office/create-links-to-notebooks-sections-pages-and-paragraphs-35a2c5e3-87fd-400a-a4f5-ef82e778c208)† | Windows | Missing |
| Capture | [Audio linked to notes](https://support.microsoft.com/en-us/office/record-audio-or-video-notes-b90fa4a2-253b-47ec-99bd-c9b368268465)† | All | Missing |
| | [Transcript with ink replay](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/transcribe-and-ink-experience-in-onenote-on-windows/4217122); needs subscription and internet | Windows | Missing |
| | [Dictation](https://support.microsoft.com/en-us/onenote/dictate-your-notes-in-onenote)† | Not verified | Missing |
| | [Search and copy text in pictures](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/copy-text-from-pictures-and-file-printouts-using-ocr-in-onenote)† | Windows; Mac sources conflict | Missing |
| | [Any file attached](https://support.microsoft.com/en-us/office/basic-tasks-in-onenote-on-windows-2eee07df-9f05-4d5f-9806-afcadb2d80b9); Office printouts | Windows; print driver also web, Mac | Partly: images and PDF |
| | [Web Clipper](https://support.microsoft.com/en-us/onenote/getting-started-with-the-onenote-web-clipper) | Edge, Chrome | Missing |
| | [Docked window with linked notes](https://support.microsoft.com/en-us/onenote/onenote-options-advanced) | Windows | Missing |
| Calculation | [Inline sums such as `1+1=`](https://support.microsoft.com/en-us/onenote/onenote-options-advanced); [table sort](https://support.microsoft.com/en-us/onenote/sort-table-data-in-onenote)† | Windows | Missing |
| | [Ink to maths](https://support.microsoft.com/en-us/education/onenote/create-math-equations-using-ink-or-text-with-math-assistant-in-onenote)†, with solving and graphs | Windows, web, iPad | Missing |
| Ink | [Ruler, laser pointer, effect pens](https://support.microsoft.com/en-US/OneNote/onenote-help-and-learning/learn-more-about-drawing-tools); [ink replay](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/ink-replay)†; [scratch-out](https://support.microsoft.com/en-us/onenote/onenote-options-advanced) | Windows; effect colours also iPad | Missing, except Shift for straight lines |
| Page | [Page colour](https://support.microsoft.com/en-us/office/style-your-notes-240b3a6c-a194-4a14-917f-6a1a9515e8ae)†; [paper size and margins](https://support.microsoft.com/en-us/onenote/create-or-customize-page-templates)† | Colour: Windows, Mac, iPad. Size: Windows | Missing |
| Reading | [Immersive Reader](https://support.microsoft.com/en-us/topic/use-immersive-reader-for-onenote-10712138-b4ed-4513-958d-d9a1b3038170)†, including read aloud | All but Android | Missing |
| Safety | [Notebook export; dated backups](https://support.microsoft.com/en-us/onenote/onenote-platform-data-protection-recovery) | Export varies; backups Windows, Mac | Partly: page and canvas export, history per note |

**The platform column matters.** Several headline features, including docking, replay, transcripts and table sorting, were found documented only for Windows. A browser version in InkMap would therefore reach devices where OneNote may not offer the feature.

Some gaps are not worth closing in a single-user, local app: Class Notebook, live co-editing, Outlook meeting details, sensitivity labels and Loop. Microsoft itself is [removing Loop components from OneNote on the web](https://mc.merill.net/message/MC1454385). Its newest work leans on Copilot, which can now [search all open notebooks and create Office files](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/do-more-in-the-refreshed-onenote/4580408), in preview on Windows and iPad.

## Users want plain editing and their own order

No survey ranking OneNote features was found. Reddit, G2, Capterra and Microsoft's own feedback votes could not be read. This ranking therefore rests on requests in rival apps, which over-represent technical users and under-represent students and office workers. Counts are first-post likes unless stated, many threads predate 2024, and **figures from different sites cannot be compared**.

The strongest reasons to stay with OneNote are already met in InkMap. Obsidian's requests for [pen on canvas](https://forum.obsidian.md/t/50245) (188) and [stylus drawing](https://forum.obsidian.md/t/3090) (166) are long-running, and one Joplin user called drawing on the page [the only thing keeping them on OneNote](https://discourse.joplinapp.org/t/45307). These are the gaps that remain, in order of evidence:

| Rank | Still missing or partial | Evidence | Strength |
|---|---|---|---|
| 1 | Manual order | [Obsidian custom sort](https://forum.obsidian.md/t/1602), 253 likes, 56,787 views | Strong |
| 2 | Typing without visible markup | [Obsidian visual editor](https://forum.obsidian.md/t/41517), 82 likes, 804 across the thread; one poster names it as the only thing keeping them on OneNote | Strong |
| 3 | Lock part of the notes | [Obsidian lock folder](https://forum.obsidian.md/t/1754), 85 likes, 81,544 views | Strong for locking, medium for sections |
| 4 | Import from OneNote | [Obsidian migration topic](https://forum.obsidian.md/t/3055), 84,528 views; a [$1,000 bounty](https://github.com/obsidianmd/obsidian-importer/issues/11) | Strong among switchers |
| 5 | Text in pictures | [Joplin OCR](https://github.com/laurent22/joplin/issues/807), 55 reactions; [Obsidian image OCR](https://forum.obsidian.md/t/6854), 36 | Medium to strong |
| 6 | Good printing | [Obsidian printing](https://forum.obsidian.md/t/54905), 32 likes, 140 across the thread | Medium |
| 7 | Attachments kept with their note | [Obsidian](https://forum.obsidian.md/t/38832), 22 likes, 105 across the thread; names OneNote | Medium |
| 8 | Audio synced to notes | [Obsidian](https://forum.obsidian.md/t/6462), 24; [Joplin](https://discourse.joplinapp.org/t/28254), 4 | Weak to medium |
| 9 | Web clipper, docking, subpages, merged cells | [20 reactions](https://github.com/laurent22/joplin/issues/135), [3 likes](https://forum.obsidian.md/t/75073), [1 like](https://forum.obsidian.md/t/35222), [2 likes](https://forum.obsidian.md/t/78051) | Weak |
| 10 | Paragraph tags with a summary | No counted request found | Not established |

Two rows need judgement. **Audio** is probably undercounted: the people who record lectures and meetings are not the people who vote on these forums. InkMap also stores when each stroke began, so half of the groundwork exists. **Paragraph tags** have no votes but cost little, because InkMap already lists checkboxes across notes. I place both higher in the build order than their votes justify, and this is a judgement.

OneNote's weaknesses point to a second kind of value. Users report [notebooks lost after sync problems](https://learn.microsoft.com/en-us/answers/questions/5790534/sync-issues-with-onenote), [ink shifted by a sync conflict and text sliced across printed pages](https://news.ycombinator.com/item?id=39008658), and [annotated PDFs that split when exported](https://learn.microsoft.com/en-us/answers/questions/5402805/issue-with-printing-exporting-annotated-pdfs-in-on). These are individual reports of unknown frequency; [another user](https://news.ycombinator.com/item?id=42999380) finds OneNote's sync more reliable than Obsidian's. Still, page frames and dependable export answer a known complaint, not only a missing checkbox.

## Most of it fits existing libraries

Nothing below was prototyped. Effort (S, M, L) and any design without a link are judgements. Versions, licences and sizes were read on 28 December 2026.

### Structure and editing need almost no new dependencies

| Feature | How to build it | Effort |
|---|---|---|
| Manual order, subpages, favourites, colours | One small order file per notebook, holding sequence, indent, pin and colour. Notes missing from it sort last, so outside edits stay safe | S–M |
| Paragraph tags | Plain-text markers in Markdown, listed in a view beside Tasks | S–M |
| Typing without markup | CodeMirror, already InkMap's editor, can [hide text or show a widget in its place](https://codemirror.net/examples/decoration/). Hide markers except on the cursor's line; the file stays Markdown | M |
| Folding headings | CodeMirror's Markdown package already [computes heading sections](https://github.com/codemirror/lang-markdown/blob/main/src/markdown.ts); add the fold controls | S |
| Links to headings | Accept `[[Note#Heading]]` and scroll to it | S |
| Calculator | An own parser of about 150 lines, with decimal comma. Suggest after `=`, insert on Enter | S |
| Table sort and formulas | Browser language-aware sorting; formulas in a comment below the table so files stay portable | M |
| Pen kinds, laser, eraser sizes, scratch-out | Variations on existing stroke drawing | S each |
| Ink replay | Sort by stroke start time and shorten pauses. Times exist per stroke, not per point; erased ink is absent | S |
| Page size and printing | Page frames on the canvas, cut by the existing PDF export; CSS [`@page`](https://github.com/mdn/browser-compat-data/blob/main/css/at-rules/page.json) for text pages. CSS page numbers work in Chromium only | M |

**Avoid HyperFormula** for table formulas: version 4 is [proprietary](https://unpkg.com/hyperformula/LICENSE.txt).

**A password on one notebook** is harder than it looks (M–L). The encryption can reuse the vault's existing scrypt and AES-256-GCM. The danger is copies elsewhere: search index, recognised text, history, trash, map pictures, assistant tools and earlier sync copies. A locked note must be treated as absent everywhere, and the user must decide whether to delete its old history.

### Capture needs browser permissions or larger models

**Audio with ink (M).** Record with [MediaRecorder](https://github.com/mdn/browser-compat-data/blob/main/api/MediaRecorder.json) in short chunks that the server appends, so a crash loses only seconds. Chunked WebM has [neither duration nor a seek index](https://blog.addpipe.com/duration-in-webm-videos-produced-by-chrome/), so repackage it at the end with [Mediabunny](https://github.com/Vanilagy/mediabunny) (MPL-2.0). Store each recording's start and pauses; a stroke's position is its own start time minus those. Strokes added during playback need an explicit link instead. In an encrypted vault, encrypt every chunk, or audio leaks to disk.

**Transcription (M–L).** Run it after recording, not live. In one person's test, Whisper large-v3-turbo reached [16.1% word errors in Hungarian](https://huggingface.co/sarpba/whisper-teszt-eredmenyek) with normalised text. The compressed version is a [574 MB download](https://huggingface.co/ggerganov/whisper.cpp), and compression may cost some accuracy. NVIDIA's Parakeet v3 reports [15.7%](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), though the two may not be measured alike. The best route is an installed whisper.cpp started by the Node server. [Transformers.js](https://www.npmjs.com/package/@huggingface/transformers) in the browser is the fallback. The same engine could serve dictation in short segments. No error rate for lecture recordings was found, and the test's author saw some models invent text.

**Text in pictures and scans (M).** InkMap has only the recognition half of PP-OCRv6. Add the matching [9.9 MB detection model](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_det_onnx) (Apache-2.0), save text with its position, and process pages in the background. That gives search highlights and copyable text. Speed in the browser is unmeasured.

**Attachments and printouts (S, then M).** Accept any file, but serve it as a download so it can never run inside the app. For Office printouts call an installed LibreOffice directly, with macros disabled, no network, a time limit and a throwaway profile. Its [2026 security fixes](https://www.libreoffice.org/security/) include code execution flaws, so isolation is necessary. Without LibreOffice, attach the file and suggest saving it as PDF.

**Web clipper (M).** Build a small browser extension. Chrome now [asks permission before pages reach local addresses](https://developer.chrome.com/blog/local-network-access), while [extensions with host permission are allowed](https://docs.google.com/document/d/1QQkqehw8umtAgz5z0um7THx-aoU251p705FbIQjDuGs/edit). Use [Readability](https://github.com/mozilla/readability) and [Turndown](https://www.npmjs.com/package/turndown), sanitise the result, and give the clipper its own write-only access key.

**Read aloud (S).** Use the browser's speech function but offer only voices marked [`localService`](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService), because some Chrome voices are [remote](https://github.com/chromium/chromium/blob/main/chrome/browser/resources/network_speech_synthesis/mv2/manifest.json) and would send note text away. Where no local voice exists, [Piper](https://huggingface.co/rhasspy/piper-voices/tree/main/hu/hu_HU) has three Hungarian voices of 63 MB each. Its [espeak-ng component](https://github.com/OHF-Voice/piper1-gpl) is GPL, so keep it an optional download.

**Screen clip, scan and docking (S–M).** Screen capture works through [`getDisplayMedia`](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia), always with the browser's own picker. For scanning, a four-corner correction of about 100 lines avoids a [13 MB OpenCV file](https://unpkg.com/@techstark/opencv-js/?meta). A floating note can use [Document Picture-in-Picture](https://developer.mozilla.org/en-US/docs/Web/API/Document_Picture-in-Picture_API), which stays above other windows but has limited browser support. A web page cannot reserve a screen edge as OneNote does, or see which document is open beside it.

**Ink to maths (M–L).** [Texo](https://huggingface.co/alephpi/FormulaNet) is small enough at about 80 MB, but its weights are AGPL-3.0, so it should be an optional download. Always show an editable preview, and test it on real handwriting first.

### Importing OneNote is the largest job, and a chance to lead

The Rust library [onenote.rs](https://github.com/msiemens/onenote.rs) (MPL-2.0) reads `.one` files including ink, without an account. Its latest release [fixed crafted files that caused crashes and endless loops](https://github.com/msiemens/onenote.rs/blob/master/CHANGELOG.md), so run it as WebAssembly in a worker with limits. Joplin's npm converter is not a shortcut: its [published files](https://unpkg.com/@joplin/onenote-converter/?meta) lack the compiled part.

Existing importers handle ink poorly. The Windows exporter [loses handwriting](https://github.com/alxnbl/onenote-md-exporter), and Obsidian's account route [puts all drawings into one image](https://github.com/obsidianmd/obsidian-importer/issues/264). **Import that keeps ink editable and in place would set InkMap apart** (L). Until then, exporting from OneNote to PDF already works, and Word files are a cheap second step.

## The tablet link decides the build order

InkMap's `--lan` mode uses plain HTTP. On such pages the browser [hides microphone and camera access entirely](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia); screen capture and floating windows are also limited to secure pages. Localhost counts as secure. **Audio would therefore work on the computer but not on the tablet, where people write.** A workable first version records on the computer while the user writes on the tablet, with the server correcting the clock difference. The full fix is HTTPS with a certificate the tablet trusts. Phone scanning escapes the problem, since an ordinary file field can open the camera.

I recommend this order:

| Step | Build | Why here |
|---|---|---|
| 1 | Manual order, subpages, favourites; paragraph tags; folding and heading links; calculator, table sort, date stamp; pen kinds, laser, replay | Low cost, no new permissions, covers the best-supported gap |
| 2 | Markup-free editing; picture text; any-file attachments; page frames and printing | Strong or medium demand, contained risk |
| 3 | Audio with ink, then transcription; screen clip; read aloud | Needs the tablet decision first |
| 4 | Notebook password; web clipper; Office printouts | Each opens a security surface and needs its own review |
| 5 | OneNote import; ink to maths | Largest or least certain; prototype before promising |

The main counter-argument is that students may want audio before anything in step 1. If lectures or meetings are the main use, move step 3 to the front; its groundwork is ready.

## Conclusion

The gap is less about ink than about everything around it. InkMap has solved the part rivals still struggle with, and what remains is mostly ordinary note-app work that needs care more than invention. The hard items are hard because of leaks, permissions and untrusted files, not missing algorithms.

Copying OneNote feature by feature would also copy its weak spots. Three small tests would settle the largest unknowns: transcribe one real Hungarian recording, run picture text on ten of the user's own screenshots, and import one real `.one` file with ink. Each result could change the order above.
