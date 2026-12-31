# How InkMap works

This page explains the ideas, so that you can tell what InkMap will do before it does it. To learn the steps, take the [tutorial](tutorial.md).
The diagrams of strokes, handwriting, the map and corrections are computed by InkMap's own code.

1. [The parts](#1-the-parts) · 2. [A note is two files](#2-a-note-is-two-files) · 3. [Ink](#3-ink) · 4. [Saving](#4-saving) ·
5. [Links and the map](#5-links-and-the-map) · 6. [Reading handwriting](#6-reading-handwriting) · 7. [Search](#7-search) ·
8. [Drawings that are text](#8-drawings-that-are-text) · 9. [The visual editor](#9-the-visual-editor) · 10. [Spelling and grammar](#10-spelling-and-grammar) ·
11. [Dictation](#11-dictation) · 12. [The assistant](#12-the-assistant) · 13. [Encryption](#13-encryption) · 14. [Sync](#14-sync) · 15. [Other devices](#15-other-devices)

## 1. The parts

![A window talks to a small server on your computer, which alone reads and writes the notes folder. Phone, WebDAV server and language model are optional.](media/parts.svg)

InkMap is a small server and a window. The **server** owns the files: nothing else reads or writes your notes, and it makes one change after the
other, so two changes never mix. The **window**, a browser or the desktop app, shows and edits them.

Three rules follow from this:

- **Your folder is the truth.** There is no database that could disagree with it. Change a file with another program, and InkMap shows the change
  when you come back to its window.
- **It is yours alone at first.** The server answers only this computer. Everything drawn dashed is off until you turn it on.
- **Secrets are kept apart.** Passwords and keys are in `~/.local/share/inkmap`, never in the notes folder, so sharing or
  syncing the notes does not share them.

## 2. A note is two files

```
Garden/Herb garden.md         the page: Markdown
Garden/Herb garden.ink.json   the canvas: ink, cards, pictures
```

![The page on the left, the canvas of the same note on the right](media/both.png)

Page and canvas are two sides of one note, with one name. A note may have only one of them. The page is ordinary Markdown that any editor opens.
The canvas is a list of items in JSON:

| Item | What is kept |
| --- | --- |
| stroke | tool, colour by name, width, and the points: `x, y, pressure, x, y, pressure…` |
| shape | kind, place, size, colour |
| card, picture, PDF page, note | place and size, and the text or the name of the file |
| connector | the two items it joins, not a place, so it follows them; and, where set, the kind of line, its heads, the sides it is fixed to and what is written on it |

Colours are kept as names such as `blue`, not as numbers. That is why ink stays readable when you change from light to dark: each theme has its
own blue.

## 3. Ink

![Points from the pen, an outline around them, and the filled letter](media/stroke.svg)

A pen reports its place and pressure many times a second. InkMap keeps those points and works out the rest while drawing: an outline that is wider
where you pressed harder, filled with smooth curves. Because the points are kept and not a picture, ink stays sharp at any zoom, can be
recoloured, and can be cut. A mouse or finger has no pressure, so there the width follows the speed.

![An eraser cuts a stroke into two; a rough ellipse becomes a clean one](media/erase-and-shape.svg)

- **Rubbing out** removes the points under the eraser. What is left becomes two strokes.
- **Clean shapes**: when the pen rests for about half a second, InkMap measures how far your line lies from a straight line, a box and an
  ellipse. The nearest wins, if it is near enough. If none is, your drawing stays as it is.
- **Scratching out** needs a tight zigzag: at least four turns across most of its width, and mostly over the ink it is to delete. Writing
  does not turn that way.

Taking something back works the same for all of these: Ctrl+Z.

## 4. Saving

![After a pause the window sends the text and the version it is based on. If the file is still that version it is replaced, otherwise both stay.](media/saving.svg)

There is no Save button to remember. Half a second after your last word or stroke the window sends the change, along with a fingerprint of
the version you started from. The server compares it with the file:

- **Still the same:** the file is replaced. The old version goes to the history first, at most one every ten minutes, and the last 60 are kept.
- **Changed meanwhile** by another program, device or sync: InkMap does not guess. It leaves the file alone and saves yours as a second note with
  “conflict” in its name.

If a save fails, InkMap says so once, keeps your writing in the window and tries again every three seconds. If the server refuses for a reason that will not
change, it stops trying and tells you to copy your text.

New text is written to a second file, which takes the place of the old one only when it is complete. A power cut leaves you the old version or
the new one, not half of each.

## 5. Links and the map

`[[Basil]]` on a page is a link, and so is ink that you circled and linked. InkMap reads all notes and turns the links around, which is how a
note knows what points to it. Rename a note, and the links to it are rewritten.

![Linked notes pull each other, all notes push each other, and where both are equal a note rests](media/map-forces.svg)

The map has no plan of its own. Linked notes pull each other like springs, all notes push each other like magnets, and the picture settles where
the two are equal. So notes that belong together end up near each other. **A note you drag is pinned** and keeps its place; the rest arrange
themselves around it.

![The map: each note is a picture of its own drawing](media/map.png)

## 6. Reading handwriting

![Strokes are grouped into lines, each line is drawn as a small picture, and a neural network reads it](media/reading.svg)

After you download the model once (21 MB), handwriting is read in your own browser. Nothing is sent anywhere.

1. **Lines.** Strokes that stand side by side and overlap in height belong to one line. Dots and accents join the nearest one.
2. **Reading.** Each line is drawn evenly, dark on white, 48 pixels high, and a small neural network reads it.
3. **Remembering.** The text is kept with the canvas, with a mark that depends on the strokes. Only lines that changed are read again.

Drawings come out as unsure text and are left out. Expect mistakes, more so with joined-up writing: this is meant for finding, not for copying.

## 7. Search

Search compares words in lower case and without accents, so `arviz` finds `árvíz`. For typed text a word must be there. Handwriting may be misread, so
there a word may differ by one letter, or by two if it is longer than seven. Words to leave out (`-word`) must match exactly: a misread word should not
hide a note.

Names count most, then typed text, then handwriting; among equals the note changed last comes first.

## 8. Drawings that are text

![A state machine in a page](media/machine.png)

A mind map is an indented list, and a state machine is a few indented lines:

````markdown
```statemachine
machine pump
[*] -> resting
state resting
  entry / valve_close()
  DRY [has_water()] -> watering
```
````

The picture is worked out from the text every time. So search finds the words in it, links inside a mind map work, versions can be compared line by line, and the note is still
readable without InkMap. Only the places of boxes are added, after an `@`.

*Try it* runs the machine by the rules of [CHSM](https://github.com/xsession/chsm): an event goes to the innermost state first, and
if that has no answer, to the state around it. Leaving and entering run the `exit` and `entry` actions on the way.

## 9. The visual editor

![Each block of the page is compared before and after; only changed blocks are written anew](media/visual-editor.svg)

Editors that show a page as it will look tend to rewrite the whole file. InkMap cuts the page into blocks and compares them. Only a block you
changed is written anew; the others keep every letter, space and sign. What the visual editor would lose is shown as
*Kept as written*.

## 10. Spelling and grammar

These are two different things:

| | Spell check | Grammar |
| --- | --- | --- |
| Knows | words, one at a time | whole sentences |
| Works with | dictionaries | the model chosen for the assistant |
| Your text | stays on this computer | goes to that model, which may be on this computer |
| Several languages | a word is right if one of them knows it | the model follows the language of each sentence |

![You wrote a sentence, the model returns it corrected, and InkMap works out three single corrections](media/grammar.svg)

Language models are good at writing a sentence correctly and bad at saying where the mistake was. So InkMap asks only for the corrected text and finds the
differences itself. That also protects your notes: links, code, tags and dates are compared too, and a change to them is thrown away. If the answer is
another text instead of a corrected one, all of it is.

Checking while you write reads only the paragraphs you change, two seconds after you stop, and never a note with its own password.

## 11. Dictation

![Sound is cut at pauses, a model on this computer writes each piece down, and the text is put at the cursor](media/dictation.svg)

While you hold the key, the window listens for pauses. What counts as a pause is measured against the background noise of the last minutes, not against a fixed
loudness, so a microphone that is set very quiet works as well; such sound is made louder before it is recognised. After one it sends the piece before it to InkMap's server on your computer, so most of a long
text is written down before you have finished. If you do not pause for twenty seconds, it cuts at the quietest moment, which may be inside a word.

The model runs in a process of its own. It is large, so it is loaded when you press the key, while you speak your first sentence, and dropped
half an hour after the last. From a slow disk loading can take up to a minute; what you say meanwhile is kept. The sound is only held in memory.

Cleaning up is a second step with a language model, and language models like to answer, shorten or translate. So InkMap compares the result with what you
said: with too many new words, or too few of yours, it is thrown away and you get your own words.

## 12. The assistant

![The model asks for tools, InkMap runs them and returns the result, until the model answers](media/assistant.svg)

A language model cannot open files. It can only ask, and InkMap decides what is possible. The model says “search for basil”, InkMap searches and
returns the result, and so on until there is an answer. Every step can be opened and read, and *Undo its changes* takes back what it wrote.

A note could contain text that tries to give the model orders, for instance on a web page you clipped. No instruction prevents that for
certain. So the limits are in the tools and not in the instructions: there is none that deletes a note or reaches the web.

## 13. Encryption

![Password and recovery key each open a copy of the vault key, from which a new key is made for every write](media/keys.svg)

Your notes are encrypted with a random **vault key**, not with your password. The password only opens a locked copy of that key. This has
three effects:

- **Changing the password is quick**, since no note has to be encrypted again. Somebody who already had the old key file and the old password could still
  open the notes, though.
- **A recovery key is possible**: it opens a second copy.
- **Guessing is slow.** Each attempt takes 128 MB of memory and noticeable time, by design.

Each write gets a key of its own, made from the vault key and a new random value. Names are encrypted like the content. What
stays visible is the number of files, their size, and when they changed.

**What it does not do:** it protects files that lie on a disk or a server. It does not protect against somebody at your unlocked computer.
The design uses standard parts but nobody independent has checked it.

## 14. Sync

![This computer and the server are each compared with what both had after the last sync](media/sync.svg)

With only two versions one cannot tell whether a line was added here or deleted there. So InkMap remembers a third: what both sides had after the
last sync. Compared with that, each change has one meaning, and changes in different lines, or to different strokes, can be put together.

If a sync would delete more than half of the files, it stops and asks. An empty server after a mishap therefore does not empty your computer.

## 15. Other devices

![A phone first trusts the certificate, then sends a code once, then gets a key of its own](media/devices.svg)

A website proves who it is through a company that vouches for it. Nobody vouches for a computer at home, so InkMap makes its own certificate and
you compare the fingerprint once. After that the connection is encrypted, and a code that works once turns the phone into a known device. Take
a device off the list and its key stops working at once.

More in [devices.md](devices.md).

## 16. Page and canvas are one note

![A page on the left; on the canvas its three numbered parts, and a frame that the page shows too](media/interlock.png)

The page of a note is one text file. To let it lie on the canvas in pieces, InkMap divides it by lines that say only
`<!-- note:id -->`; a reader of the Markdown file does not see them. Everything before the first such line is part 1, and each
line begins the next part. The canvas keeps, for every part, only where it lies and how wide it is. So the page stays one
readable file, and the canvas stays a list of things with places.

From this follow the rules you see: the page shows the parts in the order of the file, whatever their places on the canvas;
a number on each part tells that order; cutting a part writes one more such line; and a card that is "shown in the page"
gives its text to the file and becomes a part. A frame is a rectangle with a name. The page holds only a pointer to it,
`![[#^id]]`, and draws what lies inside the frame each time it is shown, so it cannot go stale.

## 17. Notes on paper and on discs

A note is packed (zlib), written as letters (Base64) and cut into pieces. Each piece becomes one QR code that also says
which piece it is and how many there are, so the codes can be read in any order and a missing one can be named. This is the
format of Repo2QR, so its tools read InkMap's sheets.

![The codes drawn on a disc, and the track of a loosely wound disc with dark and light bytes where the codes are](media/disc-track.svg)

A disc is one long spiral of bytes. Where each byte lies follows from the radii of the disc and the length of the track. To
put a picture there, InkMap goes along the track and asks, for every byte, whether the picture is dark or light at that spot,
and writes a byte that the laser burns into a darker or a lighter stretch. A CD player shifts the bytes of each frame by
different amounts before they reach the disc, so the bytes are shifted the other way first. On a DVD and a Blu-ray the drive
also scrambles the data and adds error correction, which InkMap works out backwards so that what ends up on the disc is the
wanted pattern. These three paths are carried over from Disc Image Studio.

Files and a picture can share a disc, but not a spot: what is seen is the data itself. The track begins at the inside, so the
files are written first and take an inner ring, and the picture is worked out for the place where it then begins, since on a
DVD and a Blu-ray every sector is scrambled by its number. On a CD the files are a data track, two seconds of nothing follow
as the standard asks, and then comes the track of sound that is the picture.

The same steps run backwards give a check that needs no disc: the finished file is read, every byte is put where the disc
will hold it, and the codes are looked for in that picture. If they are all there, the file is right, and only the burning
itself is left to go wrong.

Reading back is done from a photograph. A burnt picture differs from the disc around it only slightly, and the shine of the
disc is far stronger. So every point of the photograph is compared with its surroundings: darker than them becomes black,
lighter becomes white, and the shine, which changes slowly, drops out. Because every code is repeated around the spiral, a
scratch or a reflection over one copy leaves another.

## 18. Blog, book and catalogs

These three views work on folders outside the notes, each in the way its files are meant.

![A post with its properties as fields, its text and how it will read](media/blog.png)

A **blog** is a folder of Markdown posts of a site generator. The properties at the top of a post are read as a list and
written back the way the post writes them, so a change of one field changes one line. *Commit* hands only the posts and their
pictures to Git; *Publish* pushes.

![A book in Typst: files on the left, the text in the middle, the compiled pages on the right](media/book.png)

A **book** is a folder of Typst files. A Typst compiler runs inside InkMap's server and keeps what it has worked out, so
after the first run only what changed is compiled again, in a fraction of a second. Mistakes come back with file and line.

![What a catalog holds, by kind and ending, with its largest files](media/catalogs.png)

A **catalog** is the list of the files on a disc or stick: names, sizes and dates, in one text file. Search, duplicates and
statistics work on these lists, so the devices can stay in a drawer. The files are Katalog's own, and its collections open as
they are.

## 19. Writing discs

![The disc writer with its tasks](media/disc-writer.png)

InkMap makes disc images itself: an image is a file laid out as a disc is, with two lists of names (a strict one that every
system reads, and one with the names as they are). Writing an image onto a disc is left to the programs that know drives:
on Linux `wodim` and `growisofs`, on Windows the burner that is part of Windows. Before anything is written or erased InkMap
shows what it will run and asks, because a disc that can be written once is used up either way.

## 20. The Android app

![On a computer a server stands between the window and the notes folder; in the app a service worker does, with the same vault code](media/app.svg)

On a phone there is no server to start. The app is InkMap's window in a web view, and the requests the window would send to
a server are caught by a service worker inside the app. That worker runs the same vault code as the server. The vault only
ever asks for a handful of things from its surroundings (read a file, write it, list a folder, a check sum), and in the app
those are answered from the private storage of the app instead of a disk. What needs more than that, such as a language
model or a drive, is left out of the app.
