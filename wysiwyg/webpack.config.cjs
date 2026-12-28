// Builds the editor of externals/vscode-markdown-wysiwyg with that project's own settings and tools,
// plus the few parts InkMap needs (entry.js). Nothing inside the submodule is changed.
const path = require('node:path');
const sub = path.resolve(__dirname, '../externals/vscode-markdown-wysiwyg/ckeditor5-build-markdown'), own = path.join(sub, 'node_modules');
const base = require(path.join(sub, 'webpack.config.js'));

module.exports = {
  ...base, mode: 'production', devtool: false, context: sub, entry: path.join(__dirname, 'entry.js'),
  output: { ...base.output, path: path.resolve(__dirname, '../public/wysiwyg') },
  resolve: { alias: { 'visual-editor$': path.join(sub, 'src/ckeditor.js') }, modules: ['node_modules', own] },
  resolveLoader: { modules: [own] },
};
