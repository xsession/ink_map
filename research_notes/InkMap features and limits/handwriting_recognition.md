# Offline handwriting recognition for a Node.js or browser app (state: 27 December 2026)

File sizes, licences and alphabets were read directly from Hugging Face listings, dictionaries and tokenizers. No weights were downloaded and nothing was benchmarked locally.

## Which models run in Node or the browser?

### Takeaway
Use **PP-OCRv6_small_rec** (21.2 MB ONNX, Apache-2.0) by default: it is small, multilingual and has every Hungarian letter. The kraken/Inria handwriting-trained PP-OCRv6 small (13 MB) is the most promising alternative to test. TrOCR suits English only.

### Cited Findings

| Model | ONNX size (bytes) | Licence | Hungarian letters |
|---|---|---|---|
| [PaddlePaddle/PP-OCRv6_tiny_rec_onnx](https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_rec_onnx/tree/main) | `inference.onnx` 4,462,639 | Apache-2.0 | all |
| [PaddlePaddle/PP-OCRv6_small_rec_onnx](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx/tree/main) | `inference.onnx` 21,159,378 | Apache-2.0 | all |
| [PaddlePaddle/PP-OCRv6_medium_rec_onnx](https://huggingface.co/PaddlePaddle/PP-OCRv6_medium_rec_onnx/tree/main) | `inference.onnx` 76,554,979 | Apache-2.0 | all |
| [PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx](https://huggingface.co/PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx/tree/main) | `inference.onnx` 8,042,023 | Apache-2.0 | all |
| [Magn1mf/pp-ocrv6-small-htr-onnx](https://huggingface.co/Magn1mf/pp-ocrv6-small-htr-onnx) (kraken/Inria weights) | `htr-small-fp32.onnx` 12,966,217 | Apache-2.0 | all, as combining marks (NFD) |
| [Xenova/trocr-small-handwritten](https://huggingface.co/Xenova/trocr-small-handwritten/tree/main) | `encoder_model_quantized` 23,082,942 + `decoder_model_merged_quantized` 40,527,613 | MIT tag | no Ő/Ű tokens |
| [Xenova/trocr-base-handwritten](https://huggingface.co/Xenova/trocr-base-handwritten/tree/main) | `encoder_model_quantized` 88,082,928 + `decoder_model_merged_quantized` 249,597,124 | no licence tag | see next section |
| [naeyn/de-htr-web-v2](https://huggingface.co/naeyn/de-htr-web-v2) (German) | `model.onnx` int8 10,396,365 | Apache-2.0 | lacks á é í ó ő ú ű |

- Optional line detectors: [PP-OCRv6_tiny_det_onnx](https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_det_onnx/tree/main) 1,780,590 bytes; [PP-OCRv6_small_det_onnx](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_det_onnx/tree/main) 9,880,512 bytes.
- Vision-language ONNX repositories are far larger (whole-repository totals): [GLM-OCR q4f16](https://huggingface.co/wolfofbackstreet/GLM-OCR-ONNX-q4f16) about 658 MB; [MiniCPM-based HTR](https://huggingface.co/carpelan/diffu-minicpm-ocr-htr-onnx) about 2.3 GB.

### Inferences
- PP-OCR models are CTC line recognisers. Call them with onnxruntime or a PaddleOCR wrapper, not a Transformers.js pipeline.

### Gaps
- No official int8 file is in the PP-OCRv6 repositories above.

## How accurate are they, and is Hungarian supported?

### Takeaway
Hungarian characters are covered by PP-OCRv6, but **no published accuracy figure for Hungarian handwriting was found**. Treat output as a search index with errors, not a transcript.

### Cited Findings
- PP-OCRv6 dictionaries contain á é í ó ö ő ú ü ű in both cases: [small](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx/blob/main/inference.yml), [tiny](https://huggingface.co/PaddlePaddle/PP-OCRv6_tiny_rec_onnx/blob/main/inference.yml), [medium](https://huggingface.co/PaddlePaddle/PP-OCRv6_medium_rec_onnx/blob/main/inference.yml).
- **Trap:** the main PP-OCRv5 mobile and server dictionaries lack ő ű Ő Ű and Ú — [mobile](https://huggingface.co/PaddlePaddle/PP-OCRv5_mobile_rec_onnx/blob/main/inference.yml), [server](https://huggingface.co/PaddlePaddle/PP-OCRv5_server_rec_onnx/blob/main/inference.yml). The [Latin v5 dictionary](https://huggingface.co/PaddlePaddle/latin_PP-OCRv5_mobile_rec_onnx/blob/main/inference.yml) has them.
- PaddleOCR lists `hu` among its [Latin languages](https://github.com/PaddlePaddle/PaddleOCR/blob/main/paddleocr/_utils/langs.py), and PP-OCRv6 [accepts all of those except `pi`](https://github.com/PaddlePaddle/PaddleOCR/blob/main/paddleocr/_pipelines/ocr.py).
- Vendor benchmark, English handwriting accuracy: tiny 39.3%, small 61.1%, medium 67.8%, PP-OCRv5_mobile 50.9% — [model card](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx).
- Kraken small, all material: English CER (character error rate) 8.18%, WER (word error rate) 28.45%. Hungarian CER 2.82%, WER 18.79%, on 38 lines, with a test split not separated by document — [Zenodo](https://zenodo.org/records/21788405).
- That Hungarian figure is **not handwriting**: its only Hungarian source is EHRI, which is [typewritten, with handwritten additions excluded](https://github.com/FloChiff/ehri-dataset).
- The kraken [medium](https://zenodo.org/records/21788410) version has English CER 5.90%, but is published there only as safetensors (63.8 MB).
- TrOCR on IAM (English): CER 4.22% small, 3.42% base — [paper, Table 4](https://arxiv.org/html/2109.10282v5). These are the original models, not the quantised ONNX files.
- TrOCR-small's [tokenizer](https://huggingface.co/Xenova/trocr-small-handwritten/blob/main/tokenizer.json) includes lowercase ő and ű but no Ő/Ű tokens.
- de-htr-web-v2: CER 8.01%, WER 32.3% on 601 lines from 78 unseen German writers — [model card](https://huggingface.co/naeyn/de-htr-web-v2).

### Inferences
- Vendor "accuracy" and CER are different metrics on different data, so the rows cannot be ranked against each other.
- TrOCR's handwriting training was English, so a tokenizer entry does not imply it can read Hungarian.
- Pen strokes rendered as clean black-on-white lines avoid camera noise, but the benefit is unmeasured.
- Index a diacritic-folded copy (ő/ö/o, ű/ü/u) and use fuzzy search to absorb accent errors.

### Gaps
- Searching Hugging Face for "trocr hungarian" and "hungarian handwriting" returned no models.
- A user-written test set of about 50 to 100 Hungarian lines is needed to choose between PP-OCRv6 small, medium and kraken small.

## Are there open, offline stroke-based recognisers?

### Takeaway
Yes, but only early English or English/French models. None found covers Hungarian, so render strokes to images for now.

### Cited Findings
- **Xournal++ HTR online model**: [PellelNitram/xournalpp-htr-online-htr](https://huggingface.co/PellelNitram/xournalpp-htr-online-htr), MIT, `model.onnx` 3,795,986 bytes. Input is (dx, dy, stroke-start). Validation CER is 5.2%, but 28.5% on real Xournal++ notes including word grouping. Its charset has no accented Hungarian letters. IAM-OnDB training data has separate terms.
- **InkCommons**: [preview](https://huggingface.co/InkCommons/inkcommons-recognition-preview), MIT, Rust/WebAssembly, about 1 MB model, English/French. CER is 22.94% on 40 lines from one writer; the alphabet lacks á í ó ő ú ű.
- **Browser Handwriting Recognition API**: Chrome Status lists it as [enabled on desktop from Chrome 99](https://chromestatus.com/feature/5263213807534080). Chrome's documentation says the ChromeOS implementation [supports only English and gestures](https://developer.chrome.com/docs/web-platform/handwriting-recognition).
- [MDN compatibility data](https://github.com/mdn/browser-compat-data/blob/main/api/Navigator.json) conflicts: it shows Chrome 90+ behind a flag, experimental, with no Firefox or Safari support.
- **Google ML Kit digital ink**: [Android and iOS, fully offline](https://developers.google.com/ml-kit/vision/digital-ink-recognition), and [Hungarian is listed](https://developers.google.com/ml-kit/vision/digital-ink-recognition/base-models). No web or desktop support is mentioned.
- **MyScript iink**: commercial, with [reduced capability on the web](https://developer.myscript.com/doc/interactive-ink/4.5/overview/about/).

### Inferences
- The browser API cannot be a dependency for a Linux or cross-browser app.
- Keep raw strokes, so ink can be re-recognised when a better stroke model appears.

### Gaps
- MyScript's Hungarian support and price were not confirmed.

## Is Tesseract.js usable for handwriting?

### Takeaway
No.

### Cited Findings
- Its [FAQ](https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/docs/faq.md) says handwritten text is not supported because the model is built around printed text. The latest version is [7.0.0](https://www.npmjs.com/package/tesseract.js), Apache-2.0.

### Inferences
- It is only relevant for imported printed scans.

### Gaps
- None material.

## How should it be integrated and run offline?

### Takeaway
Group strokes into lines, render each line, and run PP-OCRv6 small from local files in a background Node task. Store text, confidence and line bounds in the search index.

### Cited Findings
- Versions: [`onnxruntime-node`](https://www.npmjs.com/package/onnxruntime-node) and [`onnxruntime-web`](https://www.npmjs.com/package/onnxruntime-web) 1.31.1 (MIT); [`@huggingface/transformers`](https://www.npmjs.com/package/@huggingface/transformers) 4.3.2 (Apache-2.0); [`ppu-paddle-ocr`](https://www.npmjs.com/package/ppu-paddle-ocr) 6.12.0 (MIT, Node and browser); [`@paddleocr/paddleocr-js`](https://www.npmjs.com/package/@paddleocr/paddleocr-js) 0.4.2 (Apache-2.0, official, browser).
- npm reports an unpacked size of about 308 MB for onnxruntime-node and 151 MB for onnxruntime-web — [node](https://registry.npmjs.org/onnxruntime-node), [web](https://registry.npmjs.org/onnxruntime-web).
- `ppu-paddle-ocr` downloads models on first run by default, but accepts local paths or ArrayBuffers for `detection`, `recognition` and `charactersDictionary` — [README](https://github.com/PT-Perkasa-Pilar-Utama/ppu-paddle-ocr). Its default is tiny, and it states it has no handwriting model.
- PP-OCRv6 full-page ONNX Runtime CPU latency (detection plus recognition), Xeon 8350C: tiny 0.22 s, small 0.61 s, medium 3.31 s. Apple M4: 0.35, 1.29, 5.55 s — [PaddleOCR](https://www.paddleocr.ai/latest/en/version3.x/algorithm/PP-OCRv6/PP-OCRv6.html).
- Recogniser input is 3×48×W, BGR, CTC-decoded — [inference.yml](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx/blob/main/inference.yml). PaddleOCR normalises with [(x/255 − 0.5)/0.5](https://github.com/PaddlePaddle/PaddleOCR/blob/main/tools/infer/predict_rec.py), and its decoder puts [the CTC blank first](https://github.com/PaddlePaddle/PaddleOCR/blob/main/ppocr/postprocess/rec_postprocess.py).
- The kraken ONNX port instead needs 96 px height, RGB 0..1 **inverted**, 16 px side margins, and blank = class 0 — [model card](https://huggingface.co/Magn1mf/pp-ocrv6-small-htr-onnx).
- Transformers.js offline settings: `env.localModelPath`, `env.allowRemoteModels = false`, `env.backends.onnx.wasm.wasmPaths` — [docs](https://huggingface.co/docs/transformers.js/custom_usage).

**Recipe A, least code** (constructed from the README; untested):

```ts
// npm i ppu-paddle-ocr onnxruntime-node
import { PaddleOcrService } from "ppu-paddle-ocr";
const ocr = new PaddleOcrService({ model: {
  detection: "./models/PP-OCRv6_small_det.onnx",
  recognition: "./models/PP-OCRv6_small_rec.onnx",
  charactersDictionary: "./models/ppocrv6_dict.txt",
}});
await ocr.initialize();
const { text } = await ocr.recognize(pngArrayBuffer);
```

Model and dictionary source: [snowfluke/ppu-paddle-ocr-models](https://huggingface.co/snowfluke/ppu-paddle-ocr-models), folders `detection/` and `recognition/`.

**Recipe B, direct onnxruntime** (preferred when lines come from strokes; untested):
1. Cluster strokes into lines by vertical overlap and horizontal gaps; exclude drawings.
2. Render dark ink on white with moderate, uniform stroke width and padding; scale to 48 px height, keeping aspect ratio.
3. Build a BGR float tensor `[1,3,48,W]` normalised to −1..1.
4. Run the session, take the argmax per time step, collapse repeats and drop class 0. Classes are `[blank, ...character_dict, space]`; assert that the length matches the output dimension.
5. Normalise to NFC (essential for the kraken model, which emits combining marks), then index.

**TrOCR option, English only:** `pipeline("image-to-text", "Xenova/trocr-small-handwritten", { dtype: "q8" })`, one line image per call.

### Inferences
- Stroke-based line grouping removes the need for a detector on ordinary notes.
- Recognise only changed lines, after a pause in writing, so latency is unobtrusive.
- Fetch models once with a checksum, or bundle them; about 21 MB is practical to ship.

### Gaps
- No per-line CPU latency was found for the ONNX recogniser alone.
- TrOCR's behaviour under Transformers.js 4.3.2 was not tested.
