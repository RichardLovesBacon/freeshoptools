// End-to-end check of the Markup Matrix page in headless Chromium.
// Run with scripts/browser-test.sh, which serves the site and mounts Playwright.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import fs from "node:fs";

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

  await step("home page puts the everyday tools first, then links to every tool", async () => {
    await page.goto(`${BASE}/`);
    const order = await page.locator("main a.card").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    assert.deepEqual(order.slice(0, 8), ["tools/repair-invoice/", "tools/shop-board/", "tools/inspection/", "tools/oil-change-sticker/", "tools/follow-ups/", "tools/core-tracker/", "tools/tech-hours/", "tools/shop-forms/"]);
    assert.equal(order.length, 19);
    assert.deepEqual(order.slice(8, 13), ["tools/vin-decoder/", "tools/tire-size/", "tools/tire-dot-code/", "tools/tire-quote/", "tools/unit-converter/"], "vehicle and tire lookups come after the everyday tools");
    assert.equal(order[13], "tools/shop-kpi/", "the monthly numbers lead the calculators");
    const [first, calc] = await Promise.all([page.locator(".daily-card").first().boundingBox(), page.locator('.tool-card[href="tools/markup-matrix/"]').boundingBox()]);
    assert.ok(first.width > calc.width * 1.8, "everyday tools run the full width");
    assert.equal(await page.locator(".daily-status:not(:empty)").count(), 0, "nothing saved yet, so no status lines");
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

  // ---- Backup and restore (footer of every page) ----
  const bctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const bp = await bctx.newPage();
  bp.on("pageerror", (e) => errors.push(String(e)));
  let backupPath;
  await step("backup: download holds every tool's data", async () => {
    await bp.goto(`${BASE}/tools/labor-rate/`);
    assert.match(await bp.locator(".backup-last").textContent(), /never/);
    await bp.fill("#billedPct", "90");
    await bp.goto(`${BASE}/tools/markup-margin/`);
    const [dl] = await Promise.all([bp.waitForEvent("download"), bp.click('[data-backup="download"]')]);
    assert.match(dl.suggestedFilename(), /^free-shop-tools-backup-\d{4}-\d{2}-\d{2}\.json$/);
    backupPath = await dl.path();
    const b = JSON.parse(fs.readFileSync(backupPath, "utf8"));
    assert.equal(b.app, "Free Shop Tools");
    assert.equal(JSON.parse(b.data["fst.laborRate.v1"]).billedPct, 90);
    assert.deepEqual(Object.keys(b.data), ["fst.laborRate.v1"]);
    assert.ok(!Object.keys(b.data).some((k) => k.startsWith("fst.meta.")));
    assert.match(await bp.locator(".backup-last").textContent(), /today/);
    assert.match(await bp.locator(".backup-msg").textContent(), /Saved 1 item from/);
  });

  await step("backup: restore brings the data back", async () => {
    await bp.evaluate(() => localStorage.clear());
    await bp.goto(`${BASE}/tools/labor-rate/`);
    assert.equal(await bp.inputValue("#billedPct"), "85");
    bp.once("dialog", (d) => { assert.match(d.message(), /Restore the backup from/); d.accept(); });
    await Promise.all([bp.waitForEvent("load"), bp.setInputFiles('.backup-bar input[type="file"]', backupPath)]);
    assert.equal(await bp.inputValue("#billedPct"), "90");
  });

  await step("backup: a wrong file is refused", async () => {
    await bp.setInputFiles('.backup-bar input[type="file"]', { name: "notes.json", mimeType: "application/json", buffer: Buffer.from('{"hello":1}') });
    await bp.waitForFunction(() => document.querySelector(".backup-msg").textContent.length > 0);
    assert.match(await bp.locator(".backup-msg").textContent(), /isn't a Free Shop Tools backup/);
    assert.equal(await bp.inputValue("#billedPct"), "90");
  });
  await bctx.close();

  // ---- Invoice maker: saved jobs and VIN lookup ----
  const jctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const jp = await jctx.newPage();
  jp.on("pageerror", (e) => errors.push(String(e)));
  jp.on("dialog", (d) => d.accept());
  const rows = (n) => jp.waitForFunction((n) => document.querySelectorAll("#jobs-table tbody tr").length === n, n);
  const cors = { "access-control-allow-origin": "*" };
  let recallUrl = "";
  let nhtsaDown = false;
  await jctx.route("https://vpic.nhtsa.dot.gov/**", (r) => nhtsaDown ? r.abort() : r.fulfill({ headers: cors, json: { Results: [{
    ErrorCode: "0", ErrorText: "0 - VIN decoded clean.", ModelYear: "2018", Make: "TOYOTA", Model: "Camry", Trim: "SE",
    DisplacementL: "2.5", EngineCylinders: "4", EngineConfiguration: "In-Line", FuelTypePrimary: "Gasoline" }] } }));
  await jctx.route("https://api.nhtsa.gov/**", (r) => { recallUrl = r.request().url(); return r.fulfill({ headers: cors, json: { Count: 2, results: [
    { NHTSACampaignNumber: "18V000001", ReportReceivedDate: "05/03/2018", Component: "ELECTRICAL SYSTEM", Summary: "Wiring may chafe.", Consequence: "Fire risk.", Remedy: "Dealers will fix it.", parkIt: "False", parkOutSide: "True" },
    { NHTSACampaignNumber: "20V000002", ReportReceivedDate: "10/06/2020", Component: "FUEL SYSTEM", Summary: "Pump may fail.", parkIt: "True", parkOutSide: "False" },
  ] } }); });

  await step("jobs: the sample isn't saved, a real job is", async () => {
    await jp.goto(inv);
    await jp.click("#jobs summary");
    assert.match(await jp.locator("#jobs-note").textContent(), /No saved jobs yet/);
    await jp.fill("#customer\\.name", "Pat Lee");
    await rows(1);
    const row = await jp.locator("#jobs-table tbody tr").first().textContent();
    assert.match(row, /Estimate 1001/);
    assert.match(row, /Pat Lee/);
    assert.match(row, /\$533\.12/);
  });

  await step("jobs: making the invoice keeps the estimate", async () => {
    await jp.click("#to-invoice");
    assert.equal(await jp.locator("#doc-title").textContent(), "Invoice");
    assert.equal(await jp.locator("#to-invoice").isVisible(), false);
    assert.match(await jp.locator("#status").textContent(), /kept in Saved jobs/);
    await rows(2);
  });

  await step("jobs: a new one gets the next number and isn't saved until used", async () => {
    await jp.click("#new-doc");
    assert.equal(await jp.inputValue("#number"), "1002");
    assert.equal(await jp.inputValue("#customer\\.name"), "");
    await jp.waitForTimeout(900);
    assert.equal(await jp.locator("#jobs-table tbody tr").count(), 2);
  });

  await step("jobs: search and open an old one", async () => {
    await jp.fill("#jobs-search", "pat");
    assert.equal(await jp.locator("#jobs-table tbody tr").count(), 2);
    await jp.fill("#jobs-search", "invoice");
    assert.equal(await jp.locator("#jobs-table tbody tr").count(), 1);
    await jp.fill("#jobs-search", "nobody");
    assert.match(await jp.locator("#jobs-note").textContent(), /No saved jobs match/);
    await jp.fill("#jobs-search", "");
    await jp.locator("#jobs-table tbody tr", { hasText: "Estimate 1001" }).locator('[data-job="open"]').click();
    assert.equal(await jp.locator("#doc-title").textContent(), "Estimate");
    assert.equal(await jp.inputValue("#customer\\.name"), "Pat Lee");
  });

  await step("jobs: kept after a reload, and a returning customer starts a new job", async () => {
    await jp.reload();
    await jp.click("#jobs summary");
    await rows(2);
    await jp.locator("#jobs-table tbody tr", { hasText: "Invoice 1001" }).locator('[data-job="again"]').click();
    assert.equal(await jp.inputValue("#customer\\.name"), "Pat Lee");
    assert.equal(await jp.inputValue("#vehicle\\.make"), "Honda");
    assert.equal(await jp.inputValue("#number"), "1002");
    assert.equal(await jp.inputValue("#concern"), "");
  });

  await step("VIN lookup fills the vehicle and lists recalls", async () => {
    await jp.fill("#vehicle\\.vin", "1hgcr2f31ga123456");
    await jp.click("#vin-lookup");
    await jp.waitForFunction(() => document.querySelectorAll("#recalls .recall").length === 2);
    assert.equal(await jp.inputValue("#vehicle\\.vin"), "1HGCR2F31GA123456");
    assert.equal(await jp.inputValue("#vehicle\\.year"), "2018");
    assert.equal(await jp.inputValue("#vehicle\\.make"), "Toyota");
    assert.equal(await jp.inputValue("#vehicle\\.model"), "Camry SE");
    assert.equal(await jp.inputValue("#vehicle\\.engine"), "2.5L 4-cyl");
    assert.match(await jp.locator("#vin-msg").textContent(), /NHTSA lists 2 recalls for the 2018 Toyota Camry\./);
    assert.match(recallUrl, /make=Toyota&model=Camry&modelYear=2018/);
    assert.match(await jp.locator("#recalls .recall summary").first().textContent(), /^Don't drive: fuel system/);
    await rows(3);
  });
  await jp.screenshot({ path: `${SHOTS}/invoice-jobs.png`, fullPage: true });

  await step("VIN lookup explains bad VINs and lost connections", async () => {
    await jp.fill("#vehicle\\.vin", "ABC");
    await jp.click("#vin-lookup");
    assert.match(await jp.locator("#vin-msg").textContent(), /This one has 3/);
    nhtsaDown = true;
    await jp.fill("#vehicle\\.vin", "1HGCR2F31GA123456");
    await jp.click("#vin-lookup");
    await jp.waitForFunction(() => /Couldn't reach/.test(document.querySelector("#vin-msg").textContent));
    nhtsaDown = false;
  });

  await step("jobs: printing hides the job list and lookup buttons", async () => {
    await jp.emulateMedia({ media: "print" });
    assert.equal(await jp.locator("#jobs").isVisible(), false);
    assert.equal(await jp.locator("#vin-lookup").isVisible(), false);
    assert.equal(await jp.locator("#vin-panel").isVisible(), false);
    await jp.emulateMedia({ media: "screen" });
  });

  await step("jobs: backup includes saved jobs and restores a deleted one", async () => {
    const [dl] = await Promise.all([jp.waitForEvent("download"), jp.click('[data-backup="download"]')]);
    const b = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
    assert.equal(b.stores.jobs.length, 3);
    assert.match(await jp.locator(".backup-msg").textContent(), /3 saved jobs/);
    await jp.locator("#jobs-table tbody tr", { hasText: "Invoice 1001" }).locator('[data-job="delete"]').click();
    await rows(2);
    await Promise.all([jp.waitForEvent("load"), jp.setInputFiles('.backup-bar input[type="file"]', await dl.path())]);
    await jp.click("#jobs summary");
    await rows(3);
  });
  await step("VIN scan: reads a door sticker barcode, Code 39 and Data Matrix", async () => {
    for (const f of ["vin-code39.png", "vin-datamatrix.png"]) {
      await jp.fill("#vehicle\\.vin", "");
      await jp.setInputFiles("#vin-scan-input", `tests/fixtures/${f}`);
      await jp.waitForFunction(() => document.querySelector("#vehicle\\.vin").value === "1HGCR2F31GA123456", null, { timeout: 30000 });
      await jp.waitForFunction(() => /NHTSA lists/.test(document.querySelector("#vin-msg").textContent));
      assert.match(await jp.locator("#vin-msg").textContent(), /^Read 1HGCR2F31GA123456 from the barcode\./, f);
    }
  });

  await step("VIN scan: reads a printed VIN plate", async () => {
    await jp.setInputFiles("#vin-scan-input", "tests/fixtures/vin-plate.png");
    await jp.waitForFunction(() => document.querySelector("#vehicle\\.vin").value === "3FA6P0H78HR123456", null, { timeout: 90000 });
    await jp.waitForFunction(() => /NHTSA lists/.test(document.querySelector("#vin-msg").textContent));
    assert.match(await jp.locator("#vin-msg").textContent(), /from the photo\. Check it against the car/);
  });

  await step("VIN scan: a photo without a VIN says so", async () => {
    await jp.setInputFiles("#vin-scan-input", "assets/img/help/matrix-check.png");
    await jp.waitForFunction(() => /No VIN found/.test(document.querySelector("#vin-msg").textContent), null, { timeout: 90000 });
  });

  // ---- Inspection form (same browser, so it sees the invoice maker's shop and jobs) ----
  const insp = `${BASE}/tools/inspection/`;
  const saved = (n) => jp.waitForFunction((n) => document.querySelectorAll("#saved-table tbody tr").length === n, n);
  const pressed = (item, st) => jp.getAttribute(`[data-item="${item}"] [data-status="${st}"]`, "aria-pressed");

  await step("inspection: shop comes from the invoice maker, nothing saved until used", async () => {
    await jp.fill("#shop\\.name", "Main Street Auto");
    await jp.waitForTimeout(100);
    await jp.goto(insp);
    assert.equal(await jp.inputValue("#shop\\.name"), "Main Street Auto");
    assert.equal(await jp.locator("#sections .insp-item").count(), 27);
    await jp.click("#saved summary");
    assert.match(await jp.locator("#saved-note").textContent(), /No saved inspections yet/);
    assert.match(await jp.locator("#counts").textContent(), /Nothing checked yet/);
  });

  await step("inspection: marking items and readings fills the summary", async () => {
    await jp.click('[data-rest="hood"]');
    assert.equal(await pressed("oil", "good"), "true");
    await jp.click('[data-item="belts"] [data-status="soon"]');
    assert.equal(await pressed("belts", "soon"), "true");
    assert.equal(await pressed("belts", "good"), "false");
    await jp.fill('[data-item="belts"] .insp-note', "Cracked");
    await jp.click('[data-item="horn"] [data-status="now"]');
    await jp.click('[data-item="horn"] [data-status="now"]');
    assert.equal(await pressed("horn", "now"), "false", "tapping again clears it");
    await jp.click('[data-item="wipers"] [data-status="now"]');
    await jp.fill("#tires\\.lf\\.tread", "3");
    await jp.fill("#tires\\.rf\\.tread", "7");
    await jp.fill("#brakes\\.front", "2");
    await jp.fill("#battery\\.rated", "600");
    await jp.fill("#battery\\.tested", "450");
    assert.equal(await jp.locator("#counts").textContent(), "2 now \u00b7 2 soon \u00b7 11 good \u00b7 15 not checked");
    assert.deepEqual(await jp.locator("#found-now li").allTextContents(), ["\u2717Wiper blades", "\u2717Front brake pads: 2 mm"]);
    assert.deepEqual(await jp.locator("#found-soon li").allTextContents(), ["!Drive belts: Cracked", "!Left front tire: 3/32\" tread"]);
    assert.equal(await jp.locator("#res-tire-lf .res-soon").count(), 1);
    assert.equal(await jp.locator("#res-tire-rf .res-good").count(), 1);
    assert.equal(await jp.locator("#battery-pct").textContent(), "75% of rated");
  });

  await step("inspection: changing the limits re-marks the readings", async () => {
    await jp.fill("#limits\\.treadSoon", "7");
    assert.equal(await jp.locator("#res-tire-rf .res-soon").count(), 1);
    await jp.fill("#limits\\.treadSoon", "4");
    assert.equal(await jp.locator("#res-tire-rf .res-good").count(), 1);
  });

  await step("inspection: VIN lookup fills the vehicle", async () => {
    await jp.fill("#customer\\.name", "Dana Price");
    await jp.fill("#vehicle\\.vin", "1HGCR2F31GA123456");
    await jp.click("#vin-lookup");
    await jp.waitForFunction(() => document.querySelectorAll("#recalls .recall").length === 2);
    assert.equal(await jp.inputValue("#vehicle\\.make"), "Toyota");
    assert.equal(await jp.inputValue("#vehicle\\.engine"), "2.5L 4-cyl");
    await jp.fill("#vehicle\\.mileage", "84,210");
    await saved(1);
    assert.match(await jp.locator("#saved-table tbody tr").first().textContent(), /Dana Price.*2018 Toyota Camry SE.*2 now, 2 soon/);
  });

  await step("inspection: kept after a reload", async () => {
    await jp.waitForTimeout(800);
    await jp.reload();
    await jp.click("#saved summary");
    await saved(1);
    assert.equal(await jp.inputValue("#customer\\.name"), "Dana Price");
    assert.equal(await pressed("belts", "soon"), "true");
    assert.equal(await jp.inputValue('[data-item="belts"] .insp-note'), "Cracked");
    assert.equal(await jp.inputValue("#tires\\.lf\\.tread"), "3");
  });

  await step("inspection: printout fits one page and hides the controls", async () => {
    await jp.emulateMedia({ media: "print" });
    for (const s of [".toolbar", "#saved", "#vin-lookup", '[data-rest="hood"]', ".settings-card"]) {
      assert.equal(await jp.locator(s).isVisible(), false, `${s} prints`);
    }
    assert.equal(await jp.locator('[data-item="horn"] .insp-note').isVisible(), false, "empty notes don't print");
    assert.equal(await jp.locator('[data-item="belts"] .insp-note').isVisible(), true);
    const pdf = await jp.pdf({ printBackground: true });
    assert.equal(pdf.toString("latin1").match(/\/Type\s*\/Page(?![s\w])/g).length, 1, "one page");
    await jp.emulateMedia({ media: "screen" });
  });

  await step("inspection: Make an estimate opens the invoice maker with the flagged items", async () => {
    await jp.click("#to-estimate");
    await jp.waitForURL(/\/tools\/repair-invoice\/$/);
    await jp.waitForFunction(() => /from the inspection/.test(document.querySelector("#status").textContent));
    assert.equal(await jp.inputValue("#customer\\.name"), "Dana Price");
    assert.equal(await jp.inputValue("#vehicle\\.make"), "Toyota");
    assert.equal(await jp.inputValue("#vehicle\\.mileageIn"), "84,210");
    assert.equal(await jp.inputValue("#number"), "1003");
    assert.match(await jp.inputValue("#concern"), /^Found on multi-point inspection \d+\/\d+\/\d{4}\.$/);
    const descs = await jp.locator("#lines textarea.desc").evaluateAll((els) => els.map((e) => e.value));
    assert.deepEqual(descs, ["Wiper blades (needs attention now)", "Front brake pads: 2 mm (needs attention now)",
      "Drive belts: Cracked (needs attention soon)", "Left front tire: 3/32\" tread (needs attention soon)"]);
    assert.equal(await jp.evaluate(() => localStorage.getItem("fst.meta.handoff")), null, "used once");
    await jp.click("#jobs summary");
    await rows(4);
    await jp.reload();
    assert.equal(await jp.inputValue("#number"), "1003", "a reload doesn't make another one");
  });

  await step("inspection: the checklist can be changed, and new inspections use it", async () => {
    await jp.goto(insp);
    await jp.click("#edit-list");
    assert.equal(await jp.locator("#edit-bar").isVisible(), true);
    await jp.click('[data-section="hood"] [data-add]');
    await jp.keyboard.type("Spark plug wires");
    await jp.click('[data-drop="ps-fluid"]');
    await jp.click('[data-section="lights"] [data-add]');
    await jp.click("#edit-done");
    assert.equal(await jp.locator("#sections .insp-item").count(), 27, "one added, one removed, the blank one dropped");
    assert.equal(await jp.locator(".insp-label", { hasText: "Spark plug wires" }).count(), 1);
    await jp.click("#new-insp");
    assert.equal(await jp.inputValue("#customer\\.name"), "");
    assert.equal(await jp.inputValue("#shop\\.name"), "Main Street Auto");
    assert.equal(await jp.locator(".insp-label", { hasText: "Spark plug wires" }).count(), 1);
    assert.equal(await jp.locator('[data-item="ps-fluid"]').count(), 0);
    await jp.click("#edit-list");
    await jp.click("#edit-reset");
    await jp.click("#edit-done");
    assert.equal(await jp.locator('[data-item="ps-fluid"]').count(), 1);
    assert.equal(await jp.locator(".insp-label", { hasText: "Spark plug wires" }).count(), 0);
  });

  await step("inspection: search, start again for the same vehicle, and back up", async () => {
    await jp.click("#saved summary");
    await saved(1);
    await jp.fill("#saved-search", "camry");
    await saved(1);
    await jp.fill("#saved-search", "nobody");
    assert.match(await jp.locator("#saved-note").textContent(), /No saved inspections match/);
    await jp.fill("#saved-search", "");
    await jp.locator('#saved-table [data-act="again"]').click();
    assert.equal(await jp.inputValue("#customer\\.name"), "Dana Price");
    assert.equal(await jp.inputValue("#vehicle\\.vin"), "1HGCR2F31GA123456");
    assert.equal(await jp.inputValue("#vehicle\\.mileage"), "");
    assert.equal(await pressed("belts", "soon"), "false");
    await jp.waitForTimeout(800);
    assert.equal(await jp.locator("#saved-table tbody tr").count(), 1, "not saved until something is entered");
    await jp.fill("#vehicle\\.mileage", "90,115");
    await saved(2);
    const [dl] = await Promise.all([jp.waitForEvent("download"), jp.click('[data-backup="download"]')]);
    const b = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
    assert.equal(b.stores.inspections.length, 2);
    assert.equal(b.stores.jobs.length, 4);
    assert.match(await jp.locator(".backup-msg").textContent(), /4 saved jobs and 2 inspections/);
  });

  await step("inspection: phone layout fits", async () => {
    await jp.setViewportSize({ width: 390, height: 844 });
    const overflow = await jp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `${overflow}px wider than the screen`);
    assert.equal(await jp.locator('[data-item="oil"] .insp-note').isVisible(), false, "note box waits for Soon or Now");
    await jp.click('[data-item="oil"] [data-status="soon"]');
    assert.equal(await jp.locator('[data-item="oil"] .insp-note').isVisible(), true);
    await jp.screenshot({ path: `${SHOTS}/inspection-phone.png`, fullPage: true });
    await jp.setViewportSize({ width: 1280, height: 900 });
  });
  await step("everyday tools bar: marks the page and moves between tools", async () => {
    await jp.goto(`${BASE}/tools/inspection/`);
    assert.equal(await jp.getAttribute('.quick-nav a[href="/tools/inspection/"]', "aria-current"), "page");
    await jp.click('.quick-nav a[href="/tools/core-tracker/"]');
    assert.match(jp.url(), /\/tools\/core-tracker\/$/);
    await jp.click('.quick-nav a[href="/tools/repair-invoice/"]');
    assert.match(jp.url(), /\/tools\/repair-invoice\/$/);
    await jp.setViewportSize({ width: 390, height: 844 });
    const bar = await jp.evaluate(() => { const w = document.querySelector(".quick-nav .wrap"); return w.scrollWidth - w.clientWidth; });
    assert.ok(bar <= 1, `the tools bar needs ${bar}px of scrolling on a phone`);
    for (const short of await jp.locator(".qn-short").all()) assert.equal(await short.isVisible(), true);
    assert.equal(await jp.locator(".quick-nav a").count(), 5);
    await jp.setViewportSize({ width: 1280, height: 900 });
  });

  await step("home page shows saved jobs and inspections", async () => {
    await jp.goto(`${BASE}/`);
    await jp.waitForFunction(() => document.querySelector('[data-status="inspections"]').textContent.length > 0);
    assert.match(await jp.locator('[data-status="jobs"]').textContent(), /^4 saved jobs · Last: Estimate 1003 for Dana Price$/);
    assert.match(await jp.locator('[data-status="inspections"]').textContent(), /^2 saved inspections · Last: Dana Price$/);
    assert.equal(await jp.locator('[data-status="cores"]').textContent(), "");
  });
  await jctx.close();

  // ---- Core charge tracker ----
  const cctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const cp = await cctx.newPage();
  cp.on("pageerror", (e) => errors.push(String(e)));
  cp.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  cp.on("dialog", (d) => d.accept());
  const daysAgo = (n) => { const d = new Date(Date.now() - n * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const coreRows = (n) => cp.waitForFunction((n) => document.querySelectorAll("#cores tbody tr").length === n, n);
  const coreRow = (text) => cp.locator("#cores tbody tr", { hasText: text });
  async function addCore(part, charge, supplier, ago, extra = {}) {
    await cp.fill("#f-part", part);
    await cp.fill("#f-charge", charge);
    await cp.fill("#f-supplier", supplier);
    await cp.fill("#f-date", daysAgo(ago));
    for (const [k, v] of Object.entries(extra)) await cp.fill(`#f-${k}`, v);
    await cp.click("#f-save");
    await cp.waitForFunction((p) => [...document.querySelectorAll("#cores tbody b")].some((b) => b.textContent === p), part);
  }

  await step("cores: empty to start, and a core needs a part and a charge", async () => {
    await cp.goto(`${BASE}/tools/core-tracker/`);
    await cp.waitForFunction(() => /No cores yet/.test(document.querySelector("#list-note").textContent));
    assert.equal(await cp.locator("#t-open").textContent(), "$0.00");
    await cp.click("#f-save");
    assert.match(await cp.locator("#f-error").textContent(), /Type what the part is\. Type the core charge/);
    assert.equal(await cp.getAttribute("#f-part", "aria-invalid"), "true");
  });

  await step("cores: adding keeps the supplier and date for the next one", async () => {
    await addCore("Alternator, reman", "75", "NAPA Main St", 41, { partNo: "13873", invoice: "448812", ro: "1042" });
    assert.equal(await cp.inputValue("#f-part"), "");
    assert.equal(await cp.inputValue("#f-supplier"), "NAPA Main St");
    assert.equal(await cp.inputValue("#f-date"), daysAgo(41));
    assert.match(await cp.locator("#status").textContent(), /Added the Alternator, reman, \$75\.00 core from NAPA Main St/);
    await addCore("Front caliper", "35", "NAPA Main St", 9);
    await addCore("Starter", "40", "O'Reilly", 3, { vehicle: "2011 Camry" });
    await addCore("Rack and pinion", "120", "WorldPac", 60);
    await coreRows(4);
    assert.deepEqual(await cp.locator("#cores tbody b").allTextContents(), ["Rack and pinion", "Alternator, reman", "Front caliper", "Starter"], "oldest first");
    assert.equal(await cp.locator("#t-open").textContent(), "$270.00");
    assert.equal(await cp.locator("#t-overdue").textContent(), "$195.00");
    assert.equal(await cp.locator("#list-total").textContent(), "$270.00");
    assert.deepEqual(await cp.locator("#supplier-list option").evaluateAll((o) => o.map((x) => x.value)), ["NAPA Main St", "O'Reilly", "WorldPac"]);
    assert.match(await coreRow("Alternator").locator("td").first().textContent(), /41 days/);
    assert.equal(await coreRow("Alternator").getAttribute("class"), "is-overdue");
  });

  await step("cores: status changes, credits and rejects", async () => {
    await coreRow("Alternator").locator("select").selectOption("ready");
    await coreRow("Front caliper").locator("select").selectOption("ready");
    assert.equal(await cp.locator("#t-ready").textContent(), "$110.00");
    await coreRow("Rack and pinion").locator("select").selectOption("rejected");
    assert.equal(await cp.locator("#t-lost").textContent(), "$120.00");
    assert.equal(await coreRow("Rack and pinion").count(), 0, "closed cores leave the open list");
    await cp.selectOption("#view", "closed");
    await coreRows(1);
    await cp.selectOption("#view", "open");
    await coreRow("Starter").locator("select").selectOption("credited");
    assert.match(await cp.locator("#status").textContent(), /Starter: credited \$40\.00/);
    await cp.selectOption("#view", "all");
    await coreRow("Starter").locator('[data-act="edit"]').click();
    assert.equal(await cp.locator("#core-form .edit-only").isVisible(), true);
    assert.equal(await cp.inputValue("#f-credit"), "40.00");
    assert.equal(await cp.inputValue("#f-creditedOn"), daysAgo(0));
    await cp.fill("#f-credit", "30");
    await cp.fill("#f-memo", "CM-5521");
    await cp.click("#f-save");
    assert.equal(await cp.locator("#t-lost").textContent(), "$130.00", "a short credit counts as lost");
    assert.match(await coreRow("Starter").textContent(), /credited \$30\.00/);
    assert.equal(await cp.locator("#f-save").textContent(), "Add core");
    await cp.selectOption("#view", "open");
  });

  await step("cores: the overdue limit can be changed", async () => {
    await cp.fill("#flagDays", "60");
    assert.equal(await cp.locator("#t-overdue").textContent(), "$0.00");
    assert.equal(await cp.locator("#tile-overdue").getAttribute("class"), "tile tile-warn");
    await cp.fill("#flagDays", "30");
    assert.equal(await cp.locator("#t-overdue").textContent(), "$75.00");
    await cp.selectOption("#view", "overdue");
    await coreRows(1);
    await cp.selectOption("#view", "open");
  });

  await step("cores: return list for one supplier, printed on its own", async () => {
    const sup = cp.locator("#suppliers tbody tr", { hasText: "NAPA" });
    assert.match(await sup.textContent(), /NAPA Main St2\$110\.002/);
    await sup.locator('[data-act="return"]').click();
    assert.equal(await cp.locator("#return-list").isVisible(), true);
    assert.equal(await cp.locator("#ret-h").textContent(), "Cores to return to NAPA Main St");
    assert.equal(await cp.locator("#ret-table tbody tr").count(), 2);
    assert.equal(await cp.locator("#ret-total").textContent(), "$110.00");
    await cp.emulateMedia({ media: "print" });
    await cp.evaluate(() => document.body.classList.add("print-return"));
    assert.equal(await cp.locator("#return-list").isVisible(), true);
    for (const s of ["#cores", ".core-tiles", "#entry", ".ret-actions", ".site-footer"]) assert.equal(await cp.locator(s).isVisible(), false, `${s} prints`);
    await cp.evaluate(() => document.body.classList.remove("print-return"));
    assert.equal(await cp.locator("#return-list").isVisible(), false, "a normal printout leaves the return list out");
    assert.equal(await cp.locator("#cores").isVisible(), true);
    await cp.emulateMedia({ media: "screen" });
    await cp.click("#ret-done");
    await cp.waitForFunction(() => /Marked 2 cores returned to NAPA Main St/.test(document.querySelector("#status").textContent));
    assert.equal(await cp.locator("#return-list").isVisible(), false);
    assert.equal(await cp.locator("#t-ready").textContent(), "$0.00");
    assert.match(await coreRow("Alternator").textContent(), /returned today/);
    assert.equal(await cp.locator("#t-overdue").textContent(), "$0.00", "the clock restarts when a core goes back");
  });

  await step("cores: search, reload, delete and spreadsheet", async () => {
    await cp.fill("#search", "448812");
    await coreRows(1);
    await cp.fill("#search", "nothing like this");
    assert.match(await cp.locator("#list-note").textContent(), /No cores match/);
    await cp.fill("#search", "");
    await cp.reload();
    await coreRows(2);
    assert.deepEqual(await cp.locator("#cores tbody b").allTextContents(), ["Alternator, reman", "Front caliper"], "open cores, kept after a reload");
    assert.equal(await cp.inputValue("#flagDays"), "30");
    await coreRow("Front caliper").locator('[data-act="delete"]').click();
    await coreRows(1);
    const [dl] = await Promise.all([cp.waitForEvent("download"), cp.click("#csv")]);
    assert.match(dl.suggestedFilename(), /^core-charges-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = fs.readFileSync(await dl.path(), "utf8").trim().split("\r\n");
    assert.equal(csv.length, 4, "header and three cores");
    assert.ok(csv.some((l) => l.includes("Starter") && l.includes("CM-5521") && l.includes("30.00")));
    const [bk] = await Promise.all([cp.waitForEvent("download"), cp.click('[data-backup="download"]')]);
    assert.equal(JSON.parse(fs.readFileSync(await bk.path(), "utf8")).stores.cores.length, 3);
    assert.match(await cp.locator(".backup-msg").textContent(), /and 3 cores/);
  });

  await step("cores: phone layout fits", async () => {
    await cp.setViewportSize({ width: 390, height: 844 });
    const overflow = await cp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `${overflow}px wider than the screen`);
    await cp.screenshot({ path: `${SHOTS}/cores-phone.png`, fullPage: true });
  });
  await step("home page shows the money waiting on cores", async () => {
    await cp.setViewportSize({ width: 1280, height: 900 });
    await cp.goto(`${BASE}/`);
    await cp.waitForFunction(() => document.querySelector('[data-status="cores"]').textContent.length > 0);
    assert.equal(await cp.locator('[data-status="cores"]').textContent(), "$75.00 waiting on 1 core");
  });
  await cctx.close();

  // ---- Shop KPI calculator ----
  const kctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const kp = await kctx.newPage();
  kp.on("pageerror", (e) => errors.push(String(e)));
  kp.on("dialog", (d) => d.accept());
  const kpiUrl = `${BASE}/tools/shop-kpi/`;
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const monthOf = (back) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - back); return d; };
  const nameOf = (d) => `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  const kval = (id) => kp.locator(`#${id} .kpi-val`).textContent();
  const fillMonth = async (vals) => { for (const [k, v] of Object.entries(vals)) await kp.fill(`#${k}`, String(v)); };
  const OCT = { ros: 170, daysOpen: 21, billedHours: 400, paidHours: 500, laborSales: 47000, techPay: 19500, partsSales: 36000, partsCost: 20000, postedRate: 130, otherExpenses: 35000 };

  await step("kpi: first visit shows a sample of last month", async () => {
    await kp.goto(kpiUrl);
    assert.equal(await kp.locator("#month-name").textContent(), nameOf(monthOf(1)));
    assert.equal(await kp.locator("#sample-note").isVisible(), true);
    assert.equal(await kval("k-cars"), "180");
    assert.equal(await kval("k-aro"), "$500.00");
    assert.equal(await kval("k-elr"), "$117.65/hr");
    assert.equal(await kval("k-laborGpPct"), "61.5%");
    assert.equal(await kp.locator("#k-laborGpPct").getAttribute("class"), "kpi is-low");
    assert.match(await kp.locator("#k-partsGpPct .kpi-flag").textContent(), /Close to your 50% target/);
    assert.match(await kp.locator("#k-netProfitPct .kpi-flag").textContent(), /On target/);
    assert.equal(await kp.locator("#tips li").count(), 3);
    assert.match(await kp.locator("#history tbody").textContent(), /\(sample\)/);
    assert.equal(await kp.locator("#next-month").isDisabled(), false);
  });
  await kp.screenshot({ path: `${SHOTS}/kpi-desktop.png`, fullPage: true });

  await step("kpi: moving off the untouched sample drops it", async () => {
    await kp.click("#prev-month");
    assert.equal(await kp.locator("#month-name").textContent(), nameOf(monthOf(2)));
    assert.equal(await kp.inputValue("#ros"), "");
    assert.equal(await kval("k-aro"), "\u2014");
    assert.equal(await kp.locator("#k-aro .kpi-sub").textContent(), "Add repair orders, labor sales and parts sales");
    assert.equal(await kp.locator("#history-empty").isVisible(), true);
    assert.equal(await kp.locator("#tips-card").isVisible(), false);
  });

  await step("kpi: two months compare, and survive a reload", async () => {
    await fillMonth(OCT);
    await kp.click("#next-month");
    assert.equal(await kp.inputValue("#ros"), "", "the sample is gone, so last month starts empty");
    await fillMonth({ ...OCT, ros: 180, daysOpen: 22, billedHours: 442, paidHours: 510, laborSales: 52000, techPay: 20000, partsSales: 38000, partsCost: 20500, otherExpenses: 36000 });
    assert.equal(await kp.locator("#compare-note").textContent(), `Arrows compare with ${nameOf(monthOf(2))}.`);
    const short = MONTHS[monthOf(2).getMonth()].slice(0, 3);
    assert.equal(await kp.locator("#k-cars .kpi-chg").textContent(), `\u25B2 10 from ${short}`);
    assert.equal(await kp.locator("#k-aro .kpi-chg").textContent(), `\u25B2 $11.76 from ${short}`);
    assert.equal(await kp.locator("#k-laborGpPct .kpi-chg").textContent(), `\u25B2 3.0 pts from ${short}`);
    assert.equal(await kp.locator("#history tbody tr").count(), 2);
    await kp.reload();
    assert.equal(await kp.locator("#month-name").textContent(), nameOf(monthOf(1)));
    assert.equal(await kp.inputValue("#ros"), "180");
    assert.equal(await kp.locator("#sample-note").isVisible(), false);
    assert.equal(await kp.locator("#history tbody tr").count(), 2);
  });

  await step("kpi: a blank box says what's missing, a bad one shows an error", async () => {
    await kp.fill("#paidHours", "");
    assert.equal(await kval("k-productivity"), "\u2014");
    assert.equal(await kp.locator("#k-productivity .kpi-sub").textContent(), "Add hours techs were paid");
    await kp.fill("#paidHours", "510");
    await kp.fill("#laborSales", "-5");
    assert.match(await kp.locator("#issues").textContent(), /Labor sales can't be negative/);
    assert.match(await kp.locator("#results").getAttribute("class"), /is-stale/);
    await kp.fill("#laborSales", "52000");
    assert.equal(await kp.locator("#issues li").count(), 0);
  });

  await step("kpi: changing a target changes the flag", async () => {
    await kp.click("#targets-card summary");
    await kp.fill("#t-laborGpPct", "60");
    assert.equal(await kp.locator("#k-laborGpPct").getAttribute("class"), "kpi is-good");
    assert.equal(await kp.locator("#tips li").count(), 2);
    await kp.reload();
    assert.equal(await kp.inputValue("#t-laborGpPct"), "60");
    await kp.click("#targets-card summary");
    await kp.click("#reset-targets");
    assert.equal(await kp.inputValue("#t-laborGpPct"), "70");
  });

  await step("kpi: can't go past this month, history opens a month", async () => {
    await kp.click("#next-month");
    assert.equal(await kp.locator("#month-name").textContent(), nameOf(monthOf(0)));
    assert.equal(await kp.locator("#next-month").isDisabled(), true);
    await kp.locator("#history button[data-key]").first().click();
    assert.equal(await kp.locator("#month-name").textContent(), nameOf(monthOf(1)));
    assert.equal(await kp.inputValue("#ros"), "180");
  });

  await step("kpi: spreadsheet, backup and clearing a month", async () => {
    const [dl] = await Promise.all([kp.waitForEvent("download"), kp.click("#csv")]);
    assert.match(dl.suggestedFilename(), /^shop-kpis-\d{4}-\d{2}\.csv$/);
    const csv = fs.readFileSync(await dl.path(), "utf8").trim().split("\r\n");
    assert.equal(csv.length, 3, "header and two months");
    assert.ok(csv[2].includes(",180,442,510,52000,"));
    const [bk] = await Promise.all([kp.waitForEvent("download"), kp.click('[data-backup="download"]')]);
    const saved = JSON.parse(JSON.parse(fs.readFileSync(await bk.path(), "utf8")).data["fst.shopKpi.v1"]);
    assert.equal(Object.keys(saved.months).length, 2);
    await kp.click("#clear-month");
    assert.equal(await kp.inputValue("#ros"), "");
    assert.equal(await kp.locator("#history tbody tr").count(), 1);
  });

  await step("kpi: a year of months prints on one page", async () => {
    await kp.evaluate(() => {
      const m = { daysOpen: 22, ros: 180, billedHours: 442, paidHours: 510, laborSales: 52000, techPay: 20000, partsSales: 38000, partsCost: 20500, postedRate: 130, otherExpenses: 36000 };
      const months = {};
      for (let i = 1; i <= 12; i++) months[`2025-${String(i).padStart(2, "0")}`] = { ...m, ros: 150 + i };
      localStorage.setItem("fst.shopKpi.v1", JSON.stringify({ open: "2025-12", targets: {}, months }));
    });
    await kp.reload();
    await kp.emulateMedia({ media: "print" });
    const pdf = (await kp.pdf({ format: "Letter", margin: { top: "0.4in", bottom: "0.4in", left: "0.4in", right: "0.4in" } })).toString("latin1");
    await kp.emulateMedia({ media: "screen" });
    assert.equal(pdf.match(/\/Type\s*\/Page(?![s\w])/g).length, 1);
  });

  await step("kpi: phone layout fits, scorecard comes before the tips", async () => {
    await kp.setViewportSize({ width: 390, height: 844 });
    await kp.reload();
    const overflow = await kp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `${overflow}px wider than the screen`);
    assert.equal(await kp.locator(".mobile-rate").isVisible(), true);
    assert.equal(await kp.locator("#mobile-aro").textContent(), "$556");
    const [card, tips] = await Promise.all([kp.locator("#results").boundingBox(), kp.locator("#tips-card").boundingBox()]);
    assert.ok(card.y < tips.y, "scorecard above the tips");
    await kp.screenshot({ path: `${SHOTS}/kpi-phone.png`, fullPage: true });
  });
  await kctx.close();

  // ---- Follow-up list ----
  const fctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const fp = await fctx.newPage();
  fp.on("pageerror", (e) => errors.push(String(e)));
  fp.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  fp.on("dialog", (d) => d.accept());
  const fuUrl = `${BASE}/tools/follow-ups/`;
  const fuCard = (text) => fp.locator(".fu-card", { hasText: text });
  const fuToday = daysAgo(0);

  await step("follow-ups: empty to start, and a hand-added one needs a way to reach them", async () => {
    await fp.goto(fuUrl);
    await fp.waitForFunction(() => /Nothing to follow up yet/.test(document.querySelector("#list-note").textContent));
    assert.equal(await fp.locator("#suggest").isVisible(), false);
    assert.equal(await fp.locator("#t-now").textContent(), "0");
    await fp.click("#add-open");
    assert.equal(await fp.inputValue("#f-due"), fuToday);
    await fp.fill("#f-name", "Chris Wong");
    await fp.fill("#f-items", "Front tires\nAlignment");
    await fp.click("#f-save");
    assert.match(await fp.locator("#f-error").textContent(), /phone number or email/);
    await fp.fill("#f-phone", "555-010-0111");
    await fp.click("#f-save");
    await fp.waitForSelector(".fu-card");
    assert.equal(await fp.locator("#fu-form").isVisible(), false);
    assert.match(await fuCard("Chris Wong").locator(".fu-due").textContent(), /Due today/);
    assert.equal(await fuCard("Chris Wong").locator(".fu-items li").count(), 2);
    assert.equal(await fp.locator("#t-now").textContent(), "1");
  });

  await step("follow-ups: suggested from inspections and estimates, added or hidden", async () => {
    await fp.evaluate(async ([d9, d3, d40, d0]) => {
      const db = await import("/assets/db.js");
      const { blankInspection } = await import("/tools/inspection/inspect.js");
      localStorage.setItem("fst.repairInvoice.v1", JSON.stringify({ shop: { name: "Main Street Auto", phone: "(555) 010-0000" } }));
      const i = blankInspection(d9);
      Object.assign(i, { id: "fi1", savedAt: `${d9}T10:00:00Z`, customer: { name: "Dana Ruiz", phone: "(555) 010-0142" },
        vehicle: { year: "2015", make: "Ford", model: "F-150", engine: "", vin: "1FTEW1EF5FFA00001", plate: "", mileage: "" },
        items: { wipers: { status: "soon", note: "streaking" }, "brake-lines": { status: "now", note: "rusted at rear" } } });
      await db.put("inspections", i);
      const car = (model) => ({ year: "2012", make: "Toyota", model, engine: "", vin: "", plate: "" });
      const labor = (desc) => ({ type: "labor", desc, partNo: "", qty: "1.0", price: "100" });
      const base = { settings: {}, concern: "" };
      await db.put("jobs", { ...base, id: "fj1", type: "estimate", number: "2001", date: d3, savedAt: d3, customer: { name: "Sam Lee", phone: "555-010-0177", email: "sam@example.com" }, vehicle: car("Camry"), lines: [labor("Replace water pump")] });
      await db.put("jobs", { ...base, id: "fj2", type: "estimate", number: "2002", date: d40, savedAt: d40, customer: { name: "Pat Moore", phone: "555-010-0188" }, vehicle: car("RAV4"), lines: [labor("Front struts"), labor("Alignment")] });
      await db.put("jobs", { ...base, id: "fj3", type: "invoice", number: "2002", fromId: "fj2", date: d40, savedAt: d40, customer: { name: "Pat Moore", phone: "555-010-0188" }, vehicle: car("RAV4"), lines: [labor("Alignment")] });
      await db.put("jobs", { ...base, id: "fj4", type: "estimate", number: "2003", date: d0, savedAt: d0, customer: { name: "Lee Park", phone: "555-010-0199" }, vehicle: car("Corolla"), lines: [labor("Brakes")] });
    }, [daysAgo(9), daysAgo(3), daysAgo(40), fuToday]);
    await fp.reload();
    await fp.waitForSelector(".fu-sug");
    const names = await fp.locator(".fu-sug-head b").allTextContents();
    assert.deepEqual(names.sort(), ["Dana Ruiz", "Pat Moore", "Sam Lee"], "today's estimate isn't suggested yet");
    const pat = fp.locator(".fu-sug", { hasText: "Pat Moore" });
    assert.match(await pat.textContent(), /Declined on estimate 2002/);
    assert.deepEqual(await pat.locator(".fu-items li").allTextContents(), ["Front struts"], "only what was left off the invoice");
    await pat.locator('[data-act="dismiss"]').click();
    assert.equal(await fp.locator(".fu-sug").count(), 2);
    await fp.locator(".fu-sug", { hasText: "Dana Ruiz" }).locator('[data-act="add"]').click();
    await fp.waitForFunction(() => /Added Dana Ruiz, to call now/.test(document.querySelector("#status").textContent));
    assert.match(await fuCard("Dana Ruiz").locator(".fu-due").textContent(), /Due today/, "added late, it's due today rather than overdue");
    assert.match(await fuCard("Dana Ruiz").textContent(), /Brake lines and hoses \(rusted at rear\)/);
    assert.equal(await fp.locator(".fu-sug").count(), 1);
    await fp.reload();
    await fp.waitForSelector(".fu-sug");
    assert.deepEqual(await fp.locator(".fu-sug-head b").allTextContents(), ["Sam Lee"], "added and hidden ones stay gone after a reload");
    await fp.click("#undismiss");
    assert.equal(await fp.locator(".fu-sug").count(), 2);
    await fp.click("#sug-none");
    assert.equal(await fp.locator("#suggest").isVisible(), false);
  });

  await step("follow-ups: call and text links, the written message and the contact log", async () => {
    const dana = fuCard("Dana Ruiz");
    assert.equal(await dana.locator('a[data-how="call"]').getAttribute("href"), "tel:5550100142");
    const sms = await dana.locator('a[data-how="text"]').getAttribute("href");
    assert.ok(sms.startsWith("sms:5550100142?&body="));
    const body = decodeURIComponent(sms.split("body=")[1]);
    assert.match(body, /^Hi Dana, it's Main Street Auto\. When your 2015 Ford F-150 was in on \d+\/\d+, we noted brake lines and hoses \(rusted at rear\) and wiper blades \(streaking\)\./);
    assert.equal(await dana.locator('a[data-how="email"]').count(), 0, "no email address, no email button");
    await fp.evaluate(() => document.addEventListener("click", (e) => { if (e.target.closest("a[data-how]")) e.preventDefault(); }, true));
    await dana.locator('a[data-how="text"]').click();
    await fp.waitForFunction(() => /Texted Dana Ruiz/.test(document.querySelector("#status").textContent));
    assert.match(await dana.locator(".fu-log").textContent(), /^Texted \d+\/\d+$/);
    await fp.fill("#message", "{name}, your {vehicle} is due: {items}. {shop} {phone}");
    const sms2 = decodeURIComponent((await dana.locator('a[data-how="text"]').getAttribute("href")).split("body=")[1]);
    assert.equal(sms2, "Dana, your 2015 Ford F-150 is due: brake lines and hoses (rusted at rear) and wiper blades (streaking). Main Street Auto (555) 010-0000");
    await fp.click("#message-reset");
    assert.match(await fp.inputValue("#message"), /^Hi \{name\}/);
  });

  await step("follow-ups: remind me again, booked, done and back on the list", async () => {
    await fuCard("Chris Wong").locator(".fu-snooze").selectOption("7");
    await fp.waitForFunction(() => document.querySelector(".fu-group-week")?.textContent.includes("Chris Wong"));
    assert.equal(await fp.locator("#t-week").textContent(), "1");
    await fuCard("Dana Ruiz").locator('[data-act="booked"]').click();
    assert.equal(await fuCard("Dana Ruiz").count(), 0, "off the call list");
    assert.equal(await fp.locator("#t-booked").textContent(), "1");
    await fp.selectOption("#view", "booked");
    await fuCard("Dana Ruiz").locator('[data-act="done"]').click();
    assert.equal(await fp.locator(".fu-card").count(), 0);
    await fp.selectOption("#view", "closed");
    assert.match(await fuCard("Dana Ruiz").locator(".fu-due").textContent(), /^Done$/);
    await fuCard("Dana Ruiz").locator('[data-act="reopen"]').click();
    await fp.selectOption("#view", "todo");
    assert.equal(await fuCard("Dana Ruiz").count(), 1);
  });

  await step("follow-ups: edit, search, a later invoice, reload and delete", async () => {
    await fuCard("Chris Wong").locator('[data-act="edit"]').click();
    assert.equal(await fp.inputValue("#f-items"), "Front tires\nAlignment");
    await fp.fill("#f-notes", "Best after 4 pm");
    await fp.click("#f-save");
    assert.equal(await fuCard("Chris Wong").locator(".fu-notes").textContent(), "Best after 4 pm");
    await fp.fill("#search", "f-150");
    assert.deepEqual(await fp.locator(".fu-head h4").allTextContents(), ["Dana Ruiz"]);
    await fp.fill("#search", "");
    await fp.evaluate(async (d0) => {
      const db = await import("/assets/db.js");
      await db.put("jobs", { id: "fj5", type: "invoice", number: "2004", date: d0, savedAt: d0, settings: {}, customer: { name: "Dana Ruiz" },
        vehicle: { year: "2015", make: "Ford", model: "F-150", vin: "1FTEW1EF5FFA00001" }, lines: [] });
    }, fuToday);
    await fp.reload();
    await fp.waitForSelector(".fu-card");
    assert.match(await fuCard("Dana Ruiz").locator(".fu-hint").textContent(), /Invoice 2004 .* Was the work done then\?/);
    assert.equal(await fuCard("Chris Wong").locator(".fu-hint").count(), 0);
    await fuCard("Chris Wong").locator('[data-act="delete"]').click();
    assert.equal(await fuCard("Chris Wong").count(), 0);
    await fp.reload();
    await fp.waitForSelector(".fu-card");
    assert.deepEqual(await fp.locator(".fu-head h4").allTextContents(), ["Dana Ruiz"]);
  });

  await step("follow-ups: start an estimate, backup, and the home page", async () => {
    await fuCard("Dana Ruiz").locator('[data-act="estimate"]').click();
    await fp.waitForURL(/\/tools\/repair-invoice\/$/);
    await fp.waitForFunction(() => /from the follow-up/.test(document.querySelector("#status").textContent));
    assert.equal(await fp.inputValue("#customer\\.name"), "Dana Ruiz");
    assert.equal(await fp.inputValue("#vehicle\\.make"), "Ford");
    assert.match(await fp.inputValue("#concern"), /^Follow-up on work noted \d+\/\d+\/\d{4}\.$/);
    const descs = await fp.locator("#lines textarea.desc").evaluateAll((els) => els.map((e) => e.value));
    assert.deepEqual(descs, ["Brake lines and hoses (rusted at rear)", "Wiper blades (streaking)"]);
    const [dl] = await Promise.all([fp.waitForEvent("download"), fp.click('[data-backup="download"]')]);
    const b = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
    assert.equal(b.stores.followups.length, 1);
    assert.match(await fp.locator(".backup-msg").textContent(), /1 follow-up/);
    await fp.goto(`${BASE}/`);
    await fp.waitForFunction(() => document.querySelector('[data-status="followups"]').textContent.length > 0);
    assert.match(await fp.locator('[data-status="followups"]').textContent(), /^1 customer to call today$/);
  });

  await step("follow-ups: phone layout fits, and the printout leaves out the buttons", async () => {
    await fp.goto(fuUrl);
    await fp.waitForSelector(".fu-card");
    await fp.setViewportSize({ width: 390, height: 844 });
    const overflow = await fp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `page is ${overflow}px wider than the screen`);
    const call = await fuCard("Dana Ruiz").locator('a[data-how="call"]').boundingBox();
    assert.ok(call.height >= 44, "Call is easy to tap");
    await fp.screenshot({ path: `${SHOTS}/followups-phone.png`, fullPage: true });
    await fp.setViewportSize({ width: 1280, height: 900 });
    await fp.emulateMedia({ media: "print" });
    assert.equal(await fuCard("Dana Ruiz").locator(".fu-actions").isVisible(), false);
    assert.equal(await fp.locator("#suggest").isVisible(), false);
    assert.equal(await fp.locator("#print-title").isVisible(), true);
    await fp.emulateMedia({ media: "screen" });
  });
  await fctx.close();

  // ---- Invoice maker: canned jobs ----
  const nctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const np = await nctx.newPage();
  np.on("pageerror", (e) => errors.push(String(e)));
  np.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  np.on("dialog", (d) => d.accept());
  const cannedItems = () => np.locator("#canned .canned-item b").allTextContents();
  const cannedItem = (name) => np.locator("#canned .canned-item", { has: np.locator("b", { hasText: new RegExp(`^${name}$`) }) });
  const lineDescs = () => np.locator('#lines tbody [data-field="desc"]').evaluateAll((els) => els.map((e) => e.value));

  await step("canned: none to start, and the common starters can be added", async () => {
    await np.goto(`${BASE}/tools/repair-invoice/`);
    await np.click("#new-doc");
    assert.equal(await np.locator("#canned").isVisible(), false);
    await np.click("#canned-open");
    assert.equal(await np.locator("#canned-open").getAttribute("aria-expanded"), "true");
    assert.match(await np.locator("#canned .canned-hint").textContent(), /No canned jobs yet/);
    assert.equal(await np.locator('#canned [data-canned="manage"]').isVisible(), false);
    await np.click('#canned [data-canned="starters"]');
    assert.equal((await cannedItems()).length, 8);
    assert.equal(await np.locator('#canned [data-canned="starters"]').isVisible(), false);
    assert.match(await np.locator("#status").textContent(), /Added 8 common jobs/);
    assert.equal(await cannedItem("Battery replacement").locator("span span").textContent(), "2 lines, prices not set");
  });

  await step("canned: tapping one replaces the blank lines and goes to the first blank hours", async () => {
    await cannedItem("Front brakes, pads and rotors").click();
    assert.equal(await np.locator("#canned").isVisible(), false);
    assert.deepEqual(await lineDescs(), ["Replace front brake pads and rotors", "Front brake pads", "Front brake rotor"]);
    assert.match(await np.locator("#status").textContent(), /^Added “Front brakes, pads and rotors”, 3 lines\. Fill in the hours and prices that are blank\.$/);
    assert.equal(await np.evaluate(() => [document.activeElement.dataset.field, document.activeElement.closest("tr").dataset.index].join()), "qty,0");
  });

  await step("canned: saving the priced lines under the same name replaces the starter", async () => {
    const row = (i) => np.locator(`#lines tbody tr[data-index="${i}"]`);
    await row(0).locator('[data-field="qty"]').fill("1.8");
    await row(0).locator('[data-field="price"]').fill("135");
    await row(1).locator('[data-field="partNo"]').fill("D1234");
    await row(1).locator('[data-field="price"]').fill("74.99");
    await row(2).locator('[data-field="price"]').fill("89.50");
    await np.click("#canned-open");
    await np.click('#canned [data-canned="save"]');
    assert.equal(await np.locator("#canned .canned-edit").isVisible(), true);
    assert.equal(await np.locator("#canned .canned-pick").isVisible(), false);
    assert.equal(await np.inputValue("#canned .canned-name"), "Replace front brake pads and rotors");
    assert.equal(await np.locator("#canned .canned-row").count(), 3);
    await np.fill("#canned .canned-name", "front brakes, pads and rotors");
    await np.click('#canned [data-canned="commit"]');
    assert.match(await np.locator("#status").textContent(), /^Updated the canned job “front brakes, pads and rotors”, 3 lines\.$/);
    assert.equal((await cannedItems()).length, 8);
    assert.equal((await cannedItems())[0], "front brakes, pads and rotors", "used once, so it comes first");
    assert.equal(await np.locator("#canned .canned-item").first().locator("span span").textContent(), "3 lines, $496.99");
    assert.equal(await np.locator("#t-labor").textContent(), "$243.00", "saving didn't change the estimate");
  });

  await step("canned: a second job adds below the first, and a new estimate gets the prices", async () => {
    await cannedItem("Oil and filter change").click();
    assert.equal((await lineDescs()).length, 6);
    await np.click("#new-doc");
    await np.click("#canned-open");
    await np.locator("#canned .canned-item").first().click();
    assert.deepEqual(await lineDescs(), ["Replace front brake pads and rotors", "Front brake pads", "Front brake rotor"]);
    assert.equal(await np.inputValue('#lines tbody tr[data-index="1"] [data-field="partNo"]'), "D1234");
    assert.equal(await np.locator("#t-labor").textContent(), "$243.00");
    assert.equal(await np.locator("#t-parts").textContent(), "$253.99");
    assert.match(await np.locator("#status").textContent(), /3 lines\.$/, "nothing blank to fill in");
  });

  await step("canned: change one's lines and name, check the name, delete one", async () => {
    await np.click("#canned-open");
    await np.click('#canned [data-canned="manage"]');
    assert.equal(await np.locator('#canned [data-canned="manage"]').textContent(), "Done changing");
    await cannedItem("Oil and filter change").locator('[data-canned="change"]').click();
    assert.equal(await np.locator("#canned .canned-edit-title").textContent(), "Change “Oil and filter change”");
    await np.fill("#canned .canned-name", "Battery replacement");
    await np.click('#canned [data-canned="commit"]');
    assert.match(await np.locator("#canned .canned-problem").textContent(), /already a canned job called “Battery replacement”/);
    await np.fill("#canned .canned-name", "");
    await np.click('#canned [data-canned="commit"]');
    assert.match(await np.locator("#canned .canned-problem").textContent(), /Give the canned job a name/);
    await np.fill("#canned .canned-name", "Oil change, synthetic");
    await np.locator('#canned .canned-row[data-index="0"] [data-cf="qty"]').fill("0.5");
    await np.locator('#canned .canned-row[data-index="0"] [data-cf="price"]').fill("135");
    await np.locator('#canned .canned-row[data-index="1"] [data-cf="price"]').fill("8.99");
    await np.locator('#canned .canned-row[data-index="2"] [data-cf="price"]').fill("9.49");
    await np.click('#canned [data-canned="add-line"]');
    await np.locator('#canned .canned-row[data-index="3"] [data-cf="type"]').selectOption("fee");
    await np.locator('#canned .canned-row[data-index="3"] [data-cf="desc"]').fill("Oil disposal");
    await np.locator('#canned .canned-row[data-index="3"] [data-cf="price"]').fill("3");
    await np.click('#canned [data-canned="commit"]');
    assert.match(await np.locator("#status").textContent(), /^Updated the canned job “Oil change, synthetic”, 4 lines\.$/);
    assert.equal(await cannedItem("Oil change, synthetic").locator("span span").first().textContent(), "4 lines, $124.94");
    assert.equal(await cannedItem("Oil and filter change").count(), 0);
    await cannedItem("Battery replacement").locator('[data-canned="delete"]').click();
    assert.equal((await cannedItems()).length, 7);
    assert.equal(await np.locator("#lines tbody tr").count(), 3, "changing canned jobs leaves the estimate alone");
  });

  await step("canned: Escape closes, kept after a reload, and in storage for backups", async () => {
    await np.keyboard.press("Escape");
    assert.equal(await np.locator("#canned").isVisible(), false);
    await np.reload();
    await np.click("#canned-open");
    assert.equal((await cannedItems()).length, 7);
    assert.equal(await np.locator("#canned .canned-search").isVisible(), true, "search shows once there are seven or more");
    await np.fill("#canned .canned-search", "disposal");
    assert.deepEqual(await cannedItems(), ["Oil change, synthetic"]);
    await np.fill("#canned .canned-search", "");
    const stored = await np.evaluate(() => JSON.parse(localStorage.getItem("fst.cannedJobs.v1")).jobs.length);
    assert.equal(stored, 7);
  });

  await step("canned: phone layout fits, and the panel isn't printed", async () => {
    await np.setViewportSize({ width: 390, height: 844 });
    await np.locator("#canned").scrollIntoViewIfNeeded();
    assert.ok(await np.evaluate(() => document.documentElement.scrollWidth <= 390), "no sideways scroll");
    await np.locator("#canned").screenshot({ path: `${SHOTS}/canned-phone.png` });
    await np.click('#canned [data-canned="manage"]');
    await cannedItem("Oil change, synthetic").locator('[data-canned="change"]').click();
    assert.ok(await np.evaluate(() => document.documentElement.scrollWidth <= 390), "the change form fits too");
    await np.locator("#canned .canned-edit").screenshot({ path: `${SHOTS}/canned-edit-phone.png` });
    await np.emulateMedia({ media: "print" });
    assert.equal(await np.locator("#canned").isVisible(), false);
    await np.emulateMedia({ media: "screen" });
  });
  await nctx.close();

  // ---- VIN decoder ----
  const vctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await vctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
  const vfix = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url)));
  const vpic = { "1HGCR2F31GA123456": vfix("vpic-2016-honda-accord"), "1FTFW1EF5EKE12345": vfix("vpic-2014-ford-f150") };
  const vurls = [];
  let vdown = false;
  await vctx.route("https://vpic.nhtsa.dot.gov/**", (r) => {
    vurls.push(r.request().url());
    const vin = r.request().url().match(/DecodeVinValues\/([A-Z0-9]+)/)[1];
    return vdown ? r.abort() : r.fulfill({ headers: cors, json: vpic[vin] || { Results: [{ ErrorCode: "11", Make: "", Model: "" }] } });
  });
  await vctx.route("https://api.nhtsa.gov/**", (r) => {
    const u = new URL(r.request().url());
    vurls.push(u.href);
    if (vdown) return r.abort();
    if (u.pathname.endsWith("/makes")) return r.fulfill({ headers: cors, json: { results: [{ make: "HONDA" }, { make: "FORD" }, { make: "HONDA" }] } });
    if (u.pathname.endsWith("/models")) return r.fulfill({ headers: cors, json: { results: [{ model: "F-150" }, { model: "ESCAPE" }] } });
    const model = u.searchParams.get("model").toUpperCase();
    const results = model === "ACCORD" ? [
      { NHTSACampaignNumber: "18V268000", ReportReceivedDate: "24/04/2018", Component: "ELECTRICAL SYSTEM", Summary: "Battery sensor may short.", Consequence: "Fire risk.", Remedy: "Dealers will fix it free.", parkOutSide: true },
      { NHTSACampaignNumber: "16V346000", ReportReceivedDate: "20/05/2016", Component: "AIR BAGS", Summary: "Inflator may rupture.", Consequence: "Injury.", Remedy: "Replace inflator." },
    ] : model === "ESCAPE" ? [{ NHTSACampaignNumber: "19V000000", ReportReceivedDate: "02/01/2019", Component: "FUEL SYSTEM", Summary: "Fuel line may leak." }] : [];
    return r.fulfill({ headers: cors, json: { Count: results.length, results } });
  });
  const vp = await vctx.newPage();
  vp.on("pageerror", (e) => errors.push(String(e)));
  vp.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const vinUrl = `${BASE}/tools/vin-decoder/`;

  await step("vin decoder: counts and checks the VIN as it's typed", async () => {
    await vp.goto(vinUrl);
    assert.equal(await vp.locator("#result").isVisible(), false);
    assert.equal(await vp.locator("#recent-card").isVisible(), false);
    await vp.fill("#vin", "1hgcr2f31");
    assert.equal(await vp.locator("#vin-count").textContent(), "9 of 17 characters");
    await vp.fill("#vin", "1HGCR2F31GA12345O");
    assert.match(await vp.locator("#vin-count").textContent(), /never use I, O or Q/);
    await vp.fill("#vin", "1HGCR2F32GA123456");
    assert.match(await vp.locator("#vin-count").textContent(), /doesn't add up/);
    await vp.fill("#vin", "1HGCR2F3");
    await vp.click("#decode");
    assert.match(await vp.locator("#status").textContent(), /A VIN has 17 characters\. This one has 8\./);
    assert.equal(vurls.length, 0, "nothing sent for a VIN that can't be right");
  });

  await step("vin decoder: decodes the full spec sheet, the VIN's parts and the recalls", async () => {
    await vp.fill("#vin", "1hgcr2f31-ga123456");
    await vp.press("#vin", "Enter");
    await vp.waitForFunction(() => /NHTSA lists/.test(document.querySelector("#recall-msg").textContent));
    assert.equal(await vp.inputValue("#vin"), "1HGCR2F31GA123456");
    assert.equal(await vp.locator("#veh-name").textContent(), "2016 Honda Accord LX");
    assert.equal(await vp.locator("#veh-sub").textContent(), "2.4L 4-cyl · Sedan/Saloon · 4x2");
    assert.equal(await vp.locator("#veh-warn").isVisible(), false);
    const spec = async (label) => vp.locator(`#specs dt:text-is("${label}") + dd`).textContent();
    assert.equal(await spec("Engine code"), "K24W1");
    assert.equal(await spec("Transmission"), "Continuously Variable Transmission (CVT)");
    assert.equal(await spec("Plant"), "Marysville, Ohio, United States (USA)");
    assert.deepEqual(await vp.locator("#parts .vin-part-chars").allTextContents(), ["1HG", "CR2F3", "1", "G", "A", "123456"]);
    assert.equal(await vp.locator("#parts .vin-part.is-bad").count(), 0);
    assert.equal(await vp.locator("#recall-msg").textContent(), "NHTSA lists 2 recalls for the 2016 Honda Accord. 1 says not to drive it or to park it outside.");
    assert.equal(await vp.locator("#recalls details.recall").count(), 2);
    assert.match(await vp.locator("#recalls details.recall").first().locator("summary").textContent(), /^Park outside: electrical system/);
    assert.ok(vurls.some((u) => /recallsByVehicle\?make=Honda&model=Accord&modelYear=2016/.test(u)), "the plain model goes to the recalls API");
    assert.match(vp.url(), /\?vin=1HGCR2F31GA123456$/);
    assert.match(await vp.title(), /^2016 Honda Accord LX \| VIN Decoder/);
    await vp.screenshot({ path: `${SHOTS}/vin-decoder-desktop.png`, fullPage: true });
  });

  await step("vin decoder: copy specs, a bad check digit, recent lookups and a link with the VIN", async () => {
    await vp.click("#copy");
    const copied = await vp.evaluate(() => navigator.clipboard.readText());
    assert.match(copied, /^2016 Honda Accord LX\nVIN 1HGCR2F31GA123456\n\nVEHICLE\n/);
    assert.match(copied, /\nEngine code: K24W1\n/);
    await vctx.route("https://www.nhtsa.gov/**", (r) => r.fulfill({ contentType: "text/html", body: "<title>NHTSA</title>" }));
    const [popup] = await Promise.all([vp.waitForEvent("popup"), vp.click("#nhtsa-vin")]);
    assert.equal(popup.url(), "https://www.nhtsa.gov/recalls");
    await popup.close();
    await vp.waitForFunction(() => /Paste it into the search box/.test(document.querySelector("#status").textContent));
    assert.equal(await vp.evaluate(() => navigator.clipboard.readText()), "1HGCR2F31GA123456");
    await vp.fill("#vin", "1FTFW1EF5EKE12345");
    await vp.click("#decode");
    await vp.waitForFunction(() => /2014 Ford F-150/.test(document.querySelector("#veh-name").textContent));
    assert.match(await vp.locator("#veh-warn").textContent(), /flagged this VIN/);
    assert.equal(await vp.locator("#parts .vin-part.is-bad .vin-part-chars").textContent(), "5");
    await vp.waitForFunction(() => /NHTSA lists no recalls for the 2014 Ford F-150\./.test(document.querySelector("#recall-msg").textContent));
    assert.deepEqual(await vp.locator("#recent .recent-item b").allTextContents(), ["2014 Ford F-150", "2016 Honda Accord LX"]);
    await vp.locator("#recent .recent-item", { hasText: "Accord" }).click();
    await vp.waitForFunction(() => document.querySelector("#veh-name").textContent === "2016 Honda Accord LX");
    assert.deepEqual(await vp.locator("#recent .recent-item b").allTextContents(), ["2016 Honda Accord LX", "2014 Ford F-150"]);
    await vp.goto(`${vinUrl}?vin=1FTFW1EF5EKE12345`);
    await vp.waitForFunction(() => /F-150/.test(document.querySelector("#veh-name").textContent));
    assert.equal(await vp.inputValue("#vin"), "1FTFW1EF5EKE12345");
  });

  await step("vin decoder: recalls by year, make and model, without a VIN", async () => {
    assert.equal(await vp.locator("#m-make").isDisabled(), true);
    await vp.selectOption("#m-year", "2019");
    await vp.waitForFunction(() => document.querySelector("#m-make").options.length > 1);
    assert.deepEqual(await vp.locator("#m-make option").allTextContents(), ["Pick a make", "Ford", "Honda"]);
    await vp.selectOption("#m-make", "FORD");
    await vp.waitForFunction(() => document.querySelector("#m-model").options.length > 1);
    assert.equal(await vp.locator("#m-check").isDisabled(), true);
    await vp.selectOption("#m-model", "ESCAPE");
    await vp.click("#m-check");
    await vp.waitForFunction(() => /NHTSA lists/.test(document.querySelector("#m-msg").textContent));
    assert.equal(await vp.locator("#m-msg").textContent(), "NHTSA lists 1 recall for the 2019 Ford ESCAPE.");
    assert.equal(await vp.locator("#m-recalls details.recall").count(), 1);
  });

  await step("vin decoder: NHTSA down shows a clear message", async () => {
    vdown = true;
    await vp.fill("#vin", "1HGCR2F31GA123456");
    await vp.click("#decode");
    await vp.waitForFunction(() => /internet connection/.test(document.querySelector("#status").textContent));
    assert.match(await vp.locator("#status").getAttribute("class"), /bad/);
    vdown = false;
  });

  await step("vin decoder: Start an estimate and Start an inspection carry the vehicle over", async () => {
    await vp.goto(`${vinUrl}?vin=1HGCR2F31GA123456`);
    await vp.waitForFunction(() => /Accord/.test(document.querySelector("#veh-name").textContent));
    await vp.click("#to-estimate");
    await vp.waitForURL(/\/tools\/repair-invoice\/$/);
    await vp.waitForFunction(() => /from the VIN decoder/.test(document.querySelector("#status").textContent));
    assert.match(await vp.locator("#status").textContent(), /^New estimate \d+ for the 2016 Honda Accord LX, from the VIN decoder\./);
    assert.equal(await vp.inputValue("#vehicle\\.vin"), "1HGCR2F31GA123456");
    assert.equal(await vp.inputValue("#vehicle\\.engine"), "2.4L 4-cyl");
    assert.equal(await vp.inputValue("#customer\\.name"), "");
    assert.equal(await vp.locator("#lines tbody tr").count(), 2, "the usual blank labor and part lines");
    assert.equal(await vp.evaluate(() => document.activeElement.id), "customer.name");
    await vp.goto(`${vinUrl}?vin=1FTFW1EF5EKE12345`);
    await vp.waitForFunction(() => /F-150/.test(document.querySelector("#veh-name").textContent));
    await vp.click("#to-inspection");
    await vp.waitForURL(/\/tools\/inspection\/$/);
    await vp.waitForFunction(() => /from the VIN decoder/.test(document.querySelector("#status").textContent));
    assert.equal(await vp.inputValue("#vehicle\\.model"), "F-150");
    assert.equal(await vp.inputValue("#vehicle\\.vin"), "1FTFW1EF5EKE12345");
    assert.equal(await vp.evaluate(() => localStorage.getItem("fst.meta.handoff")), null, "the handoff is used once");
    await vp.reload();
    assert.equal(await vp.inputValue("#vehicle\\.model"), "F-150", "kept after a reload, and not handed over again");
  });

  await step("vin decoder: phone layout fits, and the printout is just the vehicle", async () => {
    await vp.goto(`${vinUrl}?vin=1HGCR2F31GA123456`);
    await vp.waitForFunction(() => /NHTSA lists/.test(document.querySelector("#recall-msg").textContent));
    await vp.setViewportSize({ width: 390, height: 844 });
    const overflow = await vp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `page is ${overflow}px wider than the screen`);
    await vp.screenshot({ path: `${SHOTS}/vin-decoder-phone.png`, fullPage: true });
    await vp.emulateMedia({ media: "print" });
    for (const sel of ["#by-model", "#recent-card", ".vin-card", ".vin-actions", ".explain"]) assert.equal(await vp.locator(sel).isVisible(), false, sel);
    assert.equal(await vp.locator("#specs").isVisible(), true);
    await vp.emulateMedia({ media: "screen" });
    await vp.setViewportSize({ width: 1280, height: 900 });
  });

  // ---- Tire size calculator ----
  const tctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const tp = await tctx.newPage();
  tp.on("pageerror", (e) => errors.push(String(e)));
  tp.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  const tireUrl = `${BASE}/tools/tire-size/`;

  await step("tire size: the sample compares a plus size", async () => {
    await tp.goto(tireUrl);
    assert.equal(await tp.inputValue("#tire-a"), "225/65R17");
    assert.equal(await tp.inputValue("#tire-b"), "235/60R18");
    assert.match(await tp.locator("#verdict").textContent(), /^2\.1% taller: within 3%/);
    assert.equal(await tp.locator("#verdict").getAttribute("class"), "tire-verdict ok");
    assert.equal(await tp.locator("#dims tbody tr").count(), 5);
    assert.match(await tp.locator("#dims tbody tr").first().textContent(), /28\.5 in.*29\.1 in.*\+0\.59 in \(\+2\.1%\)/);
    assert.equal(await tp.locator("#speedo tbody tr").count(), 6);
    assert.match(await tp.locator("#notes").textContent(), /really doing 61\.2 mph/);
    assert.equal(await tp.locator("#same-card").isVisible(), true);
    assert.equal(await tp.locator("#ratings-box").isVisible(), false, "no load or speed typed, so no ratings box");
    assert.equal(await tp.locator("#draw g").count(), 2, "both tires drawn");
    assert.deepEqual(await tp.locator("#draw .tire-draw-name").allTextContents(), ["225/65R17", "235/60R18"]);
    assert.equal(await tp.getAttribute("#draw", "aria-label"), "Drawn to scale: 225/65R17 is 28.5 in tall and 8.9 in wide; 235/60R18 is 29.1 in tall and 9.3 in wide.");
    assert.equal(await tp.locator("#draw .tire-draw-top").count(), 1, "a line marks the taller tire's top");
    assert.match(tp.url(), /\?a=225%2F65R17&b=235%2F60R18$/);
    await tp.screenshot({ path: `${SHOTS}/tire-size.png`, fullPage: true });
  });

  await step("tire size: reads sizes typed any way, and explains bad ones", async () => {
    await tp.fill("#tire-b", "");
    await tp.fill("#tire-a", "2254517");
    assert.equal(await tp.locator("#read-a").textContent(), "Metric (passenger), 225 mm wide, 45 series, on a 17 in wheel");
    assert.equal(await tp.locator("#result-h").textContent(), "225/45R17");
    assert.equal(await tp.locator("#speedo-box").isVisible(), false);
    assert.match(await tp.locator("#verdict").textContent(), /Type a second size/);
    assert.match(await tp.locator("#dims tbody tr").first().textContent(), /25\.0 in/);
    assert.equal(await tp.locator("#draw g").count(), 1, "one size, one tire drawn");
    await tp.fill("#tire-a", "225/47R17");
    assert.match(await tp.locator("#read-a").textContent(), /goes up in fives/);
    assert.equal(await tp.getAttribute("#tire-a", "aria-invalid"), "true");
    assert.equal(await tp.locator("#result").isVisible(), false);
    assert.equal(await tp.locator("#same-card").isVisible(), false);
  });

  await step("tire size: a same-height size goes into the comparison", async () => {
    await tp.fill("#tire-a", "225/45R17");
    const btn = tp.locator('#same [data-size="225/40R18"]');
    assert.equal(await btn.count(), 1);
    await btn.click();
    assert.equal(await tp.inputValue("#tire-b"), "225/40R18");
    assert.match(await tp.locator("#verdict").textContent(), /within 3%/);
    await tp.click("#swap");
    assert.equal(await tp.inputValue("#tire-a"), "225/40R18");
    assert.equal(await tp.inputValue("#tire-b"), "225/45R17");
  });

  await step("tire size: a big jump and a lower load and speed rating warn", async () => {
    await tp.fill("#tire-a", "265/70R17 115T");
    await tp.fill("#tire-b", "285/75R17 113S");
    assert.equal(await tp.locator("#verdict").getAttribute("class"), "tire-verdict warn");
    assert.equal(await tp.locator("#notes li.bad").count(), 2);
    assert.match(await tp.locator("#notes").textContent(), /144 lb less per tire/);
    assert.equal(await tp.locator("#ratings .tire-rating").count(), 2);
    assert.match(await tp.locator("#ratings").textContent(), /Load index 115: up to 2,679 lb \(1,215 kg\) per tire.*Speed rating T: up to 118 mph/);
  });

  await step("tire size: DOT date gives the age, and everything survives a reload", async () => {
    await tp.fill("#dot", "0110");
    assert.equal(await tp.locator("#age").getAttribute("class"), "tire-age bad");
    assert.match(await tp.locator("#age").textContent(), /^Made in week 1 of 2010 \(January\): \d+ years/);
    await tp.fill("#dot", "519");
    assert.match(await tp.locator("#age").textContent(), /before 2000/);
    await tp.goto(tireUrl);
    assert.equal(await tp.inputValue("#tire-a"), "265/70R17 115T");
    assert.equal(await tp.inputValue("#dot"), "519");
    const fresh = await tctx.newPage();
    await fresh.goto(`${tireUrl}?a=LT245%2F75R16%20120%2F116S%20E&b=33x12.50R15`);
    assert.equal(await fresh.inputValue("#tire-a"), "LT245/75R16 120/116S E");
    assert.match(await fresh.locator("#ratings").textContent(), /Load range E: 10-ply rated/);
    assert.match(await fresh.locator("#read-b").textContent(), /^33 in tall/);
    await fresh.close();
  });

  await step("tire size: phone layout fits", async () => {
    await tp.goto(`${tireUrl}?a=225%2F45R17%2094V&b=245%2F40R18%2097Y%20XL`);
    await tp.setViewportSize({ width: 390, height: 844 });
    const overflow = await tp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 1, `page is ${overflow}px wider than the screen`);
    await tp.screenshot({ path: `${SHOTS}/tire-size-phone.png`, fullPage: true });
  });
  await tctx.close();
  await vctx.close();

  // ---- Help pages ----
  const HELP = ["/help/", "/help/repair-invoice/", "/help/markup-matrix/", "/help/labor-rate/", "/help/flat-rate-pay/", "/help/markup-margin/", "/help/inspection/", "/help/core-tracker/", "/help/follow-ups/", "/help/shop-kpi/", "/help/shop-board/", "/help/oil-change-sticker/", "/help/tech-hours/", "/help/tire-quote/", "/help/unit-converter/", "/help/comeback-log/", "/help/shop-forms/",
    // Not a help page, but it needs the same checks: its links, section jumps and phone width.
    "/free-auto-repair-shop-software/"];
  await step("help: every image loads and every link and section jump goes somewhere", async () => {
    const htmlCache = new Map();
    const getHtml = async (u) => {
      if (!htmlCache.has(u)) {
        const res = await page.request.get(`${BASE}${u}`);
        assert.equal(res.status(), 200, `${u} returned ${res.status()}`);
        htmlCache.set(u, await res.text());
      }
      return htmlCache.get(u);
    };
    for (const h of HELP) {
      await page.goto(`${BASE}${h}`);
      const broken = await page.evaluate(async () => {
        const imgs = [...document.querySelectorAll("main img")];
        await Promise.all(imgs.map((i) => { i.loading = "eager"; return i.decode().catch(() => {}); }));
        return imgs.filter((i) => !i.naturalWidth).map((i) => i.src);
      });
      assert.deepEqual(broken, [], `broken images on ${h}`);
      const links = await page.evaluate(() => [...document.querySelectorAll("main a[href]")].map((a) => a.href));
      for (const href of links) {
        const u = new URL(href);
        if (u.origin !== new URL(BASE).origin) continue;
        const html = await getHtml(u.pathname);
        if (u.hash) assert.ok(html.includes(`id="${u.hash.slice(1)}"`), `${h} links to missing section ${u.pathname}${u.hash}`);
      }
    }
  });

  await step("help: tool pages link to their guide, and guides fit a phone", async () => {
    await page.goto(`${BASE}/tools/labor-rate/`);
    await page.click("text=How to use this tool");
    assert.match(page.url(), /\/help\/labor-rate\/$/);
    assert.match(await page.locator("h1").textContent(), /labor rate/i);
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const hp = await phone.newPage();
    hp.on("pageerror", (e) => errors.push(String(e)));
    for (const h of HELP) {
      await hp.goto(`${BASE}${h}`);
      const overflow = await hp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 1, `${h} is ${overflow}px wider than the screen`);
    }
    await hp.goto(`${BASE}/help/repair-invoice/`);
    await hp.screenshot({ path: `${SHOTS}/help-invoice-phone.png`, fullPage: true });
    await phone.close();
    await page.goto(`${BASE}/help/`);
    await page.screenshot({ path: `${SHOTS}/help-desktop.png`, fullPage: true });
  });

  // ---- Guides ----
  await step("guides: the hub lists every guide, and every link and section jump goes somewhere", async () => {
    await page.goto(`${BASE}/guides/`);
    const guides = await page.locator("main a.card").evaluateAll((as) => as.map((a) => new URL(a.href).pathname));
    assert.equal(guides.length, 18);
    assert.equal(await page.locator('.site-header a[href="/guides/"]').getAttribute("aria-current"), "page");
    await page.goto(`${BASE}/`);
    const home = await page.locator("main .home-guides a").evaluateAll((as) => as.map((a) => new URL(a.href).pathname));
    assert.deepEqual([...home].sort(), [...guides].sort(), "the home page lists the same guides");
    const seen = new Map();
    for (const g of ["/guides/", ...guides]) {
      await page.goto(`${BASE}${g}`);
      if (g !== "/guides/") {
        assert.equal(await page.locator('.site-header a[href="/guides/"]').getAttribute("aria-current"), "true");
        assert.equal(await page.locator(".short-answer").count(), 1, `${g} has a short answer`);
        assert.ok(await page.locator(".guide-cta a.btn").count() === 1, `${g} links to its tool`);
      }
      const links = await page.evaluate(() => [...document.querySelectorAll("main a[href]")].map((a) => a.href));
      for (const href of links) {
        const u = new URL(href);
        if (u.origin !== new URL(BASE).origin) continue;
        if (!seen.has(u.pathname)) {
          const res = await page.request.get(`${BASE}${u.pathname}`);
          assert.equal(res.status(), 200, `${g} links to ${u.pathname}, which returned ${res.status()}`);
          seen.set(u.pathname, await res.text());
        }
        if (u.hash) assert.ok(seen.get(u.pathname).includes(`id="${u.hash.slice(1)}"`), `${g} links to missing section ${u.pathname}${u.hash}`);
      }
    }
  });

  await step("guides: tools link to their guides, and guides fit a phone", async () => {
    await page.goto(`${BASE}/tools/core-tracker/`);
    await page.click(".guide-links-line a");
    assert.match(page.url(), /\/guides\/core-charges\/$/);
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const gp = await phone.newPage();
    gp.on("pageerror", (e) => errors.push(String(e)));
    await gp.goto(`${BASE}/guides/`);
    const guides = await gp.locator("main a.card").evaluateAll((as) => as.map((a) => new URL(a.href).pathname));
    for (const g of ["/guides/", ...guides]) {
      await gp.goto(`${BASE}${g}`);
      const overflow = await gp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 1, `${g} is ${overflow}px wider than the screen`);
    }
    await gp.goto(`${BASE}/guides/markup-vs-margin/`);
    await gp.screenshot({ path: `${SHOTS}/guide-phone.png`, fullPage: true });
    await phone.close();
    await page.goto(`${BASE}/guides/auto-repair-labor-rate/`);
    await page.screenshot({ path: `${SHOTS}/guide-desktop.png`, fullPage: true });
  });

  // ---- Offline ----
  await step("offline: tools still open without a connection", async () => {
    const octx = await browser.newContext();
    const op = await octx.newPage();
    op.on("pageerror", (e) => errors.push(String(e)));
    await op.goto(`${BASE}/`);
    await op.evaluate(async () => { await navigator.serviceWorker.ready; });
    await octx.setOffline(true);
    await op.goto(`${BASE}/tools/flat-rate-pay/`);
    assert.ok((await op.locator("#weekly").textContent()).startsWith("$1,347.33"));
    await op.goto(`${BASE}/tools/repair-invoice/`);
    assert.equal(await op.locator("#t-total").textContent(), "$533.12");
    await op.goto(`${BASE}/tools/inspection/`);
    assert.equal(await op.locator("#sections .insp-item").count(), 27);
    await op.goto(`${BASE}/tools/core-tracker/`);
    assert.match(await op.locator("h1").textContent(), /Core Charge Tracker/);
    await op.goto(`${BASE}/tools/follow-ups/`);
    assert.match(await op.locator("h1").textContent(), /Follow-Up List/);
    await op.goto(`${BASE}/tools/shop-kpi/`);
    assert.equal(await op.locator("#k-aro .kpi-val").textContent(), "$500.00");
    await op.goto(`${BASE}/tools/vin-decoder/`);
    await op.fill("#vin", "1HGCR2F31GA123456");
    assert.match(await op.locator("#vin-count").textContent(), /Check digit adds up\. Model year 2016\./, "the VIN checks work offline");
    await op.click("#decode");
    await op.waitForFunction(() => /internet connection/.test(document.querySelector("#status").textContent));
    await op.goto(`${BASE}/tools/tire-size/`);
    assert.match(await op.locator("#verdict").textContent(), /within 3%/, "the tire calculator works offline");
    await op.goto(`${BASE}/guides/shop-kpis/`);
    assert.match(await op.locator("h1").textContent(), /KPIs/);
    await op.goto(`${BASE}/no-such-page/`);
    assert.match(await op.locator("h1").textContent(), /isn't here/);
    await octx.close();
  });

  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(`\n${passed} browser checks passed`);
} finally {
  await browser.close();
}
