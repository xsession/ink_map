# Joplin settings

Checked 28 December 2026. Newest stable desktop version: 3.7.27 (20 December 2026). Newest pre-release: 3.8.6 (18 December 2026).

**163 public settings are defined in the 3.8.6 source: 141 for desktop, 87 for mobile, 47 for the terminal app (they overlap).** 32 of them sit under "Advanced settings". 55 were added in versions 3.2 to 3.8. Several screens with their own controls, and choices kept in menus, come on top of that and are listed separately below.

## How to read the tables

- The list was generated from the settings file at version tag 3.8.6. Names are the English labels in that file; defaults are the values in that file.
- "What it does" uses Joplin's own description where the source has one. Where it has none, the wording is mine, from the name and the code.
- **Since:** the first release line whose file contains the setting, found by comparing tags 3.1.24, 3.2.13, 3.3.13, 3.4.12, 3.5.13, 3.6.15, 3.7.27 and 3.8.6. `<2025` means it was already there in 3.1.
- First stable desktop releases: 3.2 January 2025, 3.3 May 2025, 3.4 September 2025, 3.5 January 2026, 3.6 May 2026, 3.7 September 2026. 3.8 is pre-release only. Some 3.2 settings reached testers in late 2024.
- **Where:** D desktop, M mobile, T terminal. Some items appear only on one system or for one sync service; this is noted.
- **Scope:** `shared` is one value for all profiles on that device; `profile` is one value per profile.

