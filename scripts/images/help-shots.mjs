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

  // Inspection form: a part-done inspection, its printout, and the estimate made from it.
  await page.goto(`${BASE}/tools/inspection/`);
  await page.fill("#tech", "Chris");
  await page.fill("#customer\\.name", "Dana Price");
  await page.fill("#customer\\.phone", "(555) 010-0175");
  await page.fill("#vehicle\\.vin", "1HGCR2F31GA123456");
  await page.click("#vin-lookup");
  await page.waitForFunction(() => /NHTSA lists/.test(document.querySelector("#vin-msg").textContent));
  await page.click("#vin-close");
  await page.fill("#vehicle\\.mileage", "104,220");
  await page.fill("#vehicle\\.plate", "7KDX213");
  await page.click('[data-rest="hood"]');
  await page.click('[data-item="belts"] [data-status="soon"]');
  await page.fill('[data-item="belts"] .insp-note', "Cracks across the ribs");
  await page.click('[data-item="cabin-filter"] [data-status="now"]');
  await page.fill('[data-item="cabin-filter"] .insp-note', "Clogged with leaves");
  await page.click('[data-rest="lights"]');
  await page.click('[data-item="wipers"] [data-status="soon"]');
  await page.fill('[data-item="wipers"] .insp-note', "Streaking");
  for (const [k, tread, psi] of [["lf", "5", "33"], ["rf", "5", "32"], ["lr", "3", "30"], ["rr", "3", "31"]]) {
    await page.fill(`#tires\\.${k}\\.tread`, tread);
    await page.fill(`#tires\\.${k}\\.psi`, psi);
  }
  await page.fill("#brakes\\.front", "2");
  await page.fill("#brakes\\.rear", "6");
  await page.fill("#battery\\.rated", "550");
  await page.fill("#battery\\.tested", "410");
  await page.evaluate(() => document.activeElement?.blur());
  await shot(page, ['[data-section="hood"]'], "inspection-items");
  await shot(page, [".insp-readings"], "inspection-readings");
  await shot(page, ["#summary"], "inspection-summary");
  await page.setViewportSize({ width: 900, height: 900 });
  await page.emulateMedia({ media: "print" });
  await shot(page, ["#insp"], "inspection-print", 24);
  await page.emulateMedia({ media: "screen" });
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.click("#to-estimate");
  await page.waitForURL(/repair-invoice/);
  await page.waitForFunction(() => /from the inspection/.test(document.querySelector("#status").textContent));
  await shot(page, [".doc-section:has(#concern)", "#lines", ".line-add"], "inspection-estimate");

  // Core charge tracker: a few cores at different stages, then a return list for one supplier.
  // Dates are counted back from today so the ages in the pictures stay the same.
  const daysAgo = (n) => { const d = new Date(Date.now() - n * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  await page.goto(`${BASE}/tools/core-tracker/`);
  for (const [part, charge, supplier, ago, extra, st] of [
    ["Alternator, reman", "75", "NAPA Main St", 41, { partNo: "13873", invoice: "448812", ro: "1042", vehicle: "2014 F-150, Jones" }, "ready"],
    ["AC compressor", "150", "O'Reilly", 23, { invoice: "77120", ro: "1051" }, "returned"],
    ["Rack and pinion", "120", "WorldPac", 60, { ro: "1019" }, "rejected"],
    ["Front caliper, left", "35", "NAPA Main St", 9, { partNo: "18-4321", invoice: "449930", ro: "1061" }, "ready"],
    ["Starter", "40", "O'Reilly", 3, { ro: "1066", vehicle: "2011 Camry, Ortiz" }, ""],
  ]) {
    await page.fill("#f-part", part);
    await page.fill("#f-charge", charge);
    await page.fill("#f-supplier", supplier);
    await page.fill("#f-date", daysAgo(ago));
    for (const [k, v] of Object.entries(extra)) await page.fill(`#f-${k}`, v);
    await page.click("#f-save");
    await page.waitForFunction((p) => [...document.querySelectorAll("#cores tbody b")].some((b) => b.textContent === p), part);
    if (st) await page.locator("#cores tbody tr", { hasText: part }).locator("select").selectOption(st);
  }
  await page.locator("#cores tbody tr", { hasText: "AC compressor" }).locator('[data-act="edit"]').click();
  await page.fill("#f-returnedOn", daysAgo(20));
  await page.click("#f-save");
  await page.fill("#f-part", "Brake caliper, right");
  await page.fill("#f-charge", "35");
  await page.fill("#f-supplier", "NAPA Main St");
  await page.fill("#f-invoice", "449930");
  await page.fill("#f-date", daysAgo(0));
  await page.evaluate(() => document.activeElement?.blur());
  await page.evaluate(() => { document.querySelector("#status").textContent = ""; });
  await shot(page, [".core-tiles"], "cores-tiles");
  await shot(page, ["#entry"], "cores-add");
  await shot(page, [".core-list-card"], "cores-list");
  await page.locator("#suppliers tr", { hasText: "NAPA" }).locator('[data-act="return"]').click();
  await shot(page, ["#return-list"], "cores-return");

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

  // Shop KPIs: two filled-in months, so the scorecard shows the change from October.
  await page.goto(`${BASE}/tools/shop-kpi/`);
  await page.evaluate(() => {
    const oct = { daysOpen: 21, ros: 170, billedHours: 400, paidHours: 500, laborSales: 47000, techPay: 19500, partsSales: 36000, partsCost: 20000, postedRate: 130, otherExpenses: 35000 };
    const nov = { daysOpen: 22, ros: 180, billedHours: 442, paidHours: 510, laborSales: 52000, techPay: 20000, partsSales: 38000, partsCost: 20500, postedRate: 130, otherExpenses: 36000 };
    localStorage.setItem("fst.shopKpi.v1", JSON.stringify({ open: "2026-11", targets: {}, months: { "2026-10": oct, "2026-11": nov } }));
  });
  await page.reload();
  await shot(page, ["#results"], "kpi-scorecard");
  await shot(page, ["#history-card"], "kpi-history");

  // Follow-ups: an inspection and two estimates in a fresh browser, so only these show.
  const fctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  const fp = await fctx.newPage();
  await fp.goto(`${BASE}/tools/follow-ups/`);
  await fp.evaluate(async ([d9, d3, d40]) => {
    const db = await import("/assets/db.js");
    const { blankInspection } = await import("/tools/inspection/inspect.js");
    localStorage.setItem("fst.repairInvoice.v1", JSON.stringify({ shop: { name: "Main Street Auto", phone: "(555) 010-0000" } }));
    const i = blankInspection(d9);
    Object.assign(i, { id: "i1", savedAt: `${d9}T10:00:00Z`, customer: { name: "Dana Ruiz", phone: "(555) 010-0142" },
      vehicle: { year: "2015", make: "Ford", model: "F-150", engine: "", vin: "", plate: "8KTR221", mileage: "101,220" },
      items: { wipers: { status: "soon", note: "streaking" }, "brake-lines": { status: "now", note: "rusted at rear" } }, brakes: { front: "7", rear: "3" } });
    await db.put("inspections", i);
    const car = (year, make, model) => ({ year, make, model, engine: "", vin: "", plate: "" });
    await db.put("jobs", { id: "j1", type: "estimate", number: "1084", date: d3, savedAt: d3, concern: "", settings: {},
      customer: { name: "Sam Lee", phone: "(555) 010-0177", email: "sam@example.com" }, vehicle: car("2012", "Toyota", "Camry"),
      lines: [{ type: "labor", desc: "Replace water pump", qty: "2.5", price: "135" }, { type: "labor", desc: "Replace serpentine belt", qty: "0.5", price: "135" }] });
    const pat = { customer: { name: "Pat Moore", phone: "(555) 010-0188", email: "" }, vehicle: car("2018", "Honda", "CR-V"), settings: {}, concern: "" };
    await db.put("jobs", { ...pat, id: "j2", type: "estimate", number: "1031", date: d40, savedAt: d40,
      lines: [{ type: "labor", desc: "Replace front struts", qty: "3", price: "135" }, { type: "labor", desc: "Four wheel alignment", qty: "1", price: "120" }] });
    await db.put("jobs", { ...pat, id: "j3", type: "invoice", number: "1031", fromId: "j2", date: d40, savedAt: d40,
      lines: [{ type: "labor", desc: "Four wheel alignment", qty: "1", price: "120" }] });
  }, [daysAgo(9), daysAgo(3), daysAgo(40)]);
  await fp.reload();
  await fp.waitForSelector(".fu-sug");
  await shot(fp, ["#suggest"], "followups-suggest");
  await fp.click("#sug-all");
  await fp.waitForSelector(".fu-card");
  // Note a text to Dana without opening a messages app.
  await fp.evaluate(() => document.addEventListener("click", (e) => { if (e.target.closest("a[data-how]")) e.preventDefault(); }, true));
  await fp.locator(".fu-card", { hasText: "Dana Ruiz" }).locator('a[data-how="text"]').click();
  await fp.locator(".fu-card", { hasText: "Pat Moore" }).locator(".fu-snooze").selectOption("7");
  await fp.evaluate(() => { document.querySelector("#status").textContent = ""; });
  await shot(fp, [".fu-list-card"], "followups-list");
  await fctx.close();

  // Canned jobs in a fresh browser: the starters, one of them priced and saved again.
  const nctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  const np = await nctx.newPage();
  np.on("dialog", (d) => d.accept());
  await np.goto(`${BASE}/tools/repair-invoice/`);
  await np.fill("#shop\\.name", "Main Street Auto");
  await np.click("#new-doc");
  await np.fill("#customer\\.name", "Dana Ruiz");
  await np.click("#canned-open");
  await np.click('#canned [data-canned="starters"]');
  await np.locator("#canned .canned-item", { hasText: "Front brakes, pads and rotors" }).click();
  const fillLine = (i, f, v) => np.fill(`#lines tbody tr[data-index="${i}"] [data-field="${f}"]`, v);
  await fillLine(0, "qty", "1.8");
  await fillLine(0, "price", "135.00");
  await fillLine(1, "price", "74.99");
  await fillLine(2, "price", "89.50");
  await np.click("#canned-open");
  await np.click('#canned [data-canned="save"]');
  await np.fill("#canned .canned-name", "Front brakes, pads and rotors");
  await np.evaluate(() => document.activeElement?.blur());
  await shot(np, ["#canned"], "invoice-canned-save");
  await np.click('#canned [data-canned="commit"]');
  await np.evaluate(() => document.activeElement?.blur());
  await shot(np, ["#lines", "#canned"], "invoice-canned");
  await nctx.close();

  // The six newer tools, in a fresh browser with the clock held at 10:00 on December 30, 2026,
  // so the promised times, dates and weeks in the pictures don't change.
  const tctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await tctx.clock.setFixedTime(new Date("2026-12-30T10:00:00"));
  const tp = await tctx.newPage();
  tp.on("dialog", (d) => d.accept());
  await tp.addInitScript(() => { window.print = () => {}; });
  const quiet = async () => {
    await tp.mouse.move(0, 0);
    await tp.evaluate(() => { document.activeElement?.blur(); const s = document.querySelector("#status"); if (s) s.textContent = ""; });
  };

  // Status board: the sample cars, then adding one.
  await tp.goto(`${BASE}/tools/shop-board/`);
  await shot(tp, ["#board"], "board-columns");
  await tp.click("#add");
  await tp.fill("#f-vehicle", "2018 Ford Escape");
  await tp.fill("#f-color", "Red");
  await tp.fill("#f-ro", "1093");
  await tp.fill("#f-customer", "Pat Morgan");
  await tp.fill("#f-phone", "(555) 010-0144");
  await tp.fill("#f-work", "Oil change, brakes squeal");
  await tp.fill("#f-tech", "Mike");
  await tp.click('#quick-times button:has-text("In 2 hours")');
  await quiet();
  await shot(tp, ["#entry"], "board-add");
  const tv = await tctx.newPage();
  await tv.setViewportSize({ width: 1600, height: 620 });
  await tv.goto(`${BASE}/tools/shop-board/?tv=1`);
  await tv.screenshot({ path: `${OUT}/board-tv.png`, clip: { x: 0, y: 0, width: 1600, height: 390 } });
  console.log("wrote", "assets/img/help/board-tv.png");
  await tv.close();

  await tp.setViewportSize({ width: 1100, height: 900 });
  // Oil change stickers.
  await tp.goto(`${BASE}/tools/oil-change-sticker/`);
  await tp.fill("#shop", "Main Street Auto");
  await tp.fill("#phone", "(555) 010-0000");
  await tp.fill("#mileage", "88,412");
  await quiet();
  await shot(tp, [".sticker-grid"], "sticker-print");
  await shot(tp, ["#setup"], "sticker-setup");

  // Tech hours: three techs, three days.
  await tp.goto(`${BASE}/tools/tech-hours/`);
  for (const [n, r] of [["Mike", "32"], ["Sam", ""], ["Alex", "28"]]) {
    await tp.fill("#tech-name", n);
    await tp.fill("#tech-rate", r);
    await tp.press("#tech-name", "Enter");
  }
  const day = [["9.5", "8.5", "6", "8", "7.2", "8"], ["8.1", "8.5", "7.5", "8", "5.4", "8"], ["10.2", "8.5", "6.8", "8", "8", "8"]];
  for (const [i, d] of ["2026-12-28", "2026-12-29", "2026-12-30"].entries()) {
    await tp.click(`#day-tabs [data-day="${d}"]`);
    const rows = tp.locator("#day-table tbody tr");
    for (let r = 0; r < 3; r++) {
      await rows.nth(r).locator('[data-field="flag"]').fill(day[i][r * 2]);
      await rows.nth(r).locator('[data-field="clock"]').fill(day[i][r * 2 + 1]);
    }
  }
  await quiet();
  await shot(tp, [".week-bar", "#day-tabs", "#day-card"], "hours-day");
  await shot(tp, ["#week-card"], "hours-week");

  // Tire quote: good, better, best.
  await tp.goto(`${BASE}/tools/tire-quote/`);
  await tp.click("#add-option");
  await tp.click("#add-option");
  for (const [i, [n, c, pr]] of [["Budget tire", "80", "109.99"], ["Mid-range tire", "112", "149.99"], ["Premium tire", "150", "199.99"]].entries()) {
    const row = tp.locator("#options tbody tr").nth(i);
    await row.locator('[data-field="name"]').fill(n);
    await row.locator('[data-field="cost"]').fill(c);
    await row.locator('[data-field="price"]').fill(pr);
  }
  await quiet();
  await shot(tp, ["section:has(#tires-h)"], "quote-tires");
  await shot(tp, ["section:has(#install-h)"], "quote-install");
  await shot(tp, [".quote-card >> nth=1"], "quote-result");

  // Unit converter.
  await tp.goto(`${BASE}/tools/unit-converter/`);
  await shot(tp, ['[data-group="torque"]', '[data-group="pressure"]'], "units-torque");

  // Comebacks: three this month.
  await tp.goto(`${BASE}/tools/comeback-log/`);
  for (const c of [
    { date: "2026-12-04", origDate: "2026-11-20", vehicle: "2016 Honda Accord", repair: "Front pads and rotors", concern: "Pulsing when braking", tech: "Mike", cause: "part", hours: "1.2", parts: "89.50", recovered: "89.50", status: "closed" },
    { date: "2026-12-18", origDate: "2026-12-15", vehicle: "2012 Ford F-150", repair: "Thermostat", concern: "Coolant leak at the housing", tech: "Sam", cause: "workmanship", hours: "0.8", parts: "6", status: "open" },
    { date: "2026-12-22", origDate: "2026-12-01", vehicle: "2014 Chevy Malibu", repair: "Battery", concern: "No start", tech: "Sam", cause: "unrelated", hours: "0.5", status: "closed" },
  ]) {
    await tp.click("#add");
    for (const [k, v] of Object.entries(c)) {
      if (k === "cause") await tp.click(`input[name="cause"][value="${v}"]`);
      else if (k === "status") await tp.selectOption("#f-status", v);
      else await tp.fill(`#f-${k}`, v);
    }
    await tp.click("#f-save");
  }
  await tp.fill("#hourValue", "135");
  await tp.fill("#roCount", "212");
  await quiet();
  await shot(tp, [".core-tiles", ".cb-breakdown"], "comebacks-totals");
  await tp.locator('#list tr:has-text("F-150") [data-act="edit"]').click();
  await quiet();
  await shot(tp, ["#entry"], "comebacks-form");

  // Printable forms: the shop's details and the authorization, then the other forms.
  const formPage = (slug) => tp.goto(`${BASE}/tools/shop-forms/${slug}/`);
  await formPage("repair-authorization-form");
  await tp.locator("#shop-box").evaluate((d) => { d.open = true; });
  await tp.fill("#shop", "Main Street Auto");
  await tp.fill("#address", "123 Main St, Springfield");
  await tp.fill("#phone", "(555) 010-0000");
  await tp.fill("#license", "State repair license 12345");
  await tp.fill("#storageDays", "3");
  await tp.fill("#storageFee", "35");
  await quiet();
  await shot(tp, [".sf-pick", ".sf-grid"], "forms-authorization");
  await formPage("work-order-template");
  await quiet();
  await shot(tp, [".sf-preview-card"], "forms-workorder");
  await formPage("vehicle-check-in-sheet");
  await quiet();
  await shot(tp, [".sf-preview-card"], "forms-checkin");
  await formPage("key-drop-envelope");
  await quiet();
  await shot(tp, [".sf-grid"], "forms-keydrop");
  await formPage("vehicle-inspection-checklist");
  await quiet();
  await shot(tp, [".sf-preview-card"], "forms-inspection");
  await tctx.close();
} finally {
  await browser.close();
}
