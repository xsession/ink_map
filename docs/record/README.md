# How the pictures are made

The pictures and recordings in `docs/media` show the real InkMap: a script starts the server with made-up notes in a temporary folder, opens a
window, and writes, clicks and draws in it. After a change to InkMap, make them again:

```bash
npm run build
SCENE=draw npx electron docs/record/main.mjs   # one scene; without SCENE it lists them
node docs/record/figures.mjs                   # the diagrams
```

This needs `ffmpeg` and ImageMagick (`convert`). `tools` makes the pictures of the page in parts, the paper and disc copies, the blog, the book, the catalogs and the disc writer; its book needs the Typst compiler that `npm install` brings, and its disc writer shows the drive of the computer it is recorded on. `search` needs the model for handwriting, `grammar` a language model: `LLAMA=http://127.0.0.1:1234`.
`dictate` needs a sound file with a voice and the folder of the speech model: `VOICE=en.wav SPEECH=/folder/of/the/model`.

| File | |
| --- | --- |
| `scenes.mjs` | what is shown |
| `sample.mjs` | the notes about the garden |
| `letters.mjs` | the handwriting, letters made of single lines |
| `main.mjs` | the camera |
| `figures.mjs` | the diagrams, drawn with InkMap's own code where they show what it computes |
| `tour.sh` | joins the recordings into `tour.mp4`; set `FILMS` to a folder to keep them |
