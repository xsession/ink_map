# AFFiNE: user-visible behaviour of the Page ↔ Edgeless connection

Method note. Official prose documentation on this topic is thin and partly old, so many findings below are read directly from the AFFiNE source (`toeverything/AFFiNE`, branch `canary`, commit `6fbc24ec`, dated 2026-12-29). Those are marked **[code]**: they are exact for labels, defaults and rules, but they describe canary, not necessarily the latest stable build, and I did not run the app. Findings marked **[docs]** or **[blog]** come from AFFiNE's own pages. `docs.affine.pro/docs/switch-between-page-mode-or-edgeless-mode-as-the-container-of-blocks` returned HTTP 402 and could not be read.

Code link base used below: `https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/` (abbreviated as `SRC/`).

## 1. How do you switch modes, and is the choice remembered per document?

### Takeaway
There are two separate things: the *current view* (header switch, Alt/Option+S, command palette — not saved to the doc) and the doc's *default mode* ("Doc mode" property / "Default to Edgeless mode" in the doc menu — saved and shared with everyone). New docs take their default from the "New doc default mode" setting (Page, Edgeless, or ask).

### Cited Findings
- Every doc has both modes: "Each AFFiNE doc comes with Page Mode and Edgeless Mode." **[docs]** — [AFFiNE docs: Page mode](https://docs.affine.pro/core-concepts/elements-of-affine/page-mode)
- The header has a two-item icon switch; tooltips are "View in Page mode" and "View in Edgeless Canvas". **[code]** — [en.json](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/i18n/src/resources/en.json)
- The keyboard shortcut is bound as `Alt+KeyS` (Alt+S / Option+S), registered as the command "Switch to Edgeless mode" / "Switch to Page mode" in the command palette; shortcut list label is "Switch view". It is only registered for the active view, and is disabled for docs in trash. **[code]** — [block-suite-mode-switch/index.tsx](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/blocksuite/block-suite-mode-switch/index.tsx)
- The header switch and shortcut only call `editor.setMode(...)`; they do not write the doc's stored mode. The mode a doc opens in is the URL `mode` parameter if present, otherwise the doc's stored `primaryMode`, otherwise Page. **[code]** — [editor.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/modules/editor/entities/editor.ts)
- The doc "…" menu has "Default to Edgeless mode" / "Default to Page mode". It switches the view *and* stores the doc's primary mode, with a toast "Default mode has changed — The default mode for this document has been changed to Edgeless mode". The mobile "more" menu has the same item. **[code]** — [header menu](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/blocksuite/block-suite-header/menu/index.tsx); [mobile more button](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/mobile/pages/workspace/detail/page-header-more-button.tsx)
- "Doc mode" is a doc property (in doc info) introduced in 0.18 (post dated 2024-11-14): "When a document's Doc Mode is set to Edgeless, all users who open the document will also experience it in Edgeless mode." The post contrasts it with the view switch, which "only determines whether you're currently viewing the edgeless or doc version". **[blog]** — [What's new, Nov 2024 (0.18)](https://affine.pro/blog/whats-new-affine-nov-update)
- The Doc mode property is a two-option radio (Page / Edgeless). Its tooltip text says "Select the doc mode from Page Mode, Edgeless Mode, or Auto", but no "Auto" option exists in the control. **[code]** — [doc-primary-mode.tsx](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/components/workspace-property-types/doc-primary-mode.tsx)
- Settings → Editor → General has "New doc default mode" ("Default mode for new doc."). Values: `page`, `edgeless`, `ask`; default `page`. With `ask`, the sidebar "+" button offers the choice. **[code]** — [editor-setting schema](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/modules/editor-setting/schema.ts); [add-page-button](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/modules/app-sidebar/views/add-page-button/index.tsx)
- Other mode-aware entry points that exist as UI strings: "New edgeless" (command palette, tray "New Edgeless", @-menu `New "{{name}}" edgeless`), "Go to edgeless list", share menu "Copy Link to Page Mode" / "Copy Link to Edgeless Mode", peek-view control "Open in edgeless". **[code]** — [en.json](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/i18n/src/resources/en.json)
- Mobile: the mode switch is a Page / Edgeless radio inside the doc menu; it is hidden for trashed docs and in shared (published) mode. Edgeless on mobile is view-only unless the experimental flag "Enable Edgeless Editing" is on (default off, configurable only on mobile). **[code]** — [mobile mode-switch](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/mobile/pages/workspace/detail/menu/mode-switch.tsx); [feature flags](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/modules/feature-flag/constant.ts)

### Inferences
- Because the header switch does not persist, a doc reopened without a `mode` in its link returns to its default mode. A user who always works on the canvas must set "Default to Edgeless mode" once per doc (or set the global new-doc default).
- Whether a tab/split view remembers its last mode during a session is carried by the view's URL query string (the editor syncs `mode` to the view's params), so it likely survives navigation within the session but not as doc data.

### Gaps
- Third-party pages cite other shortcuts (⌘/Ctrl+Alt+E, Cmd/Ctrl+Shift+E — [Mintlify mirror](https://www.mintlify.com/toeverything/AFFiNE/quickstart)); these contradict the code (Alt+S) and look wrong or outdated. Not verified in a running app.
- When "Default to … mode" in the doc menu and the "ask" option for new docs were first shipped: not found.

## 2. What does page content look like when you switch to Edgeless?

### Takeaway
The whole page is one "note" card on the canvas — the "page block" — which since 0.20 (Feb 2025) carries the doc title and a small header (fold, open in page, doc info, copy link). It is 800 wide by default; other notes default to 498.

### Cited Findings
- A doc written only in page mode holds all its text in a single note block; in edgeless, several notes can be placed on the canvas and one note can be split into several. **[docs]** — [BlockSuite: note block](https://blocksuite.io/components/blocks/note-block)
- A maintainer's wording (2024-05-16): "our entire page will be inserted into Edgeless as a note"; splitting it needs the edgeless "Cut" function. — [GitHub discussion #6990](https://github.com/toeverything/AFFiNE/discussions/6990)
- A new doc is created with one note set to display mode "both", containing one empty paragraph. **[code]** — [initialization/index.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/blocksuite/initialization/index.ts)
- "Page block" is defined as *the first note that is visible in page mode* (first root child that is a note and not edgeless-only). Default page block width is 800; default note width is 450 + 2×24 = 498; minimum note height 92. **[code]** — [note-model.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/model/src/blocks/note/note-model.ts); [consts/note.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/model/src/consts/note.ts)
- The page block in edgeless renders the doc title inside the card (journal docs show the journal title), and a header with: fold toggle ("Fold page block"; when folded, the header shows emoji + title), "Open in Page" (switches to page mode), a doc-info button (not inside peek view), and a copy-link-to-block button. The header appears only on the page block. **[code]** — [edgeless-note-header.tsx](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/blocksuite/view-extensions/edgeless-block-header/edgeless-note-header.tsx); [edgeless-page-block-title.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/note/src/components/edgeless-page-block-title.ts)
- 0.20.0 release note, "Page Block Polish": "This feature allows blocks from Page Mode to become a fully editable element in Edgeless Mode." **[blog]** — [What's new, Feb update (0.20)](https://affine.pro/blog/whats-new-feb-update). Date: 0.20.0 is listed as released 2025-02-24 by [Chocolatey's package page](https://community.chocolatey.org/packages/affine-client/0.20.0); the blog page's own metadata read "February 24, 2024", which conflicts and is probably a metadata error.
- Viewport on entering edgeless: if a viewport was stored for this doc (it was opened in edgeless before), it is restored; otherwise the canvas fits to screen. Additionally, for a doc whose default mode is Page, with an unfolded page block and no stored viewport, a one-time animation centres the page block so its title sits where the page title was, and zooms smoothly to 65%. Not run inside peek view. **[code]** — [edgeless-block-header/patch.tsx](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/blocksuite/view-extensions/edgeless-block-header/patch.tsx); [edgeless-root-block.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/root/src/edgeless/edgeless-root-block.ts)

### Inferences
- The switch page → edgeless is designed to feel like "zooming out" from the page: same title position, then the canvas shrinks to 65%.
- If the first note is set to edgeless-only, the *next* page-visible note becomes the page block and takes over the title and header.

### Gaps
- The exact canvas coordinates of the initial page note (default `xywh` is `[0,0,498,92]` in the schema; whether the first note is widened to 800 at creation or on first edgeless open) were not traced.
- Whether the title/header were added in 0.19 or 0.20: only the 0.20 "Page Block Polish" note was found; no per-PR dating.

## 3. What happens to things created in Edgeless when you go back to Page mode?

### Takeaway
Page mode renders only notes that are not "edgeless only". Notes drawn on the canvas with the note tool start as edgeless-only, so they do **not** appear in the page until the user clicks "Display in Page". Shapes, strokes, connectors, edgeless text, mind maps and frames never appear in the page by themselves; a frame or group can be embedded into the page explicitly with "Insert into Page".

### Cited Findings
- Page mode filters the root's children: any note whose display mode is edgeless-only is not rendered; everything else that is a note is rendered in root-children order. Select-all in page mode also skips edgeless-only notes. **[code]** — [page-root-block.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/root/src/page/page-root-block.ts)
- A note created with the edgeless note tool is created with `displayMode: EdgelessOnly`. Notes created by AI actions on the canvas and by "duplicate as note" from an embedded synced doc are also edgeless-only. **[code]** — [note-tool.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/gfx/note/src/note-tool.ts); [ai/actions/edgeless-response.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/blocksuite/ai/actions/edgeless-response.ts)
- When such a note is switched to page-visible, it is moved in the page order to sit **after the last page-visible note** (i.e. appended to the end of the page), not at its canvas position. When a note is switched to edgeless-only, it is moved to just before the first edgeless-only note. **[code]** — [change-note-display-mode.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/note/src/commands/change-note-display-mode.ts)
- Frames and groups have a toolbar action "Insert into Page". It appends a reference block (a live embed of that frame/group) to the end of the **last page-visible note**; if no page-visible note exists, a new note is created under the frame first. Toast: "Frame inserted into Page." **[code]** — [frame-toolbar.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/frame/src/frame-toolbar.ts); [group toolbar config](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/gfx/group/src/toolbar/config.ts)
- Docs wording: "You can always display any text blocks that created in paper mode on your edgeless mode and you can always insert graphic frames & groups into pages." **[docs]** — [AFFiNE docs: Page mode](https://docs.affine.pro/core-concepts/elements-of-affine/page-mode)
- Double-click on the empty canvas (and the Text tool) creates an "edgeless text" block (flag `enable_edgeless_text`, on by default, not user-configurable), which is a canvas object, not a note. **[code]** — [dblclick-add-edgeless-text.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/gfx/text/src/dblclick-add-edgeless-text.ts); [feature flags](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/modules/feature-flag/constant.ts)
- In page mode, clicking below the content appends a paragraph to the last page-visible note; if there is no page-visible note (or it is empty), a paragraph/note is created so there is always something to type into. **[code]** — [page-root-block.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/root/src/page/page-root-block.ts)
- 0.22 added inserting an embedded doc from the canvas into the page with one click and duplicating a note from that embed (reported by a search summary of AFFiNE release notes; not opened directly). — [AFFiNE release-note index](https://affine.pro/blog/tag/release-note)

### Inferences
- Visible in page mode: notes with mode Both or Page, in root order; images/attachments/databases/embeds that live *inside* those notes; frames/groups only where explicitly inserted as references.
- Not visible in page mode: edgeless-only notes, shapes, brush/highlighter strokes, connectors, edgeless text, mind maps, frames (unless inserted), and images dropped directly on the canvas (they are canvas-level blocks, not note children). This follows from the page renderer only walking note blocks; it is not stated in prose docs.
- An image pasted on the canvas therefore "disappears" in page mode, while the same image pasted inside a note does not.

### Gaps
- No official table of "what shows where" was found.
- Whether a mind map alone can be inserted into the page (without wrapping in a frame or group) was not confirmed.

## 4. The note "display mode" setting

### Takeaway
Internally there are three modes — `both`, `edgeless`, `doc`. In the normal UI the user only gets a two-state toggle on the note toolbar ("Display in Page" ↔ "Displayed in Page"); the full three-way choice (Both / Edgeless / Page) is shown in the outline panel's sort view and, on the toolbar, only behind the experimental flag "Advanced block visibility control".

### Cited Findings
- Enum: `DocAndEdgeless = 'both'`, `DocOnly = 'doc'`, `EdgelessOnly = 'edgeless'`. It replaced an older boolean `hidden` (true = edgeless-only, false = both). Schema default is `both`; the note tool overrides to edgeless-only. **[code]** — [consts/note.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/model/src/consts/note.ts); [note-model.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/model/src/blocks/note/note-model.ts)
- History: 0.7.0 (post 2023-07-12) introduced "On-page Functionality — Display or Hide Your Note in Page Mode" (one click, per note), alongside "Blockslicer". **[blog]** — [0.7.0 launch week day 4](https://affine.pro/blog/affine-070-launch-week-day4)
- History: 0.12.0 (post 2024-02-29) introduced the three-way choice: "Simply switch to Edgeless Mode and choose your preferred Display Mode option (show in Edgeless/Page/Both)." **[blog]** — [0.12.0 launch week day 2-3](https://affine.pro/blog/affine-0.12.0-launch-week-day2-3-display-management-and-template-refinement-enhanced-visibility-more-possibilities)
- Current toolbar (single selected note, not the page block, flag off): a button labelled "Display in Page" when the note is edgeless-only and "Displayed in Page" otherwise; tooltip when on: "This note is part of Page Mode. Click to remove it from the page." It toggles only between edgeless-only and both. **[code]** — [note toolbar config](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/note/src/configs/toolbar.ts)
- The page block has no such button (the action is hidden when `isPageBlock()`), so the first page note cannot be removed from the page from the toolbar. **[code]** — same file
- With the experimental flag "Advanced block visibility control" ("To provide detailed control over which edgeless blocks are visible in page mode."; default off, user-configurable), the toolbar instead shows a "Display mode" dropdown with Both / Edgeless / Page, plus the Slicer button. **[code]** — [note toolbar config](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/note/src/configs/toolbar.ts); [display-mode dropdown](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/note/src/components/edgeless-note-display-mode-dropdown-menu.ts); [feature flags](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/modules/feature-flag/constant.ts)
- Changing the mode shows a toast with Undo: "Note displayed in Page Mode — Content added to your page. Find it in the TOC for quick navigation." or "Note removed from Page Mode — Content removed from your page. …", with a "View in Toc" action that opens the outline sidebar. **[code]** — [note toolbar config](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/note/src/configs/toolbar.ts)
- A "Page"-only note is not drawn on the canvas and cannot be selected or hit there; setting a note to Page-only clears the canvas selection. The outline panel then shows a notice "SOME CONTENTS HIDDEN — Some contents are not visible on edgeless. Click here or [sort icon] to organize content." **[code]** — [note-model.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/model/src/blocks/note/note-model.ts); [outline-notice.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/fragments/outline/src/body/outline-notice.ts)
- Edgeless-only notes carry a small round badge under the card with tooltip "Hidden on page". **[code]** — [edgeless-auto-connect widget](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/widgets/edgeless-auto-connect/src/index.ts)

### Inferences
- The product moved from a simple on/off (0.7) to three modes (0.12) and then back to presenting a simple on/off by default, keeping the three-way control as an advanced/experimental option. The exact release of that simplification was not found.
- The labels the brief quotes ("Edgeless only", "Page only") exist only in one panel component as "In Edgeless Only" / "In Page Only" ([note-display-mode-panel.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/gfx/note/src/components/note-display-mode-panel.ts)); the dropdown and outline cards say just "Both / Edgeless / Page".

### Gaps
- When the toolbar was reduced to the "Display in Page" toggle and the flag introduced: not dated.

## 5. How is the order of notes in Page mode controlled from Edgeless?

### Takeaway
Page order is the order of notes in the document tree, independent of canvas position. In edgeless it is shown as number badges under page-visible notes and is changed by dragging note cards in the outline (TOC) panel's "Visibility and sort" view.

### Cited Findings
- "In the page editor, the display order of notes is determined by the arrangement order of the note block in the root block children"; canvas position is `xywh`, stacking is `index`. **[docs]** — [BlockSuite: note block](https://blocksuite.io/components/blocks/note-block)
- "The reading order of AFFiNE Docs is preserved both in page and edgeless mode." "The number under each note in the edgeless mode indicates the order of reading notes." The right sidebar lets you view or change this order; frame order is under the sidebar's second tab. **[docs]** — [AFFiNE docs: Page mode](https://docs.affine.pro/core-concepts/elements-of-affine/page-mode)
- The badge under page-visible notes has tooltip "Page mode index"; frames/groups inserted into the page are numbered in the same sequence, and clicking a badge opens a small prev/next navigator that jumps the viewport between numbered elements. **[code]** — [edgeless-auto-connect widget](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/widgets/edgeless-auto-connect/src/index.ts)
- Outline panel header has a "Visibility and sort" toggle. In that view each note is a card with a "Display Mode" dropdown (Both / Edgeless / Page); cards are split into page-visible notes and edgeless-only notes; page-visible cards can be multi-selected and dragged to reorder, which moves the notes in the document tree. Selecting cards selects the notes on the canvas and vice versa. **[code]** — [outline-panel-body.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/fragments/outline/src/body/outline-panel-body.ts); [outline-card.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/fragments/outline/src/card/outline-card.ts); [outline-panel-header.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/fragments/outline/src/header/outline-panel-header.ts)
- A note newly made page-visible goes to the end of the page-visible list (see section 3). **[code]** — [change-note-display-mode.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/note/src/commands/change-note-display-mode.ts)

### Inferences
- Moving a note on the canvas never changes page order; a note placed visually above the page block can still be last in the page. This is the main source of "order surprises".
- Dragging another note above the page block in the sort view would make it the first page-visible note, hence the new "page block" with the title/header.

### Gaps
- Whether notes can be reordered in page mode itself other than through the outline panel (e.g. block drag across note boundaries changes block membership, not note order) was not traced.

## 6. Slicing, merging, dragging, collapsing and styling notes

### Takeaway
A note can be cut in two with the slicer ("Cutting mode", key `-`); the new note keeps the original's display mode and style and follows it in page order. No "merge notes" command was found. Notes can be folded / fixed-height, scaled, and styled (background, border, corners, shadow).

### Cited Findings
- 0.7.0 introduced "Blockslicer" in edgeless. **[blog]** — [0.7.0 launch week day 4](https://affine.pro/blog/affine-070-launch-week-day4)
- Slicer today: pressing `-` with exactly one note selected (not editing, canvas not locked) toggles the slicer; the toolbar button "Slicer" (scissors icon, tooltip "Cutting mode", shortcut "-") is shown only with the "Advanced block visibility control" flag. **[code]** — [edgeless-keyboard.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/root/src/edgeless/edgeless-keyboard.ts); [note toolbar config](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/note/src/configs/toolbar.ts)
- Slicing between two blocks creates a new note directly below with the same x and width, same background, same display mode and edgeless style (fold state is not copied); all blocks after the cut move into it; it is inserted immediately after the original in the document tree, so page order is unchanged; the new note becomes selected. **[code]** — [note-slicer.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/widgets/note-slicer/src/note-slicer.ts)
- Users asked (2024-05) for a faster path than manual cutting: content written in page mode with headings arrives in edgeless as one big note and must be split by hand ("unnecessary work"); maintainers replied they were "designing a more seamless page/edgeless experience" and planned quicker ways to split and converting a note into a doc. — [GitHub discussion #6989](https://github.com/toeverything/AFFiNE/discussions/6989)
- Height: toolbar "Size" action toggles "Auto height" / "Customized height" (stored as `collapse` + `collapsedHeight`); it is hidden for the page block, which uses the header fold instead. Starting to edit a folded page block unfolds it. Notes also have a scale dropdown (percent). **[code]** — [note toolbar config](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/blocks/note/src/configs/toolbar.ts); [edgeless-note-header.tsx](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/core/src/blocksuite/view-extensions/edgeless-block-header/edgeless-note-header.tsx)
- Styling: background colour; border style None / Solid / Dash (default None; a "dotted" style was added by a PR merged 2026-11-10, [#15826](https://github.com/toeverything/AFFiNE/pull/15826)); border thickness; corners; shadow styles None, Box (default), Sticker, Paper, Float, Film. Defaults for new notes are configurable in Settings → Editor → Edgeless → Note. Style controls are hidden for Page-only notes. **[code]** — [consts/note.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/model/src/consts/note.ts); [en.json](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/i18n/src/resources/en.json)
- Note styling does not affect page mode appearance according to the 0.12-era stylizing post's framing of styles as edgeless features (not verified in detail). — [Docs & Edgeless stylized (blog)](https://affine.pro/blog/docs-edgeless-stylized-embody-your-creativity-better-and-easier)

### Inferences
- Since the slicer button is behind an experimental flag while the `-` key still works, most users on default settings would only discover slicing through the shortcut.

### Gaps
- Merging two notes: no command or UI string found in the note, root or slicer code. Treat as "not available" with moderate confidence.
- Dragging individual blocks from one note to another, or out onto the canvas to form a new note, via the drag handle: not confirmed from code in the time available.

## 7. Outline (TOC) panel, frame panel and presentation across both modes

### Takeaway
The outline panel works in both modes and is the control centre for note visibility and order; frames have their own panel and drive presentation mode, and can be embedded into the page.

### Cited Findings
- Outline panel lists headings of page-visible notes (Both and Page) and, separately, of edgeless-only notes; empty state: "Use headings to create a table of contents." In edgeless, clicking an entry fits the viewport to that note. **[code]** — [outline-panel-body.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/fragments/outline/src/body/outline-panel-body.ts)
- The compact outline viewer and the mobile outline only consider page-visible notes. **[code]** — [outline-viewer.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/fragments/outline/src/outline-viewer.ts); [mobile-outline-panel.ts](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/blocksuite/affine/fragments/outline/src/mobile-outline-panel.ts)
- Frame order is shown/changed in the second tab of the right sidebar. **[docs]** — [AFFiNE docs: Page mode](https://docs.affine.pro/core-concepts/elements-of-affine/page-mode)
- Presentation is an edgeless command ("Start presentation" in the command palette under "Edgeless commands"). **[code]** — [en.json](https://github.com/toeverything/AFFiNE/blob/6fbc24ec44d7593a6a0f47f1507628541d1c271d/packages/frontend/i18n/src/resources/en.json)
- Docs describe the slide use case as the reason for visibility control: "when you made a slide on the edgeless mode, you may not want the text blocks you used there to show up in your paper mode." **[docs]** — [AFFiNE docs: Page mode](https://docs.affine.pro/core-concepts/elements-of-affine/page-mode)
- Frames can hide inner notes/grid and be sized by page width since PRs merged 2026-11-10. — [PR #15835](https://github.com/toeverything/AFFiNE/pull/15835)

### Inferences
- Frames are the bridge from canvas to page for non-text content: draw on the canvas, frame it, "Insert into Page".

### Gaps
- Presentation controls and frame-panel details were not examined; another researcher may cover them.

## 8. Known user complaints and confusion

### Takeaway
Documented complaints are few and mostly from 2024 GitHub discussions: page content arriving as one giant note, wanting a single-note focus view, and page mode showing all notes. I found no Reddit or community-forum threads through search; that is a search limitation, not evidence of absence.

### Cited Findings
- "In Page Mode, I can see all other notes unless I turn them off" — user drafting in edgeless then switching to page for long notes; asked for a "Note Focus View". A maintainer initially did not understand the request. (2024-05-15/16) — [GitHub discussion #6990](https://github.com/toeverything/AFFiNE/discussions/6990)
- Page-first writers must split the single big note by hand in edgeless; proposal for "note blocks" in page mode that map 1:1 to edgeless notes. Maintainers: "designing a more seamless page/edgeless experience right now". (2024-05-12 to 05-16) — [GitHub discussion #6989](https://github.com/toeverything/AFFiNE/discussions/6989)
- Notes spread over the canvas are unreadable at fit-to-screen zoom. (2024-05-18) — [GitHub discussion #6988](https://github.com/toeverything/AFFiNE/discussions/6988)
- Open feature request (2026-11-02): PDF export should be WYSIWYG and "respect content visibility", i.e. users cannot predict what an export includes given per-mode visibility. — [Issue #15781](https://github.com/toeverything/AFFiNE/issues/15781)
- Open request (2026-10-30): blocks like table/image/database can only be inserted via "/" inside a note, not directly on the canvas. — [Issue #15769](https://github.com/toeverything/AFFiNE/issues/15769)
- Open request (2026-08-31) mentioning a "note slicer tool feature". — [Issue #15550](https://github.com/toeverything/AFFiNE/issues/15550)

### Inferences
- The product itself anticipates confusion: toasts with Undo on every visibility change, "Hidden on page" badges, the "SOME CONTENTS HIDDEN" notice, and the "View in Toc" shortcut are all mitigation for "where did my content go".
- Likely surprises implied by the rules above: (a) notes made on the canvas are absent from the page until "Display in Page" is clicked; (b) they then land at the end of the page regardless of canvas position; (c) canvas-level images/shapes/edgeless text never show in the page; (d) the header mode switch is not remembered as the doc default.

### Gaps
- No reliable Reddit (r/Affine) or community.affine.pro sources were retrieved. GitHub issue search for "disappearing content in page mode" returned no clear match.
- The official doc page dedicated to switching modes could not be read (HTTP 402).
