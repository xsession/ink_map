# Assistant, skills and MCP server

## Assistant

Open it with **Alt+A** and choose a model in Settings → Assistant.

| Where the model runs | What you need | What leaves this computer |
| --- | --- | --- |
| LM Studio or another server | A server that speaks like OpenAI's: LM Studio, llama.cpp, vLLM | Nothing, if the server is on this computer |
| Ollama | A model that can call tools | Nothing, if the server is on this computer |
| llama.cpp, run by InkMap | The `llama-server` program and a `.gguf` file. InkMap starts it with the first question and ends it with itself. It does not download either | Nothing |
| Claude | A Claude Console account | Your questions and every note Claude reads, also from an encrypted vault |

For Claude, sign in once on this computer, or put an API key in Settings:

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

The default is Claude Opus 5.6, which needs 30-day data retention in your Console organisation. If a safety check stops
an answer by mistake, another Claude model answers instead.

**Save and test** asks the model to use a small tool, since not every model can. Give a local model a context of 16,384
tokens or more. Small models make more mistakes; read what they wrote.

- It sees the open note and can search, read, create, edit, tag and move notes, tick tasks, and draw cards and arrows.
  It cannot delete notes. Changing notes can be switched off in Settings.
- **Undo its changes** takes back what the last question changed, then the one before. Notes changed again since are left alone.
- Click a step, such as *✓ Reads Work/Plan*, to see exactly what was asked and answered.
- The conversation is kept in memory only. It is gone when the vault locks or InkMap stops.
- Text in a note could try to give the model orders. The model is told to ignore that, which is not a guarantee. So its
  tools cannot reach the web, and pictures from the web cannot be written into notes, since loading one could send text out.

Keys and settings are in `~/.local/share/inkmap/ai.json`, readable only by you. The page never gets a saved key back.

## Skills

A skill is a short recipe the model reads before a task. Seven come with InkMap, in [`skills/inkmap`](https://github.com/xsession/ink_map/tree/main/skills/inkmap).
Choose one with **Skills** or type `/draw-a-map` before your question.

A note in the `Skills` folder is a skill of your own:

```markdown
---
description: Write the weekly mail to the team. Use when I ask for the weekly mail.
---

1. Read this week's journal notes.
2. Write at most eight sentences, starting with what is finished.
```

The assistant follows skills like your own words, so look at the `Skills` folder of a vault you got from somebody else.

## MCP server

Other AI programs can use the same tools and skills. The server speaks MCP over standard input and output.

Claude Code:

```bash
claude mcp add inkmap -- node /path/to/ink_map/server/mcp.ts --vault ~/InkMap
```

LM Studio:

```bash
node server/mcp.ts --vault ~/InkMap --install lmstudio
```

Hermes Agent, which also gets the skills:

```bash
node server/mcp.ts --vault ~/InkMap --install hermes
```

Any other program, as an entry for `mcpServers`:

```bash
node server/mcp.ts --vault ~/InkMap --config
```

- `--install` keeps the rest of the program's settings and a copy of the old file beside it. `--home` gives another folder.
- `--read-only` leaves out every tool that changes notes.
- An encrypted vault works only while InkMap is running and unlocked. If it does not run on port 4747, add `--port`.
- What the other program does with your notes, such as sending them to a cloud model, is up to that program. Version history can undo its changes.

| For | Tools |
| --- | --- |
| Knowing how | `skill`, `vault_info` |
| Finding and reading | `notes_list`, `notes_search`, `note_read`, `tasks_list` |
| Changing | `note_create`, `note_append`, `note_edit`, `note_rewrite`, `note_tags`, `note_move`, `task_set` |
| Canvas | `canvas_map`, `card_edit` |
