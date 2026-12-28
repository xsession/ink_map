# Microsoft OneNote settings (state: 28 December 2026)

Compiled from published sources; the app was not opened. **The list is not complete**, see Gaps.

## How to read this

- **C** = confirmed on a Microsoft page. **P** = Microsoft policy template (ADMX), read in an [archived 2023 copy](https://web.archive.org/web/2023id_/https://admx.help/?Category=Office2016): the option exists in the 2016 / Microsoft 365 code base, but the label and default may have changed. **T** = third-party source only. **I** = inferred.
- Microsoft documents only one Options page in full, [Advanced](https://support.microsoft.com/en-us/office/onenote-options-advanced-928d1b3f-f580-479b-aa0b-47ac512bd827). It rarely states defaults. "n/d" = default not documented.
- **Since** is filled only for 2024-2026 additions with a source; "-" = older or not dated.

## How the settings screen is organised

**Windows:** File > Options, a modal with a category list on the left, grouped controls on the right, OK / Cancel. A [2016 training guide](https://www.janets.org.uk/wp-content/uploads/2017/11/4.Customize-the-User-Interface.pdf) lists 12 pages: General, Display, Proofing, Save & Backup, Send to OneNote, Audio & Video, Language, Advanced, Customize Ribbon, Quick Access Toolbar, Add-ins, Trust Center. Microsoft 365 builds add Sync and Copilot. An Accessibility page exists in other Office apps; not confirmed for OneNote.

**Much is not in Options:** page look sits on the View tab, pens on the Draw tab, tab layout under View, proofing language under Review.

**Elsewhere:** Mac uses Preferences (Cmd+Comma) with categories; iPad, iPhone and Android use a short Settings list; the web has almost none.

### Where each setting is stored

| Scope | Settings | Evidence |
|---|---|---|
| Device (local profile) | Options in general; not all follow the account | [Q&A answer](https://learn.microsoft.com/en-in/answers/questions/1164325/how-to-save-my-onenote-option-settings), forum level |
| Device and app | Enable Copilot | [Microsoft](https://support.microsoft.com/en-us/privacy/turn-off-copilot-in-microsoft-365-apps) |
| All Office apps | Office Theme | [Microsoft](https://support.microsoft.com/en-us/onenote/turn-dark-mode-on-or-off-in-onenote) |
| Page / section | Page colour, rule lines, paper size; default template per section | travels with the notebook (I) |
| User | Web dark mode, when it ships | [press report](https://tech.yahoo.com/apps/articles/better-never-onenote-finally-getting-130035192.html) |

## Windows: General

| Section | Setting | What it does | Choices / default | Since | Src |
|---|---|---|---|---|---|
| User interface | Show Mini Toolbar on selection | Floating format bar | on/off; n/d | - | T |
| Default font | Font | New pages only; not titles or existing pages ([page](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/change-the-default-font-in-onenote)) | Calibri; [Aptos reported](https://office-watch.com/2026/onenote-checkboxes-copilot/) as rolling out late 2026 | - | C |
| Default font | Size | | 11 | - | C |
| Default font | Font Color | | n/d | - | C |
| Personalize | Office Theme | Black = dark mode; changes every Office app | list of themes, system setting | - | C |
| Personalize | User name, Initials | Shown as author | text | - | I |
| Personalize | Optimize for compatibility | Brings back familiar fonts and spacing; needs a restart ([page](https://support.microsoft.com/en-us/onenote/moving-to-onenote-on-windows)) | n/d | - | C |

Live Preview, ScreenTip style and "Collapse the Microsoft Search box" are on the [Office-wide General page](https://support.microsoft.com/en-us/office/foundations-experiences/office-options-the-general-tab), which does not name OneNote.

## Windows: Display

| Section | Setting | What it does | Choices / default | Since | Src |
|---|---|---|---|---|---|
| Display | Place OneNote icon in the notification area | Tray icon | n/d; reported missing in recent builds | - | T |
| Display | Create all new pages with rule lines | | n/d | - | P |
| Display | Show note containers on pages | Frame around text blocks ([page](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/work-with-note-containers)) | on | - | C |
| Display | Always show the Windows taskbar when in Full Page View | Came from a [Feedback Portal](https://feedbackportal.microsoft.com/feedback/forum/c06dcc30-2e1c-ec11-b6e7-0022481f8472) request | n/d | 2024 | C |
| Horizontal Tabs Layout Options | Move page list to the left | [Greyed out with vertical tabs](https://www.onenotegem.com/a/faq/win-office-onenote/2023/0628/horizontal-tabs-layout-options-grey-out.html) | n/d | - | T |
| Horizontal Tabs Layout Options | Show notebook list on the left | same | n/d | - | T |
| Horizontal Tabs Layout Options | Move vertical scroll bar to the left | same | n/d | - | T |

## Windows: Proofing and Language

| Section | Setting | What it does | Choices / default | Since | Src |
|---|---|---|---|---|---|
| Proofing | AutoCorrect Options | Replacement list, capitals | dialog | - | I |
| Proofing | Check spelling as you type | | n/d | - | P |
| Proofing | Hide spelling errors | | n/d | - | P |
| Proofing | Check grammar with spelling | | n/d | - | T |
| Language | Office display / authoring languages | Shared with Office | list | - | I |
| Review > Language | Set Proofing Language: apply to whole page | [Insider post](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/more-control-over-proofing-language-in-onenote-on-windows/4477228) | language | Dec 2025 | C |
| Review > Language | Follow keyboard input language | Off = keep the default language | on | Dec 2025 | C |

## Windows: Sync, Save & Backup

Sources: [backup](https://support.microsoft.com/en-us/onenote/back-up-notes), [backup location](https://support.microsoft.com/en-us/onenote/change-the-default-storage-location-for-backup-files), [XDA on Sync](https://www.xda-developers.com/onenote-without-changing-settings/), ADMX.

| Section | Setting | What it does | Choices / default | Since | Src |
|---|---|---|---|---|---|
| Sync | Sync notebooks automatically | Off = manual | n/d | - | T |
| Sync | Download all files and images | Keeps attachments offline | n/d | - | T |
| Save | Backup Folder | Modify path | `%LocalAppData%\Microsoft\OneNote\<version>\Backup` | - | C |
| Save | Quick Notes section | Where Win+Alt+N notes go | path | - | T |
| Save | Default notebook location | | path | - | P |
| Backup | Automatically back up my notebook at the following time interval | Local copy | from 1 minute; 1 week | - | C |
| Backup | Back up notebooks stored on SharePoint | | n/d | - | P |
| Backup | Number of backup copies to keep | | 0-1000; 3 in the policy, other sources say 2 | - | P |
| Backup | Back Up Changed Files Now | | button | - | C |
| Backup | Back Up All Notebooks Now | | button | - | C |
| Optimizing | Optimize sections after OneNote has been inactive for N minutes | Compacts files | n/d | - | P |
| Optimizing | Percentage of unused space to allow | | 0-100; 15 | - | P |
| Optimizing | Optimize All Files Now | | button | - | T |
| Cache | Cache file location | | Modify path | - | T |

## Windows: Send to OneNote, Audio & Video

Each location row offers: Always ask where to send; To new page in current section; To current page; Set default location. ([OneNoteGem](https://en.onenotegem.com/a/faq/win-office-onenote/2019/1126/1314.html))

| Section | Setting | What it does | Choices / default | Since | Src |
|---|---|---|---|---|---|
| Outlook items | Email messages | Destination | as above | - | T |
| Outlook items | Meeting notes | | as above | - | T |
| Outlook items | Contact notes | | as above | - | T |
| Outlook items | Task notes | | as above | - | T |
| Other content | Web content | | as above | - | T |
| Other content | Print to OneNote | | as above | - | T |
| Other content | Screen clippings | | as above | - | T |
| Playback | Rewind from start of paragraph by N seconds | Audio-linked notes | 0-999; 5 | - | P |
| Audio recording | Device, codec, format | Quality against size | sample rate 8-192; 16 | - | P |
| Video recording | Device, profile | | n/d | - | P |
| Audio search | Enable searching audio and video recordings for words | | off, per a search summary of a Microsoft page | - | P |

## Windows: Copilot

| Section | Setting | What it does | Choices / default | Since | Src |
|---|---|---|---|---|---|
| Copilot | Enable Copilot | Off hides Copilot in OneNote on this device ([page](https://support.microsoft.com/en-us/privacy/turn-off-copilot-in-microsoft-365-apps)) | n/d | 2025 (v2502) | C |
| Copilot | Show Copilot icon on OneNote pages | Icon on the canvas only ([post](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/show-or-hide-the-copilot-icon-in-onenote-on-windows/4453357)) | n/d | Sep 2025 (v2509) | C |
| Copilot | Show Copilot Notebooks in the Notebook list | [OneNoteGem](https://www.onenotegem.com/a/faq/win-office-onenote/2026/0921/disable-copilot.html) | on | 2026 (v2609) | T |

## Windows: Advanced

All from the official [Advanced page](https://support.microsoft.com/en-us/office/onenote-options-advanced-928d1b3f-f580-479b-aa0b-47ac512bd827) (C) unless noted. Defaults mostly n/d.

| Section | Setting | What it does | Choices / default | Since |
|---|---|---|---|---|
| Editing | Show Paste Options button when content is pasted | | on/off | - |
| Editing | Include link to source when pasting from the Web | | on/off | - |
| Editing | Apply numbering to lists automatically | | on/off | - |
| Editing | Apply bullets to lists automatically | | on/off | - |
| Editing | Calculate mathematical expressions automatically | Answer after `=` | on/off | - |
| Editing | Enable link creation by typing [[ ]] around a phrase | Finds or makes a page | on/off | - |
| Editing | Show text suggestions while typing | | on/off | - |
| Editing | Link open preference | Office links open in browser or desktop app ([post](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/choose-how-onenote-opens-microsoft-365-file-links/4520886)); users report it missing in some later builds. Exact group not confirmed | browser (default), desktop | Insider, May 2026 |
| Linked Notes | Allow creation of new linked notes | Links notes to the page or file beside them | on/off | - |
| Linked Notes | Save document snippet and page thumbnail | | on/off | - |
| Linked Notes | Remove Links from Linked Notes | | button | - |
| Pen | When images move, also move ink written on them | | on/off | - |
| Pen | Enable the scratch-out gesture while inking | Scribble to delete | on/off | - |
| Pen | Enable the draw and hold ink-to-shape gesture | | on/off | - |
| Pen | Enable multi-tap to select ink | | on/off | - |
| Pen | Use pen pressure sensitivity | Bigger files | on/off | - |
| Pen | Show Tablet PC Input Panel on OneNote pages | Old Windows only | on/off | - |
| Pen | Automatically switch between inking, selecting, typing, and panning | | on/off | - |
| Pen | Enable automatic handwriting recognition | | on/off | - |
| Pen | Switch to focused inking mode when the pen is undocked | | on/off | - |
| Pen | Smooth ink when drawing with a pen | | on/off | - |
| Default app | Default OneNote application | OneNote 2021 only | - | - |
| E-mail | Attach a copy of the original notes as a OneNote file | | on/off | - |
| E-mail | Attach embedded files as separate files | | on/off | - |
| E-mail | Add the following signature to e-mails and Web pages | | on/off + text | - |
| Battery | Optimize for battery life | Less background work | Maximum performance, Short, Medium, Long, Maximum battery life | - |
| Tags | Tagged notes in the summary | | Show original as dimmed; Leave unchanged | - |
| Tags | Show dimmed tagged notes in the Tags Summary task pane | | on/off | - |
| Passwords | Lock password-protected sections after | | 1, 5, 10, 15, 30 min; 1, 2, 4, 8, 12 h; 1 day | - |
| Passwords | Lock as soon as I navigate away | | on/off | - |
| Passwords | Enable add-in programs to access unlocked sections | | on/off | - |
| Text recognition | Disable text recognition in pictures | Turns OCR off | on/off | - |
| Printouts | Insert long printouts on multiple pages | | on/off | - |
| Printouts | Automatically set inserted file printouts in the background | Locks them for writing on top | on/off | - |
| Other | Measurement units | | Inches, Centimeters, Millimeters, Points, Picas | - |
| Other | Show add-in user interface errors | | on/off | - |

Not itemised: Customize Ribbon, Quick Access Toolbar, Add-ins and Trust Center (with privacy settings) are the shared Office pages. OneNote has no page to rebind shortcuts that could be found.

There is no confirmed "default paste format" row for Windows; Ctrl+Shift+V pastes plain text since v2508, Aug 2025 ([post](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/paste-text-only-shortcut-in-onenote-on-windows-for-mac-and-for-the-web/4441132)).

## Windows: page, section, notebook and view

| Section | Setting | What it does | Choices / default | Since | Src |
|---|---|---|---|---|---|
| View | Page Color | [Page](https://support.microsoft.com/en-us/onenote/onenote-help-and-learning/change-the-background-color-of-a-page-in-onenote) | palette, No Color | - | C |
| View | Rule Lines | | ruled and grid patterns, None; colour | - | I |
| View | Hide Page Title | | toggle | - | I |
| View > Paper Size | Size, orientation, print margins | [Templates page](https://support.microsoft.com/en-us/onenote/create-or-customize-page-templates) | Auto and paper sizes | - | C |
| View > Paper Size | Save current page as a template | Users find it badly placed | name | - | C |
| Insert > Page Templates | Default template for new pages in the current section | [Post](https://techcommunity.microsoft.com/blog/nonprofittechies/upgrade-your-notes-a-guide-to-onenote-page-templates/4389107) | None or a template | - | C |
| View | Tabs Layout | [Page](https://support.microsoft.com/en-us/office/vertical-tabs-in-onenote-for-windows-523dd9c0-683b-4ad7-bf83-6354ecbe6ea2) | Vertical, Horizontal | 2023 | C |
| View | Switch Background | Light canvas inside dark mode | toggle | - | C |
| Section menu | Section Color | | palette | - | I |
| Notebook > Properties | Display name, color, location, format | | - | - | T |
| Ribbon | Simplified or classic ribbon | | toggle | - | T |

## Windows: pens (Draw tab)

| Section | Setting | What it does | Choices / default | Since | Src |
|---|---|---|---|---|---|
| Add Pen | Pen type | [Post](https://techcommunity.microsoft.com/blog/microsoft365insiderblog/unleash-your-creativity-with-new-pen-tools-in-onenote/4261197) | pen, pencil, highlighter; Fountain and Brush new | Oct 2024 | C |
| Pen menu | Thickness | | steps | - | C |
| Pen menu | Color | | palette, More Colors, Eyedropper | - | C |
| Pen menu | Delete Pen | | - | - | C |

## Mac, web, iPad / iPhone, Android

Partial lists: only what a source named.

| Section | Setting | What it does | Choices / default | Since | Src |
|---|---|---|---|---|---|
| Mac > General | Turn off Dark Mode | | checkbox | - | C |
| Mac > General | Show note containers on pages | | on/off | - | T |
| Mac > General | Store file attachments in OneDrive | | on/off | - | T |
| Mac > Edit & View | Default font, size | [Page](https://support.microsoft.com/en-us/onenote/onenote-for-mac-help-and-learning/change-the-default-font-in-onenote-for-mac) | - | - | C |
| Mac > Edit & View | Default paste option | | e.g. Keep Text Only | - | T |
| Mac > Spelling | Check spelling as you type | [Page](https://support.microsoft.com/en-us/onenote/onenote-for-mac-help-and-learning/check-spelling-in-onenote-for-mac) | on/off | - | C |
| Mac > Spelling | Capitalize the first letter of sentences | | on/off | - | C |
| Mac > Navigation | Create new pages | | e.g. At the top of the list | - | T |
| Mac > Navigation | Link open preference | | browser, desktop | 2026 (16.110) | C |
| Web | Default font | [No setting](https://support.microsoft.com/en-us/onenote/onenote-for-web-help-and-learning/change-the-default-font-in-onenote-for-the-web); follows what the desktop app set | - | - | C |
| Web | Dark mode | **Not shipped**; [expected January 2027](https://tech.yahoo.com/apps/articles/better-never-onenote-finally-getting-130035192.html) | - | - | T |
| iPad / iPhone > Sync | Auto Sync Attachments | [Page](https://support.microsoft.com/en-us/onenote/work-offline-in-microsoft-onenote-for-ipad-or-iphone) | on/off | - | C |
| iPad > Draw | Draw with Touch | Finger draws or scrolls | toggle | - | T |
| iPad > View | Switch Background | Dark mode follows iOS | toggle | - | C |
| Android | Sync notebooks on Wi-Fi only | [Q&A](https://learn.microsoft.com/en-us/answers/questions/5261452/) | on/off | - | T |

OneNote for Windows 10 reached end of support on 14 October 2025 and is read-only.

## Policy-only options (administrators)

The archived template `onent16.admx` holds **81 policies**; many mirror the rows above. They are not available with Microsoft 365 Apps for business, and Cloud Policy covers most ([deployment guide](https://learn.microsoft.com/en-us/deployoffice/deployment-guide-onenote)). Those with little or no user interface:

- Files: disable embedded files, block extensions, embedded file size limit
- Sections: disable password-protected sections, encryption algorithms
- History: turn off page versions or the recycle bin, days to keep them
- Capture: disable OCR, linked audio, audio search, screen clippings
- Sync: SharePoint polling intervals, notebook presence, days before an "unreachable" warning
- Start: load a given notebook on first boot; default notebook root
- Extensions: block add-ins, disable the COM API

## What users praise, miss or complain about

The [Feedback Portal](https://feedbackportal.microsoft.com/feedback/forum/c06dcc30-2e1c-ec11-b6e7-0022481f8472) was read on 28 December 2026 (3,657 items). Vote counts under 10 are single voices, not trends. Reddit was not read directly.

| Topic | Evidence | State |
|---|---|---|
| Dark mode on the web | 1,712 votes | Announced for January 2027 |
| Taskbar in Full Page View | 239 votes | Added 2024 |
| Hide the "Upgrade your plan" banner | 69 votes | Under consideration |
| Custom heading fonts and styles | 30 votes; [Q&A thread](https://learn.microsoft.com/en-us/answers/questions/6076838/onenote-style-font-need-calibri-not-aptos) about Aptos headings despite a Calibri default | Missing |
| Default font does not stick | several entries, 1-2 votes each | Open |
| Templates: default by right-click, edit in place, whole section or notebook, shared by a team | several entries, 0-3 votes | Open |
| Default paragraph spacing | 1 vote | Missing |
| Open notebooks as view-only by default | 0 votes | Missing |
| Auto-sort pages; hide the date under the title; no link previews; iOS start page | 0-1 votes each | Missing |
| Page list side with vertical tabs | 2 votes, blog comments | Options greyed out |
| Settings do not move to a new PC | [Q&A](https://learn.microsoft.com/en-in/answers/questions/1164325/how-to-save-my-onenote-option-settings) | By design |
| Copilot in the way | Three separate switches added 2025-26; one [survey of posts](https://harbor.my/blog/notes-app-complaints/) puts AI at 8% of r/OneNote complaints | Partly solved |
| Praise | One [XDA author](https://www.xda-developers.com/onenote-without-changing-settings/) recommends vertical tabs, downloading all files, pen pressure, hiding note containers | |

For scale, the top request is not a setting: @mentions, 2,715 votes.

## Gaps

- No official full list for General, Display, Proofing, Sync, Save & Backup, Send to OneNote, Audio & Video. Checking a current build would settle labels, defaults and missing rows.
- Mac, iPad, iPhone, Android and web lists are partial; Microsoft publishes none.
- The policy template copy is from 2023, so 2024-2026 policies are missing.
- Accessibility page, "Dock new Quick Note windows" and a "disable dark mode on the page" option were claimed in weak sources and are not listed as facts.
