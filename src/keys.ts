export type ActionId = 'switcher' | 'commands' | 'page' | 'map' | 'new' | 'replace' | 'table' | 'tasks' | 'today' | 'journal' | 'tag' | 'assistant' | 'lock' | 'record' | 'dictate' | 'marked' | 'stamp' | 'focus' | 'beside' | 'other' | 'tabnext' | 'tabprev' | 'tabclose' | 'tabback' | 'tabnew' | 'now' | 'thought' | 'next' | 'flip'
  | 'select' | 'pen' | 'marker' | 'eraser' | 'shape' | 'card' | 'connect' | 'room' | 'laser' | 'fit' | 'duplicate';
/** `canvas` actions work only on the canvas; the rest work everywhere. */
export const ACTIONS: { id: ActionId; label: string; key: string; canvas?: true }[] = [
  { id: 'switcher', label: 'Go to or create a note', key: 'Ctrl+K' }, { id: 'commands', label: 'All commands', key: 'Alt+P' }, { id: 'new', label: 'New note', key: 'Alt+N' }, { id: 'today', label: 'Today’s note', key: '' }, { id: 'journal', label: 'Journal calendar', key: '' },
  { id: 'map', label: 'Map', key: 'Ctrl+M' }, { id: 'tasks', label: 'Tasks', key: '' }, { id: 'page', label: 'Edit or read the page', key: 'Ctrl+E' }, { id: 'flip', label: 'Switch between page and canvas', key: 'Alt+E' },
  { id: 'replace', label: 'Find and replace in all notes', key: 'Ctrl+Shift+F' }, { id: 'table', label: 'Insert a table', key: 'Alt+T' }, { id: 'tag', label: 'Add or remove a tag', key: '' }, { id: 'assistant', label: 'Ask the assistant', key: 'Alt+A' }, { id: 'lock', label: 'Lock an encrypted vault', key: '' },
  { id: 'dictate', label: 'Dictate: hold the key and speak', key: 'Alt+S' }, { id: 'record', label: 'Record sound, or stop', key: 'Alt+R' }, { id: 'marked', label: 'Marked', key: '' }, { id: 'stamp', label: 'Insert date and time', key: 'Alt+Shift+D' }, { id: 'focus', label: 'Only the note, full screen', key: 'Alt+Z' },
  { id: 'beside', label: 'Open a note beside, or close it', key: 'Alt+B' }, { id: 'other', label: 'Go to the other pane', key: 'Alt+O' }, { id: 'tabnew', label: 'Open a note in a new tab', key: 'Alt+Shift+T' }, { id: 'tabnext', label: 'Next tab', key: 'Alt+PageDown' }, { id: 'tabprev', label: 'Earlier tab', key: 'Alt+PageUp' }, { id: 'tabclose', label: 'Put this tab away', key: 'Alt+W' }, { id: 'tabback', label: 'Take back the last tab put away', key: 'Alt+Shift+W' },
  { id: 'now', label: 'Choose what to do now', key: 'Alt+G' }, { id: 'thought', label: 'Keep a thought for later', key: 'Alt+Q' }, { id: 'next', label: 'Leave a next step in this note', key: 'Alt+J' },
  { id: 'select', label: 'Select', key: 'V', canvas: true }, { id: 'pen', label: 'Pen', key: 'P', canvas: true }, { id: 'marker', label: 'Highlighter', key: 'H', canvas: true }, { id: 'eraser', label: 'Eraser', key: 'E', canvas: true },
  { id: 'shape', label: 'Shape', key: 'S', canvas: true }, { id: 'card', label: 'Text card', key: 'T', canvas: true }, { id: 'connect', label: 'Connect cards', key: 'C', canvas: true }, { id: 'room', label: 'Make room between lines', key: 'I', canvas: true },
  { id: 'laser', label: 'Laser pointer', key: 'L', canvas: true }, { id: 'fit', label: 'Fit everything', key: '0', canvas: true }, { id: 'duplicate', label: 'Duplicate the selection', key: 'Ctrl+D', canvas: true },
];
type Press = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'> & { getModifierState?(k: string): boolean };

/** A key press as text, such as "Ctrl+Shift+F". Empty while only modifiers are down. */
export function combo(e: Press): string {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'Dead', 'Process', 'Unidentified', 'CapsLock'].includes(e.key)) return '';
  // AltGr types characters on many keyboards but reports Ctrl and Alt.
  const typed = e.getModifierState?.('AltGraph'), one = [...e.key].length === 1, key = e.key === ' ' ? 'Space' : one ? e.key.toUpperCase() : e.key;
  const letter = one && e.key.toLowerCase() !== e.key.toUpperCase();
  return `${!typed && (e.ctrlKey || e.metaKey) ? 'Ctrl+' : ''}${!typed && e.altKey ? 'Alt+' : ''}${e.shiftKey && (letter || !one) ? 'Shift+' : ''}${key}`;
}

const FIXED = /^(Space|Escape|Enter|Tab|Delete|Backspace|[1-6]|(Shift\+)?Arrow\w+|Alt\+[1-9]|Ctrl\+(Shift\+)?Z|Ctrl\+[YACXVS])$/, BROWSER = /^(Ctrl\+(Shift\+)?[NTW]|F(5|11|12)|Alt\+(F4|Arrow(Left|Right)))$/;
/** Why an action cannot have this key, or an empty text. */
export function allowed(key: string, canvas: boolean): string {
  if (FIXED.test(key)) return `${key} has a fixed use in InkMap`;
  if (BROWSER.test(key)) return `The browser keeps ${key} for itself`;
  return key && !canvas && [...key].length === 1 ? 'Add Ctrl or Alt, so it does not trigger while you type' : '';
}
export class Keys {
  private own: Partial<Record<ActionId, string>> = {};
  private store: Pick<Storage, 'getItem' | 'setItem'>;
  constructor(store: Pick<Storage, 'getItem' | 'setItem'>) {
    this.store = store;
    try { const v = JSON.parse(store.getItem('inkmap.keys') ?? '{}'); for (const a of ACTIONS) if (typeof v[a.id] === 'string') this.own[a.id] = v[a.id]; } catch { /* use the defaults */ }
  }
  get(id: ActionId): string { return this.own[id] ?? ACTIONS.find(a => a.id === id)!.key; }
  /** " (P)" for a tooltip, or nothing if the action has no key. */
  hint(id: ActionId): string { const k = this.get(id); return k && ` (${k})`; }
  private find(key: string) { return key ? ACTIONS.find(a => this.get(a.id) === key)?.id ?? null : null; }
  action(e: Press): ActionId | null {
    const k = combo(e);
    // Shift may already be down to draw a straight line when a tool key is pressed.
    return this.find(k) ?? (/^Shift\+.$/u.test(k) ? this.find(k.slice(6)) : null);
  }
  /** Returns why a key cannot be used, or null once it is set. An empty key switches the shortcut off. */
  set(id: ActionId, key: string): string | null {
    const a = ACTIONS.find(a => a.id === id)!, taken = this.find(key);
    const no = allowed(key, !!a.canvas); if (no) return no;
    if (taken && taken !== id) return `${key} is already used for “${ACTIONS.find(a => a.id === taken)!.label}”`;
    if (key === a.key) delete this.own[id]; else this.own[id] = key;
    this.store.setItem('inkmap.keys', JSON.stringify(this.own));
    return null;
  }
  reset() { this.own = {}; this.store.setItem('inkmap.keys', '{}'); }
}
