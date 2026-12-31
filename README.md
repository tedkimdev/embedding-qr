# embedding-qr

Turn a link and a short phrase into a QR code with matching doodle icons, chosen by text and image embeddings in your browser.

**Try it:** https://tedkimdev.github.io/embedding-qr/ · **How it works:** https://tedkimdev.github.io/embedding-qr/how.html

The pages are in Korean and English.

## How the icons are chosen

[EmbeddingGemma 2](https://huggingface.co/google/embeddinggemma-2) turns text and images into vectors in one shared space, so a phrase can be compared with an icon in three ways:

| Way | The phrase is compared with |
|---|---|
| By description | the text that describes each icon |
| By picture | the drawing of the icon itself |
| Both | 75% description score and 25% picture score, put on one scale first |

The page makes a QR code for each way, side by side, with the scores.

Before comparing, the average vector of 80 ordinary phrases is subtracted from the phrase. All phrases share that part, and it makes a few icons turn up for almost any words. This is common component removal, and a switch turns it on and off.

You can also steer the choice. Add or remove icons and press "Suggest again from my choices": the phrase vector moves a little toward the icons you added and away from those you removed (Rocchio feedback), and all icons are ranked again. This lasts until you change the phrase or reload the page. Nothing is stored or sent.

## How the QR code stays readable

A QR reader stops at the end of the link, so the space after it can hold anything. The page solves for those free bits so that the cells under each icon already have the icon's colours. It then reads the finished code back under six simulated camera conditions, and draws a new layout if one fails. Scan a code with a real phone before you print it.

## What is downloaded

- The first screen and the example phrases use stored vectors and need no model.
- Your own phrase needs the [browser version of the model](https://huggingface.co/onnx-community/embeddinggemma-2-ONNX), about 207 MB. The page asks first, and the browser keeps the files. This needs WebGPU.
- Links and phrases are not sent to a server.

## Run it locally

Any static file server works:

```bash
python3 -m http.server 8000
```

## Files

| Path | What it does |
|---|---|
| `index.html`, `how.html` | The two pages |
| `src/pick.js`, `src/embed.js` | Icon ranking, and the model in the browser |
| `src/qr.js`, `src/drawing.js` | The QR code and the line drawings |
| `src/scan.js` | Simulated camera conditions and the reader |
| `data/icons.txt` | 120 icons: name, description in two languages, drawing |
| `tools/build_data.py` | Calculates the stored vectors. Run it after you change a `.txt` file in `data/` |

`tools/build_data.py` needs Python with `sentence-transformers`, `torch`, `torchvision` and `pillow`.

## Tests

`node tests/scan.mjs` draws 60 codes and reads each one back. `tests/phrases.html`, opened in a browser, ranks the icons for 30 phrases with the model visitors get.

## Credits

- The icons were drawn for this project with help from AI.
- [Transformers.js](https://github.com/huggingface/transformers.js) runs the model.
- [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT), built on [zxing-cpp](https://github.com/zxing-cpp/zxing-cpp) (Apache 2.0), reads the codes. A copy is in `vendor/zxing`.
