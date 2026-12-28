# InkMap in a window of its own

| System | Start |
| --- | --- |
| Linux, macOS | `./start.sh` |
| Windows | double-click `start.bat` |

You need Node.js 22.18 or newer. The first start installs Electron and builds InkMap, so it takes some minutes.

Options are the same as for `npm start`:

```bash
./start.sh --vault ~/Notes --port 4800
```

- Without `--vault` the window opens the folder chosen in Settings → Notes folder.
- If InkMap already runs with the same vault, the window uses that server.
- If the port is taken by something else, the next free one is used.
- Closing the window saves the last changes and stops the server that the window started.
- Spell check is off until you turn it on in Settings → Spell check, for any languages at once. The dictionary of each is fetched from
  Google once; your text is not sent. On a Mac the languages of the system are used. Right-click a marked word for corrections.
- The page may use the microphone, full screen, the clipboard and notifications, nothing else. Links to websites open in your browser.

## “Runs without the sandbox” on Linux

Ubuntu 24.04 and newer do not let unknown programs use the sandbox that Electron wants, so `start.sh` turns it off and says so.
InkMap only shows its own page from your computer, and plugins and the visual editor stay in their own restricted frames. The sandbox is still
a second wall worth having. To get it, let the helper that comes with Electron run as root, which needs an administrator:

```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox
```

```bash
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

The disk must allow such programs: a disk mounted with `nosuid`, or one formatted for Windows, does not. Repeat it after Electron is
updated. `npm start` with a normal browser does not have this question at all.
