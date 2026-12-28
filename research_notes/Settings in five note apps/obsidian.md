# Obsidian: settings inventory (end of 2026)

Checked 2026-12-28 against **Obsidian 1.16.2** (public, 2026-12-22), desktop and mobile.

## How to read this

- **Names and descriptions** come from two official sources: the help page for Settings [H1] and the app's own English strings [T1]. Where they differ, the app string is used and the difference is noted.
- **Defaults.** No mark = stated by Obsidian. `(typ.)` = from the community project obsidian-typings, release 1.16.2 [Y1]. It is reverse-engineered, not official. `not documented` = no source found, so no guess is made.
- **Since.** Public desktop version unless "mobile" is written. **Bold** = added or changed in 2025–2026. `≤` or "early access" = first mention found in the changelog [C1], not always the exact introduction. "–" = not traced.
- **Scope.** *vault* = saved in the vault's config folder; *device* = kept on the device. Given where a source says so.
- The inventory was built from documents and strings, not by clicking through a running app. See "Gaps" at the end.

## 1. How the settings screen is organised

Confirmed [H1][C1]:

- Sidebar groups: **Options** (General, Interface, Editor, Files and links, Appearance, Hotkeys, Keychain), **Core plugins**, **Community plugins**. Each enabled plugin with options gets its own page. Interface sits above Editor since 1.13.4. The exact position of Keychain is not documented.
- The search field "Search settings..." matches names and descriptions. It is new in **1.13** (early access 2026-05-28, public 2026-07-30). It covers core settings and core plugins; community plugins appear only after moving to the new settings API.
- Some settings carry hidden search aliases, e.g. "dark light system night mode" for Base color scheme [T1].
- Settings open in their **own window** on desktop since **1.13**; this can be switched off. On mobile they open in a sheet since **1.14**.
- Keyboard: arrows move between items, Enter opens a page, Ctrl/Cmd+F returns to search, Escape closes (1.13.6), Alt+Up/Down reorders list items, the mouse back button goes back (1.13.1). Vim keys work too.
- Sliders and colour controls got a reset button (1.13.1). There is no documented "reset all settings" action.
- Mobile hides Hotkeys when no physical keyboard is attached (**1.16**).
- Policy strings exist: "Required by your organization's policy" / "Turned off by your organization's policy" [T1]. No help page or changelog entry for them was found, so treat managed policies as unannounced.

## 2. Where settings are stored: vault or device

| What | Where | Source |
|---|---|---|
| Most settings, hotkeys, themes, snippets, plugins and their data | Per vault, in `.obsidian/` (`app.json`, `appearance.json`, `hotkeys.json`, `core-plugins.json`, `community-plugins.json`, `plugins/`, `themes/`, `snippets/`) | [H2][C1] |
| Only values changed from their default are written to the JSON files | Per vault | (typ.) [Y1] |
| Open tabs, layout, ribbon order | Per vault, `workspace.json` / `workspace-mobile.json` | [H2][H5] |
| Font size | Device, since **1.14** (before: `appearance.json`) | [C1][H1] |
| Allow URI callbacks | Device, all vaults, since **1.15.1** | [C2] |
| Web viewer homepage and search engine | Device, since **1.15.1** | [C2] |
| Web viewer ad block lists and update frequency | Shared by all vaults | [T1] |
| All Obsidian Sync settings | Device; never synced | [H3] |
| Vim key bindings on mobile | Device | [T1] |
| File recovery snapshots | Device, outside the vault | [H4] |
| Keychain secrets | Per vault: 1.16 fixed changes leaking into other vaults. Encrypted by the operating system's secret store | [C3][T1] |

Two official ways to have different settings on different devices:

1. **Settings profile**: "Override config folder", e.g. `.obsidian-mobile`. Sync can carry several config folders in one remote vault [H3].
2. **Vault configuration sync** toggles, chosen per device (section 9).

Since **1.16** a new desktop vault can copy settings, plugins, themes, snippets and hotkeys from another vault [C3].

## 3. General

Sources: [H1][T1][C3]

