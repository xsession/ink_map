// The editor of vscode-markdown-wysiwyg, set up for InkMap.
import Plugin from '@ckeditor/ckeditor5-core/src/plugin.js';
import ImageUpload from '@ckeditor/ckeditor5-image/src/imageupload.js';
import TodoList from '@ckeditor/ckeditor5-list/src/todolist.js';
import { turndownService } from '@ckeditor/ckeditor5-markdown-gfm/src/html2markdown/html2markdown.js';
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

// Markdown has no sign for these, so they would be lost; as HTML they stay.
turndownService.keep(['u', 'sub', 'sup']);
// A row of a table is one line of text: line breaks become <br>, and "|" must not start a new cell.
turndownService.addRule('inkmapCell', {
  filter: node => node.matches('td, th') && !node.querySelector('table'),
  replacement: (text, node) => (node.previousElementSibling ? ' ' : '| ') + text.trim().replace(/\|/g, '\\|').replace(/\s*\n\s*/g, '<br>') + ' |',
});

// Sizes, sides and captions of pictures cannot be written in Markdown.
const lost = ['ImageResize', 'ImageStyle', 'ImageCaption'];
MarkdownEditor.builtinPlugins = [...MarkdownEditor.builtinPlugins.filter(p => !lost.includes(p.pluginName)), TodoList, ImageUpload, Uploads];

const c = MarkdownEditor.defaultConfig, row = c.toolbar.items.slice(0, c.toolbar.items.indexOf('-')), known = c.codeBlock.languages.map(l => l.language);
row.splice(row.indexOf('numberedList') + 1, 0, 'todoList');
c.toolbar = { items: [...row, '|', 'readAloud', 'mindmap', '|', 'undo', 'redo'] };
c.image = { toolbar: ['imageTextAlternative'] };
// The editor forgets a language it was not told about.
c.codeBlock.languages = [...c.codeBlock.languages, ...['inkmap', ...new Set(host.languages ?? [])].filter(l => !known.includes(l)).map(language => ({ language, label: language === 'inkmap' ? 'Kept as written' : language }))];

export default MarkdownEditor;
