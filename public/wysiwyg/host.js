// Stands in for VS Code: the editor sends its messages to InkMap and takes on InkMap's colours.
const host = window.frameElement.inkmap, root = document.documentElement, outer = parent.document.documentElement;
window.acquireVsCodeApi = () => ({ postMessage: m => host.message(m), getState: () => null, setState() {} });

const colours = {
  'editor-foreground': '--text', foreground: '--text', 'editorCursor-foreground': '--text', 'editor-background': '--paper', 'editorWidget-background': '--raised',
  'editorHoverWidget-statusBarBackground': '--hover', 'badge-background': '--line', 'editorHoverWidget-foreground': '--faint', focusBorder: '--accent', 'textLink-foreground': '--link',
  'quickInputList-focusBackground': '--hover', 'textBlockQuote-background': '--paper', 'textPreformat-foreground': '--text', 'textCodeBlock-background': '--hover', 
};
function paint() {
  const s = parent.getComputedStyle(outer);
  for (const v of ['--text', '--muted', '--faint', '--paper', '--raised', '--line', '--hover', '--accent', '--link', '--pick', '--pick-text', '--shadow', '--c-yellow']) root.style.setProperty(v, s.getPropertyValue(v));
  for (const [k, v] of Object.entries(colours)) root.style.setProperty('--vscode-' + k, s.getPropertyValue(v));
  root.style.setProperty('--ui', s.getPropertyValue('--ui'));
  const dense = outer.dataset.look === 'dense'; root.dataset.look = outer.dataset.look;
  root.style.setProperty('--vscode-editor-font-family', s.getPropertyValue('--note') || s.getPropertyValue(dense ? '--ui' : '--read'));
  // The width of the column of text; "none" is as wide as the window.
  const wide = s.getPropertyValue('--measure').trim(); if (wide) root.style.setProperty('--measure', wide === 'none' ? '100000px' : wide); else root.style.removeProperty('--measure');
  root.style.setProperty('--vscode-editor-font-size', (dense ? 14 : 16) * (Number(s.getPropertyValue('--size')) || 1) + 'px');
  for (const k of ['selectionBackground', 'inactiveSelectionBackground']) root.style.setProperty('--vscode-editor-' + k, `color-mix(in srgb, ${s.getPropertyValue('--accent')} 25%, transparent)`);
  root.style.colorScheme = s.colorScheme; root.spellcheck = outer.dataset.spell !== 'off';
}
paint();
new MutationObserver(paint).observe(outer, { attributes: true, attributeFilter: ['data-theme', 'data-look', 'data-spell', 'style'] });

// Say so if the editor cannot start; InkMap then shows the page as Markdown.
const failed = why => host.message({ type: 'failed', text: why });
addEventListener('error', e => { if (e.target instanceof HTMLScriptElement) failed('a part of it is missing'); }, true);
new MutationObserver((_, o) => { o.disconnect(); failed('it stopped while starting'); }).observe(document.getElementById('editor-startup-error'), { attributes: true, attributeFilter: ['hidden'] });

// The fonts of InkMap's own page.
const fonts = document.createElement('style');
for (const sheet of parent.document.styleSheets) try { for (const r of sheet.cssRules) if (r instanceof parent.CSSFontFaceRule) fonts.append(r.cssText.replace(/url\("?(?!data:)([^")]+)"?\)/g, (_, u) => `url("${new URL(u, sheet.href ?? parent.location.href)}")`) + '\n'); } catch { /* not ours to read */ }
document.head.append(fonts);

// The editor hands this key to VS Code. A browser pastes plain text by itself if nobody stops it.
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'v') e.stopImmediatePropagation(); }, true);