| section | setting | what it does | choices/default | since |
|---|---|---|---|---|
| Version | Check for updates | Manual update check; also shows app and installer version and a changelog link | Button | installer notice **1.14** |
| Version | Automatic updates | App checks for updates itself | On/off; default not documented | – |
| Version | Receive early access versions | Updates to early access builds | On/off; needs Catalyst licence | 0.6.4 |
| App | Language | Display language | List of languages; default not documented | – |
| App | Help | Opens help and community links | Button | – |
| Account | Your account | Log in, manage, log out. Needed only for Sync, Publish and early access | Buttons | – |
| Account | Catalyst license | Shows tier; upgrade | Button | – |
| Account | Commercial license | Activate, purchase or remove a licence key | Buttons | dialog **1.16** |
| Formats | Date format | How dates are shown in the app | Default: based on locale | **1.16** |
| Formats | First day of week | First day in calendars. Desktop only | Default: locale | **1.16** |
| Formats | 24-hour time | `14:00` instead of `2:00 PM` | On/off; follows locale (inferred) | **1.16** |
| Formats | Digits | Digits used in daily note names, templates, dates. Shown only for languages with their own digits | Default: by language | **1.16** |
| Advanced | Notify if startup takes longer than expected | Warns about slow startup; "Check now" shows load times | On/off; default not documented | 1.7 |
| Advanced | Command line interface | Lets a terminal control Obsidian | On/off; must be turned on (inferred: off) | **1.12** |
| Advanced | Set up CLI to work in the terminal | Registers `obsidian` in PATH | Button "Register" | **1.12** |
| Advanced | Hardware acceleration | Uses the GPU | On/off; default on (inferred from the warning text) | 0.11.7 |

The CLI rows are on the General page [H6]; their exact subsection is inferred.

## 4. Interface (page added in 1.13)

Created in **1.13** from settings that used to be in Appearance [C4]. Sources: [H1][H7][H8][T1]

| section | setting | what it does | choices/default | since |
|---|---|---|---|---|
| Interface | Show tab title bar | Header at the top of every tab | On/off; off | 1.0 |
| Interface | Show ribbon | Vertical toolbar at the side | On/off; **off in new vaults since 1.15.1** | 1.6 |
| Interface | Ribbon menu configuration | Choose and order ribbon items. Tablets, and desktop while the ribbon is on | List | 1.1 |
| Mobile | Native interface | iOS / Android buttons, menus, dialogs | On/off; on for phones with iOS 26+ or Android 12+ | **1.16 mobile** |
| Mobile | Full screen | Hides interface elements while reading. Phones only | On/off; on | **1.11.7 mobile** |
| Mobile | Floating navigation | Buttons float over content. Hidden while Native interface is on | On/off; on | **1.11.7 mobile** |
| Mobile | Navigation | Choose and order bottom buttons; any command can be added. Phones with Native interface; not iPhone Duo | Default: Tabs, Quick switcher, Back, Forward, New | **1.16 mobile** |
| Mobile | Editor toolbar | Choose and order the buttons above the keyboard | Default: Insert attachment, Commands, Add link, Undo, Redo, Formatting keyboard, Block keyboard, Contextual options | **1.16 mobile** |
| Mobile | Editor commands | Commands listed first under "Commands" | List | renamed **1.16** (was "Configure mobile toolbar") |
| Mobile | Pull-down command | Command run when pulling down from the top | Any command or None; Command palette | renamed **1.16** (was "Configure mobile Quick Action", 2021) |
| Mobile | Quick access ribbon item | What tapping the ribbon button does on phones | "Open ribbon menu" or a ribbon item | 1.4.2 mobile; string still present, not in current help |
| Advanced | Zoom level | Scales the whole app | Slider with reset; 100 % (inferred) | 0.16.1 |
| Advanced | Native menus | Operating system menus instead of themed ones | On/off; not documented | 0.16 |
| Advanced | Window frame style | Title bar style; needs a full restart | Hidden (default) / Obsidian frame / Native frame | 0.16 |
| Advanced | Open settings in new window | Own window or inside the app | On/off; on | **1.13** |

Removed: *Sliding sidebars* (added **1.11.7 mobile**, removed **1.15.1 mobile**) [C1].

## 5. Editor

Sources: [H1][T1]. Defaults [Y1].

