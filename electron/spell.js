// Spell check in the window. It is off until switched on, because Chromium fetches a dictionary for each language from Google.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { app, ipcMain, Menu, session } from 'electron';

const MAC = process.platform === 'darwin';
/** `trusted` says whether a message comes from InkMap's own page. */
export function spelling(trusted) {
  const s = session.defaultSession, file = path.join(app.getPath('userData'), 'spelling.json'), known = s.availableSpellCheckerLanguages, ready = new Set(), failed = new Set();
  const clean = v => ({ on: v?.on === true, languages: Array.isArray(v?.languages) ? [...new Set(v.languages.filter(l => typeof l === 'string' && /^[\w-]{2,20}$/.test(l)))].slice(0, 12) : [] });
  // "de-AT" is checked with "de" if there is no dictionary of its own.
  const usable = list => [...new Set(list.map(l => (known.includes(l) ? l : known.find(k => k === l.split('-')[0]))).filter(Boolean))];
  const active = () => { const own = usable(now.languages); return own.length ? own : usable([...app.getPreferredSystemLanguages(), 'en-US']).slice(0, 12); };
  let now, waiting = [];
  try { now = clean(JSON.parse(readFileSync(file, 'utf8'))); } catch { now = clean(null); }
  const tell = () => { waiting = waiting.filter(f => !f()); };
  s.on('spellcheck-dictionary-initialized', (_, l) => { ready.add(l); failed.delete(l); tell(); });
  s.on('spellcheck-dictionary-download-failure', (_, l) => { ready.delete(l); if (failed.has(l)) return; failed.add(l); apply(); tell(); });
  const apply = () => {
    // With one dictionary missing Chromium marks nothing at all, so go on with the others.
    const use = active().filter(l => !failed.has(l)), on = now.on && (MAC || use.length > 0);
    if (!MAC) s.setSpellCheckerLanguages(on ? use : []);
    s.setSpellCheckerEnabled(on);
  };
  apply();
  const state = () => { const all = now.on && !MAC ? active() : []; return { ...now, system: MAC, known, active: all.filter(l => ready.has(l)), failed: all.filter(l => failed.has(l)), loading: all.filter(l => !ready.has(l) && !failed.has(l)) }; };
  ipcMain.handle('inkmap-spell', async (e, want) => {
    if (!trusted(e.senderFrame)) throw new Error('Not allowed.');
    if (want === undefined) return state();
    now = clean(want); failed.clear();
    writeFileSync(file, JSON.stringify(now)); apply();
    // Answer once every dictionary is here or has failed, but do not wait for long.
    await new Promise(ok => { const done = () => !state().loading.length; if (done()) return ok(); waiting.push(() => { if (!done()) return false; ok(); return true; }); setTimeout(ok, 15000); });
    return state();
  });
}

/** Right click on text: corrections, and the usual commands of the clipboard. */
export function textMenu(page) {
  page.on('context-menu', (_, p) => {
    if (!p.isEditable && !p.selectionText.trim()) return;
    const word = p.isEditable && p.misspelledWord, line = { type: 'separator' };
    Menu.buildFromTemplate([
      ...(word ? [...(p.dictionarySuggestions.length ? p.dictionarySuggestions.slice(0, 8).map(t => ({ label: t, click: () => page.replaceMisspelling(t) })) : [{ label: 'No suggestions', enabled: false }]), line,
        { label: `Add “${word}” to the dictionary`, click: () => page.session.addWordToSpellCheckerDictionary(word) }, line] : []),
      ...(p.isEditable ? [{ role: 'cut', enabled: p.editFlags.canCut }] : []), { role: 'copy', enabled: p.editFlags.canCopy }, ...(p.isEditable ? [{ role: 'paste', enabled: p.editFlags.canPaste }, line, { role: 'selectAll', enabled: p.editFlags.canSelectAll }] : []),
    ]).popup();
  });
}
