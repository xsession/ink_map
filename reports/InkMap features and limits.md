# Build faster pens, then remove limits

InkMap should first add a batch of small pen and structure features (templates, pen presets, hold-key tools, insert space), then close its stated limits in this order: PDF annotation, handwriting search, version snapshots, WebDAV sync, and optional encryption. All of these can be built with open-source parts that run offline. For handwriting, the best starting point is **PP-OCRv6 small**, a 21 MB Apache-2.0 model whose alphabet covers every Hungarian letter. However, no published accuracy figure for Hungarian handwriting was found, so its output should feed search and not be shown as a transcript. For PDFs, use `pdfjs-dist` to display and `@cantoo/pdf-lib` to export. For encryption, use Node's built-in Argon2id and AES-256-GCM on the whole vault. For sync, build WebDAV directly, and support Syncthing and Git by detecting their conflicts. The feature order and effort estimates are judgements, and only parts of the PDF route were tested locally.

## Users ask for faster pens and structure

Ink inside linked Markdown notes is InkMap's clearest advantage. Obsidian requests for [Canvas pen support](https://forum.obsidian.md/t/50245) (188 likes) and [stylus sketching](https://forum.obsidian.md/t/3090) (166) are both still open. A OneNote user considering Joplin called the lack of drawing directly on pages "the only thing that stops me" ([Joplin forum](https://discourse.joplinapp.org/t/45307)).

The table ranks additions by demand, fit and low cost. Vote counts were read on 27 December 2026 and **cannot be compared across sites**: GoodNotes has a far larger audience, and older requests have had longer to collect votes. Effort figures come from reading the InkMap code, not from prototypes.

