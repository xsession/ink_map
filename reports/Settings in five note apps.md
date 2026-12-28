# Add ten settings, then add search

InkMap's Settings window already covers more than its size suggests: themes, fonts, local handwriting recognition, encryption with auto-lock and a recovery key, sync, dated backups, shortcuts and a local assistant. **The clearest gaps are basic: text size, line width, spell check in the desktop window, date format, and a way to carry settings to another device.** Text size comes first. It is a small job, and InkMap fixes it at 17 px, or 14 px in the dense style. Obsidian, AFFiNE and Joplin all let people change it, at least in the editor. The opposite lesson matters just as much. Users also complain about settings in odd places, new features turned on by default, and an "off" that leaves a button behind. InkMap should therefore add about ten settings, group its 15 sections under a few headings with a search field, and say beside each group where its values are kept. The ranking is my judgement; no app was run to make it.

## Ten settings worth adding, in this order

"Size" is an estimate from reading the code: small is up to about a day of a developer's work, medium a few days, large more. Likes and reactions come from different sites and **cannot be compared with each other**.

| # | Setting | What it would do | Which apps have it | Evidence of demand | Size and files |
|---|---|---|---|---|---|
| 1 | **Text size of notes** | − / + for page text, kept per device | Obsidian, AFFiNE, Joplin; OneNote for new pages | AFFiNE users [asked and got it](https://github.com/toeverything/AFFiNE/issues/7290) in 0.26; Joplin's viewer and Rich Text editor [still lack it](https://github.com/laurent22/joplin/issues/14976) on desktop; Obsidian made it [per device](https://obsidian.md/changelog/) in 1.14 | **Small.** `src/style.css`, `src/fonts.ts`, `src/settings.ts`, `public/wysiwyg/host.js` |
| 2 | **Line width** | Narrow, normal, full | Obsidian (on/off), AFFiNE (standard/full), Joplin (a number) | [44 likes](https://forum.obsidian.md/t/7564) for an adjustable width in Obsidian | **Small.** `src/style.css`, `src/settings.ts` |
| 3 | **Spell check, with languages** | On/off, and which languages, in the desktop window | Obsidian, Joplin, AFFiNE, OneNote | No vote count in the notes. The case is a fault: the page asks for spell check, but the desktop window switches it off | **Medium.** `electron/main.js`, `src/editor.ts`, `src/settings.ts`; the window has no channel for settings yet |
| 4 | **Carry settings to another device** | Save look, fonts, keys and pens to a file, and load them | Obsidian (sync, and copy from a vault since 1.16); AFFiNE syncs editor settings | [159 likes](https://forum.obsidian.md/t/41789) for shared settings across vaults, [48](https://forum.obsidian.md/t/11082) for copying them; Joplin threads from [2020](https://discourse.joplinapp.org/t/6881), [2021](https://discourse.joplinapp.org/t/14668) and [2022](https://discourse.joplinapp.org/t/25082) | **Small to medium.** `src/settings.ts`, `src/main.ts` |
| 5 | **Dates and first day of the week** | How dates are shown, 12 or 24 hours, Monday or Sunday | Obsidian 1.16, Joplin (formats only) | [202 likes](https://forum.obsidian.md/t/64139) in Obsidian, now delivered; [open in AFFiNE](https://github.com/toeverything/AFFiNE/issues/15120) | **Medium.** One shared date helper for `src/journal.ts`, `src/views.ts`, `src/main.ts`, `src/templates.ts` |
| 6 | **Folders to leave out** | Hide chosen folders from lists, search, map and sync | Obsidian, partly | [99 likes](https://forum.obsidian.md/t/52025) for real exclusion; Obsidian's version is [called misleading](https://forum.obsidian.md/t/110052) because files are still indexed | **Medium.** `server/store.ts`, `server/sync.ts`, `src/settings.ts` |
| 7 | **Keep running when closed** | Stay in the tray; also remember window size | AFFiNE, Joplin | [62 likes](https://forum.obsidian.md/t/6781) for close to tray in Obsidian | **Medium.** `electron/main.js` |
| 8 | **Pen feel** | Pressure: off, soft, normal, firm. Hold-to-shape on/off | Rnote (six curves), OneNote (on/off for both) | One [reviewer](https://www.xda-developers.com/onenote-without-changing-settings/) recommends OneNote's pressure switch; Rnote has a report of [pressure ignored](https://github.com/flxzt/rnote/issues/194) on some tablets | **Small to medium.** `src/board.ts`, `src/ink.ts` |
| 9 | **What the pen buttons do** | Choose a tool, or undo, for the side button and eraser end | Rnote | [7 reactions](https://github.com/flxzt/rnote/issues/865) for more actions, such as undo | **Medium.** `src/board.ts`, `src/settings.ts` |
| 10 | **What opens at start** | Last note, today's journal page, or a chosen note | Obsidian 1.11 | [Open request](https://github.com/toeverything/AFFiNE/issues/14096) in AFFiNE | **Small.** `src/main.ts` |

**Items 1 to 3 repair things every reader and writer meets.** The desktop window adds weight to text size. `electron/main.js` removes the application menu on Linux and Windows, and no zoom code was found, so the usual zoom keys probably do nothing there. That is read from the code and needs a one-minute check. Canvas cards should keep their present size at first, because changing it would alter saved layouts.

**Item 4 is more urgent for InkMap than vote counts suggest.** Most personal choices live in the browser's `localStorage`, so the desktop window, a normal browser and a paired tablet each start from the defaults. Browsers also separate this storage by port. When the usual port is taken, the desktop window moves to the next free one, and preferences would then appear to be lost. A file you save and load avoids building settings sync. It should leave out passwords, AI keys and paired devices.

**Items 5 to 7 need care.** Journal files should keep names such as `2027-01-31`, since the calendar recognises notes by that pattern; only the display should change. Excluding folders fits because InkMap invites you to open an existing Git repository, yet it skips only hidden folders and a top-level `node_modules`. "Left out" must mean left out everywhere. Tray use has a practical benefit, since reminders work only while InkMap is open. It should be off by default.

**Item 8 has a trap.** InkMap saves the raw pressure and draws from it, so a new curve applied while drawing would change old notes. Apply the curve once, as each stroke is captured.

Four more are useful but can wait. **A trash age limit** suits InkMap, where the trash is emptied only by hand, but it should default to "never"; Joplin deletes [after 90 days](https://raw.githubusercontent.com/laurent22/joplin/v3.8.6/packages/lib/models/settings/builtInMetadata.ts) unless told otherwise. **Finding unused attachments** exists in [AFFiNE](https://github.com/toeverything/AFFiNE/tree/canary/packages/frontend/core/src/desktop/dialogs/setting) and is a clean-up command, not a setting. **Wheel zooms the canvas** is small, and InkMap's wheel now pans on the canvas but zooms on the map. **Notebooks hidden from the assistant** would match AFFiNE's Ignore Docs.

## Theme by theme, InkMap lacks basics more than depth

"–" means the notes record no such setting, which is weaker than proof of absence. In the last column, **Yes** means in the Settings window, **Elsewhere** means in a toolbar, menu or option, and **No** follows a search of the code. The app columns rest on these inventories, unless a cell has its own link: [Obsidian help](https://obsidian.md/help/settings) and [interface strings](https://github.com/obsidianmd/obsidian-translations/blob/HEAD/translations/en.txt), [AFFiNE settings code](https://github.com/toeverything/AFFiNE/tree/canary/packages/frontend/core/src/desktop/dialogs/setting), [Joplin settings file](https://raw.githubusercontent.com/laurent22/joplin/v3.8.6/packages/lib/models/settings/builtInMetadata.ts), Rnote's [panel](https://github.com/flxzt/rnote/blob/main/crates/rnote-ui/data/ui/settingspanel.ui) and [pen sidebar](https://github.com/flxzt/rnote/tree/main/crates/rnote-ui/data/ui/penssidebar), and OneNote's [Advanced page](https://support.microsoft.com/en-us/office/onenote-options-advanced-928d1b3f-f580-479b-aa0b-47ac512bd827).

### Appearance and fonts

| Setting | Obsidian | AFFiNE | Joplin | Rnote | OneNote | InkMap |
|---|---|---|---|---|---|---|
| Light, dark, system | Yes | Yes | Yes, 8 themes | Yes | [Office theme](https://support.microsoft.com/en-us/onenote/turn-dark-mode-on-or-off-in-onenote) | **Yes** |
| Accent colour or theme gallery | Both | Canary builds only | 8 themes | – | – | **No**; has a dense style |
| Interface font | Yes | – | – | – | – | **Yes** |
| Note font | Yes | Yes | Yes | Text tool | [New pages](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/change-the-default-font-in-onenote) | **Yes** |
| Code font | Yes | [Requested](https://github.com/toeverything/AFFiNE/issues/13581) | Yes | – | – | **No** |
| Text size | Yes, per device | 12–24 px | Editor 4–50; viewer on mobile only | Text tool | New pages | **No** |
| Interface zoom | Yes | – | In a menu | – | – | **No**; a browser has its own |
| Own CSS | Snippets | – | Two files | – | – | **No** |

### Editor

| Setting | Obsidian | AFFiNE | Joplin | Rnote | OneNote | InkMap |
|---|---|---|---|---|---|---|
| Line width | On/off | Standard, full | Number | Page size | Paper size | **No**; 760 px, dense 1040 px |
| Spell check | Yes, languages | Desktop | Yes | – | Yes | **No setting**; off in the desktop window |
| Visual or Markdown view | Default view | Page or canvas | Rendering on/off | – | – | **Yes**; last mode is remembered |
| Line numbers | Yes | Code blocks | – | – | – | **No** |
| Close brackets by itself | Yes | – | Yes | – | – | **No** |
| Single line breaks | Yes | – | Yes | – | – | **No**; always shown as breaks |
| Vim or Emacs keys | Vim | – | Both | – | – | **No** |
| Switches for each syntax | – | – | 23 rows | – | – | **No**; all on |
| Paste as Markdown | Yes | – | Colours only | – | Source link | **No**; always on |
| Work out sums after `=` | – | – | – | – | Yes | **No**; always on |
| Dim other paragraphs | – | – | – | – | – | **Yes** |

### Files, links and attachments

| Setting | Obsidian | AFFiNE | Joplin | Rnote | OneNote | InkMap |
|---|---|---|---|---|---|---|
| Choose the notes folder | Vaults | [None found](https://github.com/toeverything/AFFiNE/issues/4578) | Sync folder only | Workspace folder | Default location | **Yes** |
| Where new notes go | Yes | – | – | – | Quick Notes section | **No**; the current notebook |
| Template for new notes | [1.16](https://obsidian.md/changelog/2026-12-22-desktop-v1.16.2/) | Yes | – | One preset | [Per section](https://techcommunity.microsoft.com/blog/nonprofittechies/upgrade-your-notes-a-guide-to-onenote-page-templates/4389107) | **Elsewhere**: per notebook, days, weeks |
| Where attachments go | Yes | – | – | – | Mac: OneDrive | **No**; always `assets/` |
| Link style | Yes | – | – | – | – | **No**; always `[[links]]` |
| Update links after renaming | Auto or ask | – | – | – | – | **No**; always |
| Trash | Place and confirmation | – | Age limit | – | Policy only | **No**; vault trash, emptied by hand |
| Delete unused attachments | With the note | Cloud workspaces | – | – | – | **No** |
| Leave folders out | Partly | – | – | – | – | **No** |
| Shrink large pictures | – | – | Yes | – | – | **No** |

### Handwriting and canvas

| Setting | Obsidian | AFFiNE | Joplin | Rnote | OneNote | InkMap |
|---|---|---|---|---|---|---|
| Saved pens, colours, widths | – | Default pen | [Mobile tool menus](https://joplinapp.org/help/apps/drawing_tool) | Yes | [Yes](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/unleash-your-creativity-with-new-pen-tools-in-onenote/4261197) | **Elsewhere**: up to 6 pens |
| Pressure | – | – | – | 6 curves | On/off | **No**; fixed for each nib |
| Smoothing | – | – | – | 3 kinds | On/off | **No** |
| Hold to make a shape | – | – | – | – | On/off | **No**; always on |
| Scribble to delete | – | – | – | – | On/off | **Elsewhere** |
| Draw with a finger | – | – | – | Yes | iPad | **Elsewhere** |
| Pen and mouse buttons | – | – | – | 9 rows | – | **No**; fixed |
| Eraser type and size | – | – | – | Yes | – | **Elsewhere** |
| Paper pattern | – | Canvas theme | – | Yes, with spacing | View tab | **Elsewhere**; spacing is fixed |
| Wheel pans or zooms | Yes | Yes | – | – | – | **No**; pans |
| Snap to grid | Yes | – | – | Yes | – | **No** |
| Read handwriting | – | – | Sent to a server | – | Yes | **Yes**, on this computer |

### Sync, backup and history

| Setting | Obsidian | AFFiNE | Joplin | Rnote | OneNote | InkMap |
|---|---|---|---|---|---|---|
| Sync service | Own | Own or self-hosted | 9 targets | – | Microsoft | **Yes**: WebDAV |
| How often | Pause | – | Off to 24 h | – | Auto or manual | **Yes**: on/off, every 5 minutes |
| Limit what is synced | [By type and folder](https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Obsidian%20Sync/Sync%20settings%20and%20selective%20syncing.md) | – | When files download | – | Download all or not | **No** |
| Conflicts | Merge or copy | – | Merge on/off | – | – | **No**; merges, else keeps a copy |
| Scheduled backup | Local snapshots | [Requested](https://github.com/toeverything/AFFiNE/issues/8399) | Plugin, not checked | – | [Interval and place](https://support.microsoft.com/en-us/onenote/back-up-notes) | **Yes**: daily, 1–365 kept |
| Version history | 5 min, 7 days | [Self-hosted interval](https://github.com/toeverything/AFFiNE/blob/canary/.docker/selfhost/schema.json) | On/off, 90 days | – | Policy only | **No**; every 10 min, 60 versions |
| Settings follow you | Yes | Editor settings | [No](https://joplinapp.org/help/apps/profiles), but history settings do | No | [Not all](https://learn.microsoft.com/en-in/answers/questions/1164325/how-to-save-my-onenote-option-settings) | **No**; own markers and note order do |

### Security and privacy

| Setting | Obsidian | AFFiNE | Joplin | Rnote | OneNote | InkMap |
|---|---|---|---|---|---|---|
| Encryption | Sync | – | Sync | – | Section passwords | **Yes**, on disk; single notes too |
| Lock after a time | – | – | – | – | 1 min to 1 day | **Yes** |
| Fingerprint or face | [iOS system lock](https://forum.obsidian.md/t/15854) | – | Mobile | – | – | **No** |
| Recovery key | – | – | – | – | – | **Yes** |
| Usage data | – | [On by default](https://github.com/toeverything/AFFiNE/issues/13675) | Crash reports, off | – | Office Trust Center | None found in the code |
| Known devices | – | Yes | – | – | – | **Yes** |
| Plugins need consent | Restricted mode | – | Mobile | – | Add-ins page | **Yes**, one by one |
| Block content from the web | – | – | Embeds | – | – | **No**; web pictures load |

### AI

| Setting | Obsidian | AFFiNE | Joplin | Rnote | OneNote | InkMap |
|---|---|---|---|---|---|---|
| Main switch | – | On by default | Off by default | – | [Yes](https://support.microsoft.com/en-us/privacy/turn-off-copilot-in-microsoft-365-apps) | **Yes**, off by default |
| Hide the button | – | [Fault reported](https://github.com/toeverything/AFFiNE/issues/13276) | Yes | – | [Yes](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/show-or-hide-the-copilot-icon-in-onenote-on-windows/4453357) | **No**; stays when AI is off, under *More* by default |
| Own model or key | – | Yes | Yes | – | – | **Yes**, also local |
| Second lock for remote AI | – | – | Yes | – | – | **No**; shows a warning |
| What it may do | – | Read or write, for other programs | 12 switches | – | – | **Yes**: one switch, on by default |
| Keep notes away from it | – | Ignore Docs | – | – | – | **No**, except locked notes |

### Shortcuts

| Setting | Obsidian | AFFiNE | Joplin | Rnote | OneNote | InkMap |
|---|---|---|---|---|---|---|
| Change them | Yes | [No](https://github.com/toeverything/AFFiNE/issues/13227) | Yes | [No](https://github.com/flxzt/rnote/issues/590) | None found | **Yes**, 38 actions |
| Warn of conflicts | Yes | – | – | – | – | **Yes** |
| Search the list | Also by key | – | Yes | – | – | **No** |
| Save to a file | – | – | Yes | – | – | **No** |
| Key that works system-wide | – | – | Yes | – | – | **No** |
| Choose toolbar buttons | Mobile | – | Mobile | – | Yes | **No** |

### Startup, window, language and dates

| Setting | Obsidian | AFFiNE | Joplin | Rnote | OneNote | InkMap |
|---|---|---|---|---|---|---|
| What opens at start | Yes | Requested | – | – | Policy only | **No**; as you left it |
| Tray | [Requested](https://forum.obsidian.md/t/6781) | Yes | Yes | – | Reported | **No** |
| Language | Yes | Yes | Yes | – | Yes | **No**; English only |
| Date format | 1.16 | Automatic titles only | 9 formats | – | – | **No**; follows the browser |
| First day of the week | 1.16 | – | – | – | – | **No**; always Monday |
| Automatic updates | Yes | Yes | Yes | – | – | **No** |
| Most open tabs | – | – | – | – | – | **Yes** |

### Notifications

| Setting | Obsidian | AFFiNE | Joplin | Rnote | OneNote | InkMap |
|---|---|---|---|---|---|---|
| E-mail about mentions, invitations, comments | – | Yes | – | – | – | **No**; there are no shared accounts |
| Task reminders | – | – | – | – | – | **Yes**; 9:00 when no time is given |

## Leave the big settings lists behind

InkMap should not chase totals. Joplin defines [163 public settings](https://raw.githubusercontent.com/laurent22/joplin/v3.8.6/packages/lib/models/settings/builtInMetadata.ts), Rnote about 78, and newcomers have called Joplin's interface as a whole [complex](https://discourse.joplinapp.org/t/31676). These are not worth copying:

| Do not copy | Why |
|---|---|
| A switch for every Markdown feature (Joplin) | 23 choices that make the same file look different on two devices |
| Default styles for every canvas object (AFFiNE) | InkMap already remembers the last pen, shape and width; saved pens cover the rest |
| One AI switch per tool (Joplin, 12) | One "may change notes" switch and undo are easier to understand |
| Own CSS and theme galleries | Joplin itself warns that such styles may break between versions |
| Attachment folder and link style (Obsidian) | They would add cases to rename, sync and encryption; InkMap's fixed form is simple |
| Turning off auto-save | [72 likes](https://forum.obsidian.md/t/14230) in Obsidian, but it risks lost work; InkMap has versions |
| Paper presets as settings (Rnote) | InkMap templates include drawings and can belong to one notebook |
| Vim keys, proxies, connection counts, cache paths | They serve few people and are hard to test |
| A setting to hide the AI button | Hide it when the assistant is off. AFFiNE and Joplin both show that people expect this |

The strongest case against this selection is that power users like Obsidian's reach, and several items above have real votes. InkMap's plugins could serve such wishes later without lengthening Settings for everyone.

## Good organisation beats more switches

**Search came late and was needed.** Obsidian added it in [1.13](https://obsidian.md/changelog/2026-07-30-desktop-v1.13.4/), covering names, descriptions and hidden synonyms. Joplin added it to the desktop in [3.7](https://joplinapp.org/help/about/changelog/desktop/), and it also finds advanced items. No search box was found in Rnote's panel. InkMap shows 15 sections in one long scroll with no index or search. A filter field over section titles and labels is a small addition to `src/settings.ts`, best built together with item 1.

**Placement causes real trouble.** Joplin users looked for a rendering switch under Markdown and [found it under Note](https://discourse.joplinapp.org/t/45487); it later moved to a new Editor section. "Plugins" appearing [twice in the list](https://discourse.joplinapp.org/t/50888) confuses people too. OneNote spreads choices over Options and the View, Draw and Review tabs. InkMap could use five groups:

| Group | Sections in it |
|---|---|
| Look and writing | Appearance, visual editor, focus, markers, shortcuts, reminders |
| Pen and canvas | Handwriting, pen feel, pen buttons |
| Notes and safety | Notes folder, encryption, sync, backups |
| Devices and capture | Other devices, web clipper |
| Assistant and plugins | Assistant, plugins |

**Scope must be visible.** Obsidian keeps most settings per vault, but moved font size, URI callbacks and the web viewer's homepage and search engine to [the device](https://obsidian.md/changelog/2026-11-12-desktop-v1.15.1/) in 2026. AFFiNE lets editor settings follow the account. Joplin keeps nearly everything on the device. InkMap has at least four scopes: this browser (look, fonts, keys, pens), this computer (auto-lock, assistant), this notes folder on this computer (sync, backups, paired devices), and the notes themselves (markers, order, paper). Settings explains this for the notes folder and shortcuts, but not for appearance. One line per group would do.

**Per-note choices belong beside the note.** Rnote stores paper in the document and shows the effect while you change it. Its weakness is distance: a user criticised [three separate toolbars](https://news.ycombinator.com/item?id=38105971). InkMap already keeps paper, pens and eraser in the canvas toolbar, and that should stay. Settings should hold only choices made once.

**Defaults decide trust.** Joplin's rule that AI starts off, with a second lock before anything leaves the device, won [acceptance even from some critics](https://discourse.joplinapp.org/t/50952). AFFiNE's telemetry default has drawn [an open complaint](https://github.com/toeverything/AFFiNE/issues/13675). InkMap's assistant starts off, which is right, but its "may change notes" box is already ticked for anyone who turns it on. Leaving it unticked would fit the same principle. New behaviour should arrive switched off, and a changed toolbar should carry over the old layout; Obsidian 1.16 users [lost theirs](https://forum.obsidian.md/t/123332).

## The evidence is strong on names, thin on feelings

**No app was opened, InkMap included.** Settings came from published material, so layout, some defaults and rare rows are unconfirmed.

| App | Where the facts come from | Weak points |
|---|---|---|
| Obsidian 1.16.2 | Official help, changelog and interface strings | Many defaults come from the [unofficial typings project](https://github.com/obsidian-typings/obsidian-typings/tree/release/obsidian-catalyst/1.16.2) |
| AFFiNE 0.27.5 | Source code | Some files were read on the development branch only; a few defaults are unknown |
| Joplin 3.8.6 | Source code of a pre-release | A few rows are not in stable 3.7; plugin settings were not checked |
| Rnote | Source code of the development branch | The newest release is 0.14.2; the names of icon-only options are inferred |
| OneNote | One full Microsoft page, others in part | **The list is incomplete.** Many rows come from third parties or a 2023 copy of administrator policies |
| InkMap | Working files on 28 December 2026, including uncommitted changes | Others were editing the visual editor, mind map and state machine that day |

Demand is the softest part. Votes come from forums and issue trackers, which attract technical users and record wishes more than satisfaction. **Reddit was not read** for any app. There is no survey and almost no praise in the notes, and the notes hold no vote count for spell check, the trash limit or pen pressure. "Delivered" pairs a request with a feature by topic, without tracing the code change. The sizes are estimates, not prototypes. Spell check has one extra doubt: check where the desktop window would fetch its dictionaries before promising that it works offline.

## Conclusion

The five apps show that a settings window grows by accident: each new feature leaves a switch, and years later the makers add search, move pages and correct defaults. InkMap can avoid that at 15 sections more cheaply than Joplin could at 163 settings. A useful test for each new row is whether people would choose differently for good reasons, such as eyesight, language, hand or hardware. Text size, spelling, dates and pen feel pass it. Most of the switches left out here do not.

The best first step is one small change set: text size, line width, a filter field, scope lines, and an assistant button that disappears when the assistant is off. After that, check the desktop window's zoom and spelling by hand, because those two findings come from code alone.
