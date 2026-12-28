// Makes public/wysiwyg/ckeditor.js. Does nothing if it is up to date.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), project = path.resolve(here, '../externals/vscode-markdown-wysiwyg'), sub = path.join(project, 'ckeditor5-build-markdown');
const out = path.resolve(here, '../public/wysiwyg'), bundle = path.join(out, 'ckeditor.js');
const run = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: sub, stdio: 'inherit', shell: process.platform === 'win32' && cmd === 'npm' }); if (r.status !== 0) { console.error('The visual editor could not be built.'); process.exit(1); } };

if (!existsSync(path.join(sub, 'package.json'))) console.log('InkMap is built without the visual editor. To add it: git submodule update --init');
else {
  const init = path.join(project, 'src/markdownEditorInitScript.js'), from = [here, path.join(sub, 'src')].flatMap(d => readdirSync(d).map(f => path.join(d, f))).concat(init, path.join(sub, 'package-lock.json'));
  if (!existsSync(bundle) || from.some(f => statSync(f).mtimeMs > statSync(bundle).mtimeMs)) {
    if (!existsSync(path.join(sub, 'node_modules/webpack'))) { console.log('Installing the visual editor’s build tools...'); run('npm', ['ci', '--no-audit', '--no-fund']); }
    console.log('Building the visual editor...');
    run(process.execPath, [path.join(sub, 'node_modules/webpack/bin/webpack.js'), '--config', path.join(here, 'webpack.config.cjs'), '--stats', 'errors-only']);
    // InkMap works offline and asks no other server for anything, fonts included.
    const js = readFileSync(bundle, 'utf8').replace(/@import\s*(?:url\()?\\?["']?https?:\/\/fonts\.googleapis\.com[^;]*;/g, '');
    if (js.includes('fonts.googleapis.com')) { console.error('The visual editor would load a font from the web; wysiwyg/build.mjs must be changed.'); process.exit(1); }
    copyFileSync(init, path.join(out, 'init.js')); copyFileSync(path.join(project, 'LICENSE.txt'), path.join(out, 'LICENSE.txt'));
    writeFileSync(bundle, js);
  }
}
