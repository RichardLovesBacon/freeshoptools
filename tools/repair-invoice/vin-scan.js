// Free Shop Tools: read a VIN from a photo, entirely on this device.
// First looks for a barcode (door jamb stickers and many windshields have one) with zxing-wasm,
// which is quick and almost never wrong. If there's none, reads the printed text with
// Tesseract.js. Both libraries are served from /assets/vendor/ and only downloaded the first
// time someone scans. The photo never leaves the device.
import { vinFromText } from "./vin.js";

const VENDOR = new URL("/assets/vendor/", location.href).href;
const BARCODE_FORMATS = ["Code39", "Code128", "DataMatrix", "QRCode", "PDF417"];
// Letters and digits only. I, O and Q stay allowed even though VINs never use them: banned,
// the reader drops the character instead, and vinFromText reads them as 1, 0 and 0 anyway.
const ALPHANUMERIC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const MAX_SIDE = 2400;

let zxing = null;
async function barcodeReader() {
  if (!zxing) {
    zxing = await import(`${VENDOR}zxing-wasm/es/reader/index.js`);
    zxing.prepareZXingModule({
      overrides: { locateFile: (path, prefix) => (path.endsWith(".wasm") ? `${VENDOR}zxing-wasm/reader/${path}` : prefix + path) },
    });
  }
  return zxing;
}

// The photo, turned the right way up and scaled so its longest side is at most MAX_SIDE.
async function photoCanvas(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas;
}

// Grey, with the contrast stretched, which helps the text reader with dull or shiny plates.
function contrasted(canvas) {
  const out = document.createElement("canvas");
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext("2d");
  ctx.drawImage(canvas, 0, 0);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  let lo = 255, hi = 0;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = g;
    if (g < lo) lo = g;
    if (g > hi) hi = g;
  }
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) {
    const v = ((d[i] - lo) / range) * 255;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

async function fromBarcode(canvas) {
  const { readBarcodes } = await barcodeReader();
  const image = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  const results = await readBarcodes(image, {
    formats: BARCODE_FORMATS, tryHarder: true, tryRotate: true, tryInvert: true, maxNumberOfSymbols: 8,
  });
  for (const r of results) {
    const found = vinFromText(r.text, { correct: false });
    if (found) return { ...found, source: "barcode" };
  }
  return null;
}

async function fromText(canvas, onProgress) {
  const { default: Tesseract } = await import(`${VENDOR}tesseract/tesseract.esm.min.js`);
  const worker = await Tesseract.createWorker("eng", 1, {
    workerPath: `${VENDOR}tesseract/worker.min.js`,
    corePath: `${VENDOR}tesseract/core`,
    langPath: `${VENDOR}tesseract/lang`,
    logger: (m) => { if (m.status && typeof m.progress === "number") onProgress?.(m.status, m.progress); },
  });
  try {
    const image = contrasted(canvas);
    // A block of text first, then sparse text (a plate somewhere in a busy photo).
    for (const psm of ["6", "11"]) {
      await worker.setParameters({ tessedit_char_whitelist: `${ALPHANUMERIC} `, tessedit_pageseg_mode: psm });
      const { data } = await worker.recognize(image);
      const found = vinFromText(data.text);
      if (found) return { ...found, source: "text" };
    }
    return null;
  } finally {
    await worker.terminate();
  }
}

// Returns { vin, how, source } or null. onProgress(text) gets short updates for the person waiting.
export async function scanVin(file, onProgress = () => {}) {
  onProgress("Looking for a barcode\u2026");
  const canvas = await photoCanvas(file);
  const coded = await fromBarcode(canvas);
  if (coded) return coded;
  onProgress("No barcode found. Reading the printed VIN\u2026 The first time, this downloads about 7 MB.");
  return fromText(canvas, (status, p) => {
    if (/recogniz/i.test(status)) onProgress(`Reading the printed VIN\u2026 ${Math.round(p * 100)}%`);
  });
}
