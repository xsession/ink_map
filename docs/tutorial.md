# Tutorial

Twelve short lessons. The first five are enough to begin; take the others when you need them. The examples are notes about a small herb garden. To
know why things work as they do, read [How InkMap works](how-it-works.md).

| Begin | Go further | Make it yours |
| --- | --- | --- |
| [1. Start](#1-start) | [6. Tasks, and one thing at a time](#6-tasks-and-one-thing-at-a-time) | [10. Settings](#10-settings) |
| [2. Write a page](#2-write-a-page) | [7. Two notes at once](#7-two-notes-at-once) | [11. Phone and tablet](#11-phone-and-tablet) |
| [3. Draw](#3-draw) | [8. Mind maps and state machines](#8-mind-maps-and-state-machines) | [12. Keep it safe](#12-keep-it-safe) |
| [4. Link notes](#4-link-notes) | [9. Tables of notes](#9-tables-of-notes) | |
| [5. Find things again](#5-find-things-again) | | |

## 1. Start

You need Node.js 22.18 or newer.

```bash
./start.sh
```

On Windows, double-click `start.bat`. The first start takes a while, since it builds InkMap. For a browser instead of a window, run
`npm install` and `npm start`, then open http://localhost:4747.

![A note in InkMap: sidebar on the left, the page on the right](media/page.png)

- **Left:** the search field, the button for a new note, and your notes in notebooks, which are folders.
- **Top left of the note:** three small buttons show its *page*, *both* sides, or its *canvas*.
- Notes are files in `~/InkMap`. To use another folder, open Settings → Notes → *Notes folder*.

**Try it:** press **Alt+N** and give your first note a name. A name such as `Garden/Basil` puts it into the notebook *Garden*.

## 2. Write a page

Choose *Edit*, or press **Ctrl+E**, and write. A few signs do the formatting:

| You write | You get |
| --- | --- |
| `# Basil` | a heading |
| `**important**` | **important** |
| `- sand` | a list |
| `- [ ] buy seeds` | a task to tick |
| `#garden` | a tag that groups notes |
| `12*3=` | the result, `36` |

You do not have to learn them: the buttons above the page write them for you, and *Visual* shows the page as it will look while you write. There
is nothing to save; *Saved* appears at the top.

**Grammar while you write.** With a [language model](assistant.md) chosen, switch on Settings → Writing → *Mark grammar mistakes too*.

![Three mistakes in a sentence are marked and fixed one after the other](media/grammar.gif)

A click on a marked place, or **Ctrl+.** there, fixes it. This recording was made with a model of 17 GB running on the same computer; small models find less.

**Dictate.** Hold **Alt+S**, speak, and let go. The text appears at the cursor, with punctuation:

![The key is held, a sentence is spoken, and it appears on the page](media/dictate.gif)

Set it up once in Settings → Writing → *Dictation* (671 MB). The same place lets you choose the microphone and try it. Your voice stays on your computer. For a longer text press the key only briefly, speak, and press
it again at the end. The recording plays a sample of a real voice that comes with the model.

## 3. Draw

Choose *Canvas*. The pen is ready.

![Writing by hand, a rough circle becomes an ellipse, and scribbling deletes a word](media/draw.gif)

1. **Write** anywhere. The canvas has no edge.
2. **Hold still** at the end of a rough line, box or circle, and it becomes a clean one.
3. **Scribble** over ink to delete it.

| Key | Tool | Key | |
| --- | --- | --- | --- |
| P | Pen | Space + drag | move around |
| H | Highlighter | Ctrl + wheel | zoom |
| E | Eraser | 0 | show everything |
| T | Text card | Ctrl+Z | undo |

**A useful habit:** *hold* a key instead of pressing it. Keep E down, rub something out, let go, and you have the pen again.

With a pen display or tablet, the finger moves the canvas and the pen draws. The other end of the pen erases.

## 4. Link notes

Links make a collection of notes useful. There are two ways to make one.

**On a page**, type `[[` and choose:

![Typing two brackets offers the notes; Ctrl+click opens the link](media/links.gif)

**On the canvas**, circle ink and link it:

![Handwriting is circled and linked to a note](media/ink-link.gif)

The button with the chain at the top right shows what links here. **Ctrl+M** opens the map, where each note is a picture of its own drawing:

![The map of the garden notes; a note is dragged to another place](media/map.gif)

Drag a note where you want it. It stays there, and the others make room.

**Try it:** link to a note that does not exist yet, then open the link. InkMap makes the note.

## 5. Find things again

**Ctrl+K** goes to a note by name. The field in the sidebar searches everything, handwriting too:

![Searching for “twice a week” finds a note where it is written by hand](media/search.gif)

For handwriting, download the reading model once (21 MB): Settings → Writing → *Handwriting*. It works on your computer, without sending
anything out.

The button beside the field offers filters. They can be combined: `#garden task:open` finds garden notes with something left to do.

## 6. Tasks, and one thing at a time

Write `- [ ] Water the seedlings @2027-04-02 @every 2 days` in any note. *Tasks* in the sidebar collects them from all notes:

![The list of tasks from all notes, by date](media/tasks.png)

When there is too much of it, choose one:

![Alt+G chooses a task, which stays on top; its step is ticked; Alt+Q keeps a thought for later](media/now.gif)

- **Alt+G** puts one task on top, with its next small step. Steps are tasks indented below it.
- **Alt+Q** puts a thought away for later, without leaving what you are doing.
- **Alt+Z** hides everything but the note.

## 7. Two notes at once

![Shift+click opens a note beside the first, Ctrl+click opens notes in tabs](media/beside.gif)

**Shift+click** opens a note beside the present one, **Ctrl+click** in a tab. You can write in both, and drag the line between them. **Alt+B** closes the second one.

## 8. Mind maps and state machines

Choose *Mind map or state machine* in the bar above the page, or double-click one to edit it.

![Topics are added with Tab and Enter, one is dragged elsewhere](media/mindmap.gif)

**Tab** adds a topic below, **Enter** one beside it. Write `[[Basil]]` in a topic to link a note.

A **state machine** describes something that is always in one of a few states, such as a pump. *Try it* plays it through, which finds mistakes
before you build anything:

![Events are sent to the machine; the present state lights up and the actions are listed](media/machine.gif)

*C code…* makes the files for the [CHSM](https://github.com/xsession/chsm) runtime.

## 9. Tables of notes

Give notes properties, such as `status` or `sun`: *Properties…* in the note menu. Then choose *Insert a table, board or calendar of notes…* there.

![A table of all plants, made from the properties of their notes](media/view.png)

Click a cell to change the note behind it. The same notes can be shown as a board or a calendar, where you drag them from one column or day to another.

## 10. Settings

![Settings, with groups and a search field](media/settings-search.png)

There are five groups. If you do not know where something is, type it: related words work too, so `dictionary` finds the spell check.

Worth a look at first:

- **Look → Appearance:** theme, fonts, text size. *Dense, industrial* makes everything small and tight:

  ![Page and canvas in the dense style, dark](media/dense.png)
- **Writing → Spell check:** tick all languages you write in. Words are marked if none of them knows it.
- **Writing → Shortcuts:** change any key. **Alt+P** lists all commands.

## 11. Phone and tablet

| A note on the phone | A quick note |
| --- | --- |
| <img src="media/phone-note.png" width="260" alt="The canvas of a note on a phone"> | <img src="media/phone-quick.png" width="260" alt="A quick note with text, on a phone"> |

1. On the computer, open Settings → Devices → *Other devices* and turn on access.
2. With the phone, scan the first picture and install the certificate as the page explains.
3. Scan the second picture. The phone is paired.

*Quick note* also works while the computer is off, once InkMap is installed as an app. The note is sent later. Details are in [devices.md](devices.md).

## 12. Keep it safe

- **Made a mistake?** The note menu has the *history* of a note, and deleted notes are in the trash at the bottom of the sidebar.
- **A copy every day:** Settings → Notes → *Backups*. Choose a folder, best on another disk.
- **Encryption:** Settings → Notes → *Encryption*. Make a recovery key and keep it on paper, away from the computer. **Without the password and the
  recovery key nobody can open the notes, not even you.**
- **More than one computer:** Settings → Notes → *Sync* with a WebDAV folder such as Nextcloud.

## 13. Page and canvas as one

![A page on the left; on the canvas its three numbered parts, and a frame that the page shows too](media/interlock.png)

1. Open a note with some text and choose *Canvas* at the top. The page lies there as one note.
2. Press V, click the page, then *In the page → Cut in two…*. Lines appear between its blocks; click one. Now there are two notes,
   numbered 1 and 2, and the page still reads the same.
3. Press T, click an empty spot, write a card, and choose *Canvas only → Show in the page too*. Switch to *Page*: the card's text is
   at the end.
4. Select a drawing and choose *Show this in the page, as a frame*. The page shows the drawing; change it on the canvas and the page
   follows.

## 14. Paper, blog and book

- **On paper:** note menu → *Paper copy as QR codes…* gives a PDF to print. *Import → Restore from QR pages…* reads it back.
- **On a disc:** note menu → *Disc copy as QR codes…* shows the codes on a CD; *Write the CD track…* makes the files to burn.
- **Burning:** *Disc writer* in the sidebar (under *More*): choose a task on the left, the files with *Browse…*, then the button. It shows what it will run and asks first.
- **On a phone by itself:** run `./build-android.sh` and install the APK it names. The app keeps its own notes on the phone.
- **Catalogs:** *Catalogs* in the sidebar (under *More*), *New catalog*, choose a disc or folder. Search works while it is away.
- **Blog:** *Blog* in the sidebar, *Browse…* to the folder of your site, then write. *Commit…* and *Publish…* hand it to Git.
- **Book:** *Book* in the sidebar, *Browse…* to the folder with `main.typ`. Write on the left, the pages follow on the right.

What next? [How InkMap works](how-it-works.md) explains what happens behind all this, and the [README](../README.md) lists everything InkMap can do.