| section | setting | what it does | choices/default | since |
|---|---|---|---|---|
| Editor | Always focus new tabs | Switch at once to a link opened in a new tab | On/off; on (typ.) | 1.2 |
| Editor | Default view for new tabs | View a new Markdown tab opens in | Read / Edit / Source; default not documented | merged with "Default editing mode" and renamed in **1.16** |
| Editor | Show editing mode in status bar | Shows the view switch | On/off; not documented | moved to Editor 0.15.3 |
| Display | Inline title | File name as an editable title in the note | On/off; on | 1.0; open tabs update at once **1.16** |
| Display | Readable line length | Limits line width (width itself is not a setting) | On/off; on | 0.7.0 |
| Display | Strict line breaks | Ignores single line breaks in reading view, as Markdown specifies | On/off; off (typ.) | 0.7.5 |
| Display | Properties in document | How properties are shown at the top | Hidden / Visible / Source; not documented | 1.4 |
| Display | Fold heading | Fold content under a heading | On/off; on (typ.) | – |
| Display | Fold indent | Fold indented parts such as lists | On/off; on (typ.) | – |
| Display | Line numbers | Numbers in the gutter | On/off; off (typ.) | 0.5.1; command **1.12** |
| Display | Indentation guides | Vertical lines between list items | On/off; on (typ.) | ≤0.14 |
| Display | Right-to-left (RTL) | Default text direction | On/off; off (typ.) | 0.13.10 |
| Behavior | Spellcheck | Turns on the spellchecker; gear icon edits the custom dictionary | On/off; off (typ.) | 0.7.4 |
| Behavior | Spellcheck languages | Languages to check. macOS detects them itself | List | – |
| Behavior | Auto-pair brackets | Pairs brackets and quotes | On/off; on (typ.) | – |
| Behavior | Auto-pair Markdown syntax | Pairs bold, italic, code marks | On/off; on (typ.) | – |
| Behavior | Smart lists | Sets indentation and list numbering | On/off; on (typ.) | – |
| Behavior | Indent using tabs | Tab character instead of 4 spaces | On/off; on (typ.) | – |
| Behavior | Indent visual width | Width of a tab in spaces | Number; 4 (typ.) | 0.10; only visual since **1.8** |
| Behavior | Convert pasted HTML to Markdown | Converts web content on paste or drag. Ctrl/Cmd+Shift+V skips it | On/off; on (typ.) | 0.10.3 |
| Advanced | Vim key bindings | Vim editing. Asks for the "quit without saving" command before enabling | On/off; off (typ.); per device on mobile | mobile 1.1 |

The help page lists the pairing and indent rows under Display; whether the app does too was not verified.

## 6. Files and links

Sources: [H1][T1][C1]

| section | setting | what it does | choices/default | since |
|---|---|---|---|---|
| General | Default file to open | What opens at app start | Last opened / New note / Specific file / Daily note; last opened (inferred) | **1.11** (replaced the Daily notes option) |
| General | File to open | The file for "Specific file" | File picker | **1.11** |
| New notes | Default location for new notes | Where new notes go | Vault folder / Same folder as current file / In the folder specified below; not documented | – |
| New notes | Folder to create new notes in | Folder for the third choice; the picker can create it | Folder picker | picker **1.16** |
| New notes | Default template for new notes | Contents for every blank note. Daily and unique notes keep their own | File picker; none | **1.16** |
| Attachments | Default location for new attachments | Where attachments go | Vault folder / In the folder specified below / Same folder as current file / In subfolder under current folder; vault root (typ.) | – |
| Attachments | Attachment folder path | Folder for the fixed-folder choice | Folder picker | – |
| Attachments | Subfolder name | Name for the subfolder choice | Text | – |
| Links | New link format | Path style of generated links | Shortest path when possible / Path from current file / Path from vault folder; shortest (C1: "our default") | 0.8.0 |
| Links | Automatically update internal links | Updates links after a rename; off = ask | On/off; off (typ.) | 0.6.3 |
| Links | Use [[Wikilinks]] | Wikilinks or Markdown links | On/off; on (typ.) | – |
| Links | Show all file types | Shows files Obsidian cannot open | On/off; off (typ.) | – |
| Trash | Confirm before deleting files | Asks first | On/off; on (typ.) | "do not ask again" removed from the prompt **1.12 mobile** |
| Trash | Deleted files | Where deleted files go | System trash / Obsidian `.trash` / Permanently delete; system trash. **Mobile has no system trash choice since 1.15.1** | 0.6.6 |
| Trash | Delete attachments when deleting files | Also removes attachments used nowhere else | Always / Ask each time / Never; not documented | **1.12** |
| Advanced | Excluded files | Hides files in Search, Graph, Unlinked mentions; plays them down in Quick switcher and link suggestions. Does **not** stop indexing | List of paths or regular expressions; empty | – |
| Advanced | Override config folder | Other config folder name, starting with a dot; needs relaunch | Text; `.obsidian` | 0.11.13 |
| Advanced | Allow URI callbacks | x-callback-url for Obsidian URIs | On/off; off (typ.); **per device since 1.15.1** | – |
| Advanced | Rebuild vault cache | Rebuilds the metadata cache | Button | 1.6.5 |

Also in **1.13**: Obsidian URIs ask before acting, and "Don't ask again" adds the action to an allow list that is "managed from settings" [C4]. The control's name and page were not found.

## 7. Appearance

Sources: [H1][T1]. Defaults [Y1].

