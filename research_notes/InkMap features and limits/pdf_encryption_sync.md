# PDF annotation, encryption at rest and sync for InkMap (state: 27 December 2026)

"Local test" means run for these notes on Node 24.22.1 / Vite 8.4.6 with a one-page generated PDF. "Source" links are default-branch code, not tagged releases.

## PDF import, annotation and export

### Takeaway
Use `pdfjs-dist` 6.5.438 to render and extract text, and `@cantoo/pdf-lib` 2.11.1 with `fontkit` 3.1.1 to export. Store the original PDF once, unchanged, beside the note; keep ink in `Note.ink.json` with a page reference.

### Cited Findings
**Versions and licences**

| Package | Version | Date | Licence |
|---|---|---|---|
| [pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist) | 6.5.438 | 2026-11-01 | Apache-2.0 |
| [pdf-lib](https://www.npmjs.com/package/pdf-lib) | 1.17.1 | 2021-11-06 | MIT |
| [@cantoo/pdf-lib](https://www.npmjs.com/package/@cantoo/pdf-lib) | 2.11.1 | 2026-09-15 | MIT |
| [@pdf-lib/fontkit](https://www.npmjs.com/package/@pdf-lib/fontkit) | 1.1.1 | 2022 | MIT |
| [fontkit](https://www.npmjs.com/package/fontkit) | 3.1.1 | 2026-12-15 | MIT |
| [mupdf](https://www.npmjs.com/package/mupdf) | 1.28.6 | 2026-11-09 | AGPL-3.0-or-later |

- Original pdf-lib was last pushed in July 2024 — [GitHub](https://github.com/Hopding/pdf-lib); the Cantoo fork on 23 December 2026 — [GitHub](https://github.com/cantoo-scribe/pdf-lib).

**Security**
- CVE-2026-16633 (high): affects 5.6.83 up to, not including, 6.2.108. A malicious PDF runs JavaScript in the host page when `enableScripting` is true and CSP does not restrict scripts. Workaround: `enableScripting: false` or a CSP — [GHSA-hq66-cqwq-w95j](https://github.com/advisories/GHSA-hq66-cqwq-w95j)

**Assets and CSP**
- The package ships `cmaps/` (1.7 MB), `standard_fonts/` (820 KB), `wasm/` (1.4 MB) and `iccs/`. The matching options are `cMapUrl`, `standardFontDataUrl`, `wasmUrl`, `iccUrl`, each with a trailing slash — [package](https://www.npmjs.com/package/pdfjs-dist?activeTab=code)
- An optional rendering worker, `pdf.renderer.min.mjs`, is enabled through `GlobalWorkerOptions.rendererSrc` — [package](https://www.npmjs.com/package/pdfjs-dist?activeTab=code)
- If WebAssembly fails, JBIG2 and JPEG 2000 decoding falls back to JavaScript modules imported from `wasmUrl` — [package](https://www.npmjs.com/package/pdfjs-dist?activeTab=code)
- `'wasm-unsafe-eval'` permits WebAssembly without general `eval`. Workers follow the CSP on *their own* script response, except `blob:`/`data:` workers, which inherit — [MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy)

**How other apps store PDF pages**
- Xournal++: each page background holds a PDF page number. The PDF is an absolute or normalised path, or an attached copy saved as `<name>.xopp.bg.pdf` — [source](https://github.com/xournalpp/xournalpp/blob/master/src/core/control/xojfile/SaveHandler.cpp)
- Rnote: converts each page to SVG (default) or bitmap and embeds it in the document — [vector source](https://github.com/flxzt/rnote/blob/main/crates/rnote-engine/src/strokes/vectorimage.rs), [default](https://github.com/flxzt/rnote/blob/main/crates/rnote-engine/src/engine/import.rs)
- Saber: stores an asset index plus page index (`pdfi`); since format 19, assets are separate files (`note.sbn2.0`) — [image source](https://github.com/saber-notes/saber/blob/main/lib/components/canvas/image/pdf_editor_image.dart), [format history](https://github.com/saber-notes/saber/blob/main/lib/data/editor/editor_core_info.dart)

**Local test results** (packages linked above)
- Under InkMap's current CSP (`default-src 'self'`, no wasm permission), both workers imported with Vite `?url` loaded, and the page rendered with an embedded font and no CSP violations. `WebAssembly.compile` on the page was blocked.
- "Árvíztűrő tükörfúrógép ŐŰ" in DejaVu Sans exported and extracted correctly using `fontkit` 3.1.1 with `subset: true` (6.7 KB file). `@pdf-lib/fontkit` 1.1.1 crashed when subsetting this font and worked only unsubsetted (429 KB).
- `drawSvgPath` with opacity and Multiply blending rendered correctly as a vector highlighter stroke.

### Inferences
**Bundling**
```ts
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
```
- Copy the four asset folders to `/pdfjs/<version>/`. Serve `.mjs` as `text/javascript` and `.wasm` as `application/wasm`.
- Set `script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'` on the page *and* worker response. With WebAssembly blocked, the JavaScript fallback should work (untested).
- Keep `enableScripting` and `enableXfa` false. Set `maxImageSize` and file/page limits.

**Rendering**
- Use `getViewport({ scale: zoom * devicePixelRatio })`. CSS-scale the old bitmap during a pinch, then re-render. Cancel stale `RenderTask`s, render visible pages plus one either side, and cap canvas area (tile above it).
- Keep ink on a separate canvas in PDF points, so zoom never changes stored coordinates. Handle rotation and CropBox offsets.

**Search**: cache per-page `getTextContent()` by PDF SHA-256. Scans need OCR.

**Export**: load the original with pdf-lib, draw each `perfect-freehand` outline as a filled path, embed a bundled font. Built-in PDF fonts cannot encode ő/ű. Flattened paths are not editable annotations; ink JSON stays the source. Always write a new file.

**Storage**: `Note.assets/<sha256>.pdf`, with `{pdf, sha256, page, width, height, rotation}` per page.

### Gaps
- No test with encrypted, damaged, very large, CJK, JBIG2 or JPEG 2000 PDFs, and none in Firefox or Safari.
- [@pdfme/pdf-lib](https://www.npmjs.com/package/@pdfme/pdf-lib) 6.2.8 (MIT) is another maintained fork; not compared.

## Encryption at rest

### Takeaway
Offer an optional whole-vault mode: a random vault key wrapped by an Argon2id-derived key, with AES-256-GCM per file, all native in Node 24. Per-note encryption leaks titles and risks plaintext in indexes and backups.

### Cited Findings
**What others do**
- Joplin: notes use AES-256-GCM in 64 KB chunks (files 128 KB); the master key is wrapped using PBKDF2-SHA-512 at 220,000 iterations — [source](https://github.com/laurent22/joplin/blob/dev/packages/lib/services/e2ee/EncryptionService.ts). A password change re-encrypts keys, not content — [spec](https://joplinapp.org/help/dev/spec/e2ee/). IDs, parent IDs, `updated_time`, item type and share ID stay readable — [source](https://github.com/laurent22/joplin/blob/dev/packages/lib/models/BaseItem.ts)
- Obsidian Sync: AES-256-GCM with scrypt; device, upload time and the encrypted-path-to-content mapping are visible to the server, and identical files give identical hashes — [Obsidian](https://obsidian.md/help/sync/security).
- Cryptomator: scrypt key wraps two random 32-byte master keys with AES Key Wrap — [architecture](https://docs.cryptomator.org/security/architecture/). Content uses 32 KiB GCM chunks with random 12-byte nonces; associated data is chunk number plus header nonce. Names use AES-SIV — [vault format](https://docs.cryptomator.org/security/vault/)
- Notesnook: XChaCha20-Poly1305 per item, Argon2, separate data key; predictable salt (fixed value plus email); parameters not found — [Notesnook](https://notesnook.com/help/how-is-my-data-encrypted)
- Meld Encrypt: v3 uses PBKDF2-SHA-512 at 220,000 — [source](https://github.com/meld-cp/obsidian-encrypt/blob/main/src/services/CryptoHelperFactory.ts). Filenames, paths and hints stay readable, and old plaintext backups are not erased — [docs](https://github.com/meld-cp/obsidian-encrypt/blob/main/docs/encryption-and-security.md)

**Parameters**
- OWASP minimum Argon2id: 19 MiB, t=2, p=1. scrypt: N=2^17, r=8, p=1. PBKDF2: 600,000 with SHA-256 or 220,000 with SHA-512 — [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
- RFC 9106's lower-memory recommendation: Argon2id, 64 MiB, t=3, p=4, 128-bit salt, 256-bit output — [RFC 9106](https://www.rfc-editor.org/rfc/rfc9106.txt)
- Random-nonce GCM is limited to 2^32 encryptions per key — [NIST](https://csrc.nist.gov/pubs/sp/800/38/d/r1/iprd)

**Node 24**
- `crypto.argon2()` / `argon2Sync()` arrived in 24.7.0. `scrypt` defaults to N=16384 and `maxmem` 32 MiB. AES-GCM, GCM-SIV and AES key wrap are supported — [Node docs](https://nodejs.org/docs/latest-v24.x/api/crypto.html)
- Local timings ([API](https://nodejs.org/docs/latest-v24.x/api/crypto.html)): Argon2id 19 MiB/2/1, 38 ms; 64 MiB/3/4, 86 ms; 256 MiB/3/4, 419 ms; scrypt N=2^17, 406 ms, needing a higher `maxmem`.

### Inferences
**Recommended format**
1. `vault.json`: version, KDF name and parameters, 16-byte random salt, wrapped key.
2. Password key: Argon2id, 256 MiB, t=3, p=4, 32 bytes. Fall back to 64 MiB on small machines, never below OWASP's minimum. Bound stored parameters so a tampered file cannot exhaust memory.
3. Random 32-byte vault key, wrapped with AES-256-GCM; bind the version and KDF parameters as associated data. A password change rewrites only this wrapper. If the old password leaked, a new vault key and full re-encryption are needed.
4. Per write: random 32-byte salt, file key = HKDF-SHA256(vault key, salt, `inkmap/file/v1`), random 12-byte nonce, 16-byte tag. A fresh key per write removes the 2^32 concern.
5. Associated data: format version, vault ID, stable note ID, file role (`md`, `ink`, `asset`), chunk number and final-chunk flag. Do not bind the path, or renames break. Set `authTagLength: 16` explicitly on decrypt.
6. Chunk PDFs so range reads work.
7. Offer a generated recovery key as a second wrapper.

**Pitfalls**
- Titles leak through `Note.md`: use random IDs as filenames and an encrypted title/folder index. Files are then no longer readable Markdown, so keep this opt-in with decrypted export.
- Search index, thumbnails, PDF text cache and sync base copies: memory only, or encrypted likewise.
- Old plaintext remains in Git history, Syncthing versions, server trash and SSD blocks.
- File sizes, counts and times still leak. GCM does not detect replacement by an older valid file.
- Only an unlocked client can merge encrypted conflicts.
- An unlocked server holds the key: this protects a stolen disk or sync host, not a compromised running machine. Add auto-lock.
- `package.json` allows Node >=22.18, but Argon2 needs >=24.7: raise `engines` or store a scrypt variant.

### Gaps
- The proposed format is an unaudited design.

## Sync

### Takeaway
Build WebDAV first, with a local base snapshot, `If-Match` writes and visible conflict copies. Support Syncthing and Git by tolerating external edits and detecting conflicts, not by embedding either.

### Cited Findings
**Existing algorithms**
- Joplin infers WebDAV deletions by comparing listings with known items, aborting at 90% or more — [source](https://github.com/laurent22/joplin/blob/dev/packages/lib/file-api.ts)
- Joplin three-way merges when it has a stored base, otherwise creates a conflict note — [source](https://github.com/laurent22/joplin/blob/dev/packages/lib/services/synchronizer/utils/handleConflictAction.ts)
- Remotely Save compares local, remote and previous-sync records by modification time and size. Conflict options include keep newer, keep larger and "smart conflict"; a percentage guard (default fallback 50) stops mass changes — [source](https://github.com/remotely-save/remotely-save/blob/master/pro/src/sync.ts). Its merge uses node-diff3 on small Markdown files — [source](https://github.com/remotely-save/remotely-save/blob/master/pro/src/conflictLogic.ts). That `pro` folder is PolyForm Strict, so do not copy it — [licence](https://github.com/remotely-save/remotely-save/blob/master/LICENSE)

**Server behaviour**
- Nextcloud (sabre/dav): checks preconditions before every method. Wrong `If-Match` gives 412, as does a missing resource; `If-None-Match: *` gives 412 if the file exists. Comparison is an exact string match — [source](https://github.com/nextcloud/3rdparty/blob/master/sabre/dav/lib/DAV/Server.php)
- Nextcloud usually uploads to a `.part` file, then renames — [source](https://github.com/nextcloud/server/blob/master/apps/dav/lib/Connector/Sabre/File.php).
- Apache: marks an ETag weak (`W/`) when the file changed less than one second before the request — [source](https://github.com/apache/httpd/blob/trunk/server/util_etag.c). `If-Match` requires strong comparison, so that ETag yields 412 — [source](https://github.com/apache/httpd/blob/trunk/modules/http/http_protocol.c). PUT writes a temporary file, then renames — [source](https://github.com/apache/httpd/blob/trunk/modules/dav/fs/repos.c)
- Syncthing names conflicts `<name>.sync-conflict-<date>-<time>-<modifiedBy>.<ext>`; copies then sync as ordinary files — [docs](https://docs.syncthing.net/users/syncing.html)

**Authentication**
- Basic authentication must not be used for WebDAV without a secure connection — [RFC 4918 §20.1](https://www.rfc-editor.org/rfc/rfc4918#section-20.1)
- Nextcloud documents app passwords for WebDAV over Basic — [docs](https://docs.nextcloud.com/server/latest/developer_manual/client_apis/WebDAV/basic.html). Login Flow v2 issues one per device — [docs](https://docs.nextcloud.com/server/latest/developer_manual/client_apis/LoginFlow/index.html)

**Libraries**
- [`webdav`](https://www.npmjs.com/package/webdav) 5.12.1 (MIT) depends on [`fast-xml-parser`](https://www.npmjs.com/package/fast-xml-parser) (5.12.2, MIT), which had repeated 2026 advisories, including critical [CVE-2026-25896](https://github.com/advisories/GHSA-m7jm-9gc2-mpf2). The latest found is fixed in 5.12.1 — [GHSA-7cfw-w2rf-f3jc](https://github.com/advisories/GHSA-7cfw-w2rf-f3jc)
- [`isomorphic-git`](https://www.npmjs.com/package/isomorphic-git) 1.46.0 (MIT) had several file-write advisories in November 2026; use at least 1.38.8 — [GHSA-pvh8-4vwp-j58p](https://github.com/advisories/GHSA-pvh8-4vwp-j58p)

### Inferences
**Base state**: outside the synced folder, per account and path: base content hash, remote ETag, size, last sync time, plus a copy of base Markdown and ink.

| Local vs base | Remote vs base | Action |
|---|---|---|
| same | changed | download |
| changed | same | PUT with `If-Match` |
| changed | changed | same hash: update base; otherwise merge or conflict copy |
| deleted | same | DELETE with `If-Match` |
| same | deleted | move local to trash |
| deleted / changed | changed / deleted | keep the changed version |
| new | absent | PUT with `If-None-Match: *` |

- **412**: re-read and re-run the decision; never retry blindly. For a weak ETag, wait over a second and PROPFIND again. If still weak or missing, warn that writes are unprotected; test support at setup.
- **ETags**: treat as opaque. After PUT, use the returned ETag; if absent, PROPFIND, and GET to verify the hash.
- **Merging**: [node-diff3](https://www.npmjs.com/package/node-diff3) 4.0.0 (MIT) for Markdown. Merge ink by stroke ID; if one stroke changed on both sides, keep both copies. Name copies `Note (conflict <date> <device>).md`.
- **Pairs are not atomic**: WebDAV cannot commit `.md` and `.ink.json` together. Upload assets, then ink, then Markdown; store a shared revision ID in both and flag mismatches. Locally: write temporary file, fsync, rename.
- **Mass deletion**: stop and ask above 50%, and whenever the remote root is missing or empty. Never delete after an incomplete listing.
- **Listing**: use recursive `Depth: 1` PROPFIND, as servers may refuse `infinity`. Reject `..`, hrefs outside the base, and case/Unicode name clashes.
- **Dependencies**: Node `fetch` covers the HTTP methods. Parse XML with an updated, namespace-aware fast-xml-parser and reject DOCTYPE.
- **Auth**: Basic over HTTPS only, app passwords, no credentials across redirects. Skip Digest at first; Node `fetch` does not implement it.
- **Credentials on Linux**: prefer Secret Service via `secret-tool` (not installed here, though GNOME keyring is). Fallback: a mode-0600 file under `~/.config/inkmap`, labelled as plaintext or wrapped by the vault key. Never in the vault or browser storage.
- **Git**: call system `git` through `execFile` with argument arrays; never auto-resolve ink JSON. PDFs bloat history.
- **Syncthing**: watch the folder, ignore `.syncthing.*.tmp`, surface `*.sync-conflict-*`, keep caches outside the vault.

### Gaps
- Server behaviour comes from source reading, not live tests. nginx, Synology and other WebDAV servers were not checked.
