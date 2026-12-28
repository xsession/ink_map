# How to build the missing OneNote-like features offline

State: 28 December 2026. npm versions, dates and licences were read from the npm registry that day; model sizes come from Hugging Face file listings. Effort (S/M/L) and items under "Inferences" are my judgement. Nothing was installed or run, so no speed was measured here.

**Three cross-cutting facts**

- Plain-HTTP LAN pages have no microphone, camera, screen capture, async clipboard write or `crypto.subtle`. File inputs still work.
- Each canvas stroke already has an optional `at` (ms since 1970) in the app's `src/types.ts`. Audio links and replay can build on it.
- The bundled OCR has only the *recognition* half (`server/model.ts`). Photos need a *detection* model too (9.9 MB).

| Feature | Recommended | Effort |
|---|---|---|
| Audio + ink sync | MediaRecorder, chunks appended by the server, remux with Mediabunny | M |
| Transcription | Whisper via Transformers.js, or native whisper.cpp from Node | M–L |
| Read aloud | speechSynthesis, `localService` voices only | S |
| Screen clip / camera scan | getDisplayMedia / file input + own 4-corner warp | S / M |
| Picture and scan OCR | Add PP-OCRv6 small detection | M |
| Office printouts | Installed LibreOffice, isolated | M |
| Calculator / table formulas | Small own parser | S / M |
| Ink to math | Optional Texo download, after a trial | M–L |
| Web clipper | Extension with localhost host permission | M |
| OneNote import | Rust parser compiled to WASM; PDF as fallback | L |
| Note password | Per-note encrypted envelope | M–L |
| Page size, print / replay | CSS `@page` + existing PDF export / stroke `at` | M / S |

## Audio recording synced with ink and text

### Takeaway
Record with MediaRecorder in short chunks, let the server append them, then remux to add duration and seeking. Link by time: store each recording's start and match it with stroke times.

