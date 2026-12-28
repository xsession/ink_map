@echo off
rem Opens InkMap in its own window. Options go to InkMap, for example: start.bat --vault D:\Notes
setlocal
set "HERE=%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo InkMap: Node.js is missing. Install version 22.18 or newer from https://nodejs.org
  goto failed
)
node -e "const [a, b] = process.versions.node.split('.').map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)"
if errorlevel 1 (
  echo InkMap: This Node.js is too old. Install version 22.18 or newer.
  goto failed
)

rem Install again when package-lock.json is newer than what is installed.
node -e "const f = require('fs'), t = p => { try { return f.statSync(process.env.HERE + p).mtimeMs } catch { return 0 } }; process.exit(t('node_modules/electron/package.json') && t('node_modules/.package-lock.json') >= t('package-lock.json') ? 0 : 1)"
if errorlevel 1 (
  echo Installing what InkMap needs...
  pushd "%HERE%"
  call npm install --no-fund --no-audit
  if errorlevel 1 ( popd & goto failed )
  popd
)

rem Build again when a source file is newer than the last build.
node -e "const f = require('fs'), h = process.env.HERE; let made = 0; try { made = f.statSync(h + 'dist/index.html').mtimeMs } catch {} const v = 'externals/vscode-markdown-wysiwyg/ckeditor5-build-markdown/src'; const all = [h + 'index.html', h + 'package.json', ...(f.existsSync(h + v) ? [h + v, ...f.readdirSync(h + v).map(x => h + v + '/' + x)] : []), ...['src', 'public', 'wysiwyg'].flatMap(d => f.readdirSync(h + d, { recursive: true }).map(x => h + d + '/' + x))]; process.exit(all.some(x => f.statSync(x).mtimeMs > made) ? 1 : 0)"
if errorlevel 1 (
  echo Building InkMap...
  pushd "%HERE%"
  call npm run --silent build -- --logLevel warn
  if errorlevel 1 ( popd & goto failed )
  popd
)

set "ELECTRON_RUN_AS_NODE="
node "%HERE%node_modules\electron\cli.js" "%HERE%." %*
if errorlevel 1 goto failed
exit /b 0

:failed
pause
exit /b 1
