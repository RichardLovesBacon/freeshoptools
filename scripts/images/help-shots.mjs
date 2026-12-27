// Screenshots for the help pages in help/. Run with scripts/make-images.sh after changing a tool.
// The VIN shot uses saved real NHTSA replies from nhtsa-sample/, so it shows real recalls
// without calling NHTSA. The customers are made up and use 555-01xx phone numbers.
import { createRequire } from "node:module";
import fs from "node:fs";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_MODULE || "playwright");
const BASE = process.env.BASE_URL || "http://127.0.0.1:8765";
const OUT = "/out/assets/img/help";
fs.mkdirSync(OUT, { recursive: true });

const sample = (f) => JSON.parse(fs.readFileSync(new URL(`./nhtsa-sample/${f}`, import.meta.url)));
const decode = sample("decode-2016-honda-accord.json");
const recalls = sample("recalls-2016-honda-accord.json");
const cors = { "access-control-allow-origin": "*" };

// Screenshot the area covering several elements, with a little margin.
async function shot(page, selectors, name, pad = 12) {
  // boundingBox() is relative to the window; the clip below is relative to the whole page.
  const [sx, sy] = await page.evaluate(() => [window.scrollX, window.scrollY]);
  const boxes = [];
  for (const s of selectors) {
    const b = await page.locator(s).first().boundingBox();
    boxes.push({ ...b, x: b.x + sx, y: b.y + sy });
  }
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - pad);
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - pad);
  const right = Math.max(...boxes.map((b) => b.x + b.width)) + pad;
  const bottom = Math.max(...boxes.map((b) => b.y + b.height)) + pad;
  await page.screenshot({ path: `${OUT}/${name}.png`, clip: { x, y, width: right - x, height: bottom - y }, fullPage: true });
  console.log("wrote", `assets/img/help/${name}.png`);
}

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  await ctx.route("https://vpic.nhtsa.dot.gov/**", (r) => r.fulfill({ headers: cors, json: decode }));
  await ctx.route("https://api.nhtsa.gov/**", (r) => r.fulfill({ headers: cors, json: recalls }));
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  const rows = (n) => page.waitForFunction((n) => document.querySelectorAll("#jobs-table tbody tr").length === n, n);

  // Invoice maker: a few jobs in history, then the VIN lookup on a new one.
  await page.goto(`${BASE}/tools/repair-invoice/`);
  await page.fill("#shop\\.name", "Main Street Auto");
  await page.fill("#customer\\.name", "Pat Lee");
  await page.click("#jobs summary");
  await rows(1);
  await shot(page, [".toolbar"], "invoice-toolbar");
  await page.click("#to-invoice");
  await rows(2);

  await page.click("#new-doc");
  await page.fill("#customer\\.name", "Sam Ortiz");
  await page.fill("#customer\\.phone", "(555) 010-0142");
  await page.fill("#vehicle\\.vin", "1HGCR2F31GA123456");
  await page.click("#vin-lookup");
  await page.waitForFunction(() => document.querySelectorAll("#recalls .recall").length > 0);
  await page.fill("#vehicle\\.mileageIn", "104,220");
  await page.fill("#concern", "Check engine light on, runs rough at idle.");
  await rows(3);
  await shot(page, [".doc-parties", "#vin-panel"], "invoice-vin");
  await page.evaluate(() => document.activeElement?.blur());
  await shot(page, ["#jobs"], "invoice-jobs");
  // Narrower window so the backup box's text stays readable when the image is scaled down.
  await page.setViewportSize({ width: 640, height: 900 });
  await shot(page, [".backup-bar"], "backup-bar");
  await page.setViewportSize({ width: 1100, height: 900 });

  // Markup matrix, labor rate, flat rate pay and markup vs margin, with their sample numbers.
  await page.goto(`${BASE}/tools/markup-matrix/`);
  await shot(page, ["#tiers-h", "#tiers", "#add-tier"], "matrix-tiers");
  await shot(page, ["#check-h", ".checker"], "matrix-check");

  await page.goto(`${BASE}/tools/labor-rate/`);
  await shot(page, ["#results"], "labor-results");

  await page.goto(`${BASE}/tools/flat-rate-pay/`);
  await shot(page, ["#results"], "flat-rate-results");

  await page.goto(`${BASE}/tools/markup-margin/`);
  await shot(page, ["#convert"], "margin-convert");
  await shot(page, ["#discount"], "margin-discount");
} finally {
  await browser.close();
}