### Cited Findings
- MediaRecorder: Chrome 47, Firefox 25, Safari 14.1 — [MDN compat data](https://github.com/mdn/browser-compat-data/blob/main/api/MediaRecorder.json)
- On insecure pages `navigator.mediaDevices` is `undefined`; localhost counts as secure — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- Chrome can record MP4 since 126 — [Addpipe](https://blog.addpipe.com/duration-in-mp4-files-produced-by-chrome-safari/). It writes fragmented MP4, and chunk sizes follow fragments, not the requested timeslice — [same](https://blog.addpipe.com/duration-in-mp4-files-produced-by-chrome-safari/)
- Since Chrome 140, *unchunked* WebM has a duration. Chunked WebM has neither duration nor Cues (the seek index); Chrome never writes Cues (checked at Chrome 148) — [Addpipe](https://blog.addpipe.com/duration-in-webm-videos-produced-by-chrome/)
- `ffmpeg -i in.webm -c copy -cues_to_front 1 out.webm` repairs this without re-encoding — [Addpipe](https://blog.addpipe.com/duration-in-webm-videos-produced-by-chrome/)
- Mediabunny 1.66.8 (MPL-2.0, 15 Dec 2026) is [on npm](https://www.npmjs.com/package/mediabunny); it reads and writes WebM, MP4 and Ogg, from about 5 kB gzipped when tree-shaken — [README](https://github.com/Vanilagy/mediabunny). It copies media data when possible instead of re-encoding — [guide](https://mediabunny.dev/guide/converting-media-files). Its `appendOnly` option harms duration and seeking, so leave it off — [guide](https://mediabunny.dev/guide/output-formats)
- Do not derive elapsed time from chunk counts; keep a separate clock. — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/dataavailable_event)

How others store or use the link:
- **Xournal++** writes attributes `ts` (timestamp) and `fn` (audio file name) on each stroke and text — [XmlAttrs.h](https://github.com/xournalpp/xournalpp/blob/master/src/core/control/xojfile/XmlAttrs.h), [SaveHandler.cpp](https://github.com/xournalpp/xournalpp/blob/master/src/core/control/xojfile/SaveHandler.cpp). Audio is a separate `.ogg` — [AudioController.cpp](https://github.com/xournalpp/xournalpp/blob/master/src/core/control/AudioController.cpp)
- **OneNote** gives each embedded recording a GUID, and the page lists its GUIDs — [MS-ONE](https://learn.microsoft.com/en-us/openspecs/office_file_formats/ms-one/23c8046f-1804-47bd-b99a-9f0ad9f1a115). *See Playback* moves the cursor through notes taken while recording — [Microsoft](https://support.microsoft.com/en-us/oneNote/onenote-help-and-learning/record-audio-or-video-notes).
- **Notability**: tapping a word jumps to its moment; notes added during playback are synced too — [support](https://support.gingerlabs.com/hc/en-us/articles/206060617)

### Inferences
- Choose the type at run time with `MediaRecorder.isTypeSupported()`: `audio/webm;codecs=opus`, then `audio/ogg;codecs=opus`, then `audio/mp4`.
- Use `start(5000)` and POST each numbered chunk; the server appends to a `.part` file. A crash then loses roughly the last chunk. Chunks are not separately playable: join in order. After a restart, offer to finish leftover `.part` files.
- Encrypted vaults need care: plain `.part` files would leak audio. Encrypt each chunk separately and join at the end. The idle lock must not fire while recording.
- Suggested record in the canvas file: `{src, startedAt, duration, pauses:[{at, length}]}`. Position = `stroke.at − startedAt − earlier pauses`. No new stroke field is needed for ink written live.
- Strokes added *during playback* need an explicit `{rec, ms}`, because their clock time is outside the recording. Pasted strokes should drop the link.
- Text has no times. Store `[{ms, line, textHash}]` per recording outside the Markdown, updated by editor changes. Simpler: insert a visible time link per paragraph.
- Highlighting: on `requestAnimationFrame`, binary-search strokes sorted by position, dim later ones, start 3–5 s early on tap.
- On a LAN tablet: disable with an explanation. Good variant: record on the computer while writing on the tablet, correcting the clock difference through the server. Real HTTPS with a certificate the tablet trusts is the full fix.

### Gaps
- Notability's internal format: no reliable source. MS-ONE pages read did not show how single paragraphs hold their time.
- Which codec Firefox and Safari pick by default was not confirmed.

## Offline speech to text

### Takeaway
Only large models are good for Hungarian. Offer Whisper small as the light choice and large-v3-turbo as the good one, run after recording rather than live.

### Cited Findings
Hungarian word error rate (WER, lower is better), FLEURS test:

| Model | WER | Licence | Download |
|---|---|---|---|
| Whisper large-v3 | 14.6% normalised, 19.8% raw — [community table](https://huggingface.co/sarpba/whisper-teszt-eredmenyek) | MIT | 1,081 MB q5 — [files](https://huggingface.co/ggerganov/whisper.cpp) |
| Whisper large-v3-turbo | 16.1% normalised, 21.1% raw — [same](https://huggingface.co/sarpba/whisper-teszt-eredmenyek) | MIT | 574 MB q5 — [files](https://huggingface.co/ggerganov/whisper.cpp) |
| Whisper small, Hungarian fine-tune | 19.2% normalised, 25.3% raw — [same](https://huggingface.co/sarpba/whisper-teszt-eredmenyek) | Apache-2.0 | — |
| Parakeet TDT 0.6b v3 | 15.7% — [model card](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) | CC-BY-4.0 | about 672 MB int8 — [files](https://huggingface.co/csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8) |

- The table is one person's test. Its author reports some models, including a Whisper turbo and the small fine-tune, badly hallucinating on one set — [source](https://huggingface.co/sarpba/whisper-teszt-eredmenyek). Rows from different sources may be normalised differently.
- **Transformers.js** 4.3.2, Apache-2.0, Oct 2026 — [npm](https://www.npmjs.com/package/@huggingface/transformers). Browser ONNX sizes, int8 encoder + merged decoder: [base](https://huggingface.co/onnx-community/whisper-base) 77 MB, [small](https://huggingface.co/onnx-community/whisper-small) 249 MB; [turbo](https://huggingface.co/onnx-community/whisper-large-v3-turbo) 564 MB as q4f16
- **whisper.cpp in WASM**: 2–3× real time for tiny/base, `small` at most, 120 s of audio in the example — [README](https://github.com/ggml-org/whisper.cpp/tree/master/examples/whisper.wasm)
- **sherpa-onnx** 2.0.4, Apache-2.0, Dec 2026 — [npm](https://www.npmjs.com/package/sherpa-onnx). Its listed browser demos cover English and Asian languages, not Hungarian — [README](https://github.com/k2-fsa/sherpa-onnx)
- **Vosk**: vosk-browser 0.0.8 is from December 2022 — [npm](https://www.npmjs.com/package/vosk-browser). I found no Hungarian model in the [list](https://alphacephei.com/vosk/models)
- **Chrome's on-device recognition** (`processLocally`): Chrome 139, Firefox 160, not Safari — [MDN compat data](https://github.com/mdn/browser-compat-data/blob/main/api/SpeechRecognition.json). Chromium's language list has no Hungarian — [constants.h](https://chromium.googlesource.com/chromium/src/+/main/components/soda/constants.h)

### Inferences
- The app has a local Node server and already talks to llama.cpp. Detecting an installed `whisper-cli` and running it there is the best quality/speed route, and also serves LAN tablets. It needs 16 kHz mono WAV: decode with `decodeAudioData` and resample with `OfflineAudioContext`.
- Browser fallback: Transformers.js in a worker, WebGPU if present. It brings its own ONNX Runtime version; check duplication with the app's 1.31.1. WASM threads need cross-origin isolation.
- Set `language: 'hu'` explicitly and skip silence, since Whisper can invent text there. Voice detection: `@ricky0123/vad-web` 0.0.31, ISC — [npm](https://www.npmjs.com/package/@ricky0123/vad-web).

### Gaps
- No trustworthy Hungarian speed figures in a browser, and no error rates for lecture-style recordings.

## Read aloud

### Takeaway
Use speechSynthesis but show only `localService === true` voices. On Linux this depends on Speech Dispatcher; Piper is the offline alternative and has Hungarian voices.

### Cited Findings
- `localService` is false for voices from a remote service — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService)
- Yes, Chrome can send text to Google: its built-in "Google Network Speech" extension marks its voices `"remote": true` — [Chromium manifest](https://github.com/chromium/chromium/blob/main/chrome/browser/resources/network_speech_synthesis/mv2/manifest.json)
- On Linux, Chromium loads `libspeechd.so.2` (Speech Dispatcher) — [tts_linux.cc](https://github.com/chromium/chromium/blob/main/content/browser/speech/tts_linux.cc). Users report empty voice lists, fixed by `--enable-speech-dispatcher` — [chromium-discuss](https://groups.google.com/a/chromium.org/g/chromium-discuss/c/HsYS5oVmOFc)
- Piper has three Hungarian voices (anna, berta, imre), 63 MB each — [voices](https://huggingface.co/rhasspy/piper-voices/tree/main/hu/hu_HU), trained on CC0 data; they need Piper 1.5+ — [card](https://huggingface.co/rhasspy/piper-voices/blob/main/hu/hu_HU/anna/medium/MODEL_CARD)
- `@mintplex-labs/piper-tts-web` 1.0.5 (MIT, Aug 2026) runs Piper on ONNX Runtime with local WASM paths — [README](https://github.com/Mintplex-Labs/piper-tts-web). Piper embeds espeak-ng for pronunciation — [Piper](https://github.com/OHF-Voice/piper1-gpl)

### Inferences
- Call `getVoices()` again on `voiceschanged`. Split text into sentences: this avoids long-utterance stalls and gives simple highlighting. Never fall back silently to a remote voice.
- espeak-ng is GPL-3.0; bundling its WASM into an MIT app has licence consequences even if the wrapper says MIT. Keep it an optional download, or run an installed `piper` from Node.

### Gaps
- Whether piper-tts-web works with these new Hungarian voices ("Piper 1.5 or higher") is unverified.

## Screen clip and camera scan

### Takeaway
Screen clip is small. For scanning, a hand-adjusted four-corner warp in plain JS avoids a 13 MB dependency.

### Cited Findings
- `getDisplayMedia` needs a secure context and a fresh user action — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getDisplayMedia); Chrome 72, Firefox 66, Safari 13; not Chrome for Android — [compat data](https://github.com/mdn/browser-compat-data/blob/main/api/MediaDevices.json)
- jscanify 1.4.3 (MIT, July 2026) finds and straightens paper — [npm](https://www.npmjs.com/package/jscanify) — but needs OpenCV.js — [README](https://github.com/puffinsoft/jscanify). One OpenCV build is a 13.3 MB file — [package files](https://unpkg.com/@techstark/opencv-js/?meta)

### Inferences
- Clip: take one video frame to a canvas, stop all tracks at once, then let the user drag a crop box. The browser picker cannot be skipped, so also support pasting a system screenshot.
- Camera on HTTP LAN: `<input type="file" accept="image/*" capture="environment">` opens the phone camera without `getUserMedia`.
- Warp: solve the 8-unknown equation from four corners, then map each output pixel back with bilinear sampling in a worker, or use a WebGL quad. About 100 lines. Finish with contrast stretching or adaptive threshold.

## OCR of pictures and scanned PDF pages; copying text

### Takeaway
Add the matching detection model and reuse the existing recogniser.

### Cited Findings
- PP-OCRv6 detection in ONNX, Apache-2.0: [tiny](https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_det_onnx) 1.8 MB, [small](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_det_onnx) 9.9 MB, [medium](https://huggingface.co/PaddlePaddle/PP-OCRv6_medium_det_onnx) 62 MB
- Async clipboard writing needs a secure context — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard/write)

### Inferences
- Resize so sides are multiples of 32, normalise as the model's config file says, run detection, threshold the probability map, find connected areas, expand boxes ("unclip"), crop with the same warp as above, recognise, sort into lines and columns. Axis-aligned or rotated rectangles suffice for screenshots.
- PDF: if `getTextContent()` returns almost nothing for a page, render at about 200 dpi and run this. Do it in the background, one page at a time, cached by file hash.
- Save text plus boxes. That gives search highlights, *Copy text from picture*, and transparent selectable text over the image. On LAN HTTP, copy through a selected textarea and `execCommand('copy')`.

### Gaps
- Speed with one WASM thread is unmeasured.

## Office printouts to PDF

### Takeaway
Use an installed LibreOffice, treated as unsafe software reading unsafe files. No browser-only library gives faithful printouts of all three formats.

### Cited Findings
- `libreoffice-convert` 1.9.1 (MIT, Oct 2026) — [npm](https://www.npmjs.com/package/libreoffice-convert) — is a thin wrapper: checks known paths, makes a temporary profile, runs `soffice --headless --convert-to` — [source](https://github.com/elwerene/libreoffice-convert/blob/master/index.js). A path traversal in it was fixed in 1.8.2 — [OX Security](https://www.ox.security/ox-radar/npm/libreoffice-convert/)
- LibreOffice's 2026 advisories include macros running without the security check, code execution, and linked content fetched too early. Many fixes are in 26.2.7/26.8.2, more in 26.8.3 — [LibreOffice](https://www.libreoffice.org/security/)
- Settings `DisableMacrosExecution`, `DisableActiveContent` (OLE and DDE only) and `BlockUntrustedRefererLinks` exist; the last two default to false — [schema](https://github.com/LibreOffice/core/blob/master/officecfg/registry/schema/org/openoffice/Office/Common.xcs)
- Browser-only: docx-preview 0.4.1 (Apache-2.0) — [npm](https://www.npmjs.com/package/docx-preview); mammoth 1.13.1 (BSD-2, content rather than layout) — [npm](https://www.npmjs.com/package/mammoth); pptx-preview 1.0.7 (ISC) — [npm](https://www.npmjs.com/package/pptx-preview)

### Inferences
- Skip the wrapper; about 60 lines suffice: `execFile` (never a shell), own random file name, fresh `-env:UserInstallation=file:///…` with the settings above, 60–90 s timeout that kills the process group, size limit, one job at a time, delete afterwards.
- On Linux wrap it in `bwrap --unshare-net` (or `systemd-run`) if present: no network, only the temp folder writable. Accept only docx/pptx/xlsx/odt/odp/ods, checked by content, not extension.
- Detect with `soffice --version`; show the version and warn if older than the fixed releases. Distributions may backport fixes, so word it as "may be out of date". The development machine has 24.2.7.
- An encrypted vault means decrypted copies in the temp folder; prefer a RAM-backed directory and say so.
- Without LibreOffice: attach the file and suggest saving as PDF. Offer docx-preview for viewing only.

## Calculator, tables and ink to math

### Takeaway
Write a small parser for calculation and table formulas. Ink to math is possible in the browser with a small model, but its licence and handwriting quality need care.

### Cited Findings
- mathjs 15.3.0, Apache-2.0, 9.6 MB unpacked — [npm](https://www.npmjs.com/package/mathjs); no `eval` since v4, but the docs advise disabling `import`, `createUnit`, `evaluate`, `parse` and others — [security](https://github.com/josdejong/mathjs/blob/develop/docs/expressions/security.md)
- **HyperFormula 4.0.0 is now proprietary** and needs a paid agreement — [LICENSE](https://unpkg.com/hyperformula/LICENSE.txt).
- **Texo**: 20M parameters. ONNX version on handwritten test items: BLEU 0.78, edit distance 0.10 — [README](https://github.com/alephpi/Texo). ONNX files about 80 MB; weights **AGPL-3.0** — [model](https://huggingface.co/alephpi/FormulaNet).
- **TexTeller** (Apache-2.0) supports handwriting — [README](https://github.com/OleehyO/TexTeller) — but its ONNX files total about 1.25 GB — [model](https://huggingface.co/OleehyO/TexTeller)

### Inferences
- Calculator: tokenizer plus precedence-climbing parser (about 150 lines): `+ − × ÷ ^ % ( )`, `sqrt sin cos tan ln log round`, `pi`, `e`. Trigger when `=` is typed after a complete expression, show a suggestion, insert on Enter. Accept decimal comma and round for display (`0.1+0.2`). Avoid triggers on `==`, URLs, dates and code.
- The same evaluator can serve recognised handwriting like `12+30=`.
- Tables: keep formulas visible in Markdown so files stay portable, e.g. an Obsidian-style comment `<!-- tf: C5=SUM(C2:C4) -->` under the table with computed values in cells. Support `SUM AVERAGE MIN MAX COUNT` and cell references; detect cycles.
- Sorting: `Intl.Collator('hu', {numeric:true})`, numbers and dates detected per column, header fixed, stable. Refuse or rewrite when formulas refer to moved rows.
- Ink to math: show an editable LaTeX preview beside the ink; never replace silently. AGPL weights in an MIT app: download separately with the licence shown, not bundled.

### Gaps
- No standard accuracy (CROHME) figure for Texo was found.

## Web clipper

### Takeaway
Build a small Manifest V3 extension. A bookmarklet calling `fetch` is unreliable.

### Cited Findings
- Local Network Access prompts launched in Chrome 142 — [Chrome](https://developer.chrome.com/blog/local-network-access). They are now two permissions, `local-network` and `loopback-network`; the latter covers localhost — [Chrome guide](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)
- Insecure `http://` pages are refused automatically. HTTPS pages can reach local HTTP without a mixed-content block when `targetAddressSpace: 'loopback'` is set and the user allows it — [guide](https://developer.chrome.com/docs/modern-web-guidance/guides/security/local-network-access)
- Extensions with the right host permissions are allowed, with no current plan to restrict them; top-level navigation is not restricted either — [Chrome adoption guide](https://docs.google.com/document/d/1QQkqehw8umtAgz5z0um7THx-aoU251p705FbIQjDuGs/edit)
- Content scripts are still bound by the page's origin, so the request must come from the service worker — [Chrome](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests)
- A bookmarklet's requests are subject to the page's `connect-src` — [WebKit bug](https://bugs.webkit.org/show_bug.cgi?id=156106)
- `@mozilla/readability` 0.6.0, Apache-2.0 — [npm](https://www.npmjs.com/package/@mozilla/readability). It changes the DOM, so pass a clone; output must be sanitised, e.g. with DOMPurify — [README](https://github.com/mozilla/readability)
- Turndown 7.2.5 (MIT, Nov 2026) — [npm](https://www.npmjs.com/package/turndown)

### Inferences
- Extension: `activeTab`, `scripting`, `storage`, `host_permissions: ["http://localhost/*", "http://127.0.0.1/*"]` (match patterns ignore the port by omission). Modes: article, selection, full page, visible screenshot (`tabs.captureVisibleTab`).
- Server: a separate clip-only endpoint with its own pairing token, size limit and no read access. Do not loosen the existing custom-header, cookie and Host checks. Fetch pictures in the extension, not the server, so a page cannot make the server request internal addresses.
- Bookmarklet fallback: `window.open('http://localhost:4747/clip')`, then pass the content with `postMessage` after a "ready" message. Check origins, treat content as hostile and ask before saving. Untested; a strict opener policy will break it.

## Importing OneNote without an account

### Takeaway
`.one` and `.onepkg` can be read with open-source Rust code, ink included. There is no ready npm WebAssembly build, so this is the largest item. PDF import already works as a fallback.

### Cited Findings
- **onenote.rs** (`onenote_parser`) 2.1.1, 5 Dec 2026 — [changelog](https://github.com/msiemens/onenote.rs/blob/master/CHANGELOG.md); MPL-2.0; reads `.one` and `.onetoc2` from OneNote desktop and OneDrive downloads, including ink and equations; reading only — [README](https://github.com/msiemens/onenote.rs)
- Version 2.1.1 fixed crafted files causing crashes, endless loops and memory exhaustion; 2.1.0 added absolute stroke coordinates — [changelog](https://github.com/msiemens/onenote.rs/blob/master/CHANGELOG.md)
- **Joplin's converter** 3.8.2 (20 Dec 2026) — [npm](https://www.npmjs.com/package/@joplin/onenote-converter) — derives from onenote.rs, targets WebAssembly, outputs HTML with ink as SVG — [README](https://github.com/laurent22/joplin/blob/dev/packages/onenote-converter/README.md)
- Its importer accepts `.zip`, `.one` and `.onepkg` — [importer](https://github.com/laurent22/joplin/blob/dev/packages/lib/services/interop/InteropService_Importer_OneNote.ts); the renderer uses the `cab` crate — [Cargo.toml](https://github.com/laurent22/joplin/blob/dev/packages/onenote-converter/renderer/Cargo.toml)
- **Trap:** the npm package's `main` is `renderer/pkg/renderer.js`, yet the published file list has only sources — [file list](https://unpkg.com/@joplin/onenote-converter/?meta). Its licence is `MPL-2.0-no-copyleft-exception`
- Joplin's ink type exposes path, width, height, colour, transparency and pen tip; points have x and y only — [ink.rs](https://github.com/laurent22/joplin/blob/dev/packages/onenote-converter/parser/src/onenote/ink.rs)
- Users still report failures such as "Malformed OneStore data" — [Joplin forum](https://discourse.joplinapp.org/t/error-importing-notes-from-format-one/50806)
- Export from OneNote for Windows is per page, section or notebook — [Microsoft](https://support.microsoft.com/en-us/office/export-a-copy-of-a-page-section-or-notebook-0958461c-fc32-4659-9341-707d5a457e09). An older guide lists .docx, .pdf, .xps, .mht and .onepkg, with whole notebooks only as .onepkg, PDF or XPS — [How-To Geek](https://www.howtogeek.com/22679/beginner-save-your-onenote-2010-docs-to-different-file-formats/).
- **InkML**: W3C Recommendation of 2011; `timeOffset` on a trace is in milliseconds — [W3C](https://www.w3.org/TR/InkML/). **ISF** is Microsoft's compact binary ink format with a public specification — [Microsoft](https://learn.microsoft.com/en-us/uwp/specifications/ink-serialized-format)

### Inferences
- Best build: a thin Rust crate over onenote.rs 2.x that outputs JSON (pages, outlines, images, files, strokes), compiled once and shipped as WASM with a source link and MPL notice. Run it in a worker with time and memory limits. Real strokes stay editable, unlike Joplin's SVG.
- `.onepkg` is a cabinet file: unpack with the `cab` crate; sanitise names inside.
- Stage 1 (S–M): `.docx` through mammoth and Turndown, `.mht` through a small MIME parser. Ink arrives as pictures at best. Stage 2 (L): `.one`/`.onepkg`.

### Gaps
- Whether today's OneNote still offers every listed format was not confirmed. Password-protected sections: no evidence that any parser reads them; ask users to remove the password first. No JavaScript ISF parser was found.

## Password for single notes, page size and print, ink replay

### Takeaway
All three can use existing parts; the difficulty of note passwords is leaks around the file, not the encryption.

### Cited Findings
- `crypto.subtle` needs a secure context — [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/subtle)
- `@page size`: Chrome 15, Firefox 95, Safari 18.2. Margin boxes (page numbers, headers): Chrome 131, not Firefox or Safari — [MDN compat data](https://github.com/mdn/browser-compat-data/blob/main/css/at-rules/page.json)

### Inferences
- **Note password:** do the crypto in Node with the vault's scrypt and AES-256-GCM. Random key per note or section, wrapped by the password key, so changing the password rewrites only the wrapper. Seal page, canvas and attachments together, and bind the note's ID as associated data to stop swapping.
- Places that leak: search index, OCR cache, version history and trash from *before* locking, map pictures, backlinks and tags, embeds, assistant and MCP tools, sync merges, `.part` audio. While locked, treat the note as absent. Ask whether to delete old history; earlier sync copies cannot be recalled. Sealed versions cannot be merged: keep a conflict copy. Titles stay visible unless hidden too.
- Sections: put a small key file in the folder; new notes inherit it. Relock on a timer.
- **Page size:** store `{size:'A4', orientation, margin}` per note and draw page frames on the endless canvas. Export through the existing PDF path, cutting at frames; do not split a stroke, clip it on both pages. For the Markdown page use print CSS with `@page { size: A4; margin: 15mm }` and `break-inside: avoid`. Page numbers through margin boxes work in Chromium only.
- **Replay:** sort by `at`, shorten pauses to 0.5–1 s, offer 1×/2×/5×. Times exist per stroke, not per point, so animate each stroke by length at constant speed. Strokes without `at` appear at the start. Erased ink is not in the file, so replay shows only what survived. With audio, use the audio clock instead.

### Gaps
- OneNote's own password behaviour was not checked here (its help page could not be opened).
