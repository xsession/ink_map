# Writing a plugin

A plugin is a folder with two files. Put it in `~/.local/share/inkmap/plugins/my-plugin/` and turn it on
in Settings → Plugins. The folder name has lower-case letters, numbers and hyphens. The two in
[`plugins/`](https://github.com/xsession/ink_map/tree/main/plugins) are complete examples.

```json
{ "name": "Word count", "version": "1.0.0", "description": "Counts words.", "permissions": ["read"] }
```

```js
// main.js
inkmap.command('count', 'Count the words of this note', async () => {
  const path = await inkmap.current();
  if (!path) return;
  const { md } = await inkmap.notes.read(path);
  await inkmap.toast(`${md.split(/\s+/).filter(Boolean).length} words`);
});
```

`permissions` may have `read` (see notes) and `write` (change them). If a later version asks for more, the
plugin is off until the user turns it on again.

| Call | What it does | Needs |
| --- | --- | --- |
| `command(id, name, run)` | Adds a command to *All commands* | |
| `panel(name, draw)` | Adds a panel; `draw(body)` runs each time it opens | |
| `openPanel()` | Shows the panel | |
| `block(name, render)` | Draws code blocks with this name; `render(code)` returns SVG text | |
| `on('open' \| 'save', run)` | Runs with the path of the note | read |
| `current()` | Path of the open note, or null | read |
| `notes.list()` | Path, tags, links and number of tasks of every note | read |
| `notes.read(path)` | `{ path, md, rev, cards, handwriting }` | read |
| `notes.search(text)` | Paths and snippets | read |
| `notes.create(path, md)` | Makes a note and returns its path | write |
| `notes.write(note)` | Saves a note from `read` with its `md` changed. If it changed meanwhile, the answer has `conflict`, the path of a copy | write |
| `insert(md)` | Adds text to the open page | write |
| `place(items)` | Adds cards, strokes and shapes to the open canvas | write |
| `open(path)`, `toast(text)`, `ask(question, value)` | Opens a note, shows a message, asks for a line of text | |
| `load()`, `save(value)` | One value the plugin remembers in this vault, at most 2 MB | |
| `theme` | Current colours, such as `theme.text` and `theme.blue`; also CSS variables in the panel | |

All calls except `theme` and `on` return a promise.

## What protects the user

A plugin runs in a sandboxed frame without an origin. It cannot reach the page, cookies, files or the
network, and everything above goes through checked messages. The chart's SVG is shown as an image, so nothing
in it can run. Plugins are never loaded from the vault, so a synced or shared vault cannot bring code along.

This is not a perfect barrier. A plugin can use up processor time and freeze the page; one that froze it while
loading is skipped the next time. A plugin with `write` can damage notes, which version history can undo. Install
only plugins you trust. Obsidian plugins do not work in InkMap.
