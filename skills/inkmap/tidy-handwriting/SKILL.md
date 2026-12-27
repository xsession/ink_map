---
name: tidy-handwriting
description: Turn recognised handwriting into clean typed text on the page. Use when a note is handwritten and the user wants text.
---

# Tidy handwriting

1. `note_read`: `handwriting` has the lines in the order a program read them. It has mistakes, above all in names, numbers and accents.
2. Put the lines into sentences and lists. Correct a word only if the sentence leaves no doubt.
3. Keep the writer's words and language. Do not shorten or improve.
4. Mark what you cannot be sure of: `(?)` after the word. Numbers, dates and names that look odd always get the mark.
5. Add the text with `note_append` under `## Typed`. The ink stays as it is.
6. Tell the user how many places have a mark.

If `handwriting` is empty but the note has strokes, it has not been read yet: Settings › Handwriting › Read all notes now.