| section | setting | what it does | choices/default | since |
|---|---|---|---|---|
| Appearance | Base color scheme | Light or dark | Adapt to system (default) / Light / Dark | default since 1.5 |
| Appearance | Accent color | Accent used across the app | Colour picker with reset | 0.16 |
| Appearance | Themes | Active theme; Manage; open folder | Dropdown; Default | – |
| Appearance | Current community themes | Number installed; Check for updates / Update all | Button | – |
| Font | Interface font | Font of the app | Font list; empty | 0.14.3 |
| Font | Text font | Font for editing and reading | Font list; empty | 0.14.3 |
| Font | Monospace font | Font for code and frontmatter | Font list; empty | – |
| Font | Font size | Text size in pixels, − / + buttons; **per device since 1.14** | 16 (typ.) | 0.12.0 |
| Font | Quick font size adjustment | Ctrl/Cmd+scroll or pinch changes size | On/off; on (typ.) | 0.12.0 |
| Advanced | Custom app icon | Own icon: `.icns`, `.ico`, `.png`, `.svg` | File | 1.3.7 |
| Advanced | Translucent window | Translucency, macOS only per help | On/off; off (typ.) | 0.10.3; removed on Windows in 1.5.11, 2024 (the help page misprints this as 1.15.11) |
| CSS snippets | CSS snippets | One toggle per file in `snippets/`; reload, open folder, search | List; empty | 0.9 |

Font fields accept several fonts; the first one available is used, and the app says whether a font was found [T1].

## 8. Hotkeys, Keychain, Community plugins

Sources: [H1][H9][T1][C1]

| section | setting | what it does | choices/default | since |
|---|---|---|---|---|
| Hotkeys | Search hotkeys | Finds commands; extra search words and English names | Text | synonyms **1.16** |
| Hotkeys | Filter | Limits the list | All / Conflicts / Unassigned / Assigned / Assigned by me | 1.2 |
| Hotkeys | Filter by hotkey | Press keys to find the command | Button | 1.2 |
| Hotkeys | (each command) | Add several hotkeys, delete, restore default; warns about conflicts | Per command | 0.5.1 |
| Keychain | Secrets | Store keys and passwords for plugins; shows last access | List; IDs use lowercase letters, numbers, dashes, max. 64 | **1.11** |
| Community plugins | Restricted mode | Turns off all community plugins | On/off; on until the user leaves it (inferred) | – |
| Community plugins | Community plugins (Browse) | Browse and install; filter and sort | Button | filter button **1.16** |
| Community plugins | Current plugins | Number installed; Check for updates / Update all | Button | – |
| Community plugins | Automatically check for plugin updates | Checks every 3 days or after an app update | On/off; not documented | **1.11** |
| Community plugins | Installed plugins | Per plugin: on/off, options, hotkeys, donate, uninstall; search, reload, open folder | List | – |

On Linux without a secret store, secrets are saved **unencrypted**, and the app warns about it [T1].

## 9. Core plugins

The page has a search field and one on/off switch per plugin. The 29 core plugins [H10]: Audio recorder, Backlinks, Bases, Bookmarks, Canvas, Command palette, Daily notes, File explorer, File recovery, Footnotes view, Graph view, Note composer, Outgoing links, Outline, Page preview, Properties view, Publish, Quick switcher, Random note, Search, Slash commands, Slides, Sync, Tags view, Templates, Unique note creator, Web viewer, Word count, Workspaces. Format converter is not in that list but has strings and its own help page.

New: Bases (**1.9**), Web viewer (**1.8**, off by default; mobile **1.15.1**), Footnotes view (**1.9**). Sync is on by default since **1.8**.

### Options on settings pages

Sources: [T1], help page of each plugin [H11], defaults [Y1]

