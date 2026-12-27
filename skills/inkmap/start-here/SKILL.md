---
name: start-here
description: How InkMap's notes work and which skill fits which task. Read this first when you are new to InkMap.
---

# Working with InkMap

A note has a **page** (typed Markdown) and a **canvas** (handwriting, text cards, shapes, arrows, pictures). Either can be empty.
Notes live in folders, called notebooks. The path of a note is `Notebook/Name`, without `.md`.

## Order of steps

1. `vault_info` for today's date, the notebooks, the tags and the templates.
2. `notes_search` or `notes_list` to find notes. Never guess a path.
3. `note_read` before you change a note or say what is in it.
4. Make the change with the smallest tool that does it: `note_edit` or `note_append` before `note_rewrite`.
5. Tell the user what you did and link the notes: `[[Notebook/Name]]`.

## How things are written

| What | How |
|---|---|
| link to a note | `[[Name]]`, or `[[Notebook/Name]]` if two notes share the name |
| tag | `#work` or `#work/plans` in the text; `note_tags` keeps tags in the page's properties |
| task | `- [ ] text`, with a due date as `@2026-12-31` |
| maths | `$x^2$`, or `$$` around a block |
| journal | one note a day, `Journal/2026-12-31`; one a week, `Journal/2026-W53` |
| template | a note in `Templates/` |
| the user's own skill | a note in `Skills/` |

## Rules

- `handwriting` is what a program read from the ink. It has mistakes. Say so when an answer depends on it.
- Tools never delete a note. If a note should go, tell the user which one.
- `ok: false` means that nothing was changed. Read `error` and do what it says.

## Which skill

| Task | Skill |
|---|---|
| sort notes into notebooks, add tags and links | `organise-notes` |
| shorten a text, or find what has to be done | `summarise-and-tasks` |
| show how ideas belong together on the canvas | `draw-a-map` |
| look back at days or a week | `review-the-week` |
| questions to learn from | `study-cards` |
| turn handwriting into clean text | `tidy-handwriting` |
