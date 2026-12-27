---
name: review-the-week
description: Look back over the journal and recent notes: what happened, what is still open, what comes next. Use for a weekly or daily review.
---

# Review the week

1. `vault_info` gives today's date. A week runs from Monday to Sunday.
2. `notes_list` with folder `Journal`, and once without a folder and with `days: 7` for what else changed. Read the ones of this week.
3. `tasks_list`: what is late, what is due in the next seven days.
4. Write, in the user's language:
   - **Done**: at most five bullets, each with a link to its note
   - **Open**: late tasks first, with their dates
   - **Next**: at most three things, taken from the notes and tasks. Do not make up goals.
5. If the user wants to keep it, put it into the note of the week, `Journal/YYYY-Www`: `note_append` if it exists, else `note_create`.

Days without a note are normal. Do not comment on them.
