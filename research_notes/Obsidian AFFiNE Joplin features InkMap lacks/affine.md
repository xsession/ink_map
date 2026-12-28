# AFFiNE: features the baseline app lacks (as of 28 December 2026)

Newest stable release: **0.27.5, 26 December 2026** ([0.27.5 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.5)). "App" below means the app in `inkmap_today.md`. Gap labels: **REAL** (absent), **PARTIAL** (something is there), **DELIBERATE** (follows from being one-user, no-cloud, plain files). Labels are my judgement against the baseline. "Since" is the earliest release where I found the feature named; where the notes gave no version it says "not confirmed".

Evidence kinds: release notes, official pages, and the source and English UI strings at tag v0.27.5. Source shows that code exists in the release, not how well it works; I did not run AFFiNE.

## What does each missing feature do, since when, and at what price or place?

### Takeaway
The largest real gaps are databases with table, kanban and calendar views; typed page properties with rule-based collections; frames with a presentation mode; and editable mind maps. All of these are client-side features, so they do not in themselves need a cloud. Collaboration, comments, link sharing, calendar accounts and the built-in AI depend on an AFFiNE server, either its cloud or a self-hosted one.

### Cited Findings

**Plans (applies to everything below)**
- Free: unlimited local workspaces and unlimited doc and edgeless editing; cloud part limited to 10 GB, 10 MB per file, 3 members, 7 days of history, 3 devices — [AFFiNE pricing](https://affine.pro/pricing)
- Pro $6.75/month: 100 GB, 100 MB per file, 10 members, 30 days of history. Team $10/seat/month. AI add-on $8.90/month billed yearly. Believer $499.99 once — [AFFiNE pricing](https://affine.pro/pricing)
- Self-hosted without a licence: 10 seats and 100 GB per workspace, and own-key AI allowed — [entitlement source and tests, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/backend/native/src/entitlement.rs); the pricing page also lists 100 MB files and 30 days of history for this tier — [AFFiNE pricing](https://affine.pro/pricing)

**Databases and views**
- **Database block — REAL.** A block inside a page or on the canvas. View types in the release are exactly three: table, kanban, calendar — [view presets, v0.27.5](https://github.com/toeverything/AFFiNE/tree/v0.27.5/blocksuite/affine/data-view/src/view-presets). Client-side, local use free.
- Column types: checkbox, date, image, multi-select, number, progress, select, text — [property presets, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/blocksuite/affine/data-view/src/property-presets/pure-index.ts); plus created time, link, rich text and title — [database properties, v0.27.5](https://github.com/toeverything/AFFiNE/tree/v0.27.5/blocksuite/affine/blocks/database/src/properties). Number columns got formats in 0.26.2 — [0.26.2 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.26.2)
- Number column footers: sum, average, median, min, max, range — [number statistics, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/blocksuite/affine/data-view/src/core/statistics/number.ts). The app has tables with sorting and sums on "=", but no typed columns, filters, grouping or views.
- **Kanban view — REAL.** Grouping and layout switching improved in 0.26.2 — [0.26.2 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.26.2)
- **Calendar view — REAL.** Added in 0.27.0 (July 2026) — [0.27.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.0). It takes a start and an end date column, chosen card fields, filters and sorts, and can also show subscribed calendars — [calendar view types, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/blocksuite/affine/data-view/src/view-presets/calendar/types.ts). The app's calendar belongs to the journal only.
- Limits: a database is a block holding its own rows. **Relation and rollup columns do not exist**; a maintainer said on 26 June 2026 they are aimed at 0.28 — [discussion 8881](https://github.com/toeverything/AFFiNE/discussions/8881); the request is still open — [issue 15157](https://github.com/toeverything/AFFiNE/issues/15157); an outside implementation was closed unmerged on 23 November 2026 — [PR 15632](https://github.com/toeverything/AFFiNE/pull/15632). Gantt is an open request — [ideas board, sorted by votes](https://github.com/toeverything/AFFiNE/discussions/categories/ideas?discussions_q=sort%3Atop)

**Page properties and collections**
- **Typed page properties — PARTIAL.** Text, number, checkbox, date, tags, created/updated time and person, journal, template, page width, primary mode, canvas theme — [doc property types, v0.27.5](https://github.com/toeverything/AFFiNE/tree/v0.27.5/packages/frontend/core/src/components/workspace-property-types). The app reads front matter for tags but has no property editor.
- Import of Markdown front matter as page data since 0.26.0 — [0.26.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.26.0)
- **Collections — REAL.** Saved lists of pages, filled by rules and/or by hand-picked pages — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json). Rules can test tags, title, dates, author, favourite, shared, journal, template and any property — [collection filters, v0.27.5](https://github.com/toeverything/AFFiNE/tree/v0.27.5/packages/frontend/core/src/modules/collection-rules/impls/filters); lists can be grouped — [collection group-by, v0.27.5](https://github.com/toeverything/AFFiNE/tree/v0.27.5/packages/frontend/core/src/modules/collection-rules/impls/group-by). Reworked in 0.22 — [0.22.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.22.0). Each collection keeps its own display settings since 0.27.5 — [0.27.5 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.5). The app has folders, tags and search, but no saved rule-based list.

**Canvas**
- **Frames — REAL.** Named areas on the canvas; a link can point to one frame — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json). The app's "saved spots" are the nearest thing (PARTIAL for navigation, REAL for grouping and slides).
- **Presentation mode — REAL.** Shows frames one by one, full screen, arrow keys to move, Esc to leave, optional hidden toolbar — [presentation toolbar source, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/blocksuite/affine/blocks/frame/src/edgeless-toolbar/presentation-toolbar.ts). Frames as slides date from 0.8.0 — [0.8.0 launch post (search summary only)](https://affine.pro/blog/affine-080-launch-week-day4). Works on the client; free.
- **Mind maps — REAL.** Editable tree element with left, right and balanced layout and four styles — [mind map constants, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/blocksuite/affine/model/src/consts/mindmap.ts). Imports FreeMind `.mm` and OPML/`.xml` — [mind map import source, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/blocksuite/affine/gfx/mindmap/src/toolbar/utils/import-mindmap.ts). Free and local; only AI generation needs a server. The app's note map shows notes, not a tree inside a page.
- **Connectors that attach to shapes — PARTIAL.** Since 0.27.5 Shift snaps the angle to 15 degrees — [0.27.5 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.5). The app links cards to each other.
- **Any block on the canvas** (databases, embedded web pages, linked pages, shapes) — [AFFiNE README](https://github.com/toeverything/AFFiNE/blob/v0.27.5/README.md). PARTIAL: the app has Markdown cards, pictures, PDFs and live note previews; it lacks databases and web embeds there.
- **One document seen as page or canvas — PARTIAL.** Text and canvas are "fully merged" in AFFiNE — [AFFiNE README](https://github.com/toeverything/AFFiNE/blob/v0.27.5/README.md); an opt-in experimental switch controls which canvas blocks appear in the page — [feature flags, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/core/src/modules/feature-flag/constant.ts). The app has both page text and canvas per note, with cards rather than one shared block tree.

**Blocks and embeds**
- **Live web embeds — REAL.** Dedicated blocks for YouTube, Figma, GitHub, Loom, HTML and generic iframe — [embed blocks, v0.27.5](https://github.com/toeverything/AFFiNE/tree/v0.27.5/blocksuite/affine/blocks/embed/src). Need the internet to show content.
- **Diagram and markup previews in code blocks — PARTIAL.** HTML, Mermaid and Typst — [code previews, v0.27.5](https://github.com/toeverything/AFFiNE/tree/v0.27.5/packages/frontend/core/src/blocksuite/view-extensions/code-block-preview). HTML since 0.22 — [0.22.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.22.0); Mermaid since 0.24.1 — [0.24.1 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.24.1); Typst since 0.26.0 — [0.26.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.26.0); full-screen Mermaid since 0.27.5 — [0.27.5 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.5). The app does diagrams only through plugins.
- **Callout block — REAL (not listed in the baseline).** Since 0.25.4 — [0.25.4 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.25.4); existing blocks can be turned into callouts since 0.27.5 — [0.27.5 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.5)
- **Page icons — REAL (not listed in the baseline).** Emoji or a coloured icon set, since 0.25.0 — [0.25.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.25.0)
- **Split view and in-app tabs, "peek" preview — not in the baseline, so check.** Pages and attachments can open in split view — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json); tab and peek modules exist in the client — [core modules, v0.27.5](https://github.com/toeverything/AFFiNE/tree/v0.27.5/packages/frontend/core/src/modules)

**Journals, calendar, templates**
- **Journal — mostly level.** Both have a journal with a calendar. AFFiNE can set a template for new journal pages — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json). The baseline lists templates and a journal but not whether they are joined.
- **External calendars — REAL.** Subscribe by URL and show events in the journal — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json); calendar integration first appears in 0.22 — [0.22.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.22.0). Google Calendar and CalDAV accounts since 0.26.0, called "Cloud Calendar integration" — [0.26.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.26.0). The account part runs on the server.
- **Templates — PARTIAL.** Any page can be marked as a template — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json); a public web gallery exists — [AFFiNE README](https://github.com/toeverything/AFFiNE/blob/v0.27.5/README.md). The app has templates with variables; AFFiNE's notes do not mention variables. "Custom Doc Templates" is still a top-voted open idea — [ideas board, sorted by votes](https://github.com/toeverything/AFFiNE/discussions/categories/ideas?discussions_q=sort%3Atop). AFFiNE lacks nothing here the app must copy except a gallery.

**AI**
- **Assistant on the server — PARTIAL.** Tools for reading, searching, writing and editing pages, reading a canvas, web search and crawling, and making code artifacts — [AI tools, v0.27.5](https://github.com/toeverything/AFFiNE/tree/v0.27.5/packages/backend/server/src/plugins/copilot/tools). Actions include rewriting, translating, summarising to a mind map, and slides (Beta) — [AFFiNE pricing](https://affine.pro/pricing). The app already has an assistant with local or hosted models. What it lacks by the baseline: output as mind map or slides, image generation, and named web search.
- **Whole-workspace retrieval by meaning ("embedding") — REAL/uncertain.** Can exclude pages and add extra files — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json). Since 0.22 — [0.22.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.22.0). The baseline mentions only full-text search.
- **Own keys (BYOK).** Experimental since 0.27.0 — [0.27.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.0). In the UI it "requires Pro, Team, or Believer" — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json); self-hosted free servers have it switched on by default entitlement — [entitlement source and tests, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/backend/native/src/entitlement.rs). Self-hosting supports OpenAI, Anthropic, Gemini and FAL; other compatible endpoints need `allowCustomEndpoint`; transcription and workspace indexing need a server-stored Gemini key — [self-hosted AI docs](https://docs.affine.pro/self-host-affine/administer/ai). The app is **ahead** here: local models are a documented path.
- **MCP — level.** AFFiNE since 0.25.0 — [0.25.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.25.0); page-writing tools were merged in January 2026 — [PR 14245](https://github.com/toeverything/AFFiNE/pull/14245). The app has an MCP server.
- **Meeting notes — PARTIAL.** Records system audio plus microphone on the desktop without a bot, then transcribes, summarises and makes a to-do list; "free in Beta" — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json). Only macOS 14.2+ and Windows; **not Linux** — [recording source, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/apps/electron/src/main/recording/feature.ts). Can react when a known call app starts — [recording app list, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/apps/electron/src/main/recording/allow-list.ts). The app records sound in step with ink but the baseline lists no transcription.

**Collaboration and sharing**
- **Live co-editing — DELIBERATE.** Real-time sync and collaboration across clients — [AFFiNE README](https://github.com/toeverything/AFFiNE/blob/v0.27.5/README.md); needs the cloud or a self-hosted server; member limits as above — [AFFiNE pricing](https://affine.pro/pricing)
- **Comments with mentions, attachments and notifications, also on canvas elements — DELIBERATE for team use, REAL for private margin notes.** Since 0.23.0 — [0.23.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.23.0)
- **Share a page by link, read-only — DELIBERATE/REAL.** "Sharing docs requires AFFiNE Sync"; per-page permissions need Pro or higher — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json). Sharing a whole collection is only a request — [ideas board, sorted by votes](https://github.com/toeverything/AFFiNE/discussions/categories/ideas?discussions_q=sort%3Atop). The app exports files but publishes nothing.
- **Workspace-wide sharing switch for admins** since 0.26.0 — [0.26.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.26.0). DELIBERATE.

**Apps and capture**
- **iOS and Android apps — REAL.** Listed next to Windows, macOS and Linux builds; meant mainly for capturing and reviewing, with sync through the cloud — [AFFiNE download](https://affine.pro/download). The iOS app is free, runs on iPad, and was at 0.27.1 (30 July 2026) — [App Store record](https://itunes.apple.com/lookup?id=6736937980)
- Phone limits: canvas editing and database editing on mobile are both **off by default**, behind experimental switches — [feature flags, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/core/src/modules/feature-flag/constant.ts)
- **Save to the app from other iOS apps (share sheet) — REAL.** Since 0.27.5 — [0.27.5 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.5)
- **Web clipper — level/PARTIAL.** Listed as an integration — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json). The app has a bookmarklet, not a browser extension.
- **Readwise highlight import — REAL.** Manual pull of new and changed highlights with an access token — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json)

**Imports**
- **OneNote, Obsidian, Bear and Notion — REAL.** Native client importers since 0.27.0 — [0.27.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.0); Obsidian and OneNote imports now report skipped files, 0.27.5 — [0.27.5 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.5). Notion is still marked experimental and takes HTML with subpages — [UI strings, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/i18n/src/resources/en.json)
- Word since 0.25.5 — [0.25.5 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.25.5); also Markdown, HTML, PDF and zip — [import transformers, v0.27.5](https://github.com/toeverything/AFFiNE/tree/v0.27.5/blocksuite/affine/widgets/linked-doc/src/transformers). Level with the app, which also takes ODT, RTF and MHT.

**Where the app is already ahead or equal (so not gaps)**
- **Plain Markdown files on disk.** AFFiNE's folder sync with Markdown files exists only as an experimental switch in canary desktop builds, off by default — [feature flags, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/core/src/modules/feature-flag/constant.ts), [disk sync panel source, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/core/src/desktop/dialogs/setting/workspace-setting/storage/disk-sync.tsx). A mirror pull request with limited write-back was closed unmerged — [PR 15285](https://github.com/toeverything/AFFiNE/pull/15285)
- **Encryption.** The request for end-to-end encryption was closed as a duplicate, with no maintainer answer on that page — [issue 14888](https://github.com/toeverything/AFFiNE/issues/14888)
- **Plugins.** README still says plugins are "coming soon" — [AFFiNE README](https://github.com/toeverything/AFFiNE/blob/v0.27.5/README.md); maintainer, 2 January 2026: "on our roadmap, but it is not a high priority" — [maintainer reply, discussion 14202](https://github.com/toeverything/AFFiNE/discussions/14202)
- **Graph of linked notes.** An open, untriaged request in AFFiNE — [issue 15756](https://github.com/toeverything/AFFiNE/issues/15756); the app has a note map.
- **PDF export.** AFFiNE's built-in PDF export is an off-by-default experiment that "may contain the wrong style" — [feature flags, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/frontend/core/src/modules/feature-flag/constant.ts). The app exports PDF, PNG and SVG.

### Inferences
- Suggested order by value for a single-user, ink-first, file-based app: (1) page properties plus rule-based lists, (2) table/kanban/calendar views over notes, (3) frames plus presentation, (4) mind map element with OPML import, (5) importers for Obsidian, Notion, OneNote and Bear, (6) callouts, page icons, Mermaid, (7) calendar by URL in the journal.
- Views over front matter would suit plain files better than AFFiNE's design, where rows live inside a database block. That would be different from AFFiNE, not a copy.
- Frames could grow out of "saved spots" by giving a spot a size, a name and an order.

### Gaps
- First versions of mind maps, collections, kanban, page properties, templates, split view, Readwise and web clipper: not confirmed.
- Presentation in 0.8.0 rests on a search summary; the page was not opened. Speaker notes and export of frames as multi-page PDF appeared only in search summaries, not confirmed.
- What happens to local workspaces that never touch a server when using comments: not confirmed.
- Android app version and tablet quality: not confirmed.
- The pricing page contradicts itself (it shows the same storage and per-seat lines for self-hosted Team as for cloud Team). Self-hosted free figures were cross-checked in source tests for seats and storage only.
- The feature list from source does not measure ink quality. AFFiNE has pen and highlighter tools; no comparison of pressure or handwriting search was made.

## What did AFFiNE add or remove during 2026?

### Takeaway
2026 brought calendar work (accounts in February, database view in July), four importers, own-key AI and faster canvas and search. I found no user-facing feature announced as removed; the breaks were in version compatibility and server configuration.

### Cited Findings
- **0.26.0, 6 February:** Typst previews, front matter import, Google Calendar and CalDAV, chunked and resumable uploads, faster large PDFs, native local index with better Chinese/Japanese/Korean and fuzzy search, workspace sharing control — [0.26.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.26.0)
- **0.26.2, 8 February:** kanban grouping, number formats — [0.26.2 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.26.2)
- **0.26.3, 25 February:** faster canvas drag and zoom, better filters, new admin panel — [0.26.3 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.26.3)
- **March, merged:** automatic date titles for new documents — [PR 14716](https://github.com/toeverything/AFFiNE/pull/14716)
- **0.27.0, 15 July:** own-key AI (experimental), database calendar view, importers for OneNote, Obsidian, Bear and Notion, lower canvas memory use, better touch, automatic cleanup of deleted files on the server — [0.27.0 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.0), [July 2026 update post](https://affine.pro/blog/whats-new-july-update-2026)
- **0.27.3, 23 July, and 0.27.4, 18 August:** importer fixes, mobile speed, cleanup of outdated documents, newer models — [0.27.3 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.3), [0.27.4 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.4)
- **0.27.5, 26 December:** reading/editing switch in the page header, Shift-snapped connectors, per-collection display, full-screen Mermaid, turn into callout, better offline PDF/Markdown/HTML export, iOS share sheet, mobile search opening at the matching block — [0.27.5 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.5)
- **Broken or withdrawn:** 0.27 clients need a 0.27+ server and 0.27 servers need 0.26+ clients; some server environment variables no longer work and settings move to `config.json` — [0.27.5 notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.5)
- **Announced, not shipped:** relation and rollup columns, aimed at 0.28 — [discussion 8881](https://github.com/toeverything/AFFiNE/discussions/8881)

### Inferences
- "Improve offline PDF export" in 0.27.5 and the still-off PDF export switch in the same tag suggest PDF export exists but is not a finished default.
- No plugin system, graph view, encryption or stable disk Markdown arrived in 2026, which are the points where the app differs most.

### Gaps
- The official "What's new" page and the self-hosting overview refused automated reading (HTTP 402), so silent removals could be missed.
- Pricing changes during 2026 were not traced.

## Which parts are open source, under which licence, and can they be reused?

### Takeaway
The client and in-tree BlockSuite are MIT and can be reused with the notice kept. The server and `packages/common/native` are under a commercial "Enterprise Edition" licence: learn from them, do not copy. BlockSuite's separate repository is MPL-2.0, so take care which copy is used.

### Cited Findings
- Everything outside `packages/backend` and `packages/common/native` is MIT, third-party parts excepted — [root LICENSE](https://github.com/toeverything/AFFiNE/blob/v0.27.5/LICENSE)
- The backend licence allows production use only with a paid subscription, allows copying and changing for development and testing, and forbids redistribution — [backend LICENSE](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/backend/server/LICENSE)
- The LICENSE file last changed on 29 December 2025 — [commit history of LICENSE](https://github.com/toeverything/AFFiNE/commits/canary/LICENSE); the native folder got its own licence file on 21 December 2025 — [packages/common/native/LICENSE history](https://github.com/toeverything/AFFiNE/commits/canary/packages/common/native/LICENSE)
- In-tree `@blocksuite/affine` 0.27.5 declares MIT — [@blocksuite/affine package.json](https://github.com/toeverything/AFFiNE/blob/v0.27.5/blocksuite/affine/all/package.json)
- The stand-alone BlockSuite repository is MPL-2.0, active in December 2026, calls itself early stage, and is a set of web components on Yjs — [BlockSuite repository](https://github.com/toeverything/blocksuite)
- The npm package `@blocksuite/affine` is MIT, but its newest release is 0.22.4 and the record was last modified in July 2025 — [npm registry record](https://registry.npmjs.org/@blocksuite/affine)
- **Conflict:** the backend licence text says code served client-side is MPL-2.0, while the root licence says MIT — [backend LICENSE](https://github.com/toeverything/AFFiNE/blob/v0.27.5/packages/backend/server/LICENSE), [root LICENSE](https://github.com/toeverything/AFFiNE/blob/v0.27.5/LICENSE)
- Third-party files inside BlockSuite (rough, points-on-curve, perfect-freehand) carry their own licences — [root LICENSE](https://github.com/toeverything/AFFiNE/blob/v0.27.5/LICENSE)
- The pricing page sells a separate "Code License" with whitelabel and embedding rights — [AFFiNE pricing](https://affine.pro/pricing)
- Useful MIT parts to read or adapt: mind map import (small, self-contained) — [mind map import source, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/blocksuite/affine/gfx/mindmap/src/toolbar/utils/import-mindmap.ts); importers for Bear, Obsidian, Notion HTML and Word — [import transformers, v0.27.5](https://github.com/toeverything/AFFiNE/tree/v0.27.5/blocksuite/affine/widgets/linked-doc/src/transformers); calendar view — [view presets, v0.27.5](https://github.com/toeverything/AFFiNE/tree/v0.27.5/blocksuite/affine/data-view/src/view-presets); presentation toolbar — [presentation toolbar source, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/blocksuite/affine/blocks/frame/src/edgeless-toolbar/presentation-toolbar.ts)
- The bundled canvas template list is empty in the source; the client is expected to supply templates — [template builtin source, v0.27.5](https://github.com/toeverything/AFFiNE/blob/v0.27.5/blocksuite/affine/gfx/template/src/toolbar/builtin-templates.ts)

### Inferences
- Embedding BlockSuite whole is a poor fit: it stores a Yjs block tree, while the app's truth is Markdown plus an ink file. A second content model would need two-way conversion, the same problem AFFiNE's own disk sync has not finished.
- Small pure functions (OPML/`.mm` parsing, importer rules, view layout) are the sensible reuse, with the MIT notice.
- The npm copy is far behind 0.27, so current code would have to be taken from the repository.
- This is a reading of licence texts, not legal advice.

### Gaps
- The OneNote importer's code location, and so its licence, was not found; no file name contains "onenote". Check before reusing.
- Whether the MPL and MIT copies of BlockSuite are kept in step is not stated.