Sources: [settings file at 3.8.6](https://raw.githubusercontent.com/laurent22/joplin/v3.8.6/packages/lib/models/settings/builtInMetadata.ts), [section names and date formats](https://raw.githubusercontent.com/laurent22/joplin/dev/packages/lib/models/Setting.ts), [desktop changelog](https://joplinapp.org/help/about/changelog/desktop/), [Android changelog](https://joplinapp.org/help/about/changelog/android/).

## Built-in settings

### General (19)

| Section | Setting | What it does | Choices / default | Since | Where | Scope |
|---|---|---|---|---|---|---|
| General | Language | Interface language; list shows percent translated | list / terminal docs show en_GB | <2025 | D M T | shared |
| General | Date format | How dates are shown | 9 formats: DD/MM/YYYY, DD/MM/YY, MM/DD/YYYY, MM/DD/YY, YYYY-MM-DD, DD.MM.YYYY, YYYY.MM.DD, YYMMDD, YYYY/MM/DD / DD/MM/YYYY | <2025 | D M T | shared |
| General | Time format | How times are shown | HH:mm, h:mm A, HH.mm / HH:mm | <2025 | D M T | shared |
| General | OCR: Enable optical character recognition | Extracts text from attachments so it can be searched | on/off / on since 3.3 (off before) | <2025 | D | shared |
| General | OCR: PDF processing mode | Accessible also stores word positions so accessible PDFs can be made; adds about 10-20 KB a page | Normal, Accessible / Normal | 3.6 | D | shared |
| General | Text editor command | External editor used to open a note | path and arguments / empty (auto-detect) | <2025 | D T | shared |
| General | `api.port` (no label) | Port of the terminal API server | number / built-in default | <2025 | T | shared |
| General | Use biometrics to secure access to the app (Beta except on iOS) | Asks for fingerprint or face at start; warns that some devices freeze; not in the web app | on/off / off | <2025 | M | profile |
| General | Automatically delete notes in the trash after a number of days | Empties the trash by age | on/off / on | <2025 | D M T | profile |
| General | Keep notes in the trash for | Shown when automatic deletion is on | 1-300 days / 90 | <2025 | D M T | profile |
| General > Advanced | Enable handwritten transcription | Adds a right-click item that sends an attachment to Joplin Cloud/Server for better OCR; experimental | on/off / off | 3.4 | D | shared |
| General > Advanced | OCR: Language data URL or path | Where language data is loaded from | URL or path / empty | <2025 | D | shared |
| General > Advanced | OCR: Clear cache and re-download language data files | Repairs or refreshes language data | button | <2025 | D | - |
| General > Advanced | OCR: Search in extracted content | Includes OCR text in search | on/off / on | 3.4 | D | profile |
| General > Advanced | Page size for PDF export | Paper | A4, Letter, A3, A5, Tabloid, Legal / A4 | <2025 | D | shared |
| General > Advanced | Page orientation for PDF export | Paper direction | Portrait, Landscape / Portrait | <2025 | D | shared |
| General > Advanced | Enable keychain support | Stores secrets in the Linux keychain; experimental | on/off / off | <2025 | D | shared |
| General > Advanced | Enable conflict resolution UI | View to compare and merge two versions of a note | on/off / off | 3.8 | D | shared |
| General > Advanced | Include semantic search results in the search panel | Mixes search by meaning into the search panel | on/off / on | 3.7 | D | shared |

### Application (7)

| Section | Setting | What it does | Choices / default | Since | Where | Scope |
|---|---|---|---|---|---|---|
| Application | Show tray icon | Runs in the background so sync continues | on/off / on; off on Linux | <2025 | D | shared |
| Application | Start application minimised in the tray icon | Shown only when the tray icon is on | on/off / off | <2025 | D | shared |
| Application | Global shortcut to show/hide Joplin | System-wide key that shows or hides the window; hidden on Wayland | key recorder / empty | 3.6 | D | shared |
| Application | Automatically check for updates | Checks at start; hidden on Linux | on/off / on | <2025 | D | shared |
| Application | Get pre-releases when checking for updates | Offers test versions | on/off / off | <2025 | D | shared |
| Application | Automatically upload crash reports | Sends crash reports; restart needed | on/off / off | <2025 | D | shared |
| Application > Advanced | Enable auto-updates | Notifies and installs updates; shown on Windows only (the development branch adds Mac); restart | on/off / off | <2025 | D | shared |

### Appearance (16)

| Section | Setting | What it does | Choices / default | Since | Where | Scope |
|---|---|---|---|---|---|---|
| Appearance | Theme | Used when automatic switching is off | Light, Dark, Dracula, Solarised Light, Solarised Dark, Nord, Aritim Dark, OLED Dark / Light | <2025 | D M | shared |
| Appearance | Automatically switch theme to match system theme | Follows the system | on/off / on | <2025 | D M | shared |
| Appearance | Preferred light theme | Used when following the system | same 8 / Light | <2025 | D M | shared |
| Appearance | Preferred dark theme | Used when following the system | same 8 / Dark | <2025 | D M | shared |
| Appearance | Show sort order buttons | Sort buttons above the note list | on/off / on | <2025 | D | shared |
| Appearance | Sort notebooks by | Order of notebooks | title, last note updated / title | <2025 | M T | profile |
| Appearance | Reverse sort order (mobile: Reverse notebook sort order) | Flips the order | on/off / off | <2025 | M T | shared |
| Appearance | Show checkbox completion chart in note list | Shows checkbox progress per note | on/off / on | 3.6 | D | shared |
| Appearance | Viewer font size | Size of rendered text | 4-50 / 16 | 3.3 | M | shared |
| Appearance | Viewer and Rich Text Editor font family | Font of rendered and Rich Text notes | font search / empty | 3.4 | D | shared |
| Appearance | Scrollbar size | Scrollbar thickness | Small, Medium, Large / Small | 3.2 | D | shared |
| Appearance | Notebook list growth factor | Relative width of the column; restart | number / 1 | <2025 | T | shared |
| Appearance | Note list growth factor | Relative width; restart | number / 1 | <2025 | T | shared |
| Appearance | Note area growth factor | Relative width; restart | number / 2 | <2025 | T | shared |
| Appearance > Advanced | Custom stylesheet for rendered Markdown | Opens `userstyle.css` | button | <2025 | D | - |
| Appearance > Advanced | Custom stylesheet for Joplin-wide app styles | Opens `userchrome.css`; warns that styles may break between versions | button | <2025 | D | - |

### Synchronisation (34)

| Section | Setting | What it does | Choices / default | Since | Where | Scope |
|---|---|---|---|---|---|---|
| Synchronisation | Open Sync Wizard... | Guided choice of sync service | button | <2025 | D | - |
| Synchronisation | Synchronisation target | Where notes sync to; choosing one reveals its own fields | None, File system, OneDrive, Nextcloud, WebDAV, Dropbox, S3, Joplin Server, Joplin Server (SAML), Joplin Cloud / None. List varies by platform | <2025 | D M T | profile |
| Synchronisation | Directory to synchronise with (absolute path) | Folder for File system sync; warns to copy content if changed | text / empty | <2025 | D M T | profile |
| Synchronisation | Nextcloud WebDAV URL | Nextcloud only | text / empty | <2025 | D M T | profile |
| Synchronisation | Nextcloud username | Nextcloud only | text / empty | <2025 | D M T | profile |
| Synchronisation | Nextcloud password | Nextcloud only; stored as secure | text / empty | <2025 | D M T | profile |
| Synchronisation | WebDAV URL | WebDAV only | text / empty | <2025 | D M T | profile |
| Synchronisation | WebDAV username | WebDAV only | text / empty | <2025 | D M T | profile |
| Synchronisation | WebDAV password | WebDAV only; stored as secure | text / empty | <2025 | D M T | profile |
| Synchronisation | S3 bucket | S3 only | text / empty | <2025 | D M T | profile |
| Synchronisation | S3 URL | S3 only | text / `https://s3.amazonaws.com/` | <2025 | D M T | profile |
| Synchronisation | S3 region | S3 only | text / empty | <2025 | D M T | profile |
| Synchronisation | S3 access key | S3 only | text / empty | <2025 | D M T | profile |
| Synchronisation | S3 secret key | S3 only; stored as secure | text / empty | <2025 | D M T | profile |
| Synchronisation | Force path style | S3 only: put the bucket in the path, not the host name | on/off / off | <2025 | D M T | profile |
| Synchronisation | Joplin Server URL | Joplin Server only | text / empty | <2025 | D M T | profile |
| Synchronisation | Joplin Server email | Joplin Server only | text / empty | <2025 | D M T | profile |
| Synchronisation | Joplin Server password | Joplin Server only; stored as secure | text / empty | <2025 | D M T | profile |
| Synchronisation | Joplin Server URL | Joplin Server with SAML only | text / empty | 3.4 | D M T | profile |
| Synchronisation | Connect to Joplin Cloud (button) | Starts the sign-in; shown when the target is Joplin Cloud | button | 3.8 | D M | - |
| Synchronisation | Allow unencrypted uploads when end-to-end encryption is on | Published notes and notebooks shared without encryption upload unencrypted. In 3.7 it is called "Allow publishing with end-to-end encryption on" | on/off / off | 3.7 | D M T | profile |
| Synchronisation | Synchronisation interval | How often sync runs | Disabled, 5, 10, 30 minutes, 1, 12, 24 hours / 5 minutes | <2025 | D M T | shared |
| Synchronisation | Synchronise only over WiFi connection | Saves mobile data | on/off / off | <2025 | M | shared |
| Synchronisation | Automatically merge non-conflicting note changes | Merges edits on different lines; may rarely duplicate text | on/off / on | 3.8 | D M T | shared |
| Synchronisation > Advanced | Attachment download behaviour | Always: fetch every attachment. Auto: when the note opens. Manual: when clicked | Always, Manual, Auto / Always | <2025 | D M | shared |
| Synchronisation > Advanced | Max concurrent connections | Parallel connections | 1-20 / 5 | <2025 | D M T | shared |
| Synchronisation > Advanced | Re-upload local data to sync target | Repair: pushes all local data again; restart needed | button | <2025 | D | - |
| Synchronisation > Advanced | Delete local data and re-download from sync target | Repair: wipes local data and downloads again; advises a JEX export first | button | <2025 | D | - |
| Synchronisation > Advanced | Custom TLS certificates | Certificate folders or files; S3, Nextcloud, WebDAV, Joplin Server | paths / empty | <2025 | D T | profile |
| Synchronisation > Advanced | Ignore TLS certificate errors | For networks that swap certificates; not iOS | on/off / off | <2025 | D M T | profile |
| Synchronisation > Advanced | Proxy enabled | Uses the proxy below | on/off / off | <2025 | D M T | shared |
| Synchronisation > Advanced | Proxy URL | Proxy address | URL / empty | <2025 | D M T | shared |
| Synchronisation > Advanced | Proxy timeout (seconds) | Wait time | up to 60 / 1 | <2025 | D M T | shared |
| Synchronisation > Advanced | Fail-safe | Does not wipe local data when the sync target is empty | on/off / on | <2025 | D M T | profile |

### Editor (20)

| Section | Setting | What it does | Choices / default | Since | Where | Scope |
|---|---|---|---|---|---|---|
| Editor | Auto-pair braces, parentheses, quotations, etc. | Types the closing half | on/off / on | <2025 | D | shared |
| Editor | Preserve colours when pasting text in Rich Text Editor | Keeps source colours on paste | on/off / off | 3.2 | D | shared |
| Editor | Auto-format Markdown in the Rich Text Editor | Typing `**bold**` makes bold text | on/off / on | 3.3 | D | shared |
| Editor | Use the plain text editor | Falls back to the old unsupported editor | on/off / off | <2025 | M | shared |
| Editor | Enable spellcheck in the text editor | Spellcheck while editing | on/off / on | <2025 | M | shared |
| Editor | Enable the Markdown toolbar | Shows the formatting bar | on/off / on | <2025 | M | shared |
| Editor | Editor font size | Size of editor text | 4-50 / 15 | <2025 | D M | shared |
| Editor | Editor font family (mobile: Editor font) | Main editor font; falls back to a generic one | desktop: font search / empty. Android: Default, Monospace. iOS: Default, Menlo, Courier New, Avenir | <2025 | D M | shared |
| Editor | Default view / edit state | State in which a note opens | View mode, Edit mode, Last used / View mode | 3.6 | M | profile |
| Editor | Editor monospace font family | For tables, checkboxes and code | font search / empty | <2025 | D | shared |
| Editor | Editor maximum width | Limits line length; 600 recommended, 0 fills the space | number / 0 | <2025 | D | shared |
| Editor | Enable spell checking in Markdown editor | Spell checking in the Markdown editor | on/off / off | <2025 | D | shared |
| Editor | Markdown editor: Render markup in editor | Hides Markdown signs on lines without the cursor | on/off / on since 3.6 (off in 3.4 and 3.5) | 3.4 | D M | profile |
| Editor | Markdown editor: Interactive table editing | Tables become an interactive widget | on/off / on | 3.7 | D M | profile |
| Editor | Markdown editor: Render images | Shows an image under its own line | on/off / on since 3.6 (off in 3.4 and 3.5) | 3.4 | D M | profile |
| Editor | Markdown editor: Highlight active line | Marks the cursor line | on/off / off | 3.4 | D M | shared |
| Editor > Advanced | Autocomplete Markdown and HTML | Continues lists, closes HTML tags | on/off / on | 3.2 | D M | shared |
| Editor > Advanced | Enable HTML-to-Markdown conversion banner | Offers to convert when an HTML note opens | on/off / on | 3.4 | D | shared |
| Editor > Advanced | Keyboard Mode | Editor key scheme | Default, Emacs, Vim / Default | <2025 | D | shared |
| Editor > Advanced | Use the legacy Markdown editor | For plugins that need the old editor | on/off / off | <2025 | D | shared |

### Note (14)

| Section | Setting | What it does | Choices / default | Since | Where | Scope |
|---|---|---|---|---|---|---|
| Note | Uncompleted to-dos on top | Sorts open to-dos first (desktop has it in a menu) | on/off / on | <2025 | T | shared |
| Note | Show completed to-dos | Hides finished to-dos (desktop has it in a menu) | on/off / on | <2025 | T | shared |
| Note | Sort notes by | Note order (desktop: menu and note-list buttons) | updated, created, title, custom order, due, completed / updated date | <2025 | T | profile |
| Note | Reverse sort order | Flips the order | on/off / on | <2025 | T | profile |
| Note | Save geo-location with notes | Stores where a note was made | on/off / on | <2025 | D M T | shared |
| Note | When creating a new to-do: | Where the cursor starts | Focus title, Focus body / Focus title | <2025 | D | shared |
| Note | When creating a new note: | Where the cursor starts | Focus title, Focus body / Focus body | <2025 | D | shared |
| Note | Resize large images: | Shrinks large images before adding them | Always ask, Always resize, Never resize / Always ask | <2025 | D M | shared |
| Note | Voice typing language files (URL) | Alternative source of speech models; Android | URL / empty (default site) | <2025 | M | profile |
| Note | Voice typing: Glossary | Uncommon words to spell correctly; Android | comma-separated / empty | 3.4 | M | profile |
| Note | Document scanner: Title template | Default title of scans | text / `Scan: {date} ({count})` | 3.4 | M | profile |
| Note | Show Joplin icon for note links | Icon before links to notes | on/off / on | 3.6 | D M | shared |
| Note > Advanced | Security: Stronger security controls in the Rich Text Editor | Strict content policy in that editor | on/off / on | 3.3 | D | shared |
| Note > Advanced | Security: Improve plugin panel, editor, and dialog security | Isolates plugin views; may break some plugins | on/off / off | 3.3 | D | shared |

### Markdown (23)

| Section | Setting | What it does | Choices / default | Since | Where | Scope |
|---|---|---|---|---|---|---|
| Markdown | Enable soft breaks | Single line breaks. Works in Rich Text: yes | on/off / off | <2025 | D M | shared |
| Markdown | Enable typographer support | Smart quotes and symbols. Works in Rich Text: yes | on/off / off | <2025 | D M | shared |
| Markdown | Enable Linkify | Turns bare URLs into links. Works in Rich Text: yes | on/off / on | <2025 | D M | shared |
| Markdown | Enable math expressions | Math (KaTeX). Works in Rich Text: yes | on/off / on | <2025 | D M | shared |
| Markdown | Enable Fountain syntax support | Screenplay syntax. Works in Rich Text: yes | on/off / off | <2025 | D M | shared |
| Markdown | Enable Mermaid diagrams support | Diagrams. Works in Rich Text: yes | on/off / on | <2025 | D M | shared |
| Markdown | Enable ABC musical notation support | Sheet music. Works in Rich Text: yes | on/off / on | 3.5 | D M | shared |
| Markdown | Enable audio player | Plays audio attachments. Works in Rich Text: no | on/off / on | <2025 | D M | shared |
| Markdown | Enable video player | Plays video attachments. Works in Rich Text: no | on/off / on | <2025 | D M | shared |
| Markdown | Enable PDF viewer | Shows PDFs in the note. Works in Rich Text: no | on/off / on | <2025 | D | shared |
| Markdown | Enable ==mark== syntax | Highlight. Works in Rich Text: yes | on/off / on | <2025 | D M | shared |
| Markdown | Enable footnotes | Footnotes. Works in Rich Text: no | on/off / on | <2025 | D M | shared |
| Markdown | Enable table of contents extension | Contents list. Works in Rich Text: no | on/off / on | <2025 | D M | shared |
| Markdown | Enable ~sub~ syntax | Subscript. Works in Rich Text: yes | on/off / off | <2025 | D M | shared |
| Markdown | Enable ^sup^ syntax | Superscript. Works in Rich Text: yes | on/off / off | <2025 | D M | shared |
| Markdown | Enable deflist syntax | Definition lists. Works in Rich Text: no | on/off / off | <2025 | D M | shared |
| Markdown | Enable abbreviation syntax | Abbreviations. Works in Rich Text: no | on/off / off | <2025 | D M | shared |
| Markdown | Enable markdown emoji | Emoji names. Works in Rich Text: no | on/off / off | <2025 | D M | shared |
| Markdown | Enable ++insert++ syntax | Inserted text. Works in Rich Text: yes | on/off / off | <2025 | D M | shared |
| Markdown | Enable multimarkdown table extension | Richer tables. Works in Rich Text: no | on/off / off | <2025 | D M | shared |
| Markdown | Enable external embeds (e.g. YouTube Videos) | Embeds from other sites. Works in Rich Text: yes | on/off / on | 3.6 | D | shared |
| Markdown | Enable file:// URLs for images and videos | Loads local files in notes. Works in Rich Text: yes | on/off / off | <2025 | D | shared |
| Markdown | ABC musical notation: Options | JSON5 object with abcjs options. Works in Rich Text: no | text / empty | 3.5 | D M | shared |

### Plugins (4)

| Section | Setting | What it does | Choices / default | Since | Where | Scope |
|---|---|---|---|---|---|---|
| Plugins | (plugin list: Manage your plugins) | Search, install, enable, update and remove plugins; a gear menu on desktop offers Browse all plugins and Install from file | list | <2025 | D M | profile |
| Plugins > Advanced | Plugin WebView debugging | Android, for plugin developers | on/off / off | <2025 | M | profile |
| Plugins > Advanced | Enable plugin support | Plugins are off on mobile until enabled; the switch then shows here so it can be turned off | on/off / off | <2025 | M | profile |
| Plugins > Advanced | Development plugins | Loads plugins under development | path(s) / empty | <2025 | D M | profile |

### Note History (2)

| Section | Setting | What it does | Choices / default | Since | Where | Scope |
|---|---|---|---|---|---|---|
| Note History | Enable note history | Saves versions of changed notes, every 10 minutes per Help | on/off / on | <2025 | D M T | profile |
| Note History | Keep note history for | Age at which versions are deleted | 1-99999 days / 90 | <2025 | D M T | profile |

### Note lock (1)

| Section | Setting | What it does | Choices / default | Since | Where | Scope |
|---|---|---|---|---|---|---|
| Note lock | Auto relock when switching notes | Locks a note again when you leave it. Hidden: depends on the internal flag `featureFlag.noteLock`, off by default | on/off / off | 3.7 | D M | profile |

### AI (11)

| Section | Setting | What it does | Choices / default | Since | Where | Scope |
|---|---|---|---|---|---|---|
| AI | Enable AI features (Beta) | Master switch: plugins and built-in features may use AI models | on/off / off | 3.7 | D | profile |
| AI | Enable MCP server (Beta) | Exposes notes to external AI apps by Model Context Protocol; needs the Web Clipper service running | on/off / off | 3.7 | D | profile |
| AI | Allow remote AI providers | Second lock: when off, only models on this device or private network can be used | on/off / off | 3.7 | D | profile |
| AI | Chat provider | Which service answers | Joplin Cloud AI (beta), OpenAI-compatible, Anthropic / OpenAI-compatible (Help: Joplin Cloud AI is picked on first enable if you sync with it) | 3.7 | D | profile |
| AI | Base URL | Endpoint; OpenAI-compatible only | URL / empty | 3.7 | D | profile |
| AI | API key | Shown for OpenAI-compatible and Anthropic; stored as secure | text / empty | 3.7 | D | profile |
| AI | Model | Model identifier | text / empty | 3.7 | D | profile |
| AI | Reset token usage | Shows input and output tokens used so far and resets the count | button | 3.7 | D | - |
| AI | Test AI configuration | Checks the provider settings | button | 3.7 | D | - |
| AI | Index notes for AI search | Builds a local index for search by meaning | on/off / on (once AI is on) | 3.7 | D | shared |
| AI > Advanced | Show the AI Chat button in the note toolbar | Hides the button for people who do not want it (added in 3.7.21) | on/off / on | 3.7 | D | profile |

### AI > Tools (12)

| Section | Setting | What it does | Choices / default | Since | Where | Scope |
|---|---|---|---|---|---|---|
| AI > Tools | Allow editing the current note (chat panel only) | AI chat panel may edit the open note; it can still read it when off; not for MCP | on/off / on | 3.7 | D | profile |
| AI > Tools | Allow searching notes | Keyword search | on/off / off | 3.7 | D | profile |
| AI > Tools | Allow reading notes | Read note text | on/off / off | 3.7 | D | profile |
| AI > Tools | Allow reading images | Read images | on/off / off | 3.7 | D | profile |
| AI > Tools | Allow listing notebooks | See notebook names | on/off / off | 3.7 | D | profile |
| AI > Tools | Allow listing tags | See tag names | on/off / off | 3.7 | D | profile |
| AI > Tools | Allow creating notes | Make notes | on/off / off | 3.7 | D | profile |
| AI > Tools | Allow updating notes | Change notes | on/off / off | 3.7 | D | profile |
| AI > Tools | Allow trashing notes | Move notes to the trash | on/off / off | 3.7 | D | profile |
| AI > Tools | Allow editing tags on notes | Add and remove tags | on/off / off | 3.7 | D | profile |
| AI > Tools | Allow creating notebooks | Make notebooks | on/off / off | 3.7 | D | profile |
| AI > Tools | Allow semantic search of notes | Search by meaning | on/off / off | 3.7 | D | profile |

## Screens with their own controls

These are not in the 163. The names come from the source of each screen.

| Section | Setting | What it does | Choices / default | Where |
|---|---|---|---|---|
| Encryption (mobile: Synchronisation > Encryption Config) | Enable encryption / Disable encryption | End-to-end encryption of synced data | off until enabled | D M |
| Encryption (mobile) | Regenerate key pair | New key pair for sharing notebooks | button | M |
| Encryption | Master password | Set or enter the password that opens the keys | text | D M |
| Encryption | Encryption keys: Enable, Disable, Show disabled keys / Hide disabled keys | Manages keys; also lists missing keys and the public-private key pair | per key | D; mobile can enable a key and lists disabled and missing ones |
| Encryption | Upgrade | Moves keys to newer encryption | button | D |
| Encryption | Re-encrypt data | Encrypts everything again with the current method | button | D |
| Web Clipper | Enable Web Clipper Service / Disable Web Clipper Service | Local service for the browser extension; starts with the app once enabled | off | D |
| Web Clipper > Advanced options | Authorisation token: Copy token, Renew token | For other programs that use the service | buttons | D |
| Keyboard Shortcuts | One row per command, with search | Record, change or clear a shortcut | about 55 default shortcuts | D |
| Keyboard Shortcuts | Import, Export | Moves the shortcut set as a file | buttons | D |
| Joplin Cloud | Email to note, account information | Address that turns e-mail into notes; Copy to clipboard | read only | D M |
| Note lock (hidden by default) | Change note lock password, Forgot password?, Upgrade key | Manages the password for locked notes | - | D M |
| Synchronisation | Check synchronisation configuration | Tests the connection | button | D M |
| Plugins | One extra section per plugin that defines settings | Set by the plugin | per plugin | D M |

Sources: [desktop settings screens](https://github.com/laurent22/joplin/tree/dev/packages/app-desktop/gui/ConfigScreen), [encryption](https://github.com/laurent22/joplin/tree/dev/packages/app-desktop/gui/EncryptionConfigScreen), [clipper](https://github.com/laurent22/joplin/blob/dev/packages/app-desktop/gui/ClipperConfigScreen.tsx), [shortcuts](https://github.com/laurent22/joplin/blob/dev/packages/lib/services/KeymapService.ts).

### Mobile only

| Section | Setting | What it does |
|---|---|---|
| Tools | Manage profiles, Note attachments, Sync Status, Log, Deletion log, Fix search index, Manage shared notebooks | Opens a page or runs a repair |
| Import and Export | Export all notes as JEX, Import from JEX, Import from text file, export debug report, export profile | Buttons with a one-line description |
| More information | Permissions, donation, website, privacy policy, licences, version, Copy version info, Feature flags | Links and status |
| Editor toolbar (opened from the toolbar) | Manage toolbar options, Restore defaults | Choose which buttons are shown |

- **Camera:** no public setting. The app remembers the lens (back) and ratio (4:3).
- **Drawing:** no entry in the settings screen. Each tool has its own menu: pen style, colour and size; the hand tool has touchscreen panning and rotation lock ([Help](https://joplinapp.org/help/apps/drawing_tool)). On desktop, drawing needs a plugin.
- **Voice typing:** Android only. Two settings, in Note. The model can also be downloaded again from the voice typing panel.

Source: [mobile settings screen](https://github.com/laurent22/joplin/tree/dev/packages/app-mobile/components/screens/ConfigScreen).

### Desktop choices kept in menus, not in settings

Marked `public: false` in the settings file, or run from the menu bar:

- Spell checker on or off, and its languages.
- Zoom of the window, 30-300%, default 100%.
- Which layouts the editor/viewer button cycles through: editor, viewer, split view.
- Note list style and columns; order of notes, including a separate order per notebook (off by default).
- Import: JEX, raw directory, Evernote, HTML, Markdown, Markdown with front matter, Obsidian vault, text, OneNote. Export: JEX, raw, Markdown, Markdown with front matter, HTML ([source](https://github.com/laurent22/joplin/blob/dev/packages/lib/services/interop/InteropService.ts)). PDF export is separate.

### Terminal and web

- **Terminal:** no screen. `:config` lists everything; `:config [option] [value]` sets one ([Help](https://joplinapp.org/help/apps/config_screen)).
- **Web app:** built from the mobile app. Biometrics and voice typing are left out. Its full list was not checked in a running copy.

## How the settings screen is organised

- **Desktop:** a side list of sections with one page each, and buttons to save, apply or go back. Changes are not applied at once. Plugin sections come after the built-in ones.
- **Advanced settings:** each page has a "Show Advanced Settings" button that reveals the rarer items.
- **Search:** added to desktop in 3.7.1 (May 2026). It highlights matches, filters by section and searches advanced items too. Mobile already had one.
- **Mobile:** each section shows a short summary under its name, for example "Themes, notebook sort order".
- **Dependent settings** appear only when they matter, such as the fields of the chosen sync service.
- **Restart:** settings that need one show a "Restart now" link.
- **Editor section:** split from Note, Appearance and General in 3.6 (March 2026).

Source: [desktop settings screen](https://github.com/laurent22/joplin/blob/dev/packages/app-desktop/gui/ConfigScreen/ConfigScreen.tsx), [changelog](https://joplinapp.org/help/about/changelog/desktop/).

## Scope: per device, profile or notebook

- **Per device.** Settings are not synced between devices. Exception: note history settings have been stored in the synced data since 3.6 (March 2026).
- **Per profile.** Profiles share language, fonts and theme; sync setup and similar items are separate ([Help](https://joplinapp.org/help/apps/profiles)). A second running copy of the app has entirely separate settings and plugins ([Help](https://joplinapp.org/help/apps/multiple_instances)).
- **Per notebook.** Only the note order. No other per-notebook setting was found.
- Most settings are in a readable `settings.json` in the profile folder. Secrets and a few others are stored elsewhere.

## What users say

A small sample of forum threads and GitHub issues, not a survey. Reddit could not be read.

**Praised**
- AI is off by default, with a second switch before anything goes to a remote service. Even some critics accept that ([forum, September 2026](https://discourse.joplinapp.org/t/50952)).
- In-editor rendering can be switched off ([forum, 2025](https://discourse.joplinapp.org/t/45487)).

**Missed**
- Syncing settings, plugins and shortcuts between devices: asked for since 2020 ([2020](https://discourse.joplinapp.org/t/6881), [2022](https://discourse.joplinapp.org/t/25082)).
- Export and import of all settings ([2021](https://discourse.joplinapp.org/t/14668)).
- Choosing desktop toolbar buttons, which mobile already allows. The workaround is CSS ([May 2026](https://discourse.joplinapp.org/t/49957)).
- Password or PIN protection ([issue 289](https://github.com/laurent22/joplin/issues/289)).
- Text size for the desktop viewer and Rich Text editor ([issue 14976](https://github.com/laurent22/joplin/issues/14976)).

**Complained about**
- Settings in unexpected places. People looked for the rendering switch under Markdown, but it was under Note ([2025](https://discourse.joplinapp.org/t/45487)). It is now under Editor.
- "Plugins" appears twice in the side list, once for the plugin manager and once as the heading above plugin settings ([September 2026](https://discourse.joplinapp.org/t/50888)).
- New features switched on by default. Rendering was turned off again before 3.4 became stable, then on again in 3.6.
- The AI button stayed visible with AI off, until a setting to hide it came in 3.7.21 (September 2026).
- The interface as a whole feels complex to newcomers ([2023](https://discourse.joplinapp.org/t/31676)).

## Confirmed, inferred, not checked

- **Confirmed in source or changelog:** names, sections, defaults, platforms, scope and versions in the main tables.
- **Inferred:** short explanations where the source has none, and "stable" for changelog entries not marked pre-release.
- **Not checked:** the running apps; settings added by plugins, including those shipped with the app, such as Backup.
- Note lock may change: in 3.8.6 its switch is internal and off.
