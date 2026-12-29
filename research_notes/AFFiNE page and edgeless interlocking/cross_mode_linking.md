# AFFiNE: cross-mode linking, embedding and cross-referencing between Page mode, Edgeless mode and documents

Scope and method: primary evidence is the AFFiNE monorepo source on the `canary` branch (read 2026-12-29; latest stable release at that time is v0.27.5, published 2026-12-26, per the [GitHub releases API](https://api.github.com/repos/toeverything/AFFiNE/releases?per_page=5)), plus AFFiNE release blog posts and docs.affine.pro. BlockSuite now lives inside the AFFiNE repo under `blocksuite/`. Abbreviation used in links: `GH` = `https://github.com/toeverything/AFFiNE/blob/canary`. Anything labelled "Inference" is my reading of the code, not a documented statement. User-facing docs (docs.affine.pro) are very thin on these topics, so most findings are code-derived.

## 1. Linked docs: inline reference, card view (`affine:embed-linked-doc`), embed view (`affine:embed-synced-doc`)

### Takeaway
One reference (`pageId` + optional `params` + optional alias title/description) has three interchangeable renderings: inline reference node, card (`affine:embed-linked-doc`) and embed (`affine:embed-synced-doc`). The embed view renders the target doc live but from a read-only store, nests only one level deep, and shows page or edgeless view according to `params.mode` or, failing that, the target doc's primary mode.

### Cited Findings
- The shared reference data model is `ReferenceInfo = { pageId, params?, title?, description? }`; `ReferenceParams` = `{ mode: 'page'|'edgeless', blockIds: string[], elementIds: string[], databaseId?, databaseRowId?, xywh?, commentId? }` (all optional). A source comment lists the three views: "Inline View: `AffineReference` - title", "Card View: `EmbedLinkedDocBlock` - title & description", "Embed View: `EmbedSyncedDocBlock` - title" — [model/src/consts/doc.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/model/src/consts/doc.ts)
- Card block props: `style` in `vertical | horizontal | list | cube | horizontalThin | citation`, `caption`, `footnoteIdentifier`, plus `ReferenceInfo`; default style is `horizontal` — [linked-doc-model.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/model/src/blocks/embed/linked-doc/linked-doc-model.ts), [linked-doc-schema.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/model/src/blocks/embed/linked-doc/linked-doc-schema.ts)
- Embed (synced) block props: `style: 'syncedDoc'`, `caption`, `scale`, `preFoldHeight` (height remembered while folded), `xywh` (default width 800; min 370x48; default max height 800), plus `ReferenceInfo` — [synced-doc-model.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/model/src/blocks/embed/synced-doc/synced-doc-model.ts), [synced-doc-schema.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/model/src/blocks/embed/synced-doc/synced-doc-schema.ts)
- View switching is a dropdown with "Inline view", "Card view", "Embed view" on all three renderings. On the canvas "Inline view" is hidden (`when: ctx => !ctx.hasSelectedSurfaceModels`), so canvas-level doc references can only be card or embed — [synced-doc toolbar](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/configs/toolbar.ts), [linked-doc toolbar](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-linked-doc-block/configs/toolbar.ts)
- "Embed view" is disabled for a card when: the card is itself inside an embedded synced doc; it points to the same doc it sits in; or it links to a specific block/element (`referenceToNode`) — [linked-doc toolbar](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-linked-doc-block/configs/toolbar.ts)
- Converting card to embed drops aliases (`cloneReferenceInfoWithoutAliases`); on the canvas the conversion creates the new block on the surface and re-attaches connectors from the old block id to the new one (`reassociateConnectorsCommand`) — [embed-linked-doc-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-linked-doc-block/embed-linked-doc-block.ts), [embed-edgeless-linked-doc-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-linked-doc-block/embed-edgeless-linked-doc-block.ts), [embed-edgeless-synced-doc-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/embed-edgeless-synced-doc-block.ts)
- Switching view on the canvas stores the choice as the editor setting `docCanvasPreferView` (`affine:embed-linked-doc` or `affine:embed-synced-doc`), i.e. the last used canvas view becomes the preferred one — [synced-doc toolbar](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/configs/toolbar.ts)
- Which mode an embed shows: `editorMode = linkedMode ?? syncedDocMode`, where `linkedMode = params.mode` and `syncedDocMode` is the target doc's primary mode from `DocModeProvider.getPrimaryMode(pageId)`, kept live with `onPrimaryModeChange`. So a link carrying `mode=edgeless` forces the canvas view; otherwise the embed follows whatever default mode the target doc has. No per-embed mode toggle exists in the toolbar — [embed-synced-doc-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/embed-synced-doc-block.ts)
- In page view the embed hides the target's edgeless-only notes (query filter on `affine:note` with `displayMode: EdgelessOnly` → `viewType: 'hidden'`). In edgeless view the embedded canvas is fitted to content (`fitToScreen`, re-fitted on resize) — same file
- Edit in place: no. The embedded doc is opened with `getStore({ readonly: true })` and rendered with the `preview-page` / `preview-edgeless` extension sets. The same read-only option is present in v0.19.0, v0.21.0 and v0.24.0 tags — [embed-synced-doc-block.ts (canary)](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/embed-synced-doc-block.ts), [v0.19.0](https://github.com/toeverything/AFFiNE/blob/v0.19.0/blocksuite/affine/block-embed/src/embed-synced-doc-block/embed-synced-doc-block.ts)
- An empty embedded doc in page view shows the placeholder text "This is a linked doc, you can add content here." even though the store is read-only — same canary file
- Nesting depth: a synced doc rendered inside another synced doc gets `depth = parent depth + 1`, and `isCardOnly = this.depth >= 1` makes it render as a card (`affine-embed-synced-doc-card`) instead of a live editor. So only one level of live transclusion; second level is a card. Cycles (an ancestor editor host whose doc id equals `pageId`) are detected by `_checkCycle` and also fall back to the card; deleted/trashed, loading and error states do too — same canary file
- Page-mode embed toolbar: "Open this doc" (disabled if same doc), view dropdown, caption, copy, duplicate, delete. AFFiNE's app layer adds further open modes (center peek, split view on Electron, new tab) and "Copy link" — [synced-doc toolbar](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/configs/toolbar.ts), [frontend toolbar config](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/blocksuite/view-extensions/editor-config/toolbar/index.ts)
- Canvas embed has a header bar (AFFiNE app layer): fold/unfold toggle, title with linked-page icon, "Open" button with a menu (open doc, open in center peek, open in split view [Electron only], open in new tab), doc info button, copy link button. Folding stores the old height in `preFoldHeight` and shrinks the block to header height — [edgeless-embed-synced-doc-header.tsx](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/blocksuite/view-extensions/edgeless-block-header/edgeless-embed-synced-doc-header.tsx)
- Canvas embed geometry: resizable (min 370x48, max = full content height), not rotatable, has `scale` (lock-ratio resize changes scale), resizing below min height folds it — [edgeless-interaction.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/configs/edgeless-interaction.ts)
- Canvas-only embed toolbar actions: "Insert to page" (duplicates the synced-doc block into the last note that is visible in page mode) and "Duplicate as note" (tooltip: "Duplicate as note to create an editable copy, the original remains unchanged."): creates an edgeless-only note beside the embed containing an inline link back to the source doc followed by a copy of the source's page-visible content — [synced-doc toolbar](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/configs/toolbar.ts)
- Both actions were announced for 0.22: an embedded document can be inserted from the canvas into a page "with just one click", and a note can be duplicated from an embed "without impacting its source" (published 2025-06-03) — [What's New June Update](https://affine.pro/blog/whats-new-june-update)
- Card on canvas: card styles available are large/small horizontal and large/small vertical; plain click only opens with modifier (new tab / new view), double-click opens center peek when allowed, else the doc — [embed-edgeless-linked-doc-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-linked-doc-block/embed-edgeless-linked-doc-block.ts), [embed-linked-doc-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-linked-doc-block/embed-linked-doc-block.ts)
- Transclusion shipped officially in 0.15 (blog dated 2024-07-01): "Transclusion—the ability to include or directly use another page as a card—is now officially supported in Affine 0.15"; any mention or card can become an "embed view" in page mode; "They will sync in real-time across all instances where they are used"; "Synced documents are also designed to perform flawlessly on the whiteboard" — [What's new July 2024](https://affine.pro/blog/whats-new-affine-2024-07)
- Aliases (custom title/description that keep the reference) arrived in the December 2024 update for inline views, cards and linked docs inside embed views — [What's new Dec 2024](https://affine.pro/blog/whats-new-affine-dec-update) (seen via search summary, page not fetched in full)
- Slash menu offers "New Doc" ("Start a new document.") and "Linked Doc" ("Link to another document.") — [linked-doc slash-menu.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-linked-doc-block/configs/slash-menu.ts)
- `affine:edgeless-text` may contain every embed block except synced doc (child pattern `affine:embed-!(synced-doc)`), so a card can live inside canvas text but an embed view cannot — [edgeless-text-model.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/model/src/blocks/edgeless-text/edgeless-text-model.ts)

### Inferences
- "Synced doc" is a misleading name for editing: content is live (same underlying doc, re-rendered on change) but edits must be made in the source doc (opened normally, in center peek, split view or new tab). The practical in-place editing path is center peek, which the 0.15 blog describes as letting you "preview and edit your referenced content exactly where it is".
- To embed the canvas of a doc inside another doc deterministically, the reference must carry `params.mode = 'edgeless'` (e.g. produced by copying the link while in edgeless mode, see section 2); otherwise the view flips if someone changes the target doc's default mode.
- Because an embed with `blockIds`/`elementIds` cannot be turned into embed view, AFFiNE has no "embed just this block of another doc" transclusion; block-level granularity exists only as links/cards (and, for canvas content of the same doc, as surface-ref).

### Gaps
- The exact trigger characters for the inline linked-doc popover (`@`, `[[`) were not verified in source in this pass (widget lives in `blocksuite/affine/widgets/linked-doc`); treat as unverified.
- Whether embed view was ever editable in place before v0.19 (0.15–0.18) was not checked; the 0.15 blog does not claim in-place editing of the embed itself.
- The blocksuite.io "Link Blocks" documentation page returned HTTP 402 and could not be read.

## 2. Links to a specific block or canvas element; URL format and reference params

### Takeaway
A doc URL is `/workspace/{workspaceId}/{docId}` with optional query params `mode`, `blockIds`, `elementIds` (comma-separated), plus `databaseId`, `databaseRowId`, `commentId`, `refreshKey`. Canvas blocks (notes, frames, embeds, images) go in `blockIds`, canvas primitives (shapes, connectors, groups, mind maps, brushes, text) go in `elementIds`. Pasted inside AFFiNE such a URL becomes a reference with the same params.

### Cited Findings
- URL generator comment and code: `https://app.affine.pro/workspace/workspaceId/docId?mode=DocMode&elementIds=seletedElementIds&blockIds=selectedBlockIds`; built via `toDocSearchParams({ mode, blockIds, elementIds, xywh })` (xywh "not needed currently") — [use-share-url.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/components/hooks/affine/use-share-url.ts)
- Parsing: `mode` accepts only `page` or `edgeless`; `blockIds` and `elementIds` are split on commas; accepted keys are `mode, blockIds, elementIds, databaseId, databaseRowId, refreshKey, commentId`. Links are recognised as internal if the origin is affine.pro / affine.fail / the configured base URL / the desktop app scheme — [navigation/utils.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/modules/navigation/utils.ts)
- In edgeless mode the selection is split by model class: `GfxBlockElementModel` → `blockIds`, everything else → `elementIds` — [use-share-url.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/components/hooks/affine/use-share-url.ts)
- "Copy link to block" menu item: in page mode it may cover multiple selected blocks; in edgeless mode it is offered only for a single canvas block/element, and not for blocks inside notes (source comment: "linking blocks in notes is currently not supported in edgeless mode.") — [frontend toolbar config](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/blocksuite/view-extensions/editor-config/toolbar/index.ts)
- Default share mode: the copied doc link carries `mode=edgeless` only when the current mode is edgeless; otherwise no mode param — [use-share-url.utils.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/components/hooks/affine/use-share-url.utils.ts)
- Feature announced in 0.17 ("Link to Block"): users can "reference specific blocks within your pages or in Edgeless Mode"; "copy the link to any block" and paste elsewhere in AFFiNE — [What's new Sep 2024 (0.17)](https://affine.pro/blog/whats-new-affine-sep)
- Peek view accepts the same target info plus an `xywh` viewport for edgeless mode; when peeking in edgeless mode the viewport is set to that bound, else fit-to-screen — [peek-view.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/modules/peek-view/entities/peek-view.ts), [doc-peek-view.tsx](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/modules/peek-view/view/doc-preview/doc-peek-view.tsx)

### Inferences
- Opening a link with `mode=edgeless&blockIds=<frameId>` (or `elementIds=<shapeId>`) opens the doc on the canvas and focuses the target; this is exactly what surface-ref's "open" does internally (section 3). The precise centring/zoom/highlight behaviour on arrival was not read in source.
- A link to a block inside a note, opened in edgeless mode, has no direct representation; the backlinks panel works around it by substituting the enclosing note's id (section 7).

### Gaps
- The editor-side handler that scrolls to / highlights `blockIds` and centres `elementIds` on arrival was not located; behaviour is inferred.
- The 0.17 blog post page shows a publication date of 2024-11-03 while titled "September 2024 Update"; a search summary gave 2024-09-21. The date conflict is unresolved.

## 3. "Insert into Page": `affine:surface-ref`

### Takeaway
`affine:surface-ref` is a page-mode block that holds only an element id (`reference`), its kind (`refFlavour`) and a caption, and renders a live, read-only, non-interactive viewport of that frame, group or mind map from the canvas. On the canvas itself it shows only a placeholder. It can resolve references in other docs of the workspace, but all UI entry points create same-doc references.

### Cited Findings
- Schema: flavour `affine:surface-ref`; props `reference: string`, `caption: string`, `refFlavour: string`, optional `comments`; allowed parents `affine:note`, `affine:paragraph`, `affine:list`; role `content` — [surface-ref-model.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/model/src/blocks/surface-ref/surface-ref-model.ts)
- Creation path 1, frame toolbar on the canvas: action "Insert into Page" (only when exactly one frame is selected) appends a surface-ref `{ reference: frameId, refFlavour: 'affine:frame' }` to the last note that is not edgeless-only; if no such note exists it first creates a note just below the frame. Shows a notification with undo: "Frame inserted into Page." / "Frame has been inserted into doc" — [frame-toolbar.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/frame/src/frame-toolbar.ts)
- Creation path 2, group toolbar: the same "Insert into Page" for a single selected group, with `refFlavour: 'group'`; toast "Group has been inserted into doc" — [group toolbar config](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/gfx/group/src/toolbar/config.ts)
- Creation path 3, page-mode slash menu group "Edgeless Element": "Frame" ("Insert a blank frame": creates a new 1600x900 frame in free canvas space and references it), "Mind Map" ("Insert a mind map": creates a new mind map with a root and three children and references it), then one entry per existing frame ("Frame: {title}") and per existing group ("Group: {title}") — [surface-ref slash-menu.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/surface-ref/src/configs/slash-menu.ts)
- Insert command sets `refFlavour` to the element `type` for primitives (e.g. `group`, `mindmap`) or the block `flavour` for blocks (e.g. `affine:frame`) — [commands.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/surface-ref/src/commands.ts)
- Rendering in page mode: a bordered box with dotted-grid background whose aspect ratio equals the referenced element's w/h; inside it a nested `BlockStdScope` renders the doc with the `preview-edgeless` extension set from a `readonly: true` store, viewport locked to the element's bound (`setViewportByBound`; 20 px padding for non-frames, none for frames); the frame's own border is hidden; an absolutely positioned "event mask" div covers the viewport so nothing inside is interactive; `contentEditable = false` — [surface-ref-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/surface-ref/src/surface-ref-block.ts)
- Live update: the block subscribes to the referenced element's `xywh` changes (block signal or `surface.elementUpdated`) and re-fits the viewport; content changes show because the preview renders the live doc — same file
- Reference resolution searches the current doc first, then every doc in the workspace (`for (const doc of this.std.workspace.docs.values())`), so the block type can display an element that lives in another doc — same file
- Click selects the block; Enter on a selected surface-ref adds a paragraph after it; a hover toolbar appears after 500 ms — same file
- Peekable: the block is decorated `@Peekable` (enabled when the reference resolves); default peek gestures are double-click and shift-click; the peek target is the owning doc with `mode: 'edgeless'` and `xywh` of the referenced element — [surface-ref-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/surface-ref/src/surface-ref-block.ts), [peekable.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/components/src/peek/peekable.ts), [peek-view.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/modules/peek-view/entities/peek-view.ts)
- `open()` emits `docLinkClicked` with `{ pageId, params: { mode: 'edgeless', elementIds: [reference] } }`; `viewInEdgeless()` stores the element bound (20 px padding) as the viewport and switches the editor to edgeless mode — [surface-ref-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/surface-ref/src/surface-ref-block.ts)
- Toolbar (BlockSuite): title of the referenced element, Copy, Caption, Comment, Delete. AFFiNE adds an "Open" dropdown (the active-view entry is relabelled with the i18n key `open-doc-in-edgeless`, plus center peek / split view / new tab as allowed) and "Copy original link", which copies a URL with `mode=edgeless` and the element in `elementIds` (primitive) or `blockIds` (block) — [surface-ref toolbar.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/surface-ref/src/configs/toolbar.ts), [frontend toolbar config](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/blocksuite/view-extensions/editor-config/toolbar/index.ts)
- Caption: a `block-caption-editor` is rendered under the preview and opened by the toolbar caption action — same two BlockSuite files
- Deleted target: the block listens for element/block deletion and re-resolves; if nothing is found it renders a placeholder with a delete icon, "This {type} not available" and "The {type} is deleted or not in this doc." The surface-ref block itself is not removed — [placeholder.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/surface-ref/src/components/placeholder.ts), [surface-ref-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/surface-ref/src/surface-ref-block.ts)
- On the canvas (when the note containing it is viewed in edgeless mode) it does not render the preview; it shows a placeholder card with the element title and: "The {type} is inserted but cannot display in edgeless mode. Switch to page mode to view the block." — [surface-ref-block-edgeless.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/surface-ref/src/surface-ref-block-edgeless.ts), [placeholder.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/surface-ref/src/components/placeholder.ts)
- Recursion guard: a surface-ref nested inside another surface-ref preview does not render ("prevent surface-ref from render itself in loop") — [surface-ref-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/surface-ref/src/surface-ref-block.ts)
- User docs: "Frames and groups are sets of shapes or blocks on edgeless mode" and "can also be insert into page mode" — [docs: frames and groups](https://docs.affine.pro/core-concepts/elements-of-affine/frames-and-groups)
- AFFiNE's 0.15 blog says frames from edgeless mode could be integrated as blocks in page mode since 0.8 — [What's new July 2024](https://affine.pro/blog/whats-new-affine-2024-07)

### Inferences
- surface-ref is a pointer plus a clipped camera, not a copy: everything inside the frame bound (including items not formally owned by the frame) is drawn, because the preview renders the whole canvas through a viewport.
- Editing the referenced content means going to the canvas ("Open in edgeless" or peek); the page-mode block is strictly a view.
- Cross-doc surface-ref is technically resolvable but unreachable from the built-in UI except by copying a surface-ref block from one doc into another (the toolbar has "Copy"); unverified in practice.

### Gaps
- No official end-user documentation of surface-ref beyond the one-line docs statement; version of first appearance of the group and mind-map variants not established.
- Whether exports (PDF/Markdown/HTML) include a rendering of surface-ref was not checked.

## 4. Edgeless containers for page-type content: notes, edgeless-text, docs on canvas, peek and split view

### Takeaway
The interlock between the two modes of one doc is the note: `affine:note` blocks are children of the root, hold ordinary page blocks, and carry a `displayMode` (`both`, `doc`, `edgeless`) that decides in which mode they appear. `affine:edgeless-text` is a canvas-only rich-text container under `affine:surface`. Other docs appear on the canvas as cards or embeds and can be opened in center peek, split view or a new tab.

### Cited Findings
- `NoteDisplayMode`: `DocAndEdgeless = 'both'`, `DocOnly = 'doc'`, `EdgelessOnly = 'edgeless'`. Note schema default `displayMode` is `both`; parent `@root`; children `@content`, `affine:database`, `affine:data-view`, `affine:callout`; has `xywh`, `index`, `hidden`, background and edgeless style — [consts/note.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/model/src/consts/note.ts), [note-model.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/model/src/blocks/note/note-model.ts)
- Canvas note toolbar has a toggle labelled "Display in Page" / "Displayed in Page" (tooltip "This note is part of Page Mode. Click to remove it from the page."), switching between edgeless-only and both; notifications "Note displayed in Page Mode — Content added to your page." / "Note removed from Page Mode — Content removed from your page." with "Find it in the TOC for quick navigation." and a "View in Toc" action — [note toolbar.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/note/src/configs/toolbar.ts)
- User docs: blocks are "interchangeable" across modes; reading order "is preserved in both modes"; in edgeless mode a number under each note shows its reading order; the right sidebar lets you change the order, with frame order in its second tab; a visibility control panel can keep content out of one mode — [docs: page mode](https://docs.affine.pro/core-concepts/elements-of-affine/page-mode)
- `affine:edgeless-text`: parent `affine:surface` only; role `hub`; children `affine:paragraph`, `affine:list`, `affine:code`, `affine:image`, `affine:bookmark`, `affine:attachment`, `affine:embed-!(synced-doc)`, `affine:latex`; props `xywh`, `scale`, `rotate`, `hasMaxWidth`, text style (color, font family/style/weight, align) — [edgeless-text-model.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/model/src/blocks/edgeless-text/edgeless-text-model.ts)
- Open modes for doc references (cards, embeds, inline refs, surface-ref): open in active view, center peek, split view (Electron build only in the canvas embed header), new tab; center peek only when the target is peekable — [frontend toolbar config](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/blocksuite/view-extensions/editor-config/toolbar/index.ts), [edgeless-embed-synced-doc-header.tsx](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/blocksuite/view-extensions/edgeless-block-header/edgeless-embed-synced-doc-header.tsx)
- Center Peek (0.15): lets users "preview and edit your referenced content exactly where it is"; Shift+Click opens any doc in center peek; Cmd+Click opens in a new tab when split view is enabled — [What's new July 2024](https://affine.pro/blog/whats-new-affine-2024-07)
- Peekable gestures default to double-click and shift-click, with a source note that "shift click in edgeless should be selection" (so shift-click peeks only outside the canvas) — [peekable.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/components/src/peek/peekable.ts)
- The peek view hosts a full editor in the target's mode; it is read-only only when the user lacks edit permission or the doc is in trash — [doc-peek-view.tsx](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/modules/peek-view/view/doc-preview/doc-peek-view.tsx)

### Inferences
- Page mode is effectively "the ordered list of notes whose displayMode is not edgeless-only"; edgeless mode is "everything with an xywh, minus doc-only notes". The same blocks are shown, not copies, so edits in either mode are the same edit.
- edgeless-text content never appears in page mode because it sits under `affine:surface`, not under a note.

### Gaps
- The "visibility control panel" mentioned in docs maps to a feature flag in code (`enable_advanced_block_visibility`) that replaces the simple toggle; its current default state was not determined.
- The frame panel / note-order sidebar implementation was located (`blocksuite/affine/fragments/frame-panel`) but not read.

## 5. Connectors on the canvas

### Takeaway
A connector end stores a target id plus an optional relative position. Anything that is a canvas-level model can be a target except connectors, brush strokes and groups; that includes notes, frames, images, and linked/synced doc blocks. Blocks inside a note are not canvas models, so connectors attach to the note, not to a paragraph in it.

### Cited Findings
- `Connection = { id?: string; position?: [number, number] }` with the comment "at least one of id and position is not null / both exists means the position is relative to the element" — [connector.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/model/src/elements/connector/connector.ts)
- `Connectable = Exclude<GfxModel, ConnectorElementModel | BrushElementModel | GroupElementModel>`; candidates are found with `gfx.getElementsByBound(bound).filter(ele => ele.connectable)`; frames only snap when the pointer is within 8 px of the border — [connector-manager.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/gfx/connector/src/connector-manager.ts)
- Canvas blocks default to `connectable = true` — [gfx-block-model.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/framework/std/src/gfx/model/gfx-block-model.ts)
- Connectors survive conversions: card to embed and embed to card call `reassociateConnectorsCommand`; "Turn into linked doc" calls `moveConnectors(noteId, cardId)` — [embed-edgeless-synced-doc-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/embed-edgeless-synced-doc-block.ts), [edgeless toolbar more.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/root/src/edgeless/configs/toolbar/more.ts)
- 0.17 added "direct connections between mind map sub-nodes" — [What's new Sep 2024 (0.17)](https://affine.pro/blog/whats-new-affine-sep)
- A selection toolbar action "Draw connector" exists for canvas elements — [edgeless toolbar misc.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/root/src/edgeless/configs/toolbar/misc.ts)

### Inferences
- Connectors are purely canvas relations: they are not indexed as doc references and do not create backlinks (the indexer only extracts text from surface elements, see section 7).
- No block-level anchors: a connector cannot point at a heading or list item inside a note.

### Gaps
- No evidence found of mind map nodes or shapes carrying a doc reference: grepping the mind map and shape element models for `reference`/`pageId` returned nothing. Linking a mind-map node to a doc appears unsupported as of canary 2026-12; not confirmed against the text-editing code of shapes.

## 6. Frames: grouping, presentation, navigation from page mode

### Takeaway
`affine:frame` is a surface child block with a title, background, an explicit child-id map and a `presentationIndex`; it is the unit of presentation order and the main thing surface-ref points to.

### Cited Findings
- Frame schema: props `title: Text`, `background`, `childElementIds?: Record<string, boolean>`, `presentationIndex?: string` (fractional index), `xywh`, `index`; parent `affine:surface`; no block children (membership is by id map) — [frame-model.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/model/src/blocks/frame/frame-model.ts)
- Frame toolbar actions: "Insert into Page", Rename, Ungroup, Background colour — [frame-toolbar.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/frame/src/frame-toolbar.ts)
- The frame package contains presentation tooling (`present-tool.ts`, `presentation-toolbar.ts`, `present/frame-order-button.ts`, `frame-order-menu.ts`, `navigator-setting-button.ts`) and a separate `fragments/frame-panel` package (frame cards with previews, drag reorder utilities) — [repo tree, blocks/frame/src](https://github.com/toeverything/AFFiNE/tree/canary/blocksuite/affine/blocks/frame/src), [fragments/frame-panel/src](https://github.com/toeverything/AFFiNE/tree/canary/blocksuite/affine/fragments/frame-panel/src)
- Selection toolbar offers "Frame" and "Group" for multi-selection, and "Frame section" / "Group section" in the more menu — [edgeless toolbar misc.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/root/src/edgeless/configs/toolbar/misc.ts), [more.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/root/src/edgeless/configs/toolbar/more.ts)
- Docs: frame order is shown in the second tab of the right sidebar — [docs: page mode](https://docs.affine.pro/core-concepts/elements-of-affine/page-mode)
- Navigation page → frame: surface-ref "Open in edgeless" / peek / "Copy original link" (section 3)

### Inferences
- Presentation order is the sort of `presentationIndex` across frames; presentation steps through frames. Derived from file and prop names, not from reading the presentation code.

### Gaps
- Presentation behaviour details (what is hidden outside the frame, toolbar options) not read. No dedicated docs.affine.pro page on presentation mode was found.

## 7. Backlinks and the bi-directional links panel

### Takeaway
Yes, references made on the canvas count. The indexer records a reference for every inline reference, `affine:embed-linked-doc` and `affine:embed-synced-doc` anywhere in the block tree, tagging each with the display mode of its enclosing note (or `edgeless` if none). The backlinks panel then opens the source in the right mode. surface-ref and connectors are not references.

### Cited Findings
- Indexer walks all blocks from the root; for each block it finds the nearest `affine:note` ancestor and sets `displayMode` = note's `displayMode`, mapping `both` to `page`, and defaulting to `edgeless` when there is no note ancestor ("assuming it is a normal element on the edgeless") — [reader.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/common/reader/src/reader.ts)
- References recorded: inline reference deltas in paragraph/list/code text (`refDocId`, `ref = JSON.stringify({ docId, ...params })`), `affine:embed-linked-doc` and `affine:embed-synced-doc` blocks (`prop:pageId` + `prop:params`), and references inside database and table cells — same file
- For `affine:surface` only the `text` of elements is indexed as content; no reference extraction from surface elements, and there is no branch for `affine:surface-ref` — same file
- Backlinks are an aggregate query on the `refDocId` field, returning `parentFlavour`, `markdownPreview`, `displayMode` and `noteBlockId` per hit; can be served from cloud when battery-save mode is on — [doc-backlinks.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/modules/doc-link/entities/doc-backlinks.ts)
- The bi-directional link panel (bottom of a page) lists "Backlinks · N" grouped by source doc and "Outgoing links · N". Each backlink navigates with `mode = link.displayMode || 'page'` and `blockIds = blockId`; if the source is in an edgeless-only note, the note's id is used as the block id; if the reference has no note at all (a card/embed directly on the canvas) the preview is rendered as the label "[Edgeless]" — [bi-directional-link-panel.tsx](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/blocksuite/block-suite-editor/bi-directional-link-panel.tsx)
- The panel is shown only in page mode of the editor (it is part of the page editor footer; the peek view shows it with `show={mode === 'page'}`) — [doc-peek-view.tsx](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/modules/peek-view/view/doc-preview/doc-peek-view.tsx)

### Inferences
- A doc embedded on someone's canvas gets a backlink exactly as if it were mentioned in text, but the preview is just "[Edgeless]" with no surrounding context.
- surface-ref creates no backlink and nothing on the frame side records that it is shown in a page; deleting the frame silently breaks the page block (section 3).

### Gaps
- Whether references inside `affine:edgeless-text` paragraphs get `displayMode = edgeless` was not tested; by the code path they have no note ancestor so they should (inference).

## 8. "Turn into linked doc", "Create linked doc", templates and the reverse

### Takeaway
On the canvas a single note can be moved out into a new doc and replaced by an embed view of it ("Turn into linked doc"); any other selection can be moved into a new edgeless-primary doc and replaced by a card ("Create linked doc"). The reverse is a copy, not a move: "Duplicate as note".

### Cited Findings
- "Turn into linked doc" (more menu; only when exactly one note is selected): prompts for a title (placeholder = first non-empty paragraph), creates a new doc containing the note (its `displayMode` forced to `both`), inserts an `affine:embed-synced-doc` at the note's `xywh` and `index`, moves connectors to it, deletes the note — [more.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/root/src/edgeless/configs/toolbar/more.ts), [render-linked-doc.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/root/src/edgeless/configs/toolbar/render-linked-doc.ts)
- "Create linked doc" (any selection except a single note / linked doc / synced doc): prompts for a title, clones the selected elements into a new doc (notes under the root, other blocks and primitives under its surface, frame child ids remapped), sets that doc's primary mode to `edgeless`, deletes the originals, and inserts a vertical `affine:embed-linked-doc` card (364x390) at the centre of the old selection — same two files
- Reverse direction: "Duplicate as note" on a canvas embed (section 1) copies page-visible content into a new edgeless-only note with a link back; source untouched — [synced-doc toolbar](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/configs/toolbar.ts)
- A 2024 GitHub discussion described planned work to convert a note directly into a doc on the canvas — [discussion #6989](https://github.com/toeverything/AFFiNE/discussions/6989) (seen via search summary only)
- Edgeless templates are a separate canvas tool package (`blocksuite/affine/gfx/template`: template tool, panel, built-in templates, middlewares) — [gfx/template/src](https://github.com/toeverything/AFFiNE/tree/canary/blocksuite/affine/gfx/template/src)

### Inferences
- "Create linked doc" does not call the connector-move helper, so connectors that ran from outside into the moved elements probably lose their attachment; not verified.
- There is no built-in "inline this linked doc back into my canvas and delete the doc" action.

### Gaps
- Page-mode "turn selected blocks into a linked doc" was not located in this pass (the function was not in the files read); unverified whether it exists in the current toolbar.
- Template internals (how templates carry notes/frames/links) not read. Doc-level templates (a doc property marking a doc as template, per `workspace-property-types/template.tsx`) were seen only as file names.

## 9. Transclusion sync, limits and known bugs

### Takeaway
There is no copy and no sync protocol between an embed and its source: the embed renders a second, read-only store over the same workspace doc, so changes appear wherever it is embedded as soon as the doc updates. The limits are structural (read-only, depth 1, no cycles, no partial-doc embeds).

### Cited Findings
- Embed obtains the target via `this.std.workspace.getDoc(pageId)?.getStore({ readonly: true, query? })`; loads it if not loaded; waits for the root block; refreshes on workspace `docListUpdated` and on the target's `blockUpdated` — [embed-synced-doc-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/embed-synced-doc-block.ts)
- Fallback states rendered as a card: loading, error, deleted or in trash, cycle, depth >= 1 — same file; trash-state appearance was added by PR #13767 (2025-10-21) — [commit history](https://github.com/toeverything/AFFiNE/commits/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/embed-synced-doc-block.ts)
- 0.15 blog claim: embedded views "will sync in real-time across all instances where they are used" — [What's new July 2024](https://affine.pro/blog/whats-new-affine-2024-07)
- Known bug: issue #14855 (reported 2026-04-19, app 0.26.6) "Incorrect block selection frame in embed view when zoomed in"; closed, linked to PR #14862 "fix(editor): align selection/handle/remote/text overlays with blocks" — [issue #14855](https://github.com/toeverything/AFFiNE/issues/14855)
- Known bug fixed 2025-11-27: "one-time size mismatch during surface-block resize after zoom change in edgeless mode" (#14019) touching the synced doc block; earlier fix 2025-02-19 "embed sync doc theme not reactive" (#10283) — [commit history](https://github.com/toeverything/AFFiNE/commits/canary/blocksuite/affine/blocks/embed-doc/src/embed-synced-doc-block/embed-synced-doc-block.ts), [older path history](https://github.com/toeverything/AFFiNE/commits/canary/blocksuite/affine/block-embed/src/embed-synced-doc-block/embed-synced-doc-block.ts)
- surface-ref uses the same pattern (read-only store of the owning doc, `preview-edgeless` spec), with a source TODO "clear query cache" — [surface-ref-block.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/blocks/surface-ref/src/surface-ref-block.ts)

### Inferences
- Because every doc in a workspace is a sub-document of the same collection, an embed needs the target doc to be loaded locally; large or not-yet-synced docs show the loading card first.
- Embedded previews carry the source's own theme for edgeless view (`getEdgelessTheme(syncedDoc.id)`), so a dark canvas embedded in a light page stays dark.

### Gaps
- No performance limits (number of embeds per doc, size thresholds) are documented; none found in code beyond the default 800 px max height on canvas embeds.
- Permission behaviour when the viewer lacks access to the embedded doc was not traced in the embed block (the backlinks panel has a "no access" string, suggesting per-doc permissions affect link display).
