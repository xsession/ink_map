# Interface patterns: tabs, split view, focus tools, resuming, accessibility

All pages read 2026-12-28 unless another date is given. "(search summary)" marks facts taken from a search result summary, not from the page itself; treat them as weaker. "Vendor claim" marks statements by the maker of the product. Items under *Inferences* are design proposals by the researcher, not findings.

**Overall evidence warning:** almost everything below documents *what apps do*. No source found shows that any particular tab, split or focus-mode detail improves productivity for people with ADHD. The best user research found concerns browser tabs in general populations.

## 1. Tabs: opening, reusing, limiting, pinning, restoring, closing

### Takeaway
The best documented model is VS Code: one replaceable preview tab, pinned tabs that survive "close all", an optional limit that closes the least recently used tab, and full restore on start. Research on browser tabs says people keep tabs as reminders and for fear of losing things, so a tab limit is only safe if closed tabs are visibly recoverable.

### Cited Findings

**VS Code (main branch source and docs)**
- Settings and defaults, all from the [VS Code source, workbench.contribution.ts](https://raw.githubusercontent.com/microsoft/vscode/main/src/vs/workbench/browser/workbench.contribution.ts):

| Setting (`workbench.editor.*`) | Default | Behaviour |
|---|---|---|
| `enablePreview` | `true` | Single preview tab, title in italics, replaced by the next preview; editing or double-clicking keeps it |
| `enablePreviewFromQuickOpen` | `false` | Files chosen in Quick Open open as normal tabs |
| `limit.enabled` | `false` | When on, least recently used editors close to make room |
| `limit.value` | `10` | Maximum open editors |
| `limit.perEditorGroup` | `false` | Limit counts across all groups |
| `limit.excludeDirty` | `false` | Whether unsaved editors are left out of the count |
| `revealIfOpen` | `false` | When on, jumps to the tab where the file is already open instead of opening a copy in the active group |
| `openPositioning` | `right` | New tab opens next to the active one |
| `focusRecentEditorAfterClose` | `true` | After closing, focus goes to the most recently used tab, not the neighbour |
| `preventPinnedEditorClose` | `keyboardAndMouse` | Pinned tabs do not close by shortcut or middle click |
| `restoreEditors` | `true` | Open editors come back at startup |
| `restoreViewState` | `true` | Scroll position and other view state come back when a closed editor is reopened |
| `closeEmptyGroups` | `true` | Pane closes when its last tab closes |
| `tabSizing` | `fit` | Alternatives `shrink`, `fixed` |

- Pinned tabs come first, never scroll out of view, are not closed by Close Others / Close All, and stay open when the editor limit is exceeded. Pin: Ctrl+K Shift+Enter. — [VS Code custom layout](https://code.visualstudio.com/docs/configure/custom-layout)
- Ctrl+Tab goes to the previous editor in the group's *most recently used* list. — [VS Code user interface](https://code.visualstudio.com/docs/getstarted/userinterface). Holding Ctrl shows a list; releasing opens the choice. — [VS Code navigation](https://code.visualstudio.com/docs/editing/editingevolved)

**Obsidian** — all from [Obsidian Help: Tabs](https://obsidian.md/help/tabs)
- A normal click on a link reuses the active tab. Ctrl/Cmd+click opens a new tab, Ctrl/Cmd+Alt+click a new tab group (split), Ctrl/Cmd+Alt+Shift+click a new window.
- A link clicked inside a *pinned* tab opens in a separate tab, so the pinned note stays put.
- Shortcuts: Ctrl+T new, Ctrl+Tab / Ctrl+Shift+Tab next/previous, Ctrl+1..8 nth tab, Ctrl+9 last, Ctrl+Shift+T reopen closed.
- Tabs can be stacked ("Stack notes"), dragged between groups with highlighted drop zones, or dragged out to a window.
- Phones: no tab bar; a tabs button opens a switcher, or swipe the navigation bar. Tablets show tabs at the top as on desktop.

**Notion**
- Ctrl/Cmd+T new tab, Ctrl/Cmd+Shift+T reopen closed tab, Ctrl/Cmd+click open link in new tab, Ctrl/Cmd+[ and ] back/forward, Ctrl/Cmd+Shift+N new window. — [Notion keyboard shortcuts](https://www.notion.com/help/keyboard-shortcuts). An older mirror says the tab shortcuts are desktop app only (search summary). — [mirror](https://cnblogs.com/vliamzh/p/17778776.html)
- Desktop 7.44.0+ (November 2026): tabs in a window share one running copy of the app, and each window holds one workspace. Vendor says this makes switching faster (search summary). — [Notion: new tabs](https://www.notion.com/help/new-tabs-in-the-notion-desktop-app)

**OneNote**
- OneNote navigates by section and page rather than user-opened document tabs: Ctrl+Tab next section, Ctrl+Page Down/Up next/previous page, Alt+Left/Right last/next visited page, Ctrl+M new window. The web version keeps Ctrl+Page Down/Up. — [OneNote shortcuts](https://support.microsoft.com/accessibility/onenote/keyboard-shortcuts-in-onenote)

**Browsers**
- Arc archives idle, unpinned tabs automatically, by default every 12 hours; it cannot be disabled, only lengthened. Pinned and Favourite tabs are exempt. Archived tabs are reopened from an Archive view (search summary; direct page returned 403). — [Arc Help Center](https://resources.arc.net/hc/en-us/articles/19228855311127). A third party says the range is 12 hours to 30 days (search summary) — [allthings.how](https://allthings.how/how-do-pinned-tabs-work-in-arc-browser/); another lists only 12 h, 24 h and 7 days — [superchargebrowser](https://www.superchargebrowser.com/library/arc-tab-archive-chrome-equivalent.md). These conflict.
- Chrome offers vertical tabs via right-click on the window, "Show Tabs Vertically" (Google post, April 2026; search summary). — [Google blog](https://blog.google/products-and-platforms/products/chrome/new-chrome-productivity-features/)

**User research on open tabs (not ADHD-specific)**
- Survey, N=400: tabs are used for multitasking (60.5%), going back and forth to compare (47.3%), as a short-term bookmark (46.8%) and as a task reminder (45.0%). 52.8% usually have 5–10 tabs open. — [Ma et al., CHI 2023](https://acris.aalto.fi/ws/portalfiles/portal/107553048/SCI_Ma_etal_CHI_2023.pdf)
- Same survey: starting a session, 45.8% want a fresh browser with no tabs, 45.5% continue where they left off. 24.8% rate clutter as a somewhat or serious problem (5–7 on a 7-point scale). Sample skews young (53.8% aged 18–24). — [Ma et al., CHI 2023](https://acris.aalto.fi/ws/portalfiles/portal/107553048/SCI_Ma_etal_CHI_2023.pdf)
- Earlier work (10 interviewees, 103 survey participants), as summarised by the same group: people keep low-priority tabs for fear of never meeting them again; equal-width tabs in creation order make it hard to see what matters. — [Chang et al., Tabs.do paper](https://par.nsf.gov/servlets/purl/10358962)
- Field test of a tool that saves tabs into named task bundles (10 participants, about a week): participants became confident closing tabs they had felt attached to. Small sample recruited for feeling overwhelmed by tabs; built and tested by the same authors. — [Chang et al., Tabs.do paper](https://par.nsf.gov/servlets/purl/10358962)

### Inferences
- Defaults worth adopting: preview tab on; opening an already open note jumps to its tab (VS Code has this off, but duplicates add clutter); after closing, focus the most recently used tab; restore everything on start.
- A soft limit fits the evidence better than a hard one. Proposal: about 7–8 unpinned tabs (no source supports an exact number; VS Code's value is 10), least recently used moves to a visible "Recently closed" list with a quiet, non-modal message and Undo. Never auto-close pinned tabs or tabs with unsaved ink or text.
- Avoid Arc-style time-based archiving as a default: silent disappearance conflicts with tabs-as-reminders. If offered, make it opt-in.
- Because start preferences split about evenly (45.8% / 45.5%), offer "Continue where I left off" (default) and "Start with one empty page".
- Pinned tabs should ignore in-place navigation, as in Obsidian.

### Gaps
- AFFiNE: no reliable documentation of its tab behaviour or shortcuts was found.
- Firefox vertical tabs and Zen workspaces/tab handling were not checked in detail. Chrome saved tab groups were found only in third-party guides.
- No study found that compares tab limits, or tests any tab design with people with ADHD.

## 2. Shortcuts a web browser keeps for itself

### Takeaway
In a normal browser tab, Ctrl+T, Ctrl+W, Ctrl+N and Ctrl+Tab cannot be relied on. In a Chromium app window (installed app) or fullscreen, they can reach the page. Every tab action therefore needs a second shortcut and a visible button.

### Cited Findings
- Chromium, normal tab: the reserved list is close tab, close window, new tab, new window, new incognito window, reopen closed tab, next tab, previous tab, exit. Tab-number selection (Ctrl+1..9) is **not** in it. This is an older snapshot. — [Chromium source snapshot 57f212f](https://chromium.googlesource.com/chromium/src/+/57f212f/chrome/browser/ui/browser_command_controller.cc)
- Chromium, current main: in app windows (`TYPE_APP`, `TYPE_APP_POPUP`) "no keys are reserved"; in fullscreen only the exit and fullscreen commands are. The reserved list itself now lives in another file that was not read. — [Chromium source, main](https://raw.githubusercontent.com/chromium/chromium/main/chrome/browser/ui/browser_command_controller.cc)
- Firefox, current main: marked `reserved="true"` are new window (Ctrl+N), new tab (Ctrl+T), close (Ctrl+W), close window (Ctrl+Shift+W), private window (Ctrl+Shift+P) and quit. The select-tab-1..8 and last-tab keys are **not** reserved. — [Firefox source, browser-sets](https://raw.githubusercontent.com/mozilla-firefox/firefox/main/browser/base/content/browser-sets.inc.xhtml)
- Firefox next/previous tab (Ctrl+Tab) was also made reserved, according to a bug comment (search summary). — [Bugzilla 1213439](https://bugzilla.mozilla.org/show_bug.cgi?id=1213439)
- On Linux, Firefox selects tabs with Alt+1..9 rather than Ctrl (search summary, add-on page). — [Firefox add-on](https://addons.mozilla.org/addon/selecttab-shortcut-override/)
- Overriding Ctrl+1/2/0 annoys users: a Miro community thread complains that its zoom keys take over Chrome's tab switching (search summary, 2022). — [Miro community](https://community.miro.com/ask-the-community-45/squatting-on-common-browser-shortcuts-7411)
- `navigator.keyboard.lock()` can capture keys but is experimental, needs HTTPS and a user action, and is not available in all major browsers. — [MDN Keyboard.lock](https://developer.mozilla.org/en-US/docs/Web/API/Keyboard/lock)
- What VS Code for the Web does instead: F1 for the command palette (Firefox takes Ctrl+Shift+P); Ctrl+Alt+N for new file. It lists Ctrl+Shift+Alt+N as the replacement for closing an editor. It also warns that Alt+Left/Right triggers browser history when focus is outside the editor. — [VS Code for the Web](https://code.visualstudio.com/docs/remote/vscode-web)
- The web manifest has a `tabbed` display mode, but `display_override` is marked experimental. — [MDN display_override](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/display_override)

### Inferences
- Suggested mapping (verify by testing; Alt and Ctrl+Alt combinations can clash with desktop environments, browser menus and AltGr characters on many European keyboards, so avoid Ctrl+Alt+letter as the only route):

| Action | Desktop / installed app | Also works in a browser tab |
|---|---|---|
| New tab | Ctrl+T | "+" button, command palette |
| Close tab | Ctrl+W | Delete on a focused tab, middle click, x button |
| Next / previous tab | Ctrl+Tab / Ctrl+Shift+Tab | Arrow keys in the tab list; a rebindable Alt combination |
| Go to tab n | Ctrl+1..9 | Leave to the browser by default |
| Reopen closed | Ctrl+Shift+T | "Recently closed" list |
| Command palette | Ctrl+K or F1 | Same, if not already used |

- Detect the window type (`display-mode: standalone`) and show only shortcuts that work there. Make shortcuts rebindable.
- In a browser tab, Ctrl+W closes the whole app. Autosave and session restore must cover this.

### Gaps
- Safari behaviour was not checked. No tests were run in real browsers; Ctrl+Page Up/Down was not verified.

## 3. Split view

### Takeaway
Chrome and Firefox both stop at two panes (Zen allows four). Split views are typically opened by menu, drag to edge or modifier click. The most useful detail for not losing one's place is Outline's: each pane has its own history and links stay in their pane.

### Cited Findings
- **Chrome:** two views. Open by tab context menu, dragging a tab to the left, right or bottom edge, link context menu, or Shift+Alt+N (Windows/Linux). Active view has a thicker border and an address-bar icon shows which side is active. Menu offers reverse, separate, close one side, and side-by-side or stacked. — [Chrome Help](https://support.google.com/chrome/answer/16971124)
- **Firefox 149 (March 2026):** two tabs only; "Add Split View" in the tab menu or select two tabs; drag the divider; Separate, Reverse, Close Both. Pinned tabs cannot join (search summary). — [Mozilla Support](https://support.mozilla.org/en-US/kb/split-view-firefox)
- **Zen:** up to 4 tabs; vertical, horizontal or grid (Ctrl+Alt+V / H / G), Ctrl+Alt+U unsplits; drag a tab from the sidebar to a side. — [Zen docs](https://docs.zen-browser.app/user-manual/split-view)
- **Outline (22 July 2026), a web document app:** "Open in split view" in document menus and command bar; Ctrl/Cmd+Enter in the command menu opens in the other pane; modifier-click works in the desktop app. Double-click on the divider resets to equal halves. Each pane keeps its own navigation history and links open in the pane they were clicked in. — [Outline changelog](https://www.getoutline.com/changelog/split-view)
- **AFFiNE 0.20:** drag a document from the sidebar or All Docs to the screen edge; an indicator at the top gives further actions. — [AFFiNE blog](https://affine.pro/blog/whats-new-feb-update)
- **VS Code:** several groups in rows, columns or a grid (no maximum stated). Ctrl+K = resets sizes, Ctrl+K Ctrl+M maximises a group, double-click on a tab expands its group, and a group can be locked so nothing new opens in it. — [VS Code custom layout](https://code.visualstudio.com/docs/configure/custom-layout). One file can be split in the same tab with Ctrl+K Ctrl+Shift+\. — [same page](https://code.visualstudio.com/docs/configure/custom-layout)
- **Active pane:** VS Code can dim unfocused editors (`accessibility.dimUnfocused.enabled`, opt-in; opacity 0.75 by default, range 0.2–1). F6 / Shift+F6 move between parts of the window. — [VS Code accessibility](https://code.visualstudio.com/docs/configure/accessibility/accessibility)
- **Linked panes:** Obsidian's linked views (local graph, backlinks, outline) follow the note tab they belong to. — [Obsidian Help: Tabs](https://obsidian.md/help/tabs)
- **Phones:** Obsidian does not offer split panes on phones, only tablets; users have asked for it back (search summary, posts from 2022 on). — [Obsidian forum](https://forum.obsidian.md/t/split-down-split-right-command-for-obsidian-mobile-on-phone/45865)
- **Layouts across devices:** Obsidian users report that workspaces saved on desktop blank out panes on mobile, and the reverse (search summary). — [Obsidian forum](https://forum.obsidian.md/t/workspace-layouts-dont-work-across-different-devices-phones-vs-desktop/47453/1)

### Inferences
- Cap at two panes. Chrome and Firefox do so, and it fits "less on screen".
- Open by: "Open beside" in the note menu, Ctrl/Cmd+Alt+click (Obsidian's convention) and drag to edge. Drag must not be the only way (WCAG 2.5.7, below).
- Mark the active pane with border **and** a second cue (for example the tab bar), not dimming alone; make dimming optional, because someone comparing two notes needs both readable.
- Linked mode worth offering: Markdown beside its outline or canvas, following the active note, with a visible lock to stop following.
- Narrow screens: keep both notes in state but show one, with a one-tap "Other note" switch; restore the split when wide again. Store layouts per device class.

### Gaps
- No product documentation found for resizing by keyboard; only the ARIA pattern specifies it. Synchronised scrolling was not researched.

## 4. Focus tools and "one task" views

### Takeaway
Three separate things are called focus mode: hiding interface, dimming text around the cursor, and hiding other tasks. They should be separate switches. Demand is visible in downloads; evidence of effect was not found.

### Cited Findings

**Hiding the interface**
- VS Code Zen Mode (Ctrl+K Z, leave with double Esc): hides activity bar, status bar and line numbers, goes full screen, centres the text and silences notifications, all on by default. Tabs stay visible by default (`zenMode.showTabs: multiple`), and `zenMode.restore` is `true`. — [VS Code user interface](https://code.visualstudio.com/docs/getstarted/userinterface)
- OneNote: F11 toggles full page view. — [OneNote shortcuts](https://support.microsoft.com/accessibility/onenote/keyboard-shortcuts-in-onenote)
- Obsidian: focus tools come from community plugins in the results found. "Focus Mode" has 79k downloads; it hides interface elements and dims inactive panes and lines, and "Super Focus Mode" shows only the active pane. — [plugin page](https://community.obsidian.md/plugins/obsidian-focus-mode). "Typewriter Mode" has about 112k downloads (search summary). — [plugin page](https://community.obsidian.md/plugins/typewriter-mode)
- Scrivener's composition mode has a slider for how opaque the background is (search summary). — [Literature & Latte](https://www.literatureandlatte.com/blog/distraction-free-writing-with-scrivener)

**Dimming text**
- iA Writer: Sentence or Paragraph dims everything else; Typewriter dims nothing and keeps the cursor line centred. The maker says to turn it off when selecting or reorganising long passages because re-centring makes the screen jump. — [iA Writer support](https://ia.net/writer/support/editor/focus-mode)
- Typora: Focus Mode dims all but the current line or block; Typewriter Mode is separate, and centring on mouse click can be turned off. — [Typora support](https://support.typora.io/Focus-and-Typewriter-Mode/)

**Sessions**
- Windows 11 Focus: turns on do not disturb, hides taskbar badges and flashing, shows a timer, notifies at the end, can be ended early, and offers optional breaks through the Clock app. Missed notifications remain in the notification centre. If do not disturb was already on, it stays on afterwards. — [Microsoft Support](https://support.microsoft.com/en-US/Windows/Experience/Focus-stay-on-task-without-distractions-in-windows)

**One task at a time**
- Amazing Marvin Super Focus (key F): shows one task, hides the rest of the day; optional one-by-one subtasks. Complete with D, skip with arrow keys (skipped tasks come round again), pause with P. Cheers, moving background, session timer and progress bar are options; the bar turns orange with "+5m over" when over the estimate. — [Marvin Help](https://help.amazingmarvin.com/en/articles/2237484-super-focus-mode-sfm)
- Llama Life: countdown per task, "Now" and "Not-Now" lists, total list time and estimated finish time, optional chime (vendor claims and user reviews; search summary). — [App Store](https://apps.apple.com/au/app/llama-life/id6454469750)
- Things 3: "This Evening" separates later items at the bottom of Today, and Hide Later Items removes them until due; Slim Mode hides the sidebar (search summary). — [Things support](https://culturedcode.com/things/support/articles/2803580/)
- Tiimo: visual countdown timer. Calls itself "research-backed", but no study testing it was found (vendor claim; search summary). — [App Store](https://apps.apple.com/us/app/id1480220328?l=en-us)
- Goblin Tools Magic ToDo: splits a task into steps, with a slider for detail. A competitor's review says some users find the default too fine-grained (search summary). — [Saner.AI review](https://blog.saner.ai/goblin-tools-review/)
- Leantime: "My Work" dashboard with today's and this week's priorities and a play button that starts a timer (vendor claim; search summary). — [Leantime features](https://leantime.io/features)
- A Chalmers thesis evaluated a research-informed ADHD productivity prototype: task breakdown had strong perceived value but also clear usability problems (search summary; thesis not read). — [Chalmers](https://odr.chalmers.se/bitstreams/d60ef9bd-44e6-4ed5-b574-ec99dee1fd3d/download)

### Inferences
- One "Focus" key that hides sidebars, tab bar and status bar, shows one pane, and returns the *exact* previous layout on exit. Keep note title, save state and a visible Exit button.
- Text dimming as a separate option, off by default; suspend it while selecting, and do not apply it to handwriting or canvas, where context is spatial.
- Timer optional, with no preset judged "best"; no sound by default; at the end show a quiet message that does not take focus and does not hide work. Offer "5 more minutes" and "stop".
- Allow "not now" capture during focus: one key stores a stray thought without leaving the page. (Idea derived from the Now/Not-Now split; not itself tested.)

### Gaps
- No independent evaluation of any listed app was found. Ulysses was not verified from its own documentation. Windows Focus default length is not stated by Microsoft's page. Vote counts for Obsidian focus requests were not found.

## 5. Returning to where I was

### Takeaway
Restoring open tabs is common; restoring the position *inside* each note is not, and users notice. Word is the one mainstream example found that shows an explicit "pick up where you left off" prompt.

### Cited Findings
- VS Code restores all windows (`window.restoreWindows: all`) — [VS Code user interface](https://code.visualstudio.com/docs/getstarted/userinterface) — plus open editors, and scroll and other view state when a closed editor is reopened. — [VS Code source](https://raw.githubusercontent.com/microsoft/vscode/main/src/vs/workbench/browser/workbench.contribution.ts)
- VS Code Go Back / Go Forward moves through *edit locations*, not only files: Ctrl+Alt+- and Ctrl+Shift+- on Linux, Alt+Left/Right on Windows. — [VS Code navigation](https://code.visualstudio.com/docs/editing/editingevolved)
- Obsidian: a request opened 1 June 2020 asks for scroll and cursor restore; it is tagged "valuable". Position is restored for back/forward but not when the note is opened in a new tab. Complaints: returns to the top after restart, on switching notes and on switching edit/preview; worst in long notes. ADHD is not mentioned on the page read. — [Obsidian forum](https://forum.obsidian.md/t/remember-restore-document-position-scroll-position-cursor-note-position/962). A July 2026 comment says it is still needed (search summary, same thread).
- Obsidian's Workspaces core plugin saves and restores named layouts. — [Obsidian Help: Tabs](https://obsidian.md/help/tabs)
- Word: "Welcome back, pick up where you left off" appears on reopening if the last edit was beyond page one; Shift+F5 jumps to the last edit. It follows the last *edit*, so reading alone may not be remembered, and users report it as unreliable (search summary; community answers, not official docs). — [Microsoft Q&A](https://learn.microsoft.com/en-us/answers/a/12491894)
- OneNote: Alt+Left returns to the last visited page. — [OneNote shortcuts](https://support.microsoft.com/accessibility/onenote/keyboard-shortcuts-in-onenote)
- W3C cognitive guidance suggests testing this directly: distract the user briefly and see whether they can easily return to the task (5.5.5). — [W3C COGA](https://www.w3.org/TR/coga-usable/)

### Inferences
- Save per note *and* per pane: cursor or selection, scroll offset, canvas pan and zoom, edit/preview mode, page. Save per window: tabs, order, pins, split ratio, active pane, focus state. Write after a short idle and on `visibilitychange`, since Ctrl+W cannot be caught.
- Anchor scroll to a block or heading rather than pixels, so it survives resizing or edits.
- Offer both "last edit" and "last viewed". On return after a long gap, show a small dismissible line such as "Last edited here, yesterday 16:40" with a brief static highlight, never a dialog.
- Do not move the view if the user followed a link to a specific heading.

### Gaps
- No Google Docs equivalent was found. No source gives a tested threshold for when a "where was I" cue helps.

## 6. Accessibility rules

### Takeaway
Tabs and splitters have precise ARIA patterns. The WCAG 2.2 points that bite here are dragging alternatives, 24 px targets, status messages and timers. W3C's cognitive guidance adds: user-controlled interruptions, few choices, easy undo.

### Cited Findings

**Tabs** — [ARIA APG Tabs](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/)
- Roles `tablist` > `tab`, plus `tabpanel`. `aria-selected` true on the active tab and false on others; `aria-controls` tab to panel; `aria-labelledby` panel to tab; `aria-orientation="vertical"` for vertical lists.
- Tab key enters on the active tab, then leaves to the panel. Left/Right move and wrap (Up/Down if vertical). Home/End optional. Space/Enter activate. Shift+F10 opens the tab's menu.
- Delete (optional) closes the tab and moves focus to the following tab, otherwise the preceding one.
- Activation on focus is recommended only if the panel appears without noticeable delay.

**Splitter** — [ARIA APG Window Splitter](https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/)
- Focusable `role="separator"` with `aria-valuenow`, `aria-valuemin` (typically 0), `aria-valuemax` (typically 100), a label, and `aria-controls` to the primary pane.
- Left/Right move a vertical splitter; Up/Down a horizontal one. Enter collapses the primary pane, and Enter again restores its previous position. Home/End smallest/largest and F6 to cycle panes are optional.
- The pattern's review is not finished; W3C has no complete working example.

**WCAG 2.2** — [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

| Criterion | Level | Consequence here |
|---|---|---|
| 2.5.7 Dragging Movements | AA | Tab reorder, split and resize need a non-drag pointer route |
| 2.5.8 Target Size (Minimum) | AA | 24x24 CSS px, or enough spacing (close buttons) |
| 2.5.5 Target Size (Enhanced) | AAA | 44x44 CSS px |
| 2.4.11 Focus Not Obscured | AA | Sticky bars must not fully hide the focused item |
| 2.4.13 Focus Appearance | AAA | Indicator area of a 2 CSS px perimeter, 3:1 contrast |
| 2.1.4 Character Key Shortcuts | A | Single-letter shortcuts must be switchable, remappable or active only on focus |
| 2.2.1 Timing Adjustable | A | Time limits must be adjustable or removable (exceptions exist) |
| 2.2.2 Pause, Stop, Hide | A | Auto-starting movement over 5 s, or auto-updating content, beside other content needs a stop |
| 2.2.4 Interruptions | AAA | User can postpone or suppress interruptions |
| 2.3.3 Animation from Interactions | AAA | Motion can be disabled |
| 1.4.10 Reflow | AA | Usable at 320 CSS px wide without two-way scrolling, except parts needing 2D layout (such as a canvas) |
| 3.2.6 Consistent Help | A | Repeated help stays in the same relative order |
| 4.1.3 Status Messages | AA | Messages announced through roles without taking focus |

**W3C "Making Content Usable for People with Cognitive and Learning Disabilities"** (Working Group Note, 29 April 2021; guidance, not a conformance standard) — [COGA](https://www.w3.org/TR/coga-usable/)
- Limit Interruptions (4.6.1): easy control over reminders and content changes; avoid pop-ups that must be closed before continuing.
- Avoid Too Much Content (4.6.3): five or fewer main choices per screen, extras under "more".
- Let Users Go Back (4.5.2): back never loses work; reopening closed windows is a named option.
- Avoid Data Loss and Timeouts (4.5.9): save as the user goes.
- Provide Reminders (4.8.7): only when the user asks for them; user chooses the method.
- Support Simplification (4.9.3): let users hide features, with an easy way back to the full version; simple applications typically have about 3 to 6 functions.
- Support a Personalized and Familiar Interface (4.9.4): allow a rollback to an interface the user already knows.

### Inferences
- Splitter: arrow keys move 5% (step size is a proposal), double-click or a menu item resets to 50/50, plus preset buttons 50/50, 70/30, 30/70 to satisfy 2.5.7.
- "Move tab left/right" and "Open beside" in the tab menu cover the other drag actions.
- Ship new layout features so that the old single-note view stays one click away (4.9.4).
- Use `role="status"` for "Tab closed. Undo", and keep the reopening route after the message goes. Honour `prefers-reduced-motion`.
- A visible countdown changes constantly, so provide a way to hide it (2.2.2).
- Close buttons inside `role="tab"` are awkward for screen readers; Delete and the context menu are the APG-sanctioned ways to close. Keep the x as a pointer extra.

### Gaps
- Only parts of COGA were read; later sections and newer drafts were not checked.
