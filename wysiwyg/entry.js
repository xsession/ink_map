// The editor of vscode-markdown-wysiwyg, set up for InkMap.
import Plugin from '@ckeditor/ckeditor5-core/src/plugin.js';
import ImageUpload from '@ckeditor/ckeditor5-image/src/imageupload.js';
import TodoList from '@ckeditor/ckeditor5-list/src/todolist.js';
import { turndownService } from '@ckeditor/ckeditor5-markdown-gfm/src/html2markdown/html2markdown.js';
import Notification from '@ckeditor/ckeditor5-ui/src/notification/notification.js';
import FileRepository from '@ckeditor/ckeditor5-upload/src/filerepository.js';
import MarkdownEditor from 'visual-editor';

/** InkMap leaves what the editor needs from it on the frame's element. */
const host = window.frameElement?.inkmap ?? {};

class Uploads extends Plugin {
  static get requires() { return [FileRepository]; }
  init() {
    this.editor.plugins.get(FileRepository).createUploadAdapter = loader => ({ upload: async () => ({ default: await host.upload(await loader.file) }), abort() {} });
  }
}

// What was set under Settings, Visual editor.
const set = host.set ?? {};
// The sign for italics: InkMap's own editor uses the star.
turndownService.options.emDelimiter = set.em === '_' ? '_' : '*';
if (['-', '*', '+'].includes(set.bullet)) turndownService.options.bulletListMarker = set.bullet;
// Markdown has no sign for these, so they would be lost; as HTML they stay.
turndownService.keep(['u', 'sub', 'sup']);
// A row of a table is one line of text: line breaks become <br>, and "|" must not start a new cell.
turndownService.addRule('inkmapCell', {
  filter: node => node.matches('td, th') && !node.querySelector('table'),
  replacement: (text, node) => (node.previousElementSibling ? ' ' : '| ') + text.trim().replace(/\|/g, '\\|').replace(/\s*\n\s*/g, '<br>') + ' |',
});

/** What InkMap changes in the behaviour of the editor. */
class Manners extends Plugin {
  init() {
    const { editor } = this;
    // The editor's own answer to a problem is a bare alert of the browser. InkMap has already told about a failed upload.
    editor.plugins.get(Notification).on('show:warning', (evt, data) => { evt.stop(); if (!evt.name.endsWith(':upload')) host.message?.({ type: 'notice', text: String(data.message?.message ?? data.message) }); }, { priority: 'high' });
    // The project binds this key to a command that does not exist, which throws.
    editor.keystrokes.set('Ctrl+Shift+Alt+B', (_, cancel) => { editor.execute('blockQuote'); cancel(); }, { priority: 'high' });
  }
}

// Sizes, sides and captions of pictures cannot be written in Markdown, and neither can merged cells.
// And what was turned off in the settings.
const lost = ['ImageResize', 'ImageStyle', 'ImageCaption', ...(set.autoformat === false ? ['Autoformat'] : []), ...(set.office === false ? ['PasteFromOffice'] : [])];
MarkdownEditor.builtinPlugins = [...MarkdownEditor.builtinPlugins.filter(p => !lost.includes(p.pluginName)), TodoList, ImageUpload, Uploads, Notification, Manners];

const c = MarkdownEditor.defaultConfig, known = c.codeBlock.languages.map(l => l.language);
// InkMap's own bar above the page has the tools; see `tools` in src/main.ts.
c.toolbar = { items: [] };
c.image = { toolbar: ['imageTextAlternative'] };
c.table = { contentToolbar: ['tableColumn', 'tableRow'] };
c.placeholder = 'Write here. Start a line with # for a heading, - for a list or [ ] for a task.';
// The editor forgets a language it was not told about.
c.codeBlock.languages = [...c.codeBlock.languages, ...['inkmap', ...new Set(host.languages ?? [])].filter(l => !known.includes(l)).map(language => ({ language, label: language === 'inkmap' ? 'Kept as written' : language }))];

export default MarkdownEditor;
