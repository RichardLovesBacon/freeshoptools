# Third-party code

Served from this site so nothing is fetched from another server. Only loaded when someone
taps **Scan** next to the VIN in the invoice maker (`tools/repair-invoice/vin-scan.js`).

| Folder | Package | Version | Licence | Files taken |
| --- | --- | --- | --- | --- |
| `zxing-wasm/` | [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (barcode reader) | 3.1.9 | MIT, see `zxing-wasm/LICENSE` | `dist/es/reader/index.js`, `dist/es/share.js`, `dist/reader/zxing_reader.wasm` |
| `tesseract/` | [tesseract.js](https://github.com/naptha/tesseract.js) (text reader) | 7.0.0 | Apache-2.0, see `tesseract/LICENSE.md` | `dist/tesseract.esm.min.js`, `dist/worker.min.js` |
| `tesseract/core/` | [tesseract.js-core](https://github.com/naptha/tesseract.js-core) | 7.0.0 | Apache-2.0, see `tesseract/core/LICENSE` | the three `*-lstm.wasm.js` builds |
| `tesseract/lang/` | [@tesseract.js-data/eng](https://www.npmjs.com/package/@tesseract.js-data/eng) | 1.0.0 | MIT (package); Tesseract's trained data is Apache-2.0 | `4.0.0_best_int/eng.traineddata.gz` |

The `sourceMappingURL` comments were removed from the two tesseract.js files because the
source maps aren't included. To update, download the packages with `npm pack`, copy the
same files over, and run the browser tests, which scan the images in `tests/fixtures/`.
