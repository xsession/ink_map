# AFFiNE settings (state: 28 December 2026)

Latest stable: 0.27.5, 26 December 2026. Compiled by reading the source, not by running the app.

## How to read this

- **Confirmed** = the row is in the settings code on the `canary` branch. The editor-settings schema and the feature-flag list were checked to be identical in tag v0.27.5; the other dialog files were read on `canary` only, so a very recent canary-only change is possible.
- **Since** was worked out by comparing the English strings, schema and flags in these release tags: 0.18.0, 0.19.0, 0.20.0, 0.21.0, 0.22.0, 0.23.0, 0.24.0, 0.25.0, 0.26.0, 0.26.3, 0.27.0, 0.27.4, 0.27.5. A version means "first seen in that tag", so a feature may have arrived in a point release just before it. "-" = already there in 2024, or not dated.
- Release dates: 0.20.0 Feb 2025, 0.21.0 Apr 2025, 0.22.0 Jun 2025, 0.23.0 Jul 2025, 0.24.0 Aug 2025, 0.25.0 Oct 2025, 0.26.0 6 Feb 2026, 0.26.3 25 Feb 2026, 0.27.0 15 Jul 2026, 0.27.4 18 Aug 2026.
- Labels are the English strings from `en.json`.

Source folder (all rows unless another link is given): [dialogs/setting](https://github.com/toeverything/AFFiNE/tree/canary/packages/frontend/core/src/desktop/dialogs/setting), [en.json](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/i18n/src/resources/en.json), [releases](https://github.com/toeverything/AFFiNE/releases).

## How the settings screen is organised

One modal with a left sidebar: account card on top, then group **General** (Appearance, Keyboard shortcuts, Notifications, Editor, Meetings, Pricing plans, Billing, Archived workspaces, Experimental features, About AFFiNE), then group **Workspace** (Preference, Properties, Members, Integrations, Storage, Embedding, Team's Billing or License). Pages appear only when they apply: Notifications needs sign-in, Meetings needs the macOS or Windows desktop app, Archived workspaces needs desktop, License is for owners on self-hosted servers. ([general](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/desktop/dialogs/setting/general-setting/index.tsx), [workspace](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/desktop/dialogs/setting/workspace-setting/index.tsx))

Each row is title + one-line description on the left, one control on the right. Integrations open as sub-pages with a back link. The edgeless sections draw a live preview of the object being styled.

### Where each setting is stored

| Scope | Settings | Evidence |
|---|---|---|
| Account, synced (falls back to the device when signed out) | All Editor settings | [user-db.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/modules/editor-setting/impls/user-db.ts) |
| Account, on the server | Email notifications | [user-settings.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/backend/server/src/models/user-settings.ts) |
| Device | Client border, sidebar effects, image smoothing, updates, telemetry; menubar; meetings; link opening | [settings.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/common/infra/src/atom/settings.ts), [tray](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/modules/editor-setting/services/tray-settings.ts), [meetings](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/modules/media/services/meeting-settings.ts) |
| Workspace, shared by members | Preference, Properties, Members, Storage, Embedding, AI permission, server-stored AI keys | [schema.prisma](https://github.com/toeverything/AFFiNE/blob/canary/packages/backend/server/schema.prisma) |
| Document | Page width, edgeless theme, doc mode, template mark (doc properties) | `en.json`, `page-properties.property.*` |

Inferred, not checked: colour mode, language and experimental flags are per device.

## Account

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| Account | My profile: avatar, Display name | Shown to everyone | image; text | - |
| Account | Email | Change or verify the address | button | - |
| Account | Password | Set or change it | button | - |
| Account | AFFiNE Sync storage | Usage meter, upgrade | read-only | - |
| Account | AFFiNE AI usage | Times used against the limit | read-only | - |
| Account | Integrations: Calendar | Link Google or CalDAV calendars. CalDAV asks for provider, username, password, optional display name | Link / Unlink | 0.26.0 |
| Account | Devices | Lists active sessions with last use; sign out one or all | buttons | 0.27.0 |
| Account | Sign out | Ends the session | button | - |
| Account | Delete your account from {server} | Deletes the personal space; asks you to type the email; blocked for owners of a team workspace | button | 0.22.0 |

## Appearance

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| Theme | Colour mode | Light or dark interface | System, Light, Dark. Default not confirmed | - |
| Theme | Display language | Interface language | list of translations | - |
| Theme | Client border style | Frame around the client. Desktop only | on/off; default on, but off on Windows | - |
| Theme | Customize Theme (theme editor) | Edit theme variables. Only with its experimental flag | flag can only be changed in canary builds; off in stable | - |
| Images | Smooth image rendering | Off gives nearest-neighbour scaling for crisp pixels | on | 0.26.0 |
| Links | Open AFFiNE links | Where doc links open. Web only | Ask me each time (default), Open links in desktop app, Open links in browser | - |
| Sidebar | Noise background on the sidebar | Texture. Desktop only | on | - |
| Sidebar | Translucent UI on the sidebar | Transparency. macOS desktop only | on | - |
| Sidebar | Show linked doc in sidebar | Shows linked docs as a tree under a doc | on | 0.23.0 |
| Menubar | Enable menubar app | Tray icon for quick access and recordings. Desktop | on | 0.21.0 |
| Menubar | Quick open from tray icon | Left click opens AFFiNE. Not on macOS | off | 0.26.0 |
| Menubar | Minimize to tray | Not on macOS | off | 0.26.0 |
| Menubar | Close to tray | On macOS only from the code change in 0.27.4 | off | 0.26.0 |
| Menubar | Start minimized | Not on macOS | off | 0.26.0 |

**There is no general date-format setting.** The only date format is the one for automatic titles (below); a request for one is open, [#15120](https://github.com/toeverything/AFFiNE/issues/15120). A window-frame style (frameless / native title bar) exists in the stored settings but no control for it was found on this page.

## Editor: General and Page

Defaults come from [schema.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/modules/editor-setting/schema.ts).

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| General | AFFiNE AI | Turns all AI on or off; confirms, then reloads. Hidden if the server has no AI | on | - |
| General | Font style | Editor typeface | Sans (default), Serif, Mono; Custom on desktop | - |
| General | Custom font family | Searchable list of system fonts. Only with Custom, desktop | empty | - |
| General | Font size | Base size, applied live | slider 12-24 px, step 1; default 16 | 0.26.0 |
| General | New doc default mode | | Page (default), Edgeless, Ask me every time | "Ask" 0.20.0 |
| General | Auto-title new docs with current date | Titles blank docs with today's date | off | 0.27.0 |
| General | New doc date format | Only when the row above is on | DD-MM-YYYY (default), MM-DD-YYYY, YYYY-MM-DD, Journal style (localized) | 0.27.0 |
| General | Display add icon option | Show the "add icon" prompt on docs without one | on | 0.27.0 |
| General | Show line numbers in code blocks | Default for all code blocks | on | 0.27.4 |
| General | Spell check | Desktop. Needs restart; the row then shows a Restart link | default not found in the schema | - |
| General | Middle click paste | Linux only | off | 0.21.0 |
| Page | Default page width | New pages; each page can override | Standard (default), Full width | - |
| Page | Display doc info | Info block on the doc | on | - |
| Page | Display bi-directional links | Backlinks on the doc | on | - |

Strings exist for "Code blocks default language", "Wrap code in code blocks" and "Export / Import Settings", but the page does not show them (the export code is commented out as a to-do). An "open doc" mode (active view, new view, new tab, centre peek) is in the schema with no control.

## Editor: Edgeless defaults

These set the style a new object starts with. Defaults from [zod-schema.ts](https://github.com/toeverything/AFFiNE/blob/canary/blocksuite/affine/shared/src/utils/zod-schema.ts) and the [model constants](https://github.com/toeverything/AFFiNE/tree/canary/blocksuite/affine/model/src/consts).

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| General | Edgeless default theme | Canvas theme | Specified by current color mode (default), Dark, Light, Auto | - |
| General | Scroll wheel zoom | Wheel zooms instead of pans | off | 0.20.0 |
| Note | Background | | palette | - |
| Note | Corners | | None, Small (default), Medium, Large, Huge | - |
| Note | Shadow style | | None, Box (default), Sticker, Paper, Float, Film | - |
| Note | Border style | | Solid, Dash, None (default) | - |
| Note | Border thickness | | 2-12, step 2; default 4 | - |
| Text | Text color | | palette | - |
| Text | Font family | | Inter (default), Bebas Neue, Kalam, Lora, Orelega One, Poppins, Satoshi | - |
| Text | Font style | | Normal (default), Italic | - |
| Text | Font weight | | Light, Regular (default), Medium, SemiBold, Bold (which ones show depends on the font) | - |
| Text | Alignment | | Left (default), Center, Right | - |
| Shape | (shape picker) | All shape rows are stored per shape | Square, Ellipse, Diamond, Triangle, Rounded Rectangle | - |
| Shape | Style | | General (default), Scribbled | - |
| Shape | Fill color | | palette | - |
| Shape | Border color | | palette | - |
| Shape | Border style | | Solid (default), Dash, None | - |
| Shape | Border thickness | | 2-12, step 2; default 2 | - |
| Shape | Text color | | palette | - |
| Shape | Font family | | as Text; Inter | - |
| Shape | Font size | | 12, 20 (default), 28, 36 | - |
| Shape | Font style | | Normal | - |
| Shape | Font weight | | Regular | - |
| Shape | Text alignment | | Center (default) | - |
| Frame | Background | | palette; transparent | 0.20.0 |
| Connector | Color | | palette | - |
| Connector | Style | | General (default), Scribbled | - |
| Connector | Connector shape | | Elbowed, Curve (default), Straight | - |
| Connector | Border style | | Solid (default), Dash | - |
| Connector | Border thickness | | 2-12, step 2; default 2 | - |
| Connector | Start endpoint | | None (default), Arrow, Triangle, Circle, Diamond | - |
| Connector | End endpoint | | same list; Arrow (default) | - |
| Connector | Text color | Label | palette | - |
| Connector | Font family | Label | Inter | - |
| Connector | Font size | Label | default 16 | - |
| Connector | Font style | Label | Normal | - |
| Connector | Font weight | Label | Regular | - |
| Connector | Text alignment | Label | Center | - |
| Pen | Color | | palette; black | - |
| Pen | Thickness | | 2-12, step 2; default 4 | - |
| Mind Map | Style | | 4 styles; first | - |
| Mind Map | Layout | | Left, Radial, Right (default) | - |

The highlighter has stored defaults (width 22) but no row here.

## Keyboard shortcuts, Notifications, Meetings, Archive, About

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| Keyboard shortcuts | (list) | Read-only: General, Page, Edgeless, Markdown syntax. **Cannot be changed** ([use-shortcuts.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/components/hooks/affine/use-shortcuts.ts)) | - | - |
| Notifications | Email: Mention | Mail when someone @-mentions you | on | 0.21.0 |
| Notifications | Email: Invites | Mail about invitations | on | 0.21.0 |
| Notifications | Email: Comments | Mail about comments on your docs | on | 0.23.0 |
| Meetings | Enable meeting notes | Records and summarises calls; first use shows a beta notice | off | 0.21.0 |
| Meetings | When meeting starts | | Do nothing, Show a recording prompt (default), Auto start recording | 0.21.0 |
| Meetings | Open saved recordings | Opens the local folder | button | 0.21.0 |
| Meetings | AI auto summary | | on | 0.22.0 |
| Meetings | AI auto todo list | | on | 0.22.0 |
| Meetings | Screen & System audio recording | macOS permission status, "Click to allow" | button | 0.21.0 |
| Meetings | Microphone | macOS permission status | button | 0.22.0 |
| Meetings | Permission issues | Restart App | button | 0.22.0 |
| Archived workspaces | (list) | Deleted local workspaces: Enable local workspace, or Delete. Desktop. **Not an automatic backup** | buttons | 0.20.0 |
| About | App / Editor version | | read-only | - |
| About | Check for updates | Desktop: check, download, restart | button | - |
| About | Check for updates automatically | Desktop | on | - |
| About | Download updates automatically | Desktop | on | - |
| About | Discover what's new | Changelog link | link | - |
| About | Enable telemetry | Usage data | **on** | - |

Pricing plans and Billing are purchase pages, not preferences; they are not itemised.

## Experimental features

A risk notice must be accepted first. From [constant.ts](https://github.com/toeverything/AFFiNE/blob/canary/packages/frontend/core/src/modules/feature-flag/constant.ts); only flags a user can switch are listed.

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| All builds | Advanced block visibility control | Finer control of which edgeless blocks show in page mode | off | - |
| All builds | PDF embed preview | Not on mobile | on | - |
| All builds | Enable Native Mermaid Renderer | Much faster, plainer output, fewer diagram types. Web and desktop | off | 0.27.0 |
| All builds | Enable DOM Renderer | DOM drawing of canvas elements | off | 0.22.0 |
| All builds | Enable View Analytics Panel | View statistics tab in the right sidebar | off | 0.26.3 |
| All builds | Send detailed object information to AI | | on | 0.24.0 |
| All builds | Enable Battery Save Mode (Require Restart) | Less indexing, slower search | off; on for mobile | 0.24.0 |
| All builds | Enable PDF Export | Experimental styling | off | 0.26.0 |
| Mobile | Enable Edgeless Editing | Edit the canvas | off | - |
| Mobile | Enable Mobile Database Editing | | off | 0.24.0 |
| iOS | Enable AI Button | | on | 0.20.0 |
| Canary only | AI Model Switch; Block Meta; Theme Editor; Editor RTL; Turbo Renderer; Edgeless scribbled style; Table virtual scroll; Setting Subpage Animation; Adapter Panel; Two Step Journal Confirmation; Disk Markdown Sync (desktop) | Testers' switches (11) | mixed | 2025-26 mostly; Disk Sync 0.27.5 |

## Workspace settings

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| Preference | Workspace profile: avatar, Workspace name | Owner only | image; text | - |
| Preference | Enable AFFiNE Sync | Moves a local workspace to the cloud | button | - |
| Preference | Reset sync | Repair action for sync problems | button | - |
| Preference > My Templates | Template for journal | | any template; Keep empty | 0.20.0 |
| Preference > My Templates | New doc with template | New docs use a template, ignoring defaults | on/off | 0.20.0 |
| Preference > My Templates | Template for new doc | Shown when the row above is on | template / Remove template | 0.20.0 |
| Preference > AFFiNE AI | Allow AFFiNE AI Assistant | Owner decides for all members | on (server default) | - |
| Preference > Sharing | Always enable url preview | Link previews in Slack etc. even for private docs. Owner | default not confirmed | - |
| Preference > Sharing | Allow workspace page sharing | Off blocks new shares and outside access to existing ones. Owner | default not confirmed | 0.26.0 |
| Preference | Delete / Leave workspace | | button | - |
| Properties | Workspace properties | Add, rename, reorder, remove; visibility per property | Always show, Always hide, Hide when empty | - |
| Members | Invite members | Email, link with expiry, or CSV import (team) | button | - |
| Members | Member role | Admin, collaborator, assign owner; remove; approve requests | per member | - |
| Storage | Workspace storage | Usage. Team workspaces | read-only | - |
| Storage | Full Backup | Exports everything, syncing first. Desktop; in team workspaces owner only | button | - |
| Storage | Quick Export | Skips syncing; some files may be missing. Desktop | button | - |
| Storage | Unused blobs | Preview and delete orphaned files. Cloud workspaces | Select all, Delete | 0.20.0 |
| Storage | Markdown Folder Sync (Experimental) | Two-way sync with a folder; edits to existing files wait in `.affine-sync/candidates` for review. **Canary desktop only** | off; Sync Folder | 0.27.5 |
| Embedding | Workspace Embedding | Lets AI read the workspace. Owner | on (server default) | 0.22.0 |
| Embedding | Embedding progress | | read-only | 0.22.0 |
| Embedding | Additional attachments | Extra files for AI | Upload file | 0.22.0 |
| Embedding | Ignore Docs | Docs kept away from AI | Select doc | 0.22.0 |
| License | License key / file | Self-hosted team licence: activate, replace, deactivate, seats | - | 0.20.0 |

## Integrations (workspace)

Cards: Readwise, Calendar, MCP Server, Web Clipper (link), AI BYOK (Beta).

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| Readwise | Connect / Disconnect | Access token; on disconnect keep or delete highlights | button | 0.21.0 |
| Readwise | New Readwise highlights will be imported | | on/off | 0.21.0 |
| Readwise | Updates to Readwise highlights will be imported | | on/off | 0.21.0 |
| Readwise | How do we handle updates | | Append new version to the end; Overwrite with new version | 0.21.0 |
| Readwise | Apply tags to highlight imports | | tags | 0.21.0 |
| Readwise | Start Importing | Manual, with a preview list | button | 0.21.0 |
| Calendar | Subscribed calendars | Tick the calendars whose events show in the journal | checkboxes | 0.22.0 (by URL); account-based 0.26.0 |
| MCP Server | Create credential: Label | One credential per client | text | card 0.25.0; form 0.27.0 |
| MCP Server | Access | | Read only, Read and write | 0.27.0 |
| MCP Server | Expires in | | 30, 90 (default), 365 days | 0.27.0 |
| MCP Server | Rotate / Revoke | Old token lives up to 24 h after rotation; list shows last use | buttons | 0.27.0 |
| AI BYOK | Provider | Own AI keys, tried before AFFiNE's AI plan. Cloud needs Pro, Team or Believer | OpenAI, Anthropic, Gemini, FAL | 0.27.0 |
| AI BYOK | Key storage | | Local (desktop secure storage) or Server (all members) | 0.27.0 |
| AI BYOK | API key, Key name, Description, Provider enabled | | - | 0.27.0 |
| AI BYOK | Use a custom API-compatible endpoint; API dialect | Must be allowed by the server admin | Responses API, Chat Completions API | 0.27.4 |
| AI BYOK | Models | Add, enable, order; uses per model (chat, actions, structured output, vision, image, transcription, indexing, reranking) | - | 0.27.4 |
| AI BYOK | Include an image generation request when testing | May cost money | checkbox | 0.27.4 |
| AI BYOK | Clear all BYOK keys | | button | 0.27.0 |

## Mobile (iOS, Android)

One scrolling page of groups, not the desktop dialog. ([mobile settings](https://github.com/toeverything/AFFiNE/tree/canary/packages/frontend/core/src/mobile/dialogs/setting)) Only **three** true preferences: **Color mode**, **Font style**, **Display language**. The rest: profile, storage and AI usage, plans, Devices, version, Experimental features, Support us, Privacy & others (links), Danger Zone (delete account). Editor, edgeless, notification and workspace settings have no mobile page. The group layout with Experimental and Danger Zone strings is new in 0.27.5.

## Self-hosted

Server options live in the admin panel or `config.json`; since 0.27 environment variables are no longer the preferred source ([release notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.0)). Those a user would notice ([schema.json](https://github.com/toeverything/AFFiNE/blob/canary/.docker/selfhost/schema.json)):

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| server | name | Shown when a desktop client connects | none | - |
| auth | allowSignup | New registrations | true | - |
| auth | allowSignupForOauth | Same, through OAuth | true | - |
| auth | passwordRequirements | Length | 8-32 | - |
| auth | newAccountActionDelay | Minimum account age before inviting or publishing | 86400 s | - |
| auth | session.ttl | Sign-in lifetime | 1296000 s (15 days) | - |
| oauth | providers | Google, GitHub, OIDC, Apple | empty | - |
| flags | allowGuestDemoWorkspace | Local demo workspace for guests | true | - |
| doc | history.interval | Minimum gap between history snapshots | 600000 ms | - |
| copilot | enabled | All AI | **false** | - |
| copilot | byok.enabled, allowedProviders, allowCustomEndpoint, allowPrivateEndpoint | What owners may set up | true; all four; false; false | 2026 |
| indexer | enabled | Server search index | false | - |
| calendar | google, caldav | Must be on before users can link calendars | disabled | 2026 |
| mailer | SMTP | Needed for notification mail | empty | - |

This is a selection; the schema has about 75 keys, the rest operational.

## Per-document and per-view options

- Doc properties: Doc mode, Page width, Edgeless theme, Template mark, Journal, Tags and custom types (text, number, checkbox, date, progress and others).
- Share menu: Anyone with the link (No access / Read only); Members in workspace (Can manage / Can edit / Can read / No access).
- Doc lists: a Display menu with grouping, ordering and shown properties; saved separately per collection since 0.27.5 ([notes](https://github.com/toeverything/AFFiNE/releases/tag/v0.27.5)).

## What users praise, miss or complain about

Source: GitHub issues sorted by reactions, read 28 December 2026. Reactions are small numbers from technical users. Reddit and Discord were not read, and little explicit *praise* of settings was found; the "delivered" list shows what people asked for and got.

| Topic | Evidence | State |
|---|---|---|
| Turn off AI and telemetry | [#6920](https://github.com/toeverything/AFFiNE/issues/6920) 53 reactions, [#7511](https://github.com/toeverything/AFFiNE/issues/7511) 15, [#8989](https://github.com/toeverything/AFFiNE/issues/8989) 10 | AI switch exists. Telemetry still on by default: [#13675](https://github.com/toeverything/AFFiNE/issues/13675) open |
| The AI switch leaves an AI button behind | [#13276](https://github.com/toeverything/AFFiNE/issues/13276) 9, open; [#16066](https://github.com/toeverything/AFFiNE/issues/16066) Dec 2026, closed | Trust problem: "off" must mean off |
| Right-to-left text | [#8966](https://github.com/toeverything/AFFiNE/issues/8966) 23, open | Only a canary switch |
| Choose the local storage path | [#4578](https://github.com/toeverything/AFFiNE/issues/4578) 17, closed | No such setting found |
| Automatic backup | [#8399](https://github.com/toeverything/AFFiNE/issues/8399) 12, open | Only manual export |
| Editable shortcuts | [#13227](https://github.com/toeverything/AFFiNE/issues/13227) 6, open; repeated in [#15716](https://github.com/toeverything/AFFiNE/issues/15716) | Missing |
| Date format | [#15120](https://github.com/toeverything/AFFiNE/issues/15120) 5, [#16025](https://github.com/toeverything/AFFiNE/issues/16025), open | Missing |
| Font for code blocks | [#13581](https://github.com/toeverything/AFFiNE/issues/13581) 3, [#15772](https://github.com/toeverything/AFFiNE/issues/15772), open | Missing |
| Default page when the app opens | [#14096](https://github.com/toeverything/AFFiNE/issues/14096), open | Missing |
| Hide the "Download App" button | [#9554](https://github.com/toeverything/AFFiNE/issues/9554) 2, closed | Not found in settings |
| Settings bugs | Shortcut opens several dialogs [#12336](https://github.com/toeverything/AFFiNE/issues/12336); theme change pins a canvas [#15143](https://github.com/toeverything/AFFiNE/issues/15143) | Open |
| **Delivered** | Font size [#7290](https://github.com/toeverything/AFFiNE/issues/7290) (0.26); display settings per collection [#13433](https://github.com/toeverything/AFFiNE/issues/13433) (0.27.5); date as title [#14709](https://github.com/toeverything/AFFiNE/issues/14709) (0.27); Markdown folder sync [#14118](https://github.com/toeverything/AFFiNE/issues/14118) (canary) | |

## Gaps

- The official [settings page in the docs](https://docs.affine.pro/core-concepts/elements-of-affine/settings) is short and out of date; the code was used instead.
- Not confirmed: defaults for colour mode, spell check and the two sharing switches; Readwise defaults.
- "Delivered" links pair a request with a feature by topic; the pull requests were not traced.