| section | setting | what it does | choices/default | since |
|---|---|---|---|---|
| Backlinks | Show backlinks at the bottom of notes | Default for all notes | On/off; not documented | 0.13.9; updates all open tabs **1.16** |
| Canvas | Default location for new canvas files | Where canvases go | Same choices as for new notes | 1.1 |
| Canvas | Folder to create new canvas files in | Folder for that choice | Folder picker | 1.1 |
| Canvas | Default mouse wheel behavior | Wheel pans or zooms | Pan / Zoom; not documented | 1.1 |
| Canvas | Default Ctrl/Cmd (+ drag) behavior | What modifier-drag creates | Show menu / card / note / media / web page / group (typ.) | 1.1 |
| Canvas | Show card names | When card labels show | Always / On hover / Never | 1.1 |
| Canvas | Snap to grid | Snap while moving | On/off | 1.1 |
| Canvas | Snap to objects | Snap to near cards | On/off | 1.1 |
| Canvas | Zoom threshold for hiding card content | Lower = faster, hides content sooner | Slider | 1.1 |
| Command palette | New pinned command | Adds a command to the top | Command picker | – |
| Command palette | Pinned commands | Order or remove pins | List | pin from palette **1.16** |
| Daily notes | Date format | Name of daily notes | Presets or Custom; YYYY-MM-DD | presets: string exists, version not traced |
| Daily notes | Custom format | Moment.js pattern with live preview; `/` makes folders | Text | – |
| Daily notes | New file location | Folder | Folder picker | – |
| Daily notes | Template file location | Template | File picker | 0.6.0 |
| File recovery | Snapshot interval | Minutes between snapshots | 5 | 0.11.7 |
| File recovery | History length | Days kept | 7 | 0.11.7 |
| File recovery | Snapshots | View and restore | Button | 0.11.7 |
| File recovery | Clear history | Deletes all snapshots | Button | – |
| Note composer | Text after extraction | What replaces extracted text | Link to new file (default) / Embed new file / None | – |
| Note composer | Template file location | Template with `{{content}}`, `{{fromTitle}}`, `{{newTitle}}`, `{{date:FORMAT}}` | File picker | – |
| Page preview | Require Ctrl/Cmd to trigger page preview on hover | One toggle per place: Edit and Source; Read; Search, Backlinks and Outgoing links; Tab header; plus community plugin entries | On for editing, off elsewhere (per help) | names changed **1.16** |
| Quick switcher | Show existing only | Hides links to notes not yet created | On/off; off (typ.) | 0.12.4 |
| Quick switcher | Show attachments | Images, videos, PDFs | On/off; on (typ.) | 0.12.8 |
| Quick switcher | Show all file types | Also files Obsidian cannot open | On/off; off (typ.) | 0.12.8 |
| Templates | Template folder location | Folder with templates; "Insert template" appears only once set (**1.16**) | Folder picker | 0.8.5 |
| Templates | Date format | `{{date}}` | YYYY-MM-DD | 0.8.5 |
| Templates | Time format | `{{time}}` | HH:mm | 0.8.5 |
| Unique note creator | New file location | Folder | Folder picker | – |
| Unique note creator | Template file location | Template | File picker | – |
| Unique note creator | Unique prefix format | Pattern of the name | YYYYMMDDHHmm | – |
| Web viewer | Open external links | Open links in Obsidian, not the browser | On/off; not documented | **1.8** |
| Web viewer | Homepage | First page. **Per device since 1.15.1** | Text | **1.8** |
| Web viewer | Search engine | For the address bar. **Per device since 1.15.1** | List or Custom | **1.8** |
| Web viewer | Custom search engine | URL with `%s` | Text | **1.8** |
| Web viewer | Saved page folder | Where pages saved as Markdown go | Folder picker | **1.8** |
| Web viewer | Enable ad blocker | Applies the filter lists | On/off; on | **1.8** |
| Web viewer | Ad blocking rules | One list URL per line; shared by all vaults | Text | **1.8** |
| Web viewer | Ad block update frequency | Days; 0 = off; shared by all vaults | Number | **1.8** |
| Web viewer | Clear web viewer data | Deletes browsing data | Button | **1.8** |

Removed: Note composer *Confirm file merge* (**1.16**; merging now always asks), Daily notes *Open daily note on startup* (**1.11**, moved to Files and links), *Show Mermaid diagrams in notes* (removed **1.15**) [C1].

No settings page found for: Audio recorder, Bookmarks, File explorer, Footnotes view, Outgoing links, Outline, Properties view, Random note, Search, Slash commands, Slides, Tags view, Word count, Workspaces, Bases. That is inferred from missing option strings.

### Options kept inside the view, not in Settings

| section | setting | what it does | choices/default | since |
|---|---|---|---|---|
| File explorer | Sort order | By name, modified or created time, both directions | 6 choices | – |
| File explorer | Auto-reveal current file | Follows the open note | On/off | **1.8** |
| Search | Match case, Collapse results, Show more context, Explain search terms | Search behaviour | On/off each | moved to a menu **1.16** |
| Search | Sort | Adds Relevance | List | Relevance **1.15.1** |
| Search | Copy results: Show path, Link style, List prefix | Format of copied results | None/Wikilink/Markdown; None/-/\*/Numbered | – |
| Tags view | Sort order, Show nested tags | Name or frequency; tree or flat | – | 0.10.3 |
| Outline | Auto-scroll to current section | Follows the cursor | On/off | **1.8** |
| Graph: Filters | Search files, Tags, Attachments, Existing files only, Orphans | What is shown | On/off each | – |
| Graph: local | Depth, Incoming links, Outgoing links, Neighbor links | Local graph range | Slider, on/off | – |
| Graph: Groups | New group | Colour by search query | List | – |
| Graph: Display | Arrows, Text fade threshold, Node size, Link thickness, Animate | Look | On/off, sliders, button | – |
| Graph: Forces | Center, Repel, Link force, Link distance | Physics | Sliders; "Restore default settings" | – |
| Export to PDF | Page size, Landscape, Margin, Downscale percent, Include file name as title | Export dialog, remembered | letter, off, default, 100 (typ.) | mobile **1.15** |
| Canvas export | Show logo, Privacy mode, Zoom, Viewport | PNG export dialog | Full canvas / Viewport only | – |

