---
name: study-cards
description: Make question and answer lines for InkMap's flashcards from notes. Use when the user wants to learn or be tested on something.
---

# Study cards

InkMap's Flashcards plugin reads every line written as `question :: answer`.

1. Read the notes with `note_read`. Use only what is in them; if something seems wrong, say so instead of correcting it silently.
2. One fact for each card. The question must make sense alone, without the note beside it.
3. The answer is short: a word, a number, one sentence.
4. Do not ask what can be answered with yes or no, and do not give the answer away in the question.
5. Five to twenty cards for one note. Add them with `note_append` under the heading `## Cards`:

```
## Cards

- capital of Hungary :: Budapest
- unit of electric charge :: coulomb
```

Tell the user that Flashcards has to be on under Settings › Plugins.
