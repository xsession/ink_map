# Reference: files and limits

Where InkMap keeps things, and what it does not do. What it does is in the [manual](manual.md).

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
