// End-to-end check of the Markup Matrix page in headless Chromium.
// Run with scripts/browser-test.sh, which serves the site and mounts Playwright.
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_MODULE || "playwright");
const BASE = process.env.BASE_URL || "http://127.0.0.1:8765";
const SHOTS = process.env.SHOTS_DIR || "/tmp";

const browser = await chromium.launch();
const errors = [];
let passed = 0;
async function step(name, fn) {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
}

try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const url = `${BASE}/tools/markup-matrix/`;

  await step("page loads with the example matrix", async () => {
    await page.goto(url);
    assert.equal(await page.locator("#tiers tbody tr").count(), 9);
    assert.equal(await page.locator("#examples tbody tr").count(), 11);
  });

  await step("price checker prices a $42.50 part at 2x", async () => {
    assert.equal(await page.locator("#check-price").textContent(), "$85.00");
    assert.match(await page.locator("#check-meta").textContent(), /Tier 4/);
  });

  await step("price cliffs are reported", async () => {
    assert.equal(await page.locator("#cliffs").isVisible(), true);
    assert.equal(await page.locator("#cliffs li").count(), 8);
    assert.match(await page.locator("#cliffs li").first().textContent(), /\$5\.00 sells for \$15\.00/);
  });

  await page.screenshot({ path: `${SHOTS}/matrix-desktop.png`, fullPage: true });

  await step("smoothing raises a part just above a boundary", async () => {
    await page.fill("#check-cost", "50.01");
    assert.equal(await page.locator("#check-price").textContent(), "$90.02");
    await page.check("#smooth");
    assert.equal(await page.locator("#check-price").textContent(), "$100.00");
    assert.match(await page.locator("#check-meta").textContent(), /price cliff/);
  });

  await step("switching to gross profit shows percentages", async () => {
    await page.selectOption("#mode", "gp");
    assert.equal(await page.locator('#tiers tbody tr[data-index="0"] input[data-field="value"]').inputValue(), "66.7");
    assert.match(await page.locator("#value-h").textContent(), /Gross profit/);
  });

  await step("a tier below cost shows an error", async () => {
    await page.selectOption("#mode", "multiplier");
    await page.fill('#tiers tbody tr[data-index="0"] input[data-field="value"]', "0.9");
    assert.match(await page.locator("#issues").textContent(), /below cost/);
    assert.equal(await page.locator("#check-price").textContent(), "\u2014");
    await page.fill('#tiers tbody tr[data-index="0"] input[data-field="value"]', "3");
    assert.equal(await page.locator("#issues li").count(), 0);
  });

  await step("adding and removing tiers", async () => {
    await page.click("#add-tier");
    assert.equal(await page.locator("#tiers tbody tr").count(), 10);
    await page.click('#tiers tbody tr[data-index="9"] [data-remove]');
    assert.equal(await page.locator("#tiers tbody tr").count(), 9);
    assert.match(await page.locator('#tiers tbody tr[data-index="8"] td.range').textContent(), /^\$[\d,]+\.\d\d and up$/);
    assert.equal(await page.locator("th.col-multiplier").isVisible(), false);
  });

  await step("changes survive a reload", async () => {
    await page.fill('#tiers tbody tr[data-index="1"] input[data-field="value"]', "2.4");
    await page.reload();
    assert.equal(await page.locator('#tiers tbody tr[data-index="1"] input[data-field="value"]').inputValue(), "2.4");
    assert.equal(await page.isChecked("#smooth"), true);
  });

  await step("a shared link opens the same matrix", async () => {
    const fresh = await browser.newContext();
    const p2 = await fresh.newPage();
    p2.on("pageerror", (e) => errors.push(String(e)));
    await p2.goto(`${url}#m=10:2,50:1.5,:1.2&mode=markup&r=ninetynine&s=0`);
    assert.equal(await p2.locator("#tiers tbody tr").count(), 3);
    assert.equal(await p2.locator('#tiers tbody tr[data-index="0"] input[data-field="value"]').inputValue(), "100");
    assert.equal(await p2.locator("#rounding").inputValue(), "ninetynine");
    await p2.fill("#check-cost", "10");
    assert.equal(await p2.locator("#check-price").textContent(), "$20.99");
    await fresh.close();
  });

  await step("CSV download", async () => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#csv")]);
    assert.equal(dl.suggestedFilename(), "parts-markup-matrix.csv");
  });

  await step("phone layout has no page-wide horizontal scroll", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const p3 = await phone.newPage();
    await p3.goto(url);
    const overflow = await p3.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `page is ${overflow}px wider than the screen`);
    await p3.screenshot({ path: `${SHOTS}/matrix-phone.png`, fullPage: true });
    await phone.close();
  });

  await step("home page links to the tool", async () => {
    await page.goto(`${BASE}/`);
    await page.click("text=Parts Markup Matrix");
    assert.match(page.url(), /tools\/markup-matrix\/$/);
    await page.goto(`${BASE}/`);
    await page.screenshot({ path: `${SHOTS}/home.png`, fullPage: true });
  });

  // ---- Labor rate calculator ----
  const labor = `${BASE}/tools/labor-rate/`;
  await step("labor rate: sample shop numbers", async () => {
    await page.goto(labor);
    assert.equal((await page.locator("#target-rate").textContent()).startsWith("$105.05"), true);
    assert.equal(await page.locator("#breakeven-rate").textContent(), "$77.42");
    assert.equal(await page.locator("#overhead-total").textContent(), "$30,000");
    assert.match(await page.locator("#gap-label").textContent(), /Short by/);
    assert.equal(await page.locator("#gap-hour").textContent(), "$10.05");
  });
  await page.screenshot({ path: `${SHOTS}/labor-desktop.png`, fullPage: true });

  await step("labor rate: billing more hours lowers the rate", async () => {
    await page.fill("#billedPct", "100");
    const rate = Number((await page.locator("#target-rate").textContent()).replace(/[^0-9.]/g, ""));
    assert.ok(rate < 105.05 && rate > 80, `rate was ${rate}`);
  });

  await step("labor rate: bad input shows an error", async () => {
    await page.fill("#techs", "0");
    assert.match(await page.locator("#issues").textContent(), /at least one technician/);
    await page.fill("#techs", "3");
    assert.equal(await page.locator("#issues li").count(), 0);
  });

  await step("labor rate: inputs survive a reload", async () => {
    await page.reload();
    assert.equal(await page.inputValue("#billedPct"), "100");
  });

  await step("labor rate: phone layout fits and shows the rate bar", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const p4 = await phone.newPage();
    p4.on("pageerror", (e) => errors.push(String(e)));
    await p4.goto(labor);
    const overflow = await p4.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `page is ${overflow}px wider than the screen`);
    assert.equal(await p4.locator(".mobile-rate").isVisible(), true);
    assert.match(await p4.locator("#mobile-target").textContent(), /^\$105\.05$/);
    await p4.screenshot({ path: `${SHOTS}/labor-phone.png`, fullPage: true });
    await phone.close();
  });

  // ---- Repair invoice maker ----
  const inv = `${BASE}/tools/repair-invoice/`;
  await step("invoice: sample job totals", async () => {
    await page.goto(inv);
    assert.equal(await page.locator("#t-labor").textContent(), "$243.00");
    assert.equal(await page.locator("#t-parts").textContent(), "$253.99");
    assert.equal(await page.locator("#t-supplies").textContent(), "$12.15");
    assert.equal(await page.locator("#t-tax").textContent(), "$18.98");
    assert.equal(await page.locator("#t-total").textContent(), "$533.12");
    assert.equal(await page.locator("#doc-title").textContent(), "Estimate");
  });
  await page.screenshot({ path: `${SHOTS}/invoice-desktop.png`, fullPage: true });

  await step("invoice: adding a part line updates totals", async () => {
    await page.click('[data-add="part"]');
    const row = page.locator("#lines tbody tr").last();
    await row.locator('[data-field="desc"]').fill("Brake hardware kit");
    await row.locator('[data-field="price"]').fill("20");
    assert.equal(await row.locator(".c-total").textContent(), "$20.00");
    assert.equal(await page.locator("#t-parts").textContent(), "$273.99");
  });

  await step("invoice: taxing labor raises the tax", async () => {
    const before = await page.locator("#t-tax").textContent();
    await page.check("#settings\\.taxLabor");
    const after = await page.locator("#t-tax").textContent();
    assert.notEqual(before, after);
    await page.uncheck("#settings\\.taxLabor");
  });

  await step("invoice: switching to an invoice changes the title and signature line", async () => {
    await page.selectOption("#type", "invoice");
    assert.equal(await page.locator("#doc-title").textContent(), "Invoice");
    assert.equal(await page.locator("#sign-label").textContent(), "Received by");
  });

  await step("invoice: edits survive a reload", async () => {
    await page.fill("#shop\\.name", "Test Garage");
    await page.reload();
    assert.equal(await page.inputValue("#shop\\.name"), "Test Garage");
    assert.equal(await page.locator("#t-parts").textContent(), "$273.99");
  });

  await step("invoice: printed version hides controls and empty rows", async () => {
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator(".toolbar").isVisible(), false);
    assert.equal(await page.locator(".settings-card").isVisible(), false);
    assert.equal(await page.locator("#row-paid").isVisible(), false);
    await page.pdf({ path: `${SHOTS}/invoice-print.pdf`, format: "Letter" });
    await page.emulateMedia({ media: "screen" });
  });

  await step("invoice: starting a new one keeps the shop and bumps the number", async () => {
    page.once("dialog", (d) => d.accept());
    await page.click("#new-doc");
    assert.equal(await page.inputValue("#number"), "1002");
    assert.equal(await page.inputValue("#shop\\.name"), "Test Garage");
    assert.equal(await page.inputValue("#customer\\.name"), "");
    assert.equal(await page.locator("#t-total").textContent(), "$0.00");
  });

  await step("invoice: phone layout fits", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const p5 = await phone.newPage();
    p5.on("pageerror", (e) => errors.push(String(e)));
    await p5.goto(inv);
    const overflow = await p5.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `page is ${overflow}px wider than the screen`);
    await p5.screenshot({ path: `${SHOTS}/invoice-phone.png`, fullPage: true });
    await phone.close();
  });

  // ---- Flat rate pay calculator ----
  const pay = `${BASE}/tools/flat-rate-pay/`;
  await step("flat rate: sample week", async () => {
    await page.goto(pay);
    assert.ok((await page.locator("#weekly").textContent()).startsWith("$1,347.33"));
    assert.equal(await page.locator("#effective").textContent(), "$32.08/hr");
    assert.equal(await page.locator("#efficiency").textContent(), "114%");
    assert.equal(await page.locator("#diff").textContent(), "+$57.33");
    assert.equal(await page.locator("#breakeven").textContent(), "46 (110%)");
    assert.equal(await page.locator("#ot").textContent(), "$31.33");
    assert.equal(await page.locator("#minwage-row").isVisible(), false);
    assert.equal(await page.locator("#eff-table tbody tr").count(), 8);
    assert.match(await page.locator("#eff-table tbody tr").first().textContent(), /\(guarantee\)/);
  });
  await page.screenshot({ path: `${SHOTS}/pay-desktop.png`, fullPage: true });

  await step("flat rate: slow week uses the guarantee", async () => {
    await page.fill("#flagHours", "30");
    assert.match(await page.locator("#paid-label").textContent(), /guarantee/);
    assert.equal(await page.locator("#paid-hours").textContent(), "40");
    assert.equal(await page.locator("#diff-label").textContent(), "Flat rate earns less");
  });

  await step("flat rate: turning off overtime hides the premium", async () => {
    await page.uncheck("#overtime");
    assert.equal(await page.locator("#ot-row").isVisible(), false);
  });

  await step("flat rate: bad input shows an error, inputs survive a reload", async () => {
    await page.fill("#flatRate", "0");
    assert.match(await page.locator("#issues").textContent(), /flat rate/);
    await page.fill("#flatRate", "28");
    assert.equal(await page.locator("#issues li").count(), 0);
    await page.reload();
    assert.equal(await page.inputValue("#flagHours"), "30");
    assert.equal(await page.isChecked("#overtime"), false);
  });

  await step("flat rate: phone layout fits", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const p6 = await phone.newPage();
    p6.on("pageerror", (e) => errors.push(String(e)));
    await p6.goto(pay);
    const overflow = await p6.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `page is ${overflow}px wider than the screen`);
    assert.match(await p6.locator("#mobile-weekly").textContent(), /^\$1,347\.33$/);
    await p6.screenshot({ path: `${SHOTS}/pay-phone.png`, fullPage: true });
    await phone.close();
  });

  // ---- Markup vs margin calculator ----
  const mm = `${BASE}/tools/markup-margin/`;
  await step("markup vs margin: sample converts", async () => {
    await page.goto(mm);
    assert.equal(await page.inputValue("#price"), "150.00");
    assert.equal(await page.inputValue("#margin"), "33.3");
    assert.equal(await page.inputValue("#multiplier"), "1.5");
    assert.match(await page.locator("#answer").textContent(), /50% markup and a 33\.3% margin/);
    assert.equal(await page.locator("#markup-table tbody tr").count(), 13);
    assert.equal(await page.locator("#margin-table tbody tr").count(), 14);
  });
  await page.screenshot({ path: `${SHOTS}/margin-desktop.png`, fullPage: true });

  await step("markup vs margin: typing a margin fills the rest, cost change keeps it", async () => {
    await page.fill("#margin", "50");
    assert.equal(await page.inputValue("#price"), "200.00");
    assert.equal(await page.inputValue("#markup"), "100");
    await page.fill("#cost", "40");
    assert.equal(await page.inputValue("#margin"), "50");
    assert.equal(await page.inputValue("#price"), "80.00");
  });

  await step("markup vs margin: a 100% margin is refused", async () => {
    await page.fill("#margin", "100");
    assert.match(await page.locator("#issues").textContent(), /below 100%/);
    await page.fill("#margin", "50");
    assert.equal(await page.locator("#issues li").count(), 0);
  });

  await step("markup vs margin: discount impact and reload", async () => {
    assert.equal(await page.locator("#d-new-margin").textContent(), "33.3%");
    assert.equal(await page.locator("#d-drop").textContent(), "25%");
    assert.equal(await page.locator("#d-extra").textContent(), "33.3% more");
    await page.fill("#d-discount", "40");
    assert.match(await page.locator("#d-extra").textContent(), /not possible/);
    await page.reload();
    assert.equal(await page.inputValue("#cost"), "40");
    assert.equal(await page.inputValue("#margin"), "50");
    assert.equal(await page.inputValue("#d-discount"), "40");
  });

  await step("markup vs margin: phone layout fits", async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const p7 = await phone.newPage();
    p7.on("pageerror", (e) => errors.push(String(e)));
    await p7.goto(mm);
    const overflow = await p7.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `page is ${overflow}px wider than the screen`);
    await p7.screenshot({ path: `${SHOTS}/margin-phone.png`, fullPage: true });
    await phone.close();
  });

  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(`\n${passed} browser checks passed`);
} finally {
  await browser.close();
}