## 10. Sync

Sources: [H3][H12][T1]. All of these are per device.

| section | setting | what it does | choices/default | since |
|---|---|---|---|---|
| Sync | Remote vault | Connect, disconnect, manage | Buttons | – |
| Sync | Sync status | Pause / Resume | Button | – |
| Sync | Device name | Name in the sync log | Text; empty = default name | 0.12.0 |
| Sync | Conflict resolution | What to do with conflicting edits | Automatically merge (default) / Create conflict file | **1.9.10** (early access 1.9.7) |
| Sync | Deleted files | View and restore | Button | – |
| Sync | Activity log | Recent sync events | Button | – |
| Sync | Storage usage | Space used | Display | – |
| Sync | Prevent device sleep | Keeps the device awake while files wait. Mobile (inferred from mobile bug reports) | On/off | fix **1.11** |
| Sync | Upgrade vault encryption | Shown only when an upgrade exists | Button | **1.9.12** |
| Sync | Contact support | Copy debug info, e-mail | Buttons | – |
| Selective sync | Excluded folders | Folders not synced | List; none | – |
| Selective sync | Sync images | By file type | On/off; on | default since 1.6 |
| Selective sync | Sync audio | By file type | On/off; on | default since 1.6 |
| Selective sync | Sync videos | By file type | On/off; on | default since 1.6 |
| Selective sync | Sync PDFs | By file type | On/off; on | default since 1.6 |
| Selective sync | Sync all other types | Other files | On/off; help page contradicts itself | – |
| Vault configuration | Main settings | Editor, files and links, property types | On/off; on | 0.12.8 |
| Vault configuration | Appearance settings | Dark mode, active theme, active snippets | On/off; on | 0.12.8 |
| Vault configuration | Themes and snippets | The files themselves | On/off; on | 0.12.8 |
| Vault configuration | Hotkeys | Custom hotkeys | On/off; on | 0.12.10 |
| Vault configuration | Active core plugin list | Which are on | On/off; on | 0.12.8 |
| Vault configuration | Core plugin settings | Their options | On/off; on | 0.12.8 |
| Vault configuration | Active community plugin list | Which are on | On/off; off | 0.12.8 |
| Vault configuration | Installed community plugins | Files and settings of plugins | On/off; off | 0.12.8 |
| Vault configuration | Settings version history | View and restore older setting files | Button | 0.12.10 |

**1.15.1**: vaults *shared with you* no longer sync main settings, appearance, themes, snippets or hotkeys by default on first connect [C2]. When a remote vault is created you also choose name, region and encryption (end-to-end or standard); region and encryption cannot be changed later [T1].

## 11. Publish

Per site, stored by the service; opened from "Publish changes → Change site options", not from Settings. Sources: [H13][T1]. Defaults [Y1], all (typ.).

| section | setting | what it does | choices/default | since |
|---|---|---|---|---|
| General | Site name | Title of the site | Text | – |
| General | Homepage file | First page | File | – |
| General | Logo | Site logo | Image | – |
| General | Site collaboration | Who may edit | Button | – |
| General | Custom domain | Own domain, with redirect option | Button | – |
| General | Disallow search engine indexing | `robots.txt` | Off | 0.11.3 |
| Appearance | Theme | Default scheme | Light (default) / Dark / Adapt to system | 0.14.7 |
| Appearance | Light/dark toggle | Visitors may switch | Off | – |
| Reading experience | Show hover preview | Preview on link hover | Off | – |
| Reading experience | Hide page title | Hides the heading | Off | 0.13.25 |
| Reading experience | Readable line length | Limits width | On | – |
| Reading experience | Strict line breaks | As in the editor | Off | – |
| Reading experience | Stack pages | Sliding pages | Off | – |
| Components | Show navigation | Page list | On | – |
| Components | Customize navigation | Order and hide items | Button | 1.2.5 |
| Components | Show search bar | Search | Off | full text 2024-03 |
| Components | Show graph view | Local graph | On | – |
| Components | Show table of contents | Headings | Off | – |
| Components | Show backlinks | Backlinks | Off | – |
| Other site settings | Passwords | Restrict access, with nicknames | List | – |
| Other site settings | Google Analytics tracking code | Custom domain only | Text | – |
| Publish changes | Included folders | Always preselected | List | – |
| Publish changes | Excluded folders | Never offered; wins over included | List | – |

