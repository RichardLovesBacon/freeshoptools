// End-to-end checks of the status board, oil change stickers, tech hours, tire quote, unit
// converter, comeback tracker and printable forms, in headless Chromium. Run with scripts/browser-test.sh.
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
const watch = (p) => {
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return p;
};
async function fitsPhone(p, name) {
  await p.setViewportSize({ width: 390, height: 844 });
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `${name} is ${overflow}px wider than the screen`);
  await p.screenshot({ path: `${SHOTS}/${name}-phone.png`, fullPage: true });
  await p.setViewportSize({ width: 1280, height: 900 });
}

try {
  // One browser profile for all six tools, so the home page sees what they saved. The clock is
  // held at 10:00 on Wednesday, December 30, 2026, so times and dates come out the same.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.clock.setFixedTime(new Date("2026-12-30T10:00:00"));
  const page = watch(await ctx.newPage());

  // ---- Shop status board ----
  const board = `${BASE}/tools/shop-board/`;
  await step("board: sample cars on the first visit", async () => {
    await page.goto(board);
    assert.equal(await page.locator(".board-car").count(), 5);
    assert.equal(await page.locator(".board-col").count(), 5);
    assert.equal(await page.locator("#t-in").textContent(), "5");
    assert.equal(await page.locator("#t-late").textContent(), "1", "one sample car is already late");
    assert.equal(await page.locator("#clear-sample").isVisible(), true);
    await page.screenshot({ path: `${SHOTS}/board.png`, fullPage: true });
  });

  await step("board: adding a car clears the samples", async () => {
    await page.click("#add");
    await page.fill("#f-vehicle", "2018 Ford Escape");
    await page.fill("#f-color", "Red");
    await page.fill("#f-customer", "Pat Morgan");
    await page.fill("#f-phone", "(555) 010-0144");
    await page.fill("#f-work", "Oil change, check brakes");
    await page.fill("#f-tech", "Mike");
    await page.click('#quick-times button:has-text("In 1 hour")');
    assert.equal(await page.inputValue("#f-promised"), "2026-12-30T11:00");
    await page.click("#f-save");
    assert.equal(await page.locator(".board-car").count(), 1);
    assert.equal(await page.locator(".col-checkin .board-car .bc-vehicle").textContent(), "2018 Ford Escape, red");
    assert.match(await page.locator(".col-checkin .bc-promise").textContent(), /Due 11:00 AM/);
    assert.equal(await page.locator("#entry").isVisible(), false);
    assert.equal(await page.locator("#clear-sample").isVisible(), false);
  });

  await step("board: the TV view follows along, with short names", async () => {
    const tv = watch(await ctx.newPage());
    await tv.goto(`${board}?tv=1`);
    assert.equal(await tv.locator(".site-header").isVisible(), false);
    assert.equal(await tv.locator("#tv-clock").textContent(), "10:00 AM");
    assert.equal(await tv.locator(".bc-meta").textContent(), "Pat M.");
    assert.equal(await tv.locator(".board-car select").count(), 0, "no buttons on the TV");
    assert.equal(await tv.locator(".bc-phone").count(), 0, "no phone numbers on the TV");
    await page.selectOption(".board-car select", "working");
    await tv.waitForFunction(() => document.querySelectorAll(".col-working .board-car").length === 1);
    await tv.screenshot({ path: `${SHOTS}/board-tv.png` });
    await tv.close();
  });

  await step("board: ready, picked up and put back", async () => {
    await page.selectOption(".board-car select", "ready");
    assert.equal(await page.locator("#t-ready").textContent(), "1");
    await page.selectOption(".board-car select", "gone");
    assert.equal(await page.locator(".board-car").count(), 0);
    assert.equal(await page.locator("#gone-card").isVisible(), true);
    assert.match(await page.locator("#gone li").textContent(), /2018 Ford Escape, red, Pat Morgan, picked up at 10:00 AM/);
    await page.click('#gone button:has-text("Put back")');
    assert.equal(await page.locator(".col-ready .board-car").count(), 1);
  });

  await step("board: a car past its promised time turns late", async () => {
    await page.selectOption(".board-car select", "working");
    await ctx.clock.setFixedTime(new Date("2026-12-30T11:30:00"));
    await page.reload();
    assert.equal(await page.locator(".board-car.is-late").count(), 1);
    assert.equal(await page.locator("#t-late").textContent(), "1");
    assert.match(await page.locator(".bc-promise").textContent(), /Late: was due 11:00 AM/);
    await ctx.clock.setFixedTime(new Date("2026-12-30T10:00:00"));
    await fitsPhone(page, "board");
  });

  // ---- Oil change stickers ----
  const sticker = `${BASE}/tools/oil-change-sticker/`;
  await page.addInitScript(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  await step("stickers: a sample until the mileage is typed", async () => {
    await page.goto(sticker);
    assert.match(await page.locator("#preview-note").textContent(), /^Sample/);
    assert.match(await page.locator("#preview .oil-label").innerText(), /50,312\smi/);
    await page.click("#print");
    assert.match(await page.locator("#err-mileage").textContent(), /Type the mileage/);
    assert.equal(await page.evaluate(() => window.__printed || 0), 0);
  });

  await step("stickers: the next service, and the print layout", async () => {
    await page.fill("#shop", "Main Street Auto");
    await page.fill("#phone", "(555) 010-0123");
    await page.click('#miles-chips button[data-value="3000"]');
    await page.fill("#mileage", "88,412");
    const text = await page.locator("#preview .oil-label").innerText();
    assert.match(text, /91,412\smi/);
    assert.match(text, /6\/30\/2027/);
    assert.match(text, /Serviced 12\/30\/2026 at 88,412\smi/);
    assert.match(text, /Main Street Auto/);
    const fits = await page.locator("#preview .oil-label").evaluate((e) => e.scrollHeight <= e.clientHeight + 1);
    assert.ok(fits, "the text fits on the label");
    await page.fill("#copies", "3");
    await page.click("#print");
    assert.equal(await page.evaluate(() => window.__printed), 1);
    assert.equal(await page.locator("#print-area .oil-label").count(), 3);
    assert.equal(await page.locator("#page-size").textContent(), "@page { size: 2in 2in; margin: 0; }");
    await page.selectOption("#paper", "sheet");
    await page.click("#print");
    assert.equal(await page.locator("#page-size").textContent(), "@page { size: letter; margin: 0.4in; }");
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator("#print-area").isVisible(), true);
    assert.equal(await page.locator(".sticker-grid").isVisible(), false);
    await page.emulateMedia({ media: "screen" });
  });

  await step("stickers: the setup is remembered, the mileage isn't", async () => {
    await page.reload();
    assert.equal(await page.inputValue("#shop"), "Main Street Auto");
    assert.equal(await page.inputValue("#miles"), "3000");
    assert.equal(await page.inputValue("#mileage"), "");
    assert.equal(await page.locator("#setup").getAttribute("open"), null, "setup stays closed once the shop is named");
    await page.click("#setup summary");
    await page.selectOption("#unit", "km");
    assert.equal(await page.locator("#mileage-label").textContent(), "Odometer now (km)");
    await page.selectOption("#unit", "mi");
    await fitsPhone(page, "stickers");
  });

  // ---- Tech hours ----
  const hours = `${BASE}/tools/tech-hours/`;
  await step("hours: add the techs first", async () => {
    await page.goto(hours);
    assert.equal(await page.locator("#no-techs").isVisible(), true);
    const order = await page.evaluate(() => [...document.querySelectorAll("main > section.card")].map((s) => s.id));
    assert.deepEqual(order.slice(0, 2), ["day-card", "techs-card"], "the techs box comes up under the day");
    for (const [name, rate] of [["Mike", "30"], ["Sam", ""]]) {
      await page.fill("#tech-name", name);
      await page.fill("#tech-rate", rate);
      await page.press("#tech-name", "Enter");
    }
    await page.fill("#tech-name", "mike");
    await page.press("#tech-name", "Enter");
    assert.match(await page.locator("#tech-error").textContent(), /already on the list/);
    assert.equal(await page.locator("#day-table tbody tr").count(), 2);
    assert.equal(await page.locator("#week-name").textContent(), "Dec 28, 2026 to Jan 3, 2027");
  });

  await step("hours: a week of flag and clock hours", async () => {
    for (const d of ["2026-12-28", "2026-12-29", "2026-12-30"]) {
      await page.click(`#day-tabs [data-day="${d}"]`);
      const rows = page.locator("#day-table tbody tr");
      await rows.nth(0).locator('[data-field="flag"]').fill("9.5");
      await rows.nth(0).locator('[data-field="clock"]').fill("8:30");
      await rows.nth(1).locator('[data-field="flag"]').fill("6");
      await rows.nth(1).locator('[data-field="clock"]').fill("8");
    }
    assert.equal(await page.locator("#day-pct").textContent(), "93.9%");
    const mike = await page.locator("#week-table tbody tr").first().innerText();
    assert.match(mike, /Mike\s+3\s+28\.5\s+25\.5\s+111\.8%\s+\$855\.00/);
    assert.equal(await page.locator("#wk-flag").textContent(), "46.5");
    assert.equal(await page.locator("#wk-clock").textContent(), "49.5");
    assert.equal(await page.locator("#mo-flag").textContent(), "46.5");
    assert.equal(await page.locator("#mo-days").textContent(), "3");
    await page.locator("#day-table tbody tr").nth(1).locator('[data-field="clock"]').fill("8x");
    assert.equal(await page.locator("#day-table tbody tr").nth(1).locator('[data-field="clock"]').getAttribute("aria-invalid"), "true");
    await page.locator("#day-table tbody tr").nth(1).locator('[data-field="clock"]').fill("8");
    await page.screenshot({ path: `${SHOTS}/hours.png`, fullPage: true });
  });

  await step("hours: overtime, and everything survives a reload", async () => {
    await page.fill("#overtimeAfter", "20");
    assert.match(await page.locator("#wk-notes").textContent(), /Mike is at 25\.5 clock hours, 5\.5 over 20/);
    await page.fill("#overtimeAfter", "40");
    await page.reload();
    assert.equal(await page.locator("#wk-flag").textContent(), "46.5");
    await page.click("#prev");
    assert.equal(await page.locator("#week-name").textContent(), "Dec 21 to 27, 2026");
    assert.equal(await page.locator("#wk-flag").textContent(), "0");
    await page.click("#this-week");
    await fitsPhone(page, "hours");
  });

  // ---- Tire quote ----
  const quote = `${BASE}/tools/tire-quote/`;
  await step("tire quote: the example matches the tire pricing guide", async () => {
    await page.goto(quote);
    const card = page.locator(".quote-card").first();
    assert.match(await card.locator(".big-number").textContent(), /^\$790\.06/);
    assert.equal(await card.locator(".quote-per").textContent(), "$197.52 a tire, tax included");
    assert.match(await card.locator(".quote-checks").textContent(), /\$37\.99 gross profit each, 25\.3%/);
    assert.match(await card.locator(".quote-checks").textContent(), /needs to come to \$135\.00, or \$33\.75 a tire/);
    assert.match(await card.locator(".quote-table").innerText(), /Sales tax, 7% on \$629\.96\s+\$44\.10/);
  });

  await step("tire quote: a second choice, priced at the target", async () => {
    await page.click("#add-option");
    const row = page.locator("#options tbody tr").nth(1);
    await row.locator('[data-field="name"]').fill("Premium");
    await row.locator('[data-field="cost"]').fill("150");
    await page.click("#suggest");
    assert.equal(await row.locator('[data-field="price"]').inputValue(), "200.99");
    assert.equal(await page.locator(".quote-card").count(), 2);
    assert.equal(await page.locator("#quote-text").textContent(), [
      "quote for 4 tires, 225/65R17 102H",
      "Example tire: $790.06 out the door ($197.52 a tire)",
      "Premium: $1,008.34 out the door ($252.09 a tire)",
      "Includes mount and balance, TPMS service kit, tire disposal and 7% sales tax.",
    ].join("\n"));
  });

  await step("tire quote: install lines added and removed", async () => {
    await page.click('#presets [data-preset="Alignment"]');
    await page.keyboard.type("99.99");
    assert.match(await page.locator(".quote-card").first().locator(".big-number").textContent(), /^\$890\.05/);
    await page.locator("#lines tbody tr").last().locator('[data-act="remove"]').click();
    assert.match(await page.locator(".quote-card").first().locator(".big-number").textContent(), /^\$790\.06/);
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator(".quote-checks").first().isVisible(), false, "the profit lines never print");
    await page.emulateMedia({ media: "screen" });
    await fitsPhone(page, "tire-quote");
  });

  await step("tire quote: make an estimate", async () => {
    await page.locator('.quote-card [data-act="estimate"]').first().click();
    await page.waitForURL(/repair-invoice/);
    await page.waitForFunction(() => /from the tire quote/.test(document.querySelector("#status").textContent));
    assert.match(await page.locator("#status").textContent(), /with 4 lines/);
    assert.equal(await page.inputValue("#concern"), "Tire quote: 4 Example tire, 225/65R17 102H.");
  });

  // ---- Unit converter ----
  await step("units: type in any box", async () => {
    await page.goto(`${BASE}/tools/unit-converter/`);
    const box = (g, u) => page.locator(`[data-group="${g}"] input[data-unit="${u}"]`);
    assert.equal(await box("torque", "ftlb").inputValue(), "73.8");
    await box("torque", "ftlb").fill("80");
    assert.equal(await box("torque", "nm").inputValue(), "108.5");
    assert.equal(await box("torque", "inlb").inputValue(), "960");
    await box("length", "in").fill("5/16");
    assert.equal(await box("length", "mm").inputValue(), "7.94");
    assert.equal(await page.locator('[data-group="length"] .unit-frac').textContent(), "\u2248 5/16 in");
    await box("temp", "c").fill("-40");
    assert.equal(await box("temp", "f").inputValue(), "-40");
    await box("pressure", "psi").fill("abc");
    assert.equal(await box("pressure", "psi").getAttribute("aria-invalid"), "true");
    assert.equal(await box("pressure", "kpa").inputValue(), "");
    assert.equal(await page.locator("#torque-nm tbody tr").count(), 26);
    assert.equal(await page.locator("#wrench-sae tbody tr").count(), 22);
    await page.click('[data-print="torque"]');
    assert.equal(await page.evaluate(() => document.body.dataset.print), "torque");
    await fitsPhone(page, "units");
  });

  // ---- Comeback tracker ----
  await step("comebacks: log one, see the totals, edit and delete", async () => {
    await page.goto(`${BASE}/tools/comeback-log/`);
    assert.match(await page.locator("#list-note").textContent(), /No comebacks logged yet/);
    await page.click("#add");
    assert.equal(await page.inputValue("#f-date"), "2026-12-30");
    await page.fill("#f-origDate", "2026-12-16");
    await page.fill("#f-vehicle", "2016 Honda Accord");
    await page.fill("#f-repair", "Front pads and rotors");
    await page.fill("#f-concern", "Pulsing when braking");
    await page.fill("#f-tech", "Mike");
    await page.click('input[name="cause"][value="part"]');
    await page.fill("#f-hours", "1.2");
    await page.fill("#f-parts", "89.50");
    await page.fill("#f-recovered", "89.50");
    await page.click("#f-save");
    await page.fill("#hourValue", "135");
    await page.fill("#roCount", "212");
    assert.equal(await page.locator("#t-count").textContent(), "1");
    assert.equal(await page.locator("#t-rate").textContent(), "0.5%");
    assert.equal(await page.locator("#t-cost").textContent(), "$162.00");
    assert.equal(await page.locator("#t-days").textContent(), "14");
    assert.match(await page.locator("#by-cause tbody").innerText(), /Part failed\s+1\s+1\.2\s+\$162\.00/);
    await page.click("#add");
    await page.fill("#f-vehicle", "2014 Chevy Malibu");
    await page.click('input[name="cause"][value="unrelated"]');
    await page.click("#f-save");
    assert.equal(await page.locator("#t-count").textContent(), "1", "not a comeback, so not counted");
    assert.match(await page.locator("#not-counted").textContent(), /1 return logged/);
    await page.locator('#list tr:has-text("Malibu") [data-act="edit"]').click();
    page.once("dialog", (d) => d.accept());
    await page.click("#f-delete");
    assert.equal(await page.locator("#list tbody tr").count(), 1);
    await page.reload();
    assert.equal(await page.locator("#t-rate").textContent(), "0.5%", "the repair order count is remembered");
    await page.screenshot({ path: `${SHOTS}/comebacks.png`, fullPage: true });
    await fitsPhone(page, "comebacks");
  });

  // ---- Printable shop forms ----
  const forms = `${BASE}/tools/shop-forms/`;
  const FORM_PAGES = [
    ["workorder", "work-order-template", "Auto Repair Work Order Template", "work order"],
    ["estimate", "auto-repair-estimate-template", "Auto Repair Estimate Template", "estimate"],
    ["invoice", "auto-repair-invoice-template", "Auto Repair Invoice Template", "invoice"],
    ["authorization", "repair-authorization-form", "Auto Repair Authorization Form", "repair authorization"],
    ["checkin", "vehicle-check-in-sheet", "Vehicle Check-In Sheet", "vehicle check-in sheet"],
    ["keydrop", "key-drop-envelope", "After-Hours Key Drop Envelope", "key drop envelope"],
    ["inspection", "vehicle-inspection-checklist", "Vehicle Inspection Checklist", "inspection checklist"],
    ["ppi", "used-car-inspection-checklist", "Used Car Inspection Checklist", "used car inspection"],
  ];
  const pdfPages = async (p) => {
    await p.emulateMedia({ media: "print" });
    const pdf = await p.pdf({ preferCSSPageSize: true });
    await p.emulateMedia({ media: "screen" });
    return Number((pdf.toString("latin1").match(/\/Count (\d+)/) || [])[1]);
  };
  await step("forms: the hub links to a page for each form", async () => {
    await page.goto(forms);
    const hrefs = await page.locator("main a.tool-card").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    assert.deepEqual(hrefs, FORM_PAGES.map(([, slug]) => `/tools/shop-forms/${slug}/`));
    await fitsPhone(page, "forms-hub");
  });

  await step("forms: the shop's details come from the invoice maker, and each form is one page", async () => {
    await page.evaluate(() => {
      localStorage.removeItem("fst.shopForms.v1");
      localStorage.setItem("fst.repairInvoice.v1", JSON.stringify({ shop: { name: "Main Street Auto", address: "123 Main St, Springfield", phone: "(555) 010-0000", license: "State repair license 12345" } }));
    });
    for (const [key, slug, h1, label] of FORM_PAGES) {
      await page.goto(`${forms}${slug}/`);
      assert.equal(await page.locator("h1").textContent(), h1);
      assert.equal(await page.locator('.sf-pick a[aria-current="page"]').getAttribute("href"), `/tools/shop-forms/${slug}/`);
      assert.equal(await page.inputValue("#shop"), "Main Street Auto");
      assert.equal(await page.locator("#shop-box").getAttribute("open"), null);
      assert.match(await page.locator("#preview .sf-head").innerText(), /Main Street Auto[\s\S]*123 Main St, Springfield · \(555\) 010-0000[\s\S]*State repair license 12345/);
      await page.click("#print");
      const unit = key === "inspection" || key === "ppi" ? "copy" : "page";
      assert.equal(await page.locator("#status").textContent(), `Sent 1 ${unit} of the ${label} to the printer.`);
      assert.equal(await pdfPages(page), 1, `${key} fits on one page`);
    }
    // The key drop form: two to a letter page, or on a #10 envelope.
    await page.goto(`${forms}key-drop-envelope/`);
    await page.click("#print");
    assert.equal(await page.locator("#print-area .sf-sheet article").count(), 2);
    await page.selectOption("#keyPaper", "env10");
    assert.equal(await page.locator("#copies-label").textContent(), "Envelopes");
    await page.click("#print");
    assert.equal(await page.locator("#page-size").textContent(), "@page { size: 9.5in 4.125in; margin: 0; }");
    assert.equal(await pdfPages(page), 1, "the envelope is one page");
    await page.emulateMedia({ media: "print" });
    assert.equal(await page.locator("#print-area").isVisible(), true);
    assert.equal(await page.locator(".sf-grid").isVisible(), false);
    await page.emulateMedia({ media: "screen" });
  });

  await step("forms: copies, options and the wording, remembered across the forms", async () => {
    await page.goto(`${forms}repair-authorization-form/`);
    await page.fill("#storageDays", "3");
    await page.fill("#storageFee", "35");
    assert.match(await page.locator("#preview .sf-terms").innerText(), /charged storage of \$35 a day/);
    await page.fill("#copies", "2");
    assert.equal(await page.locator("#print").textContent(), "Print 2 repair authorizations");
    await page.click("#print");
    assert.equal(await page.locator("#print-area .sf-auth").count(), 2);
    assert.equal(await page.locator("#page-size").textContent(), "@page { size: letter; margin: 0.4in; }");
    assert.equal(await pdfPages(page), 2, "two copies, one page each");
    await page.fill("#terms", "<b>Our own</b> wording.");
    assert.equal(await page.locator("#preview .sf-terms p").first().textContent(), "<b>Our own</b> wording.");
    await page.click("#reset-terms");
    assert.match(await page.locator("#preview .sf-terms").innerText(), /express mechanic's lien/);
    await page.uncheck("#phoneLog");
    assert.equal(await page.locator("#preview .sf-log").count(), 0);
    await page.check("#phoneLog");
    // The key drop page kept its envelope setting, and the estimate its own option.
    await page.goto(`${forms}key-drop-envelope/`);
    assert.equal(await page.inputValue("#keyPaper"), "env10");
    await page.goto(`${forms}auto-repair-estimate-template/`);
    assert.equal(await page.inputValue("#copies"), "2");
    await page.fill("#estimateDays", "15");
    assert.match(await page.locator("#preview .sf-agree").textContent(), /good for 15 days/);
    await page.goto(`${forms}work-order-template/`);
    await page.uncheck("#threeCs");
    assert.equal(await page.locator("#preview .sf-cs").count(), 0);
    await page.check("#threeCs");
    await page.goto(`${forms}auto-repair-invoice-template/`);
    await page.fill("#warranty", "12 months or 12,000 miles on parts and labor.");
    assert.equal(await page.locator("#preview .sf-warranty").textContent(), "12 months or 12,000 miles on parts and labor.");
    await fitsPhone(page, "forms");
  });

  await step("forms: the inspection checklists, with the inspection tool's own list", async () => {
    await page.goto(`${forms}vehicle-inspection-checklist/`);
    assert.match(await page.locator("#checklist-note").textContent(), /standard checklist/);
    assert.equal(await page.locator("#preview .sf-checks tbody tr:not(.sf-sec)").count(), 27);
    await page.uncheck("#readings");
    assert.equal(await page.locator("#preview .sf-readings").count(), 0);
    await page.check("#readings");
    await page.evaluate(() => {
      localStorage.setItem("fst.inspection.template.v1", JSON.stringify([{ id: "d", title: "Diesel", items: [{ id: "def", label: "DEF level" }, { id: "fw", label: "Fuel water separator" }] }]));
      localStorage.setItem("fst.inspection.settings.v1", JSON.stringify({ treadSoon: 5, treadNow: 3, padSoon: 4, padNow: 2 }));
    });
    await page.reload();
    assert.match(await page.locator("#checklist-note").textContent(), /your own checklist from the inspection form, 2 items/);
    assert.equal(await page.locator("#preview .sf-checks tbody tr:not(.sf-sec)").count(), 2);
    assert.match(await page.locator("#preview").innerText(), /DEF level[\s\S]*soon at 5\/32 or less, now at 3\/32/);
    // A long checklist goes on to a second page instead of being cut off.
    await page.evaluate(() => localStorage.setItem("fst.inspection.template.v1", JSON.stringify(
      [1, 2, 3, 4].map((n) => ({ id: `s${n}`, title: `Section ${n}`, items: Array.from({ length: 22 }, (_, i) => ({ id: `i${n}-${i}`, label: `Item ${n}.${i}` })) })))));
    await page.reload();
    await page.fill("#copies", "1");
    await page.click("#print");
    assert.equal(await pdfPages(page), 2, "a long checklist prints on two pages");
    await page.evaluate(() => { localStorage.removeItem("fst.inspection.template.v1"); localStorage.removeItem("fst.inspection.settings.v1"); });

    await page.goto(`${forms}used-car-inspection-checklist/`);
    assert.match(await page.locator("#preview").innerText(), /ROAD TEST/i);
    await page.uncheck("#roadTest");
    assert.doesNotMatch(await page.locator("#preview").innerText(), /ROAD TEST/i);
    await page.check("#roadTest");
    await page.fill("#ppiNote", "Sold as is.");
    assert.equal(await page.locator("#preview .sf-ppi-note").textContent(), "Sold as is.");
    await page.click("#reset-ppi-note");
    assert.match(await page.locator("#preview .sf-ppi-note").textContent(), /isn't a warranty/);
    await page.fill("#copies", "2");
    assert.equal(await page.locator("#print").textContent(), "Print 2 used car inspections");
    await page.click("#print");
    assert.equal(await page.locator("#status").textContent(), "Sent 2 copies of the used car inspection to the printer.");
    assert.equal(await pdfPages(page), 2, "two copies, one page each");
    await page.fill("#copies", "1");
    await fitsPhone(page, "forms-ppi");
  });

  await step("forms: the fill-in-online link opens the invoice maker on that type", async () => {
    await page.evaluate(() => localStorage.removeItem("fst.repairInvoice.v1"));
    await page.goto(`${forms}work-order-template/`);
    await page.click(".sf-online a");
    await page.waitForURL(/\/tools\/repair-invoice\/\?type=workorder$/);
    assert.equal(await page.inputValue("#type"), "workorder");
  });

  // ---- Tire DOT code lookup ----
  await step("dot: decodes a code, an old code, a retread and a typo", async () => {
    await page.goto(`${BASE}/tools/tire-dot-code/`);
    await page.click("#example");
    const card = page.locator(".dot-result");
    await card.waitFor();
    assert.deepEqual(await page.locator(".dot-sym").allTextContents(), ["14M", "4HJ7KA", "2319"]);
    assert.match(await card.innerText(), /MICHELIN NORTH AMERICA[\s\S]*GREENVILLE, SOUTH CAROLINA, United States[\s\S]*Plant code 14M, formerly 4M/);
    assert.match(await page.locator(".dot-result .tire-age").textContent(), /Week 23, June 9 to 15, 2019: 7 years, \d+ months? old/);
    await fitsPhone(page, "dot");
    // An older two-symbol code finds the same plant.
    await page.fill("#dot", "DOT 4M 9L ABCD 0712");
    assert.match(await card.innerText(), /MICHELIN[\s\S]*Size and other codes/);
    assert.equal(await page.locator(".dot-result .tire-age.bad").count(), 1);
    // A retreader's code fetches the retreaders' list.
    const retread = await page.evaluate(async () => {
      const [t, r] = await Promise.all([fetch("plants.json").then((x) => x.json()), fetch("retreaders.json").then((x) => x.json())]);
      const codes = new Set(t.plants.map((p) => p[0]));
      return r.plants.find((p) => !codes.has(p[0]) && !p[5] && !/[OI]/.test(p[0]));
    });
    await page.fill("#dot", `DOT ${retread[0]} 1519`);
    await page.locator(".dot-plant-name").first().waitFor();
    assert.equal(await page.locator(".dot-plant-name").first().textContent(), retread[1]);
    assert.match(await card.innerText(), /A retreader/);
    // An O typed for a zero, and a code that isn't anywhere.
    await page.fill("#dot", "DOT 1OB ABCDEF 2319");
    assert.match(await card.innerText(), /BRIDGESTONE[\s\S]*reading the O as a zero/);
    const unused = await page.evaluate(async () => {
      const [t, r] = await Promise.all([fetch("plants.json").then((x) => x.json()), fetch("retreaders.json").then((x) => x.json())]);
      const codes = new Set([...t.plants.map((p) => p[0]), ...r.plants.map((p) => p[0])]);
      const S = "ABCDEFHJKLMNPRTUVWXY";
      for (const a of S) for (const b of S) for (const c of S) if (!codes.has(a + b + c)) return a + b + c;
      return "";
    });
    await page.fill("#dot", `DOT ${unused} ABCDEF 2319`);
    await page.waitForFunction(() => /isn't in NHTSA's list of tire plants or retreaders/.test(document.querySelector(".dot-result")?.innerText || ""));
    // The code is kept for next time, and ?dot= opens one.
    await page.reload();
    assert.equal(await page.inputValue("#dot"), `DOT ${unused} ABCDEF 2319`);
    await page.goto(`${BASE}/tools/tire-dot-code/?dot=${encodeURIComponent("DOT 14M 4HJ7KA 2319")}`);
    await card.waitFor();
    assert.match(await card.innerText(), /MICHELIN/);
    assert.match(await page.locator("#plants-date").textContent(), /^last updated \w+ \d+, \d{4}$/);
  });

  // ---- Home page status lines ----
  await step("home: the board and the week's hours", async () => {
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => document.querySelector('[data-status="hours"]').textContent !== "");
    assert.equal(await page.locator('[data-status="board"]').textContent(), "1 car in the shop");
    assert.equal(await page.locator('[data-status="hours"]').textContent(), "This week: 46.5 flag hours \u00b7 93.9% productivity");
  });
  await ctx.close();

  // ---- Offline ----
  await step("offline: the new tools open without a connection", async () => {
    const octx = await browser.newContext();
    const op = watch(await octx.newPage());
    await op.goto(`${BASE}/`);
    await op.evaluate(async () => { await navigator.serviceWorker.ready; });
    await octx.setOffline(true);
    for (const [path, h1] of [["shop-board", "Shop Status Board"], ["oil-change-sticker", "Oil Change Sticker Printer"], ["tech-hours", "Tech Hours Log"], ["tire-quote", "Tire Quote Calculator"], ["unit-converter", "Shop Unit Converter"], ["shop-forms", "Printable Auto Repair Shop Forms"], ["shop-forms/vehicle-check-in-sheet", "Vehicle Check-In Sheet"], ["comeback-log", "Comeback Tracker"]]) {
      await op.goto(`${BASE}/tools/${path}/`);
      assert.equal(await op.locator("h1").textContent(), h1);
    }
    assert.match(await op.locator("#list-note").textContent(), /No comebacks/, "the script runs offline too");
    await op.goto(`${BASE}/tools/tire-dot-code/?dot=${encodeURIComponent("DOT 14M 4HJ7KA 2319")}`);
    await op.locator(".dot-plant-name").waitFor();
    assert.match(await op.locator(".dot-plant-name").textContent(), /MICHELIN/, "the plant list works offline");
    await octx.close();
  });

  assert.deepEqual(errors, [], `browser errors: ${errors.join(" | ")}`);
  console.log(`\n${passed} more browser checks passed`);
} finally {
  await browser.close();
}
