# InkMap

Handwriting-first notes that live as plain files on your own disk, encrypted if you
want.

![A note with its page and its canvas side by side](docs/media/both.png)

**[Tutorial](docs/tutorial.md)**: twelve short lessons with recordings · **[How InkMap works](docs/how-it-works.md)**: the ideas behind it, with
diagrams · **[Tour](docs/media/tour.mp4)**: two minutes of video

Every note has a **page** (Markdown) and a **canvas** (ink, cards, images). The
**map** shows all notes as pictures of their own drawings, joined by links.

| Borrowed from | What InkMap takes |
| --- | --- |
| Rnote | Pressure-sensitive pen, highlighter, partial eraser, lasso, shapes, paper patterns |
| Obsidian | Markdown vault, `[[links]]`, backlinks, tags, graph, quick switcher |
| AFFiNE | One note as page or canvas, cards, connectors, notes placed inside notes |
| Joplin | Notebooks, tasks, search, WebDAV sync, encryption, version history, trash |
| Xournal++ | PDF annotation, making room between lines, hold-a-key tools |

## Run

Needs Node.js 22.18 or newer and a current browser. Chromium is the one tested most.

```bash
npm install
npm start
```

Open http://localhost:4747. Notes go in `~/InkMap`. To collect them in another folder, such as a Git
repository or an existing Obsidian vault, choose it in Settings → Notes folder. InkMap remembers it. It saves
files there and leaves commits to you. Your present notes stay where they are; nothing is moved.

To name a folder for one start only:

```bash
npm start -- --vault /path/to/vault
```

### In a window of its own

```bash
./start.sh
```

On Windows, double-click `start.bat`. Both install and build what is missing, then open InkMap with Electron. Options such as
`--vault` work here too. See [docs/desktop.md](docs/desktop.md).

### Keep several notes at hand

- **Tabs.** A click replaces the open note. Ctrl+click or the middle button opens it in a new tab, and Shift+click opens it beside. Up to six tabs stay
  open; after that, the one you have not used for longest is put away. It stays in the *put away* list at the end of the row, and a pinned tab never goes.
- **Two notes beside each other.** Press Alt+B to open a second note, and again to close it. You can write and draw in both, and drag the line between them.
- InkMap opens again as you left it, including the place on each page.

### Layout, theme and fonts