## 12. Mobile settings outside the Settings screen

Sources: [H14][H15][H16][C1]

| section | setting | what it does | choices/default | since |
|---|---|---|---|---|
| Quick capture | Capture locations | Target: new note, daily note, bookmarked note, other note; top, bottom or under a heading; folder, template | List | **1.14 iOS, 1.16 Android** |
| Quick capture | Note title | Automatic (first 80 characters) or custom, optional date prefix | Automatic/custom | **1.15** |
| Quick capture | Generate title | On-device short title, needs Apple Intelligence | On | **1.16 iOS** |
| Quick capture | Open note after capture | Opens the target note | On/off | **1.14** |
| Voice capture | Language | Transcription language; None = audio only | List | **1.15 iOS, 1.16 Android** |
| Voice capture | Microphone | Input device | List | **1.15** |
| Voice capture | Save audio file | Keeps the recording | Off since **1.15.1** | **1.15** |
| Voice capture | Audio from other apps | While recording | Keep playing / Lower volume / Pause | **1.15** |
| Share sheet (iOS) | Locations | Target, folder, template, append/prepend, Full Text or URL | List | **1.13 iOS** |
| Widgets | New note, Daily note, View note, Search, Open Obsidian, Quick capture | Vault, note, open in new tab; Icon only and Display contents on Android | Per widget | Android **1.11** |
| Quick Settings tiles (Android) | Same options as the widgets | Per tile | Per tile | **1.11** |
| Vault creation (Android) | Vault location | Device storage (recommended) or app storage | 2 choices | – |

## 13. Changes in 2025 and 2026 by version

| Version (public date) | Settings change |
|---|---|
| 1.8 (2025-01-30) | Web viewer; auto-reveal in File explorer; auto-scroll in Outline; Sync on by default; tab size only visual |
| 1.9.10 (2025-08-18) | Sync conflict resolution; fuzzy search in file and folder fields; Bases |
| 1.9.12 (2025-08-26) | Upgrade vault encryption |
| 1.11 (2026-01-12) | Keychain; Default file to open; automatic plugin update check; section icons; grouped settings; Android widgets |
| 1.11.7 (2026-02-05) | Mobile: Full screen, Floating navigation, Sliding sidebars |
| 1.12 (2026-02-27) | Delete attachments when deleting files; Command line interface |
| 1.13 (2026-07-30) | Settings in own window, search, keyboard control, Interface page, URI allow list; iOS share locations |
| 1.14 (2026-10-05) | Font size per device; settings as a sheet on mobile; iOS Quick Capture |
| 1.15 (2026-11-02) | Mermaid prompt setting removed; iOS voice capture |
| 1.15.1 (2026-11-12) | Ribbon hidden in new vaults; URI callbacks, web viewer homepage and search engine per device; safer defaults for shared vaults; Sliding sidebars removed; Web viewer on mobile |
| 1.16 (2026-12-22) | Date and number formats; default template; copy settings into a new vault; view names Read/Edit/Source; Native interface, Navigation, Editor toolbar; folder pickers that create folders; Confirm file merge removed |

## 14. What users ask for, praise and complain about

Numbers are likes on the first post, read from the official forum on 2026-12-28. Reddit blocked access (HTTP 403), so there is **no Reddit evidence** here and no review survey. Praise is thinly documented; forums collect requests, not satisfaction.

### Long wanted, now delivered

