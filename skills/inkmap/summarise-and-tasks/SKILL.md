---
name: summarise-and-tasks
description: Summarise a note or several, and turn decisions and promises in them into tasks with due dates. Use for meeting notes, long pages and handwritten pages.
---

# Summarise and find tasks

1. `note_read` every note concerned, to the end: while the answer has `more`, read on with `from`.
2. Write the summary in the language of the note: first one sentence with the point, then at most five bullets. Names, numbers and dates exactly as in the note.
3. A task is something a person has to do. Write it as `- [ ] verb and object @date`. Give a date only if the note has one; work out "next Friday" from the note's date, not from today, if the note is dated.
4. Do not invent an owner, a date or a decision. List what is unclear as a question.
5. If the user asked for it in the note: `note_append` with the headings `## Summary` and `## Tasks`. Do not repeat tasks that are already there (`tasks_list` with the folder shows them). Otherwise answer in the conversation and offer to add it.