| Order | Feature | Demand signal | Effort |
|---|---|---|---|
| 1 | Templates for new and daily notes, default paper | [Obsidian, 204](https://forum.obsidian.md/t/10332) | Under 1 day |
| 2 | Saved pen presets in the toolbar | [GoodNotes, 1,922](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/9870099--favorites-pens-as-tools) | Under 1 day |
| 3 | Hold a key for a tool, then remappable shortcuts | [Xournal++, 197, its top open issue](https://github.com/xournalpp/xournalpp/issues/919) | Under 1 day, then 1-2 days |
| 4 | Bookmarks on a canvas spot | [GoodNotes, 5,082](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/47532266--new-tool-post-it-tabs) | About 1 day |
| 5 | Insert space (push ink down) | [Xournal++, 28](https://github.com/xournalpp/xournalpp/issues/1698) | Under 1 day |
| 6 | Task overview across notes | [GoodNotes, 2,949](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/13974777-todo-management) | Under 1 day |
| 7 | Insert-table command, then a grid editor | [GoodNotes, 5,458](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/44822932-tables-in-notebooks-whiteboard) | Under 1 day, then 2-4 days |
| 8 | Fill for boxes and ellipses | [GoodNotes, 2,229](https://feedback.goodnotes.com/forums/191274-customer-suggestions-for-goodnotes-apple/suggestions/45057457-paint-bucket-color-fill) | Under 1 day |

**Version history deserves an earlier place than its votes suggest.** It draws little demand ([AFFiNE, 12](https://github.com/toeverything/AFFiNE/issues/8399)), but vault-wide replace ([Obsidian, 268](https://forum.obsidian.md/t/4395)), sync and encryption migration can all damage many notes at once. Snapshots with restore take about a day and should come before all three.

Audio synced to ink, flashcards, layers and handwritten math can wait. Audio is a core feature of [Notability](https://apps.apple.com/us/app/notability-smarter-ai-notes/id360593530) but got only [24 likes at Obsidian](https://forum.obsidian.md/t/6462). It also needs HTTPS, because browsers restrict the microphone to secure pages and InkMap's `--lan` mode uses plain HTTP (general web knowledge, not checked for this report). One cheap step is worth taking now: store an optional start time on each stroke, so that today's notes can support replay later.

## PP-OCRv6 small reads Hungarian letters, accuracy unknown

| Option | Size | Hungarian letters | Verdict |
|---|---|---|---|
| [PP-OCRv6 small](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx) | 21 MB | All | Start here |
| [PP-OCRv6 medium](https://huggingface.co/PaddlePaddle/PP-OCRv6_medium_rec_onnx/tree/main) | 77 MB | All | Test if small is too weak |
| [Kraken/Inria handwriting version](https://huggingface.co/Magn1mf/pp-ocrv6-small-htr-onnx) | 13 MB | All, as combining marks | Best alternative to test |
| [TrOCR small](https://huggingface.co/Xenova/trocr-small-handwritten/tree/main) | 64 MB | No Ő or Ű | English only |
| [Tesseract.js](https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/docs/faq.md) | n/a | n/a | Its FAQ rules out handwriting |

**Avoid the main PP-OCRv5 models**: their [dictionary](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_rec_onnx/blob/main/inference.yml) lacks ő, ű and Ú. Version 6 [includes them](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx/blob/main/inference.yml).

Having the letters does not mean reading them well. The vendor reports **61.1% accuracy on English handwriting** for small and 67.8% for medium ([model card](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx)). The Kraken version reports a 2.82% Hungarian character error rate, but on just 38 lines ([Zenodo](https://zenodo.org/records/21788405)), and its only Hungarian source is [typewritten material](https://github.com/FloChiff/ehri-dataset). That number says nothing about handwriting. A test on 50-100 lines of the user's own Hungarian writing is the only sound way to choose between small, medium and Kraken.

Models that read pen strokes directly are not ready for Hungarian. The MIT-licensed [Xournal++ model](https://huggingface.co/PellelNitram/xournalpp-htr-online-htr) has no accented Hungarian letters and reaches a 28.5% character error rate on real notes. Google's ML Kit [lists Hungarian](https://developers.google.com/ml-kit/vision/digital-ink-recognition/base-models) but documents only [Android and iOS](https://developers.google.com/ml-kit/vision/digital-ink-recognition). Keep the raw strokes so that notes can be re-read when a better model appears.

The practical method is to group strokes into lines, draw each line as dark ink on white at 48 pixels high, and run the model only on lines that changed, after a pause in writing. Index the text with its position, plus a copy without accents, and use fuzzy search to absorb ő/ö/o mistakes. The model can run in either place, at a cost: `onnxruntime-node` unpacks to [about 308 MB](https://registry.npmjs.org/onnxruntime-node) against [151 MB](https://registry.npmjs.org/onnxruntime-web) for `onnxruntime-web`. **The browser version suits InkMap better** because it keeps the server dependency-free. No timing for a single line was found; full pages took small [0.61 s on a server CPU](https://www.paddleocr.ai/latest/en/version3.x/algorithm/PP-OCRv6/PP-OCRv6.html).

## PDF annotation works with two permissive libraries

Use [`pdfjs-dist`](https://www.npmjs.com/package/pdfjs-dist) 6.5.438 (Apache-2.0) to render pages and extract text, and [`@cantoo/pdf-lib`](https://www.npmjs.com/package/@cantoo/pdf-lib) 2.11.1 (MIT) to export. The original [`pdf-lib`](https://www.npmjs.com/package/pdf-lib) has had no release since 2021. [`mupdf`](https://www.npmjs.com/package/mupdf) is AGPL, a poor match for InkMap's MIT licence.

Local tests supported this pairing. A one-page PDF rendered under InkMap's current content security policy, and "Árvíztűrő tükörfúrógép ŐŰ" exported and extracted correctly with [`fontkit`](https://www.npmjs.com/package/fontkit) 3.1.1. The older [`@pdf-lib/fontkit`](https://www.npmjs.com/package/@pdf-lib/fontkit) crashed when embedding a reduced version of the same font. Encrypted, damaged, very large and scanned PDFs were not tested, nor were Firefox and Safari.

**Store the original PDF once, unchanged**, and keep ink in the note's ink file with a page reference, in PDF units so that zoom never alters it. Saber similarly stores a [page index pointing to a separate file](https://github.com/saber-notes/saber/blob/main/lib/components/canvas/image/pdf_editor_image.dart). Export should always write a new file with ink drawn in as vector shapes. Other PDF apps will display that ink but will not be able to edit it as annotations.

Two security settings matter. A malicious PDF could run code in the page in versions from 5.6.83 up to 6.2.108 when scripting was enabled ([advisory](https://github.com/advisories/GHSA-hq66-cqwq-w95j)), so stay on a later version and keep `enableScripting` false. The current policy also blocks WebAssembly, which some PDF image formats and `onnxruntime-web` use. Adding [`'wasm-unsafe-eval'`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy) to the script policy permits it without allowing general `eval`.

## Encryption protects stolen disks, not running servers

Offer encryption as an opt-in for the whole vault. Encrypting single notes leaves readable names behind: Meld Encrypt, an Obsidian plugin, documents that [filenames and paths stay visible and old plaintext backups are not erased](https://github.com/meld-cp/obsidian-encrypt/blob/main/docs/encryption-and-security.md).

The recommended design is a random vault key, wrapped by a key derived from the password, with each file encrypted using AES-256-GCM. Joplin likewise [re-encrypts only its keys](https://joplinapp.org/help/dev/spec/e2ee/) when the password changes. Use Argon2id at 256 MiB, which took 419 ms locally; OWASP's [minimum](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) is 19 MiB. Node includes [Argon2 from 24.7](https://nodejs.org/docs/latest-v24.x/api/crypto.html), but InkMap allows 22.18, so **raise the minimum version or use scrypt**. Add a recovery key and auto-lock.

The cost is real. Hiding titles means random filenames, so an encrypted vault is no longer a folder of readable Markdown, which is InkMap's main promise. Search indexes, thumbnails and PDF text must be encrypted or kept in memory. Earlier plaintext survives in Git history, Syncthing versions and disk blocks. An unlocked server holds the key, so this does not protect a compromised running machine. This design has not been audited, so **full-disk encryption is the simpler choice** for someone worried only about a lost laptop.

## WebDAV first, while Syncthing and Git stay external

| Route | What InkMap should do | Main risk |
|---|---|---|
| WebDAV | Build it in | Servers differ in how they detect changes |
| Syncthing | Watch the folder, show its [conflict files](https://docs.syncthing.net/users/syncing.html) | Conflict copies look like ordinary notes |
| Git | Call the system `git`; never auto-merge ink files | PDFs bloat history |

WebDAV needs a saved copy of the last synced version, so InkMap can tell which side changed. Each upload should be conditional: Nextcloud [rejects a write](https://github.com/nextcloud/3rdparty/blob/master/sabre/dav/lib/DAV/Server.php) if the remote file has changed since. When both sides changed, merge Markdown with [`node-diff3`](https://www.npmjs.com/package/node-diff3), merge ink by stroke, and keep a visible conflict copy if that fails.

**Guard against mass deletion.** Joplin [aborts when a listing suggests at least 90% of items vanished](https://github.com/laurent22/joplin/blob/dev/packages/lib/file-api.ts); InkMap should stop and ask above 50%, or if the remote folder is empty. WebDAV cannot save a note's Markdown and ink files together, so both need a shared revision ID to reveal mismatches. Apache also needs care: a file changed within the last second gets a [weak version tag](https://github.com/apache/httpd/blob/trunk/server/util_etag.c), which makes conditional writes fail until it is re-read.

Send passwords [only over HTTPS](https://www.rfc-editor.org/rfc/rfc4918#section-20.1), and use app passwords where the server offers them. Node's built-in `fetch` can handle the requests, leaving only an XML parser to add. If that is `fast-xml-parser`, use 5.12.1 or later because of [2026 security advisories](https://github.com/advisories/GHSA-7cfw-w2rf-f3jc). Server behaviour here comes from reading source code, not live tests; Synology and nginx were not checked.

## Conclusion

The limits are linked, so order matters more than any single library choice. PDF display and handwriting search share the same security-policy change and should be built together. Snapshots make sync safer, and settled sync rules must exist before encryption, because only an unlocked InkMap can merge encrypted conflicts.

Two decisions belong to the user. The first is whether Hungarian recognition is good enough, which only a sample of their own handwriting can answer. The second is whether hiding note titles is worth giving up plain, readable files.
