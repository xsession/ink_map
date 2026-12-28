#!/usr/bin/env bash
# Opens InkMap in its own window. Options go to InkMap, for example: ./start.sh --vault ~/Notes
set -euo pipefail
here="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}" 2>/dev/null || echo "${BASH_SOURCE[0]}")")" && pwd)"

fail() { echo "InkMap: $1" >&2; exit 1; }
command -v node >/dev/null || fail "Node.js is missing. Install version 22.18 or newer from https://nodejs.org"
node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)' || fail "Node.js $(node -v) is too old. Install version 22.18 or newer."

# Paths in the options are meant from where the user is, so change folders only for npm.
if [ ! -d "$here/node_modules/electron" ] || [ "$here/package-lock.json" -nt "$here/node_modules/.package-lock.json" ]; then
  echo "Installing what InkMap needs..."
  (cd "$here" && npm install --no-fund --no-audit)
fi
visual="$here/externals/vscode-markdown-wysiwyg/ckeditor5-build-markdown"
if [ ! -f "$here/dist/index.html" ] || { [ -f "$visual/package.json" ] && [ -n "$(find "$visual/src" "$visual/package.json" -newer "$here/dist/index.html" -print -quit)" ]; } || [ -n "$(find "$here/src" "$here/public" "$here/wysiwyg" "$here/index.html" "$here/package.json" -newer "$here/dist/index.html" -print -quit)" ]; then
  echo "Building InkMap..."
  (cd "$here" && npm run --silent build -- --logLevel warn)
fi

flags=()
if [ "$(uname)" = Linux ] && { [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" = 1 ] || ! unshare -Ur true 2>/dev/null; }; then
  # Ubuntu 24.04 and newer forbid the sandbox to programs they do not know.
  helper="$here/node_modules/electron/dist/chrome-sandbox"
  if [ ! -u "$helper" ]; then
    echo "Note: this system does not allow Electron's sandbox, so InkMap runs without it. See docs/desktop.md." >&2
    flags+=(--no-sandbox)
  fi
fi
export INKMAP_NODE="$(command -v node)"
unset ELECTRON_RUN_AS_NODE
exec node "$here/node_modules/electron/cli.js" ${flags[@]+"${flags[@]}"} "$here" "$@"