InkMap is laid out like [AFFiNE](https://affine.pro): a grey frame with the sidebar, and the note as a white sheet in it. On top of the
sidebar are the search field and the button for a new note, below them Journal, Tasks and the rest, then your notes, the tags and the
trash. *InkMap* in the corner opens the settings, the list of all commands, sync, and light or dark. On top of a note, three small buttons
switch between its page, both sides, and its canvas. The text of a page is a column in the middle with the name of the note above it;
the drawing tools float under the canvas, and the zoom is in its corner.

InkMap starts in the **dense, industrial style**: small controls, thin lines, square corners and an amber accent, after
Embeddyn. Untick *Dense, industrial* in Settings → Appearance for the plain look described above.

Settings → Appearance has the theme (light, dark or like your device), the dense style, and one font for the interface and one for your
notes. Besides the fonts in the list you can name any font installed on your device. Each browser and device keeps its own choice.

### Stay with one thing

These tools are meant to help people who lose the thread easily, for example with ADHD. What is known and what is guesswork is in
[the report](reports/Productive%20layouts%20for%20ADHD%20users.md).

| Key | What it does |
| --- | --- |
| Alt+G | **Now:** choose one task. It stays on top with its next small step. Click the clock to set a time |
| Alt+Q | **Thought:** write it down for later in `Inbox/Thoughts` and go on |
| Alt+J | **Next step:** leave yourself a line in this note. You see it when you come back |
| Alt+Z | **Only the note.** Escape brings everything back |

Steps are ordinary tasks, indented below their task. The sidebar shows only the essentials; *More* brings the rest back. The number of tabs,
the short sidebar and dimmed paragraphs are in Settings → Focus.

### Use a tablet or phone

In InkMap on your computer, open Settings → Other devices and turn on *Let paired devices in this network use InkMap*. Then:

1. **Trust this computer.** Scan the first picture with the device and install the certificate, as the page explains.
2. **Pair the device.** Scan the second picture, or type the code.
3. **Install the app** if you like: *Add to Home Screen* or *Install app* in the menu of the browser.

*Quick note* takes text, a drawing and photos and puts them into the notebook `Inbox`. In the installed app it also works while the
computer is off: the note waits on the device and is sent the next time you open InkMap within reach. More in
[docs/devices.md](docs/devices.md).

## Things to know

- **Hold** at the end of a stroke to turn it into a clean line, box or ellipse. Hold
  Shift while drawing for a straight line.
- **Hold a tool key** to borrow that tool; letting go returns to the last one.
- **Circle ink** with Select, then choose Link. Ctrl+click opens the link.
- With a finger you move the canvas; the hand button in the toolbar lets it draw.
- The pen's eraser end erases and its side button selects.
- Drag a note from the sidebar onto the canvas to place it there.
- `![[Note]]` on a page shows that note's drawing. `$x^2$` and `$$…$$` are formulas.
- `- [ ] call Anna @2027-01-31` is a task with a due date. **Tasks** lists all open ones.
- Tables on a page or card have an *Edit table* grid. You can paste cells from a spreadsheet.
- **Alt+P** lists every command. Settings → Shortcuts changes the keys.

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| V P H E | Select, pen, highlighter, eraser | Ctrl+K | Go to or create a note |
| S T C | Shape, card, connect | Alt+N | New note |
| I | Make room between lines | Ctrl+M | Map |
| 1–6 | Saved pens | Ctrl+E | Edit or read the page |
| Space+drag | Move around | Ctrl+Z / Ctrl+Shift+Z | Undo, redo on the canvas |
| Ctrl+wheel | Zoom | 0 | Fit everything |
| Alt+P | All commands | Alt+A | Assistant |
| Ctrl+Shift+F | Find and replace in all notes | Alt+T | Insert a table |

### Tags, templates and journal

- Write `#work/plans` in the text, or use the tag button above a note, which also works for purely handwritten
  notes. `#work` finds `#work/plans` too. Choose a tag in the sidebar to rename it everywhere.
- Notes in the `Templates` folder are templates, drawings included. In the note menu, *Use for new notes in…* makes a
  notebook, or your journal days or weeks, start from one.
- These are filled in: `{{title}}`, `{{date}}`, `{{date:D MMMM YYYY}}`, `{{time}}`, `{{weekday}}`, `{{week}}`, `{{yesterday}}`,
  `{{tomorrow}}` and `{{prompt:Your question}}`, which asks you.
- **Journal** opens the note of the day. The calendar beside it shows each day as a picture of its note, with the number of
  tasks due. Click a week number for a weekly note.

### Properties and views

- **Properties** are named values at the top of a note, such as `status`, `due` or `rating`. Add them under *Properties…* in the
  note menu; click a name to rename it or to choose its kind (text, number, checkbox, date, list). They are stored as YAML, and
  changing one leaves the rest of the file as it is. `aliases` gives a note more names that links and Ctrl+K find.
- **Views** show notes as a table, a board, a calendar, cards or a list: *Insert a table, board or calendar of notes…* in the
  note menu. Click a cell to change that note, or drag a card to another column or day. The buttons on a view choose its filter,
  fields and order.
- A view is a block of text named `base`, written as in Obsidian Bases. The layouts `kanban` and `calendar` are InkMap's own. What
  InkMap does not know, it names in a message instead of leaving it out. Separate `.base` files are not read.

### Projects and issues

**Projects** in the sidebar tracks work the way an issue tracker does, on top of notes.

- A **project** is a notebook with a short key, such as `INK`. *New project…* asks for its name, key, notebook, the columns
  of its board, which of them mean "finished", and the people work can be given to.
- An **issue** is a note in that notebook with properties: `key` (`INK-12`), `type` (task, bug, story, epic), `status`,
  `priority`, `assignee`, `sprint`, `epic`, `due` and `estimate`. So an issue is written, drawn on, linked, searched and
  kept in history like any note. Its key is also an alias: `[[INK-12]]` links to it and Ctrl+K finds it.
- **Board:** one column for each status, in the order you gave the issues. Drag a card to another column, or type into
  *+ Add an issue* at the foot of a column. The board shows all issues, one sprint, or those in no sprint.
- **Backlog:** the sprints that are not over, then what is in none. Drag an issue into a sprint or choose it in its row.
  *Start sprint* sets its dates to two weeks from today unless you gave others; one sprint runs at a time. *Complete
  sprint…* sends what was not finished back to the backlog.
- **List:** every issue as a row; click a heading to sort, and change type, status, priority, person, sprint, due date
  and estimate in place.
- Above them: find by words, by person, type and epic. An issue opens as its page, with the properties on top.

- **Order:** issues stand in the order you give them. Drag a card or a row onto another to stand before it, or choose
  *Move to the top* in its menu (the three dots, or a right click). A new issue goes to the end.
- **Links between issues:** the same menu has *Blocks…*, *Is blocked by…* and *Has to do with…*. They are the
  properties `blocks` and `relates`, lists of keys. A blocked issue says so on its card.
- **Rules:** *Project…* sets for each column how many issues it should hold at most (the count turns red beyond it),
  and, if you limit the moves, where an issue may go from each column. An issue can also be kept from being finished
  while another open issue blocks it. A move that is not allowed is refused with the reason.
- **Reports:** how a sprint burns down, in the points of the estimates or, without estimates, in issues, beside the
  even line; what each finished sprint got done; and counts by status, person and type. The day an issue is finished
  is written into it as `finished` when it reaches a finished column, and `created` when it is made.
- **Pages:** the notes of the project's notebook that are not issues, as the tree they are kept in, with the number
  of open comments and what changed lately. *New page…* makes one; `Guides/Setting up` puts it in a part.
- **For me:** the open issues given to you in every project, the notes that name you, and the notes you watch that
  changed since you last opened them. It asks once for your name.

Things to know: the burndown counts issues as if they had always been in the sprint they are in now. Renaming a
sprint rewrites the property in its issues; a project's key and notebook stay as first set.

### People, comments and contents

- **Who you are:** a name, asked for once on each device. On the computer where InkMap runs, Settings → Devices gives
  each paired device the name of who uses it, which then signs what is written there.
- **Read only:** the same place has *May only read* for a device. Such a device opens and searches everything and
  changes nothing: the server refuses it, and the device shows no tools for editing. This is all there is of
  permissions: there are no accounts or passwords for people, and no rights for single notebooks.
- **Comments:** the *Links and backlinks* panel of a note ends with its comments. Each carries a name and the time,
  and can be settled, opened again or removed. Select words on the page before you click into the field, and the
  comment is about that passage; a click on the passage in the comment shows it on the page. Comments are kept with
  the note, so they sync and are found by search.
- **Naming someone:** `@Anna` in a note or a comment names a person by the first word of their name, `@Anna.Kovacs`
  by all of it. The note then stands under *For me* for that person.
- **Watching:** *Watch* above the comments adds you to those who watch the note. InkMap sends no messages: what you
  are named in and what changed is shown under *For me*, on each device since it last opened the note.
- **Contents:** a line that holds only `[toc]` shows the headings of the page as a list in the reading view; a click
  goes to the heading.

### Chat

**Chat** in the sidebar holds channels for everybody and conversations between named people.

- A message reaches every window that has InkMap open on the same notes folder at once: the computer where InkMap
  runs and the devices paired with it. The sidebar counts what you have not read; a message in a conversation of
  yours, or one that names you with an `@`, is also said wherever you are.
- `[[A note]]`, the key of an issue such as `INK-12`, web addresses and `@names` in a message become links.
- *New channel…* makes a channel; *New conversation…* one between you and the people you name. It is shown only to
  them, but it is not secret: whoever can open the notes folder itself can read it.
- Messages are kept with the notes folder, in `.inkmap/chat`, encrypted where the notes are. Anyone can remove a
  message for everybody. There are no threads, reactions or attachments.

### Writing a note together

When two windows have the same note open, they write it together.

- Beside the state of saving it says who else is here. What one writes on the page appears for the other at once,
  and both can type at the same time, also in the same line: nobody's typing is thrown away.
- Nothing has to be turned on. A note that only one window has open is saved as it always was; the moment a second
  one opens it, its text is held by InkMap, changes go across one by one, and the file is written a moment after the
  last change.
- It works for the text of the page however it is written: as Markdown, in the visual editor, or in a text card of
  the page on the canvas. Where Markdown is written the cursor stays in place when the other writes; in the visual
  editor the page is set anew, which can move it.
- Not shared in this way: the drawing and the cards of the canvas, which are saved as before, so two people drawing
  on one canvas at once still get a copy of the other's version; and notes with their own password.
- If a window loses its line to InkMap, the state of saving says so, and what is written meanwhile is kept. When the
  line is back, usually within seconds, it is put together with what the others wrote in the meantime, place by
  place. Closing the window while cut off asks first, and saves what it can as a copy.
- It needs the windows to reach the same InkMap: paired devices of one computer. Two computers that share a folder
  through a sync program do not write together.

### Planner

The *Planner* tab under **Projects** shows a week with the days side by side and sets time aside for work.

- **To plan** lists the open issues of every project and the tasks that have a day. Drag one onto a day and an hour is
  set aside for it where you let go. A double click on a free hour sets time aside for anything else.
- Drag a block to another time or day, and its lower edge to make it longer or shorter; it moves in quarters of an
  hour. A click offers its note, *Carried out*, a length, a new name and *Remove*.
- The list above chooses whose time is shown: yours, another person's or everyone's. A block made while a person is
  chosen is theirs; one made from an issue belongs to whoever the issue is given to.
- Each day says how much is planned, and an issue says how much time is set aside for it in all.

The plan is kept with the notes folder, so whoever shares the folder shares the calendar. It reminds of nothing and
is not written into any other calendar.

### Issues in step with GitHub

A project can keep its issues in step with the issues of a repository on GitHub.

1. On the computer where InkMap runs, give a token under Settings → Notes → *GitHub*: a fine-grained token for the
   repository with the right to read and write Issues. It is kept in a file only you can read, outside the notes
   folder, and is sent to GitHub and nowhere else.
2. Under *Project…* name the repository as `owner/name`, and tick whether issues made here are also sent there.
3. The button *GitHub* on the project brings both sides in step, when you press it. Nothing happens on its own.

What goes across:

- An issue on GitHub that is not here yet becomes an issue here, with its text, its first assignee and, from the
  labels `bug`, `epic`, `story`, `enhancement` or `feature`, its type. Pull requests are left out.
- An issue made here goes to GitHub with the text of its note, if you ticked that. Its number there is the property
  `github`.
- After that, the name and whether it is open go both ways: closing on GitHub moves the issue to the first finished
  column, finishing it here closes it there, and the other way round for opening again. If both sides changed the
  same thing differently, what is here is kept and sent, and the message says how many such cases there were.

What does not: the text after the issue was first made, comments, labels, milestones, sprints, assignees after the
first time, and attachments. An issue that was deleted on one side is not deleted on the other.

### Time tracking with ActivityWatch

[ActivityWatch](https://activitywatch.net) is a free program that records on your own computer what you spend time on.
Settings → Notes → *Time tracking with ActivityWatch* turns the link on, on the computer where InkMap runs.

- While a note is open, InkMap's window is in front and you are at it, InkMap reports the note every half minute to
  the bucket `aw-watcher-inkmap_<computer>`, as an editor does: the note as `file`, the project, and for an issue its
  key. Notes with their own password are not reported.
- **Projects** then shows the time of the last 30 days on each issue and under *Reports*: the time its note was open
  in InkMap, plus the time in windows of other programs whose title names its key, such as `INK-12` in an editor, a
  terminal or a browser tab.
- Only an ActivityWatch on the same computer is spoken to (`http://127.0.0.1:5600` unless you give another local
  address), and nothing is sent anywhere else.

### Search filters

The button beside the search field lists the filters and saves a search to the sidebar. Filters can be combined:

| Filter | Finds notes |
| --- | --- |
| `#work`, `in:Projects`, `name:roof` | with a tag, in a notebook, by name |
| `has:ink` | with drawings; also `sound`, `picture`, `pdf`, `file`, `task`, `link` |
| `task:open`, `due:7d`, `due:overdue` | with open tasks, or tasks due soon or late |
| `changed:7d`, `changed:>2026-12-01` | changed lately |
| `[status:done]`, `[rating:>3]`, `[status]` | with a property |
| `"exact words"`, `-word`, `OR` | with a phrase, without a word, one or the other |

### Tasks and reminders

- `- [ ] pay rent @2027-01-31 14:30 @every month` is due at that time and comes back. When you tick it, an open copy with the next
  date appears above it. Also `@every 2 weeks`, `@every monday`, `@every weekday` and `@every week when done`.
- Settings → Reminders shows a message when a task is due. InkMap must be open, in the background is enough.

### More for the page

- `> [!warning] Title` starts a coloured box. `[!tip]-` starts it folded, `[!tip]+` unfolded.
- `[^1]` in the text and `[^1]: Explanation` on a line of its own make a footnote.
- A code block named `mermaid` is drawn as a diagram.
- `[[Note#^id]]` leads to a single paragraph. *Copy a link to this paragraph* in the list of commands makes one.
- Rest the pointer on a link to see the note behind it.

### Settings, text, dates and spelling

*Settings* has five groups: Look, Writing, Notes, Devices and Add-ons. The field at the top searches all of them.
These belong to the device you set them on:

- **Text size** and **line width** of pages. *Larger text* and *Smaller text* are also in the list of commands. Cards on the canvas keep their size.
- **Dates**: how they are shown, 12 or 24 hours, and whether a week starts on Monday, Sunday or Saturday. In your files, dates stay
  `2026-12-28`, so that sorting, due dates and other programs keep working.
- **Spell check** marks words in all languages you write in at once: a word is right if it is right in any of them. Choose them in the
  desktop window; without a choice, those of your computer and English are used. It is off at first, because the dictionary of a language
  is fetched from Google once. Checking happens on your computer. A normal browser uses the languages in its own settings.
- **Check spelling and grammar**, in the note menu and the bar above the page, has the assistant's model read a page, in any language it
  knows. Each correction is fixed or ignored on its own. Code, links, tags and properties are never changed. The window says where the text
  goes before you start.
- **Mark grammar mistakes too** (off at first) has the same model read each paragraph you write, after a pause. Click a marked place, or press Ctrl+.
  there, to fix it. It works on pages in Markdown, not in the visual editor, on cards or in notes with their own password.
- **Settings as a file** takes the look, fonts, dates, pens, shortcuts and switches to another device. The file holds no note names,
  passwords or keys, and *Settings* lists what it leaves out.

### Mind maps and state machines

*Mind map or state machine* in the bar above the page, or in the note menu, starts a drawing or opens one that is there. A double-click
on a drawing opens it too. Each opens in a window of its own, and *Done* writes it into the page.

- **Mind map**: Tab adds a topic below, Enter one beside it, and typing renames. Drag topics to move them, fold them with Space, and
  paste an indented list to add many at once. `[[Note]]` in a topic is a link: it opens the note, shows up in its backlinks and
  follows when the note is renamed.
- **State machine**: states inside states, `event [condition()] / action()` on arrows and inside states, and a start for each level,
  as in [CHSM](https://github.com/xsession/chsm). The panel at the side says what is missing. *Try it* sends events and shows which state
  is reached and which actions run. *C code…* makes the files for CHSM's runtime. *Open CHSM…* and *Save for CHSM* exchange drawings
  with its editor.

Both are text in the page, so they can be read, searched and written without InkMap:

````markdown
```mindmap
- Trip
  - Pack {orange}
    - [[Boots]]
  - Route {left}
```

```statemachine
machine door
[*] -> closed
state closed
  entry / lock()
  PUSH [is_open()] -> open
state open
  PULL / count() -> closed
```
````

InkMap adds the places of states and arrows after an `@`. A state machine without them is laid out by itself.

### Visual editor

While editing a page, *Visual* switches between Markdown and an editor that shows the page as it will look. The bar above the page is the
same for both. If the visual editor stops, it starts again with your text, and if that does not help, you go on in Markdown. The file stays
Markdown: blocks you do not touch are kept letter for letter, and what the visual editor cannot show is marked
*Kept as written*. It comes from [vscode-markdown-wysiwyg](externals/vscode-markdown-wysiwyg), a Git submodule:

```bash
git submodule update --init
```

The next `npm start` or `npm run build` builds it, which takes some minutes the first time. If that fails, InkMap starts without it and says
why; `npm run visual` tries again. Without the submodule InkMap works, but has no
*Visual* button. Mind the licence of the result, see [Licence](#licence).

### Dictation

Hold **Alt+S**, speak, and let go: the text appears at the cursor, with punctuation. A short press keeps listening until you press again, Escape
discards. It works on pages, in cards, in the visual editor and in text fields; on the canvas without a cursor it makes a card.

- Your voice is recognised on the computer InkMap runs on. The sound is not kept and not sent anywhere.
- Settings → Writing → *Dictation* downloads the model once: Parakeet Redux, 671 MB, for 25 European languages, Hungarian among them. It finds out by
  itself which one you speak. If you already have the model, choose its folder there.
- “New line” and “new paragraph” between two pauses do what they say, in Hungarian “új sor” and “új bekezdés”.
- *Clean up what I say* (off at first) has the assistant's model leave out “um”, repetitions and slips of the tongue. This works only with a
  model on this computer.
- A quiet microphone is no problem: loudness is judged against the background and quiet sound is amplified. Settings → Writing → *Dictation*
  lets you choose the microphone and try it for five seconds, which shows whether sound arrives and what was understood.
- If a try fails, Settings → Writing → *Dictation* → *What the last tries did* shows each step: the microphone, how loud it was, how long the
  model took. This is kept in `dictation.log` in InkMap's data folder; neither the sound nor the words are in it.
- Expect mistakes, above all with names. The model takes about 1 GB of memory, until half an hour after the last use. Loading it takes some
  seconds, from a slow disk up to a minute; once you have dictated, InkMap loads it when it starts. You can speak meanwhile; nothing is lost.

### Recordings, markers and order

- **Alt+R** records sound. During playback, what you wrote or typed at that moment lights up; click it to hear what was said.
- **Alt+1** to **Alt+9** put a marker such as ⭐ Important on a line. **Marked** in the sidebar collects them from all notes.
- Drag notes in the sidebar to order them, or onto another note to make a subpage. Favourites and colours are in the note menu.
- `12*3=` on a page is worked out. Scratch over ink to delete it. **L** is a laser pointer.
- *Read aloud*, *Replay the drawing* and *Only the note, full screen* are in the list of commands.
- *Lock with a password* in the note menu encrypts a single note. A forgotten password cannot be recovered.

### Bring in, send out, back up

Import Word, ODT, RTF, HTML, MHT, Markdown, text and PDF files, and a zip of notes: one exported from InkMap, a backup, or
any zip of Markdown files. Notes keep their folders; where a note of the same name is there, the new one gets a number. From OneNote, export pages as Word or PDF first; `.one` files
cannot be read directly. Office files can also be printed onto the canvas, which needs LibreOffice. Settings has a bookmark that
saves web pages as notes, and a daily backup into a folder you choose. A notebook exports as a zip file.

### Page and canvas together

![A page on the left; on the canvas its three numbered parts, and a frame that the page shows too](docs/media/interlock.png)

A note is one page and one canvas, and the two show the same writing, as page and edgeless mode do in AFFiNE.

- **Parts.** The page can be cut into parts. Each part is a note of its own on the canvas, with a number that tells its place in the
  page; the page shows them one after the other. Select the page on the canvas, choose *In the page → Cut in two…* and click one of
  the lines between its blocks. In the text, *Begin a new part of the page here* (All commands) does the same at the cursor.
- **From the canvas into the page.** A text card is on the canvas only. *Canvas only → Show in the page too* moves its text to the
  end of the page; the card stays where it is. *Keep on the canvas only* takes a part out of the page again.
- **Order and joining.** *Earlier in the page*, *Later in the page* and *Join with the part before it* are in the same menu.
  Deleting a part from the canvas keeps it in the page; *This note's page* in the canvas's add menu brings hidden parts back.
- **Writing in place.** Double-click a part on the canvas to write it there as Markdown. What you write goes into the page.
- **Frames.** Select drawings, cards or pictures and choose *Show this in the page, as a frame*. A frame with a name is drawn around
  them, and the page shows what is inside it, following the canvas. A click on it there opens the canvas at the frame. A frame takes
  along what lies in it when it is moved.
- **Links.** *Copy a link to it* gives `[[Note#^id]]` for a card, part or frame; following it opens the canvas there.
- **How a note opens.** *Open this note as…* in the note menu sets Page, Page and canvas, or Canvas for that note. Alt+E switches
  between page and canvas.

In the file the parts are divided by lines such as `<!-- note:ab12cd34 -->`, which other Markdown programs do not show. A frame in
the page is the line `![[#^id]]`.

### Word, Excel and presentation files

InkMap reads and writes office files through the LibreOffice on the computer where it runs, shut off from the network
and from your other files. Without LibreOffice these entries are not shown, and only `.csv` is read.

- **Bring in** (*Import* in the sidebar):
  - **Text** (`.docx`, `.doc`, `.odt`, `.rtf`) becomes a note: headings, lists, tables, pictures.
  - **Tables** (`.xlsx`, `.xls`, `.ods`, `.csv`) become a note with a table for each sheet, under the sheet's name.
    They are edited like any table of a note.
  - **Slides** (`.pptx`, `.ppt`, `.odp`) become a note whose canvas shows the slides, to write and draw on.
- **Write out** (*Export as an office file…* in the note menu):
  - **The page** as Word (`.docx`, `.doc`), OpenDocument text (`.odt`) or rich text (`.rtf`), pictures included.
  - **The tables** of the page as Excel (`.xlsx`), OpenDocument table (`.ods`) or `.csv`: one under the other on one
    sheet, each under the heading it stood below.
  - **The canvas** as PowerPoint (`.pptx`) or OpenDocument slides (`.odp`): slides that came in from a file, with what
    was drawn on them, one slide each; any other canvas as one slide.
- **Editing an office file** is therefore: bring it in, change it as a note, write it out again. That keeps what the
  file says, not how it looked.

What is lost on the way, and should be known before a file is replaced by what InkMap wrote: fonts, page layout,
headers and footers, comments and tracked changes of a text; formulas (their results are kept as values), cell
formats, charts and several sheets of a table, and more than 2000 rows of one sheet; and of slides everything that
makes them editable, since they come in and go out as pictures of themselves. Macros are never run.

### The parts of the window

Every line between two parts of the window can be dragged, and every such part can be folded away: the sidebar, the
list of views above the notes in it, the page beside the canvas, the right sidebar, the assistant, a plugin's
panel, and the lists of the blog, the book, the chat and the disc writer, as well as the text beside its pages in
the blog and the book.

- **Drag** the line to make the part wider or narrower, or taller. With the keyboard: Tab to the line, then the
  arrow keys; Home gives the part the size it had at first.
- **Fold away:** click the knob in the middle of the line, double-click the line, or press Enter on it. A thin strip
  with the knob stays; a click on it brings the part back at the size it had.
- Sizes are remembered on the device, each part by itself.

The **calendar** is in the right sidebar, above the links of the open note: the month with the days that have a
journal note, the tasks due as a dot, and the week numbers. A click on a day or week opens its note. The button
beside *Journal* opens the right sidebar; the square at the top right of the month shows the whole month with a
picture of each day, as before.

### Editors for office files

Word, Excel, PowerPoint and PDF files can be edited inside InkMap, as the files they are, in four editors of the
[Craft family](https://getartcraft.com/apps) (Apache-2.0, source at `github.com/storytold`): **WordCraft**,
**GridCraft**, **DeckCraft** and **PdfCraft**. They are part of this repository as submodules under `externals/`,
and each has to be built once before InkMap offers it:

```sh
git submodule update --init externals/wordcraft externals/gridcraft externals/deckcraft externals/pdfcraft
rustup target add wasm32-unknown-unknown && cargo install trunk --locked
scripts/build-editors.sh            # or: scripts/build-editors.sh gridcraft
```

One editor takes 15 to 35 minutes to build and about 2 GB of build files; the finished web build is 40 to 130 MB.
A build made elsewhere works too: put the folder of an editor's web build, the one with `index.html`, into InkMap's
data folder as `craft/wordcraft`, `craft/gridcraft`, `craft/deckcraft` or `craft/pdfcraft`.

- **Open a file:** *Office files and PDFs: edit or begin one…* in the note menu lists the files attached to the note
  that an editor opens, offers a new text, table or presentation, and takes a file from this device. A file card on
  the canvas has *Edit*.
- **A new file** opens the editor on its own start page: choose a blank one or a template there. The first save
  puts it into the note under the name the editor gives it.
- **Importing** a Word, Excel, PowerPoint or PDF file keeps the file itself with the note that is made from it, as a
  link at the end of the page, and opens it in its editor straight away when it is the only file brought in. A
  click on such a link in the reading view opens the editor again; with Ctrl or Shift the link is followed as usual.
- **On the canvas** a document can stand as a small page: *Put “…” on the canvas as a small page* in the same menu,
  or *As a small page* on a file card that is selected. It shows the first page with the name under it, is moved
  and sized like a picture, and a double-click opens the editor. After a save in the editor the small page is
  drawn anew. The first page of an office file is drawn by LibreOffice on the computer where InkMap runs; a PDF
  needs nothing.
- **The editor** fills the window. InkMap hands it the file and tells it your name for comments. The line on top
  says when something is not saved yet.
- **Saving** in the editor keeps the file in the notes folder as a new file, and the note points at that from then on,
  in the page and on the canvas; the file as it was stays where it is. *Save As* asks for a name in InkMap and keeps
  the file under it beside the first, linked at the end of the page; the editor goes on with the new one.
  An export, such as a PDF of a table, is kept beside it and linked at the end of the page.
- Which kinds each editor opens: WordCraft `.docx`, `.doc`, `.odt`, `.rtf`; GridCraft `.xlsx`; DeckCraft `.pptx`;
  PdfCraft `.pdf`.

Things to know: the editors are programs of their own makers, in development, and run in a frame of InkMap's own
page with the rights that page has. They are built from the source that is pinned here, as InkMap's other parts
are. They draw with WebGPU or WebGL2, which the browser or the app window has to offer; where neither is there, the
editor says so in its window instead of opening the file. A PDF page on the canvas
is not changed by editing its file; only links and file cards follow.

### Diagrams on the canvas

The canvas draws diagrams the way draw.io does, beside the ink.

- **Shapes:** the Shape tool (`S`) offers box, rounded box, ellipse, diamond, pill, slanted box, hexagon, triangle,
  cylinder, document, note and cloud, and line and arrow. Drag to draw one, or click to put one of the usual size
  there and write in it at once.
- **Text in a shape:** a double click, Enter or F2 on a chosen shape, or *Text* above it. Enter ends writing,
  Shift+Enter begins a new line. The text is set in the middle and wraps.
- **Look:** above a chosen shape, *Shape* turns it into another, *Fill* gives it no fill, a tint of its line or a
  colour, and *Line* makes the outline solid or dashed and sets its width. The colours below set the line and the text.
- **Size:** a shape alone takes any width and height at its corner dot; Shift keeps its proportions.
- **Arrange:** bring to the front or send to the back; align edges or middles; space three or more evenly; group and
  ungroup. A click on one of a group chooses all of it.
- **Snapping:** things that are no ink come to rest in a line with the edges or the middle of others, shown by a red
  line, or else on a grid of 12. Hold Alt to rest anywhere, or turn it off under *Arrange*. This holds for cards and
  pictures as well.
- **Arrow heads:** *Ends* above an arrow also chooses open or filled heads, diamonds or dots.
- **draw.io files:** *Insert → A draw.io diagram…* brings in the first page of a `.drawio` file: its shapes with
  their text, kind and colours, and its arrows with what they join. *Export canvas as a draw.io file* in the note
  menu writes one. Ink is no part of that format and stays behind; a shape draw.io has and InkMap has not comes in
  as a box with its text.

- **Turning:** a chosen shape has a dot with a small arc below its left corner. Drag it round to turn the shape with
  its text; near upright and quarter turns it comes to rest there, and Shift turns in steps of 15°. *Arrange* also
  turns a quarter and stands a shape upright again. Arrows meet a turned shape at its outline.
- **Points on an arrow:** choose an arrow and drag its line: a point appears there that the arrow passes through, and
  more can follow. Drag a point to move it, double click it to take it out, and *Straighten* takes them all out. A
  curved arrow runs smoothly through its points, the other kinds in straight pieces. When both ends of an arrow are
  moved together its points go along.
- **Laying out by itself:** *Arrange → Lay out as a flow*, downwards or to the right. With several things chosen it
  orders those, otherwise everything that arrows join: what an arrow leaves stands before what it reaches, and things
  of one rank stand so that arrows cross little. Arrows that close a circle are allowed. Points on the arrows between
  them are taken out.
- **Layers:** the layers button beside the remembered spots. *New layer…* makes one, and what you draw next goes into
  it; a layer lies above the ones made before it. Each layer can be hidden, locked, renamed, moved up or down, or
  removed, and what is chosen can be moved into it. What lies in a hidden layer is not exported either.

- **Choosing several things:** Ctrl or Shift with a click adds a thing to what is chosen, or takes it out again.
  Dragging on empty canvas with the mouse draws a frame, and what it touches is chosen; with Alt, a pen or a finger
  you draw a free line around things instead. Ctrl+A chooses everything. A link on a thing is followed by a double
  click, or with Ctrl+Alt and a click.
- **Groups:** Ctrl+G makes what is chosen one group, Ctrl+Shift+G takes it apart; both are also in the menu of the
  right mouse button and under *Arrange*.
- **The right mouse button** opens a menu for what it is pressed on. On a thing: write in it, copy, cut, duplicate,
  paste, shape, fill, line, group, arrange, link to a note, keep as a component, delete. On an arrow: write on it,
  line, ends, turn round, straighten, delete. On empty canvas: a text card or a shape at that spot, components,
  paste, choose everything, fit everything, layers, a new page.
- **Components:** the *Components* button in the toolbar opens a list of ready pieces beside the canvas; so do
  *Insert → A component…*, *More: components…* beside the shapes of the Shape tool, and the right mouse button. Three sets
  come with InkMap: *Flowchart*, *Classes and states* and *Systems*. Click a piece to put it in the middle of what
  you see, or drag it to where it belongs. The field on top finds pieces by their name or by what is written in them.
- **Your own components:** choose anything on the canvas (shapes with their text, arrows between them, text cards,
  ink) and take *Arrange → Keep as a component…*. It asks for a name and for the library it goes into, one of yours
  or a new one. A right click on a piece of yours renames or removes it; the three dots beside a library rename it,
  save it as a file or remove it. *New library…* makes an empty one.
- **Options:** *Put in as one group* decides whether a component of several pieces comes in as a group, which is
  chosen and moved as a whole, or as loose pieces. Each set can be folded away. Both are remembered on this device.
- **Library files:** a library is saved in the format of draw.io's libraries, so draw.io opens it; *Open a file…*
  reads such a file, from draw.io or from InkMap, as a new library of yours. A file InkMap wrote brings ink and
  cards back as they were; from a draw.io library, each entry comes in as the shapes InkMap has.

Your libraries are kept with the notes folder, so they are there on every device that opens it. Pictures, PDF pages
and parts of the page are not kept in a component.

- **Pages:** a canvas can have several pages. *Insert → A new page of the canvas* makes the second one; from then
  on the pages stand as tabs beside the zoom, with a plus for more. Click a tab to show that page, and click the tab
  of the page that is shown for its menu: rename, move left or right, make a copy, or remove. A removed page can be
  put back from the message that follows. Each page has its own things, its own layers and its own Undo.
  Search, links to things on the canvas and the renaming of notes reach every page, and a link to something on
  another page shows that page.

Things to know: a turned shape goes into a PDF as a picture of itself. Locking or hiding a layer uses the same mark
as *Fix in place*, so unlocking a layer also frees what was fixed in it one by one. Showing and hiding layers is not
taken back by Undo. Cards and pictures are not turned. draw.io files carry turning and the points of arrows both
ways, and so do pages: a canvas of several pages is written as a file of several pages, and a file of several
pages comes in as pages. Layers do not go across. Pictures, PDF and SVG exports show the page that is on screen.
Find and replace across notes reaches the page that is shown, not the others. The text of the note itself stands
on one page of the canvas only.

Not there: layouts other than the flow.

### Arrows between things on the canvas

Anything on the canvas can be joined with an arrow: cards, parts of the page, pictures, shapes, ink.

- **Draw one:** choose something with the Select tool; a dot appears beside each of its sides. Drag from a dot to another
  item and the arrow leaves from that side. The *Connect* tool (`C`) does the same from anywhere on an item, and lets the
  sides follow where the items lie. Let go on empty canvas and a new card is made at the end of the arrow.
- **Aim:** while you drag, what the arrow would join is framed, with a point at the middle of each side. Let go on a
  point to fix the arrow to that side; let go elsewhere on the item and the side is chosen for you. A box or an ellipse
  counts with its inside too.
- **Change one:** click an arrow. *Line* makes it curved, straight or run in right angles, or dashed; *Ends* puts a head
  at the end, at both ends or nowhere; *Turn round* lets it point the other way; the caption button, or a double click,
  writes on it; the colours below change its colour. A new arrow is drawn the way the last one was set.
- **Move an end:** a chosen arrow shows a dot at each end. Drag one to another item, or to another side of the same one.

Arrows follow the items they join, and go into pictures, SVG and PDF exports as drawn, with what is written on them.

### Paper copy as QR codes

![Choosing the size of the codes](docs/media/paper.png)

*Paper copy as QR codes…* in the note menu packs the note and prints it as QR codes on A4 sheets, 12 dense or 6 large codes a
sheet. *Import → Restore from QR pages…* reads them back from scans, photographs, the PDF or the camera, in any order. A note
without a canvas comes back as Markdown, one with a canvas with its ink and cards; pictures, PDFs and sound are not put on paper.
*Import → Any file as QR codes for paper…* does the same for any file.

The sheets are in the format of [Repo2QR](https://github.com/xsession/repo2qr), packed with zlib, so Repo2QR and its Android app
read InkMap's sheets and InkMap reads theirs. Sheets that Repo2QR packed with zpaq are saved as a `.zpaq` file to unpack with zpaq.

### Folders for large files

*Settings → Notes → Folders for large files* sets where disc tracks and images are written (800 MB for a CD, 4.7 GB for a DVD,
25 GB for a Blu-ray) and where a burn keeps what it needs for a while. Without a choice that is InkMap's own folder on the
system disk. The section shows how much room the disk of the folder has. Before InkMap writes a track or an image anywhere it
looks at the room, and refuses when it would not fit: a system disk that runs full stops far more than InkMap.

### Settings for QR copies

*Settings → QR copies* decides what goes into the codes and how they are made.

- **The codes** have the properties Repo2QR has too: letters in a code (100 to 2,930), error correction (7, 15, 25 or 30 %),
  whether the file is packed first, and the largest file. To these come the layout of a sheet (codes across and down, the
  white edge, labels) and the error correction of the codes on a disc. InkMap says how large one square comes out on paper,
  and what is needed to read it. A paper copy offers these settings as *As set*, beside *Dense* and *Large*.
- **From a note:** whether the properties, the ink and the cards and shapes of the canvas go in. The text always does.
- **From a folder or repository**, as Repo2QR takes a repository: the files Git knows (or all files), less the lines of
  *Left out*, become one zip file, and that goes into codes. *With the whole history* adds a bundle from which `git clone`
  makes the repository again. *Count the files* shows what would go in before anything is made.

### Settings for the visual editor

*Settings → Visual editor* has what the editor of vscode-markdown-wysiwyg does inside InkMap: turning Markdown signs into
what they mean while typing, tidying what is pasted from office programs, colouring links and tags, the size of a new
table, and the signs it writes for italics and for the points of a list. A change starts the editor anew at once.

### Disc copy as QR codes

![The codes on a CD, with the choice of disc and size](docs/media/disc.png)

*Disc copy as QR codes…* in the note menu packs the note into QR codes that lie along a spiral on the data side of a CD, DVD or
Blu-ray disc, from the hub outwards. The codes are repeated until the spiral is full, so a scratch does not lose one. A disc holds
little: about 0.3, 1.3 or 3.5 kB after packing, for squares of 0.45, 0.3 or 0.2 mm. *Very fine*, with squares of 0.1 mm, holds
about 17 kB, but is too small for a photograph taken by hand: it is for reading the picture from the disc
in a drive (*Read codes back* in the disc writer), or from a scan. *Import → Any file as QR codes for a disc…*
does the same for any small file, and so does *QR codes on a disc* in the disc writer.

- **For a CD**, *Write the CD track…* makes a WAV file of 846 MB with a `.cue` file beside it, in about a minute. Burnt as an audio
  CD on a CD-R, the sound is the picture: the codes show on the data side. This part is the CD path of
  [Disc Image Studio](https://github.com/JiaFeiMiao-K-Cat/DiscImageStudio), carried over to TypeScript.
- **For a DVD**, *Write the DVD image…* makes the plain data of a whole disc: a file of 4.7 GB, in some minutes. Burnt as an
  image onto a DVD-R or DVD+R, its texture is the picture. It holds no files, so a computer shows the disc as unreadable, which
  is as it should be. This part is the DVD path of Disc Image Studio (`src/dvdimage/`), carried over to TypeScript.
- **For a Blu-ray**, *Write the Blu-ray image…* makes the plain data of a whole single-layer disc: a file of 25 GB, in about
  twenty minutes. It is burnt as an image onto an empty BD-R, on a drive set to use no spare areas. This part is the Blu-ray
  path of Disc Image Studio (`src/bdimage/`), carried over to TypeScript.
- **Files on the same disc:** with *Add a file…* or *Add a folder…* the disc also holds real files. They lie at the beginning of
  the track, which is the inner part of the disc, as a disc any computer reads; the codes take the ring outside them, shown
  in blue in the dialog. Data and picture cannot lie on the same spot, since what you see *is* the data. Roughly, 100 MB on a
  CD or 1 GB on a DVD take the inner 7 to 10 mm of the ring.
  - A DVD or Blu-ray stays one `.iso` file: the files first, then the picture. It is burnt as an image as before.
  - A CD becomes a data track with the files (`.iso`) and a track of sound with the picture (`.wav`), with a `.toc` list and a
    `.cue` sheet that put the two on one disc. On Linux the disc writer burns the `.toc` with `cdrdao`. The burner of Windows
    cannot write such a disc; there the `.cue` is for a program that burns CUE sheets.
  - The picture is not a file on the disc: it lies after the files, where a computer does not look. *Disc to image* in the
    disc writer copies the whole disc, picture included.
- **Files, codes, or both:** take the tick from *Draw the codes* and only the files are written, as a plain disc of files.
- **Old discs.** What a drive can still do depends on the disc:
  - *A rewritable disc* (CD-RW, DVD±RW, BD-RE) is erased in the disc writer and then written like an empty one.
  - *A disc written in part and never closed* still has free room at its outside. *Use the rest of the disc in the drive* asks
    the drive where the disc goes on, shows the written part in blue and lays the codes on the rest. What is written then holds
    only that rest (for a CD a track of sound with a `.toc` list), with a small `.disc.json` beside it that says for which place
    it was made. The disc writer burns it after what the disc holds (`growisofs -M`, or `cdrdao` for a CD), and refuses when
    the disc in the drive goes on at another place, since the picture would come out twisted there. Linux only.
  - *A full, closed or pressed disc* cannot be changed by any drive: it has no unburnt dye left, or never had any. For these,
    *For an engraver or printer…* saves the codes as an SVG drawing of 120 mm with true sizes, on any ring from 8 to 60 mm from
    the middle, mirrored if wanted, with the edge and the hole of the disc as red hair lines. A laser engraver, a cutter or a
    printer for printable discs puts it on either side.
- **Before a disc is used up**, *Check what was written* reads the finished file back the way the disc will hold it, shows that
  picture and counts the codes in it. For a CD this takes some seconds, for a whole DVD or Blu-ray image a minute or more.
- *Save the picture* gives a PNG of 4000 points, for Disc Image Studio itself or any other use.
- **Reading back:** photograph the disc from straight above and give the photograph to *Import → Restore from QR pages…*. A burnt
  picture is faint under the shine of the disc, so InkMap compares every point with its surroundings before it looks for codes,
  and accepts codes that show light on dark.

### Disc writer

![The disc writer with its tasks](docs/media/disc-writer.png)

*Disc writer* in the sidebar (under *More*) burns CDs, DVDs and Blu-ray discs, and works with disc images:

- **Burn an image:** an `.iso` file onto an empty disc, with a check afterwards that reads the disc back and compares it.
- **Burn files:** files and folders onto a disc that any computer reads.
- **Audio CD:** from `.wav` files in the order of the tracks, or from a `.cue` sheet. The track of *Disc copy as QR codes* is
  burnt here; its dialog has a button that brings it over.
- **QR codes on a disc:** opens the window of *Disc copy as QR codes* for a file you choose, or for the open note.
- **Read codes back:** reads a DVD or Blu-ray with a picture of codes through the drive and gives back the file or note. The
  drive reads the bytes; InkMap draws from them what the disc shows and reads the codes in it, first coarsely and, if codes
  are missing, once more twice as closely. A whole disc takes several minutes. The codes of a CD are in its sound: copy the
  track into a `.wav` file with a program for audio CDs, such as cdparanoia, and choose that file. An `.iso` file of a disc
  is read the same way.
- **Disc to image:** a data disc copied into an `.iso` file. **Make an image:** an `.iso` file from files, without a disc.
- **Look into an image:** the files in an `.iso`, without mounting it. **Erase:** a rewritable disc.

It shows the drive, what it can write, and the disc in it. Before anything is written or erased it shows what will be run
and asks; *Only try it* runs the drive with the laser off. While a task runs there is a progress bar, a *Stop* button and
what the programs print.

- **Images** are made, read from a disc and looked into by InkMap itself (`src/iso.ts`), the same on every system. They are
  ISO 9660 images with Joliet names, which Linux, Windows, macOS and Android read.
- **On Linux** the writing is done by `wodim`, `growisofs` and `cdrdao`, with `dvd+rw-mediainfo`, `dvd+rw-format` and `eject`;
  to use a drive you have to be in the group `cdrom`.
- **On Windows** the burner that is part of Windows (IMAPI2) does the writing, driven through PowerShell. It shows no progress
  while it writes and cannot try a burn without writing.
- **From Android**, or any paired phone or tablet, the disc writer works the drive of the computer InkMap runs on; see below.

### Catalogs

![What a catalog holds, by kind and ending, with its largest files](docs/media/catalogs.png)

*Catalogs* in the sidebar keeps lists of the files on discs, sticks and folders, to search them while they are in a drawer. *New
catalog* reads the names, sizes and dates under a folder, never what is in the files. *Search* finds files by words (all, any,
exact phrase, begins with), kind, size and date in every catalog, shows duplicates, and compares two catalogs. *Explore* walks
through the folders of a catalog, *Statistics* counts by kind and ending and lists the largest files. *Update* lists a device
again. *Devices* keeps the discs, sticks and drives with where each is kept and how much room it has; *Tags* puts a tag on a
folder, and search can be kept to one tag. The last searches are offered again. This is the core of [Katalog](https://github.com/StephaneCouturier/Katalog), carried over to TypeScript; the catalog files
are Katalog's own `.idx` files, so a collection folder of Katalog can be opened as it is.

### Blog

![A post with its properties as fields, its text and how it will read](docs/media/blog.png)

*Blog* in the sidebar is for the posts of a website kept as Markdown files, such as an Astro, Hugo, Jekyll or Eleventy site. Choose
its folder with *Browse…*; InkMap finds where the posts are. The list shows drafts, published and changed posts. A post opens with
its properties as fields (title, summary, date, category, tags, draft), its text, and how it will read. A new post gets the
properties the newest post has. Pictures added or pasted are saved where the site serves them. *Commit…* records the changed posts
and their pictures in Git, and nothing else in the repository; *Publish…* pushes, after asking.

### Book in Typst

![A book in Typst: files, text and compiled pages](docs/media/book.png)

*Book* in the sidebar is for a book written in [Typst](https://typst.app): a folder of `.typ` files with a main file that brings
the chapters together. It shows the files as a tree, the file being written with Typst colouring, and the compiled pages beside
it. The book is compiled a moment after each change (or with Ctrl+Enter); mistakes are listed with file and line, and a click goes
there. *Contents* lists the headings with their pages. *PDF* saves the book or writes it beside the main file. *Commit…* and
*Send…* work as in the blog. The compiler is part of InkMap, so Typst does not have to be installed.

### Linux, Windows and Android

InkMap's server runs on Linux and Windows (`start.sh`, `start.bat`). On Android there are two ways: the app, which keeps
its notes on the device itself (next section), and as before a paired phone or tablet that opens the InkMap of a computer in
its browser or as a web app. The blog, the book, the catalogs and the disc writer reach files outside the
notes, so they are shut for paired devices until you turn on *Blog, book, catalogs and disc writer on paired devices* in
Settings → Devices, on the computer itself. With it on, the phone writes posts and chapters, searches the catalogs, and
starts a burn in the computer's drive; the *Browse…* window then shows the folders of the computer.

What differs between the systems: catalogs list paths with `/` on both, so a collection can move between them; the book's
Typst compiler comes as a ready-made part for Linux and Windows on x64 and arm64; dictation and the visual editor are as
before.

### The Android app

`build-android.sh` (or `build-android.bat`) builds `android/app/build/outputs/apk/debug/app-debug.apk`, an app that works by
itself: no computer, no network. It is InkMap's own window in a web view, and behind it InkMap's own vault code, which runs
inside the app instead of on a server and keeps the notes in the private storage of the app.

- **In the app:** pages and canvases with the pen, links and backlinks, tags, tasks, journal, templates, map, search, history
  and trash, pictures and files in notes, sound recordings, mind maps and state machines, paper copies as QR codes and reading
  them back with the camera, the picture for a disc.
- **Not in the app:** the assistant, dictation, handwriting recognition, the visual editor, encryption, sync, paired devices,
  plugins, blog, book, catalogs and the disc writer. These need InkMap on a computer, and their buttons are left out.
- **Where the notes are:** inside the app's own storage, which other apps cannot read and which is removed when the app is
  uninstalled.
- **Out and in:** the menu at the top of the sidebar has *Save all notes as a zip…*, which opens Android's share sheet: from
  there the zip is saved to the phone's files, sent, or put into a cloud folder. *Bring in notes or files…* takes such a zip
  back, or one exported from InkMap on a computer. Everything else that InkMap saves (PDFs, pictures, QR sheets, attached
  files) goes through the share sheet in the same way.

How it is built: `app/build.mjs` builds the window with a service worker (`app/sw.ts`) that answers the window's requests
through `app/router.ts`. The vault code is used as it is; `app/fs.ts`, `app/path.ts` and `app/crypto.ts` stand in for the
few things of Node it needs. Capacitor wraps the result as an Android project in `android/`.

### Choosing folders and files

Wherever a folder or a file has to be given (notes folder, backups, the speech model, llama.cpp and its models, the blog, the
book) a *Browse…* button opens a window to walk through the folders of the computer InkMap runs on. The path can still be typed.

### Dense style

Settings → Appearance → *Dense, industrial* makes everything small and tight: thin lines, square corners, tools along the top, and the
text of a page at the left edge. It works in light and dark.

### Assistant, skills and MCP

The assistant (Alt+A) answers from your notes, and can sort, summarise and draw. The model can run on this computer
with LM Studio, Ollama or llama.cpp, or be Claude. Other AI programs can use your notes through an MCP server.
See [docs/assistant.md](docs/assistant.md).

### Plugins

Settings → Plugins turns on *Flashcards* (lines written as `question :: answer`) and *Bar chart* (a code block named
`chart`). [docs/plugins.md](docs/plugins.md) explains how to write one, and what protects you.

### PDFs

Drop a PDF on the canvas, or use Insert, and write on it. Its text is searchable. *Export
canvas as PDF* keeps the original pages and adds your ink as vectors; cards are added as
pictures, and anything beside the pages goes on an extra page.

### Handwriting search

Settings → Handwriting downloads a recognition model once (PP-OCRv6 small, 21 MB,
Apache-2.0). After that everything runs offline in your browser. Hungarian letters,
including ő and ű, are in its alphabet. Search ignores accents and forgives small reading
errors. To get text you can edit, select ink and choose *Turn handwriting into text*.

### Encryption

Settings → Encryption encrypts notes, drawings, attachments, history and names with
AES-256-GCM. The key is protected by your password through scrypt.

- **A forgotten password cannot be recovered**, unless you made a recovery key in Settings and still have it.
- The vault locks after 15 minutes without use. Settings changes that.
- It protects the files on disk and on a sync server while the vault is locked. It does
  not protect against someone using your computer while it is unlocked.
- File sizes, the number of files and change times remain visible.
- Older copies in backups, server version history or browser history are not removed.
- The design uses standard building blocks but has not been audited.

### Sync

Settings → Sync connects a WebDAV folder, such as Nextcloud, over HTTPS. Edits to
different lines or different strokes are merged. If both sides changed the same lines,
your version is kept as a conflict copy. A sync that would delete more than half of the
files asks first. Version history and trash stay on each computer.

To join an encrypted vault from a second computer, start with an empty folder:

```bash
npm start -- --vault /path/to/new-folder --no-examples
```

Syncthing and Git also work on the vault folder. Use one method per vault. When Syncthing sets a copy aside because a
note changed on two devices, the sidebar shows it and lets you keep both, choose one or combine the drawings.

## Files

```
Notebook/Note.md         the page
Notebook/Note.ink.json   the canvas
assets/                  images and PDFs
Templates/  Journal/  Skills/   templates, days and weeks, your own skills
.trash/                  deleted notes
.inkmap/                 history, map positions, encryption key file
data/                    everything, when the vault is encrypted
```

Settings for sync and the assistant, with their password and keys in files only you can read, your plugins and the
handwriting model are in `~/.local/share/inkmap`.

## Limits

- Handwriting recognition makes mistakes, more so with joined-up writing. Its makers report
  61% on English handwriting; there is no published figure for Hungarian.
- Password-protected PDFs have to be saved without the password first.
- Reminders need an open InkMap; nothing arrives while it is closed.
- The second note needs a window at least 800 pixels wide, and a note is open in one place at a time. Sound recording and blocks drawn by plugins work in the main pane only.
- Away from the computer, a phone can only write quick notes. Your other notes are not kept on it.
- Ticking a repeating task in the visual editor does not add the next one. Tick it on the page or in the task list.
- State machines have no history states and no states side by side, since CHSM has none. Drawings can be edited in the page, not in cards on
  the canvas, and stand as text inside the visual editor.
- A part of the page written on the canvas is written as Markdown text, not in the visual editor, and the visual editor shows the
  lines that divide the parts as small blocks marked "Kept as written". Turning a card into a part, or back, empties the canvas's undo list.
- A frame in the page is a picture of the canvas, drawn simply: cards as their text, without tables or formulas laid out.
- Dense QR sheets need a sharp print and scan; the camera reads the large codes more easily. Reading a sheet from a PDF takes about ten seconds.
- Books that import packages from Typst Universe have not been tried; the compiler would have to fetch them from the internet.
- QR codes on a disc have not been burnt and photographed yet. What is tested: the codes are read back from the finished track
  as the player's delay would lay it out, and from a made-up photograph that is faint, turned and shiny. Whether the squares of
  0.2 mm come out on a real disc, and how a real photograph reads, is not known. The CD track was not compared byte for byte with
  Disc Image Studio's own, since .NET is not installed here.
- The disc writer has not written a disc yet: the computer it was built on has a drive that only reads. Tested are the commands
  it builds, how it reads the programs' answers, making an image and reading one back (also with the system's own program),
  copying a disc into an image with a file standing in for the drive, and that nothing is written without a drive that can
  write and a clear yes. It cannot mount an image as a drive, and does not copy audio CDs or protected films.
- The Windows side of the disc writer was written without a Windows computer and has never run. Its PowerShell lines are
  tested only for what they contain. On Windows an audio CD is written track at once, which puts two seconds of silence
  before the track; whether the picture of *Disc copy as QR codes* still lands in place that way is not known.
- The Android app was installed on a phone (Android 7, web view of Chrome 119) and checked from inside over USB while its
  screen was locked: notes are created, changed, searched and kept across a full restart, all notes leave as a zip, and a file
  is written for sharing. Not checked there: anything by eye or by finger, the keyboard, the pen, the camera, and the share
  sheet itself. It is a debug build, signed with a debug key: fine for your own phone, not for a store.
- An image holds no file of 4 GiB or more, and no names longer than 103 letters.
- Of Disc Image Studio the CD audio path (two and four tones, dithering) and the DVD path that its own window uses (the fast
  whole-disc writer, with even and fitted track pitch, and the read-back simulation) are carried over, and the Blu-ray path
  for a plain two-tone picture on a disc with even track pitch, with its preview. Not carried over: its Windows burner,
  calibration from photographs, colour and diffraction artwork, the search solvers for single DVD blocks, images with files on
  them, and the Blu-ray presets with a fitted track pitch. The DVD port passes the self-tests of the original with their
  expected values, and the Blu-ray port gives the run counts the original's documentation reports for a whole cluster; none of
  the ports was compared byte for byte with the original's output, since .NET is not installed here.
- For a Blu-ray the codes were not read back from a simulated disc as for CD and DVD: on a test disc small enough to try, the
  tracks lie so far apart that the simulation shows streaks. What is tested there is that the disc would show the drawn
  picture in the right place and the right way round.
- Of Katalog the catalogs, search, duplicates, differences, exploring, statistics, devices and tags are carried over. Its
  history of searches is replaced by InkMap's own short list, and media metadata (length of films, size of pictures) is not read.
- The blog and the book are written on the computer where InkMap runs, not from a paired phone. The first compile of a long book
  takes some seconds, during which InkMap answers nothing else.
- No layers. Recordings are not turned into text. Obsidian plugins do not work.

## Develop

```bash
npm run serve   # server on 4747
npm run dev     # client with live reload, in a second terminal
npm test
npm run build   # typecheck and bundle
```

`server/` is a small Node server that owns the files. In `src/`, `ink.ts`
is pure geometry, `render.ts` draws, `board.ts` is the canvas, `editor.ts` the page,
`map.ts` the map, `ocr.ts` and `pdf.ts` handwriting and PDFs, and `main.ts` ties them together. `server/tools.ts` has the
tools that the assistant (`assistant.ts`, `ai.ts`) and the MCP server (`mcp.ts`) share. `visual.ts` and `roundtrip.ts` hold the visual
editor, which `wysiwyg/` builds and `public/wysiwyg/` hosts. `mindmap.ts` and `machine.ts` hold what the two kinds of drawings mean,
`mindmapui.ts` and `machineui.ts` their editors, and `stage.ts` what these share.
`dates.ts` shows dates and `prefs.ts` lists the settings that go into a file. `proof.ts` in both
folders checks spelling and grammar; it follows the checker of Chrono. `grammar.ts` marks mistakes while you write. `dictate.ts` listens, `spoken.ts` cuts the sound at pauses and tidies the text, and `server/speech.ts` runs the model in a process of its own. `electron/main.js` is the window, `electron/spell.js` its spell check.

## Licence

The source of InkMap is under the MIT licence. The visual editor is not: vscode-markdown-wysiwyg is under GPL-3.0 and CKEditor 5 under
GPL-2.0 or later. A built copy of InkMap that contains the visual editor may only be passed on under the terms of the GPL, version 3.
Built without the submodule, it contains neither.

QR codes are read with [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT; ZXing-C++ is Apache-2.0) and drawn with uqr (MIT). Books are compiled with
[typst.ts](https://github.com/Myriad-Dreamin/typst.ts) (Apache-2.0), which contains Typst (Apache-2.0).

Some files are ports of programs under the GNU General Public License and keep it: `src/cdimage.ts`, `src/dvdimage/` and `src/bdimage/` from
Disc Image Studio (GPL-3.0-or-later, with a delay table from CDImage by arduinocelentano), and `src/katalog.ts` and
`server/katalog.ts` from Katalog (GPL-2.0-or-later). InkMap as a whole, which contains them, may therefore only be passed on under the terms of the GPL, version 3;
its text is in `LICENSES/GPL-3.0.txt`. The other files stay under MIT, and InkMap without these files and the views that
use them is under MIT alone.

The icons are from [Lucide](https://lucide.dev) (ISC licence); `scripts/icons.mjs` copies the ones InkMap uses into `src/icons.ts`.
The font is [Inter](https://rsms.me/inter/) (SIL Open Font Licence). The layout follows AFFiNE; none of its code or pictures is used.

Dictation uses [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache-2.0) and the model Parakeet Redux by Moondream, after NVIDIA's Parakeet TDT 0.6B
v3 (CC-BY-4.0). The model is downloaded only when you ask for it.
