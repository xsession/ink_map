#!/bin/sh
# Builds the editors of the Craft family (WordCraft, GridCraft, DeckCraft, PdfCraft) from the submodules under
# externals/, as web builds that InkMap serves to its own pages. Give the names of the ones to build, or none for all.
#
# Needs: Rust 1.90 or newer, the target wasm32-unknown-unknown (rustup target add wasm32-unknown-unknown) and
# trunk (cargo install trunk --locked). The first build of each fetches its crates and takes a good while.
# Count on 15 to 35 minutes and about 2 GB of build files for each editor, and on trunk fetching two tools of its
# own on the first run (wasm-bindgen, and wasm-opt from the binaryen releases, some 110 MB). They go to the cache
# folder, so set XDG_CACHE_HOME, and TMPDIR, to a disk with room if the home disk is short of it. The finished
# web builds are 40 to 130 MB each.
set -eu
cd "$(dirname "$0")/.."
command -v trunk >/dev/null 2>&1 || { echo "trunk is not installed: cargo install trunk --locked" >&2; exit 1; }
rustup target list --installed 2>/dev/null | grep -q '^wasm32-unknown-unknown$' || { echo "The WebAssembly target is missing: rustup target add wasm32-unknown-unknown" >&2; exit 1; }
[ $# -gt 0 ] || set -- wordcraft gridcraft deckcraft pdfcraft
for app in "$@"; do
  dir="externals/$app/apps/$app-web"
  [ -f "$dir/Trunk.toml" ] || { echo "$dir is not there: git submodule update --init externals/$app" >&2; exit 1; }
  echo "== $app"
  (cd "$dir" && trunk build --release)
  [ -f "externals/$app/dist/web/index.html" ] && echo "$app is built: externals/$app/dist/web"
done