| Request | Likes | Delivered |
|---|---|---|
| [Default template for new notes](https://forum.obsidian.md/t/10332) (2020) | 204 | 1.16 |
| [Date and time display independent of the system](https://forum.obsidian.md/t/64139) (2023) | 202 | 1.16 |
| [Copy settings from an existing vault](https://forum.obsidian.md/t/11082) (2021) | 48 | 1.16 |
| [Open settings in a new window](https://forum.obsidian.md/t/39214) (2022) | 82 across the thread | 1.13 |

### Still open

| Request | Likes |
|---|---|
| [Same settings, themes and plugins across several vaults](https://forum.obsidian.md/t/41789) (165 posts) | 159 |
| [Exclude files completely from indexing](https://forum.obsidian.md/t/52025) | 99 |
| [Password or encryption for a folder](https://forum.obsidian.md/t/1754) | 85 |
| [Fold properties by default](https://forum.obsidian.md/t/67943) | 78 |
| [Turn off auto-save or change its interval](https://forum.obsidian.md/t/14230) | 72 |
| [Close to tray](https://forum.obsidian.md/t/6781) | 62 |
| [Face ID / PIN on mobile](https://forum.obsidian.md/t/15854). iOS now has its own system lock ("Require Face ID", [H16]) | 48 |
| [Adjustable readable line length](https://forum.obsidian.md/t/7564) | 44 |
| [Override single settings per device](https://forum.obsidian.md/t/52573) | 1 (small, but the same wish returns in other threads) |

"Open" means the thread was still in the feature request list; each was not checked against the changelog one by one.

### Complaints about the 2026 changes

- The settings window [does not remember its size and position](https://forum.obsidian.md/t/117310); users call the default size too small.
- [Slow switching between settings pages](https://forum.obsidian.md/t/116740) reported for 1.13.4 (300–500 ms against 30–60 ms). Staff could not reproduce it.
- The window [opens with its top cut off](https://forum.obsidian.md/t/119798); fixed in 1.16 according to the changelog.
- 1.16 mobile: people lost their one-tap toolbar because the old list became "Editor commands" behind a menu: [thread 1](https://forum.obsidian.md/t/123332), [thread 2](https://forum.obsidian.md/t/123345). Staff agree that rebuilding it is annoying.
- 1.16 mobile: [word count is missing with Native interface on](https://forum.obsidian.md/t/123286), while its switch still talks about a "status bar".
- ["Excluded files" is a misleading name](https://forum.obsidian.md/t/110052): users expect files to be fully ignored.

### Lessons (my inference)

- Let people see the note while changing a setting. This drove the separate-window request.
- Search over names, descriptions and synonyms matters once there are many pages.
- State the scope (this vault / this device / all vaults) next to a setting. Obsidian moved four settings to per-device in 2026.
- When a toolbar or default changes, migrate the user's old layout.
- Name a setting by its real effect, and hide or explain settings that do nothing on the current device.

## 15. Gaps

- No running app was opened, so order, subsection placement and defaults marked "not documented" need a check in a fresh vault.
- Community defaults (typ.) can lag: that source still lists *Show ribbon* as on, although new vaults hide it since 1.15.1.
- The name and place of the URI allow list, and the organisation policy feature, are not documented.
- The help page contradicts itself on "Sync all other types" (once off by default, once in the default list).
- About 200 rows are listed. Most are single settings, but some rows are buttons, read-only displays or groups of several options.
- Hidden settings that exist only in JSON were not searched for systematically.
- Settings of community plugins are out of scope.

## Sources

- [H1] https://obsidian.md/help/settings (text read from https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/User%20interface/Settings.md)
- [H2] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Files%20and%20folders/How%20Obsidian%20stores%20data.md and `Configuration folder.md` beside it
- [H3] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Obsidian%20Sync/Sync%20settings%20and%20selective%20syncing.md
- [H4] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Plugins/File%20recovery.md
- [H5] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/User%20interface/Ribbon.md
- [H6] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Extending%20Obsidian/Obsidian%20CLI.md
- [H7] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Getting%20started/Mobile%20app.md
- [H8] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Mobile/Keyboard.md and `Navigation.md` beside it
- [H9] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/User%20interface/Hotkeys.md
- [H10] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Plugins/Core%20plugins.md
- [H11] https://github.com/obsidianmd/obsidian-help/tree/HEAD/en/Plugins (one page per plugin)
- [H12] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Obsidian%20Sync/Troubleshoot%20Obsidian%20Sync.md
- [H13] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Obsidian%20Publish/Manage%20sites.md
- [H14] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Mobile/Quick%20capture.md
- [H15] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Mobile/Share%20sheet.md
- [H16] https://github.com/obsidianmd/obsidian-help/blob/HEAD/en/Mobile/Widgets.md and `Android.md` beside it
- [T1] https://github.com/obsidianmd/obsidian-translations/blob/HEAD/translations/en.txt (official interface strings, repository last changed 2026-12-23)
- [C1] https://obsidian.md/changelog/ (whole feed, read from https://obsidian.md/changelog.xml)
- [C2] https://obsidian.md/changelog/2026-11-12-desktop-v1.15.1/ and https://obsidian.md/changelog/2026-11-12-mobile-v1.15.1/
- [C3] https://obsidian.md/changelog/2026-12-22-desktop-v1.16.2/ and https://obsidian.md/changelog/2026-12-22-mobile-v1.16.2/
- [C4] https://obsidian.md/changelog/2026-07-30-desktop-v1.13.4/
- [Y1] https://github.com/obsidian-typings/obsidian-typings/tree/release/obsidian-catalyst/1.16.2 (community, unofficial)
- Forum threads are linked where they are used.
