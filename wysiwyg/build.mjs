// Makes public/wysiwyg/ckeditor.js. Does nothing if it is up to date.
// InkMap works without the visual editor, so a problem here is explained but never stops the rest of the build.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), project = path.resolve(here, '../externals/vscode-markdown-wysiwyg'), sub = path.join(project, 'ckeditor5-build-markdown');
const out = path.resolve(here, '../public/wysiwyg'), bundle = path.join(out, 'ckeditor.js'), made = path.join(sub, 'node_modules/.cache/inkmap/ckeditor.js');

class Problem extends Error { constructor(what, todo) { super(what); this.todo = todo; } }
function run(cmd, args, what, todo) {
  const r = spawnSync(cmd, args, { cwd: sub, stdio: 'inherit', shell: process.platform === 'win32' && cmd === 'npm' });
  if (r.error?.code === 'ENOENT') throw new Problem(`${what}: the program “${cmd}” was not found`, 'Install Node.js together with npm, then run: npm run visual');
  if (r.status !== 0) throw new Problem(`${what} (see the messages above)`, todo);
}
function build() {
  const init = path.join(project, 'src/markdownEditorInitScript.js'), files = d => readdirSync(d).map(f => path.join(d, f));
  const from = [...files(here), ...files(path.join(sub, 'src')), init, path.join(sub, 'package-lock.json'), path.join(sub, 'webpack.config.js')];
  if (existsSync(bundle) && existsSync(path.join(out, 'init.js')) && !from.some(f => statSync(f).mtimeMs > statSync(bundle).mtimeMs)) return;
  if (!existsSync(path.join(sub, 'node_modules/webpack/bin/webpack.js'))) {
    console.log('Installing the build tools of the visual editor. This takes some minutes, once...');
    run('npm', ['ci', '--no-audit', '--no-fund'], 'Its build tools could not be installed', 'Check the internet connection, then run: npm run visual');
  }
  console.log('Building the visual editor...');
  run(process.execPath, [path.join(sub, 'node_modules/webpack/bin/webpack.js'), '--config', path.join(here, 'webpack.config.cjs'), '--output-path', path.dirname(made), '--stats', 'errors-only'], 'Its source could not be bundled', 'Get the version InkMap was made for with: git submodule update --init');
  // InkMap works offline and asks no other server for anything, fonts included.
  const js = readFileSync(made, 'utf8').replace(/@import\s*(?:url\()?\\?["']?https?:\/\/fonts\.googleapis\.com[^;]*;/g, '');
  if (js.includes('fonts.googleapis.com')) throw new Problem('It would load a font from the web', 'Change the line that removes the font in wysiwyg/build.mjs');
  // Put in place in one step, and last, so that a build that was cut short is never taken for a finished one.
  copyFileSync(init, path.join(out, 'init.js')); copyFileSync(path.join(project, 'LICENSE.txt'), path.join(out, 'LICENSE.txt'));
  writeFileSync(bundle + '.part', js); renameSync(bundle + '.part', bundle); rmSync(made, { force: true });
}

if (!existsSync(path.join(sub, 'package.json'))) console.log('InkMap is built without the visual editor. To add it: git submodule update --init');
else try { build(); } catch (e) {
  console.error(`\nThe visual editor could not be built. ${e.message}.\n${e.todo ? e.todo + '\n' : ''}InkMap ${existsSync(bundle) ? 'keeps the visual editor it had' : 'works without it; pages are written as Markdown'}.\n`);
  // Asked for by name, so say that it failed.
  if (process.argv.includes('--strict')) process.exitCode = 1;
}
