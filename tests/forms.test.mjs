import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULTS, DEFAULT_TERMS, load, esc, copies, storageLine, authorizationHtml, checkinHtml, keydropHtml,
  formHtml, pageCss, formSize, printHtml, documentHtml, formPath, FORMS,
  inspectionHtml, ppiHtml, splitColumns, validChecklist, itemCount, PPI_TEMPLATE, DEFAULT_PPI_NOTE,
} from "../tools/shop-forms/forms.js";
import { DEFAULT_TEMPLATE } from "../tools/inspection/inspect.js";

const shop = { name: "Main Street Auto", address: "123 Main St", phone: "(555) 010-0000", license: "Lic 12345" };

test("the first visit takes the shop's details from the invoice maker", () => {
  const s = load(null, { shop });
  assert.equal(s.shop, "Main Street Auto");
  assert.equal(s.address, "123 Main St");
  assert.equal(s.phone, "(555) 010-0000");
  assert.equal(s.license, "Lic 12345");
  assert.equal(s.form, "authorization");
  // The invoice maker's sample shop isn't a real name.
  assert.equal(load(null, { shop: { ...shop, name: "Your Shop Name" } }).shop, "");
  assert.equal(load(null, null).shop, "");
});

test("saved settings win, and bad values fall back", () => {
  const s = load({ shop: "Saved Shop", form: "nope", keyPaper: "a4", copies: "500", partsChoice: false, terms: "  ", storageDays: "-3", storageFee: "$35.00" }, { shop });
  assert.equal(s.shop, "Saved Shop");
  assert.equal(s.form, "authorization");
  assert.equal(s.keyPaper, "half");
  assert.equal(s.copies, 50);
  assert.equal(s.partsChoice, false);
  assert.equal(s.phoneLog, true);
  assert.equal(s.terms, DEFAULT_TERMS);
  assert.equal(s.storageDays, "");
  assert.equal(s.storageFee, "35");
  assert.equal(copies("0"), 1);
  assert.equal(copies("abc"), 1);
  assert.equal(copies("2.6"), 3);
});

test("the storage sentence needs both the days and the fee", () => {
  assert.equal(storageLine({ storageDays: "3", storageFee: "35" }),
    "Vehicles left more than 3 days after we tell you the work is finished are charged storage of $35 a day.");
  assert.equal(storageLine({ storageDays: "1", storageFee: "27.5" }).includes("more than 1 day after"), true);
  assert.equal(storageLine({ storageDays: "1", storageFee: "27.5" }).includes("$27.50 a day"), true);
  assert.equal(storageLine({ storageDays: "3", storageFee: "" }), "");
  assert.equal(storageLine({ storageDays: "", storageFee: "35" }), "");
});

test("the repair authorization", () => {
  const s = { ...load(null, { shop }), storageDays: "3", storageFee: "35" };
  const html = authorizationHtml(s);
  assert.match(html, /Main Street Auto/);
  assert.match(html, /123 Main St &middot; \(555\) 010-0000/);
  assert.match(html, /Lic 12345/);
  assert.match(html, /Repair Authorization/);
  assert.match(html, /express mechanic&#39;s lien/);
  assert.match(html, /charged storage of \$35 a day/);
  assert.match(html, /Return them to me/);
  assert.match(html, /Approvals by phone/);
  assert.equal((html.match(/<tbody>/g) || []).length, 2);
  const bare = authorizationHtml({ ...s, partsChoice: false, phoneLog: false, storageFee: "", terms: "Line one\n\nLine two" });
  assert.doesNotMatch(bare, /Return them to me/);
  assert.doesNotMatch(bare, /Approvals by phone/);
  assert.doesNotMatch(bare, /storage/);
  assert.match(bare, /<p>Line one<\/p><p>Line two<\/p>/);
});

test("everything the shop types is escaped", () => {
  assert.equal(esc(`<b>"Joe's" & Sons</b>`), "&lt;b&gt;&quot;Joe&#39;s&quot; &amp; Sons&lt;/b&gt;");
  const s = { ...DEFAULTS, shop: "<script>alert(1)</script>", terms: "<img src=x onerror=alert(1)>", dropNote: "<i>x</i>" };
  for (const html of [authorizationHtml(s), checkinHtml(s), keydropHtml(s)]) {
    assert.doesNotMatch(html, /<script>|<img|<i>/);
  }
});

test("the check-in sheet", () => {
  const html = checkinHtml({ ...DEFAULTS });
  assert.match(html, /Vehicle Check-In/);
  assert.match(html, /<svg class="sf-car"/);
  for (const f of ["E", "1/4", "1/2", "3/4", "F"]) assert.ok(html.includes(`</span>${f}</span>`), f);
  assert.match(html, /Check engine/);
  assert.match(html, /Valuables or items left/);
  const bare = checkinHtml({ ...DEFAULTS, warnings: false, belongings: false });
  assert.doesNotMatch(bare, /Check engine/);
  assert.doesNotMatch(bare, /Valuables/);
});

test("the key drop form, on letter halves or a #10 envelope", () => {
  const half = keydropHtml({ ...DEFAULTS, form: "keydrop" });
  assert.match(half, /sf-key-half/);
  assert.match(half, /Where it&#39;s parked/);
  assert.match(half, /drop it through the slot/);
  const env = keydropHtml({ ...DEFAULTS, form: "keydrop", keyPaper: "env10", dropNote: "" });
  assert.match(env, /sf-key-env10/);
  assert.doesNotMatch(env, /Where it/);
  assert.doesNotMatch(env, /sf-drop-note/);
  assert.equal(pageCss({ form: "keydrop", keyPaper: "env10" }), "@page { size: 9.5in 4.125in; margin: 0; }");
  assert.equal(pageCss({ form: "keydrop", keyPaper: "half" }), "@page { size: letter; margin: 0; }");
  assert.equal(pageCss({ form: "checkin" }), "@page { size: letter; margin: 0.4in; }");
  assert.deepEqual(formSize({ form: "keydrop", keyPaper: "env10" }), { label: "A #10 envelope (4 1/8 × 9 1/2 in)", w: 9.5, h: 4.125 });
  assert.deepEqual(formSize({ form: "authorization" }), { w: 8.5, h: 11 });
});

test("copies to print", () => {
  const count = (html, re) => (html.match(re) || []).length;
  assert.equal(count(printHtml({ ...DEFAULTS, copies: 3 }), /<article class="sf-page sf-letter sf-auth"/g), 3);
  assert.equal(count(printHtml({ ...DEFAULTS, form: "checkin", copies: 2 }), /sf-checkin"/g), 2);
  const sheets = printHtml({ ...DEFAULTS, form: "keydrop", copies: 2 });
  assert.equal(count(sheets, /class="sf-sheet"/g), 2);
  assert.equal(count(sheets, /<article/g), 4);
  assert.equal(count(printHtml({ ...DEFAULTS, form: "keydrop", keyPaper: "env10", copies: 5 }), /<article/g), 5);
  assert.equal(formHtml({ ...DEFAULTS, form: "other" }).includes("Repair Authorization"), true);
});

test("each form has its own page", () => {
  assert.equal(formPath("workorder"), "/tools/shop-forms/work-order-template/");
  assert.equal(formPath("checkin"), "/tools/shop-forms/vehicle-check-in-sheet/");
  assert.equal(new Set(Object.values(FORMS).map((f) => f.slug)).size, 8);
});

test("the work order, estimate and invoice", () => {
  const s = load(null, { shop });
  const wo = documentHtml(s, "workorder");
  assert.match(wo, /<h2>Repair Order<\/h2>/);
  assert.match(wo, /RO #/);
  assert.match(wo, /Concern: what the customer says/);
  assert.match(wo, /Mileage out/);
  assert.match(wo, /<th style="width:0.8in">Tech<\/th>/);
  assert.match(wo, /Tech notes and recommendations/);
  assert.doesNotMatch(documentHtml({ ...s, threeCs: false }, "workorder"), /Concern: what/);

  const est = documentHtml(s, "estimate");
  assert.match(est, /Estimate #/);
  assert.match(est, /This estimate is good for 30 days\./);
  assert.match(est, /Estimated total/);
  assert.doesNotMatch(est, /Mileage out/);
  assert.match(documentHtml({ ...s, estimateDays: "1" }, "estimate"), /good for 1 day\./);
  assert.doesNotMatch(documentHtml({ ...s, estimateDays: "" }, "estimate"), /good for/);

  const inv = documentHtml({ ...s, warranty: "12 months & 12,000 miles" }, "invoice");
  assert.match(inv, /Invoice #/);
  assert.match(inv, /Balance due/);
  assert.match(inv, /Received by/);
  assert.match(inv, /12 months &amp; 12,000 miles/);
  assert.doesNotMatch(documentHtml(s, "invoice"), /sf-warranty/);
  for (const html of [wo, est, inv]) assert.equal((html.match(/<tr>(<td><\/td>){5}<\/tr>/g) || []).length >= 8, true);
  assert.equal(formHtml({ ...s, form: "invoice" }), documentHtml({ ...s, form: "invoice" }, "invoice"));
});

const boxRows = (html) => (html.match(/<td class="sf-mk"><span class="sf-box"><\/span><\/td>/g) || []).length / 3;

test("the inspection checklist uses the inspection tool's list and limits", () => {
  const s = { ...DEFAULTS, form: "inspection", shop: "Main Street Auto" };
  const html = formHtml(s);
  assert.equal(boxRows(html), itemCount(DEFAULT_TEMPLATE));
  assert.match(html, /Engine oil level and condition/);
  assert.match(html, /soon at 4\/32 or less, now at 2\/32/);
  assert.match(html, /Left front/);
  assert.match(html, /Customer signature/);
  const own = [{ id: "a", title: "Diesel <extras>", items: [{ id: "d", label: "DEF level" }, { id: "e", label: "  " }] }];
  const mine = formHtml(s, { checklist: own, limits: { treadSoon: 5 } });
  assert.equal(boxRows(mine), 1, "blank items are left off");
  assert.match(mine, /Diesel &lt;extras&gt;/);
  assert.match(mine, /soon at 5\/32/);
  // Without the readings and the approval.
  const bare = inspectionHtml({ ...s, readings: false, inspApproval: false });
  assert.doesNotMatch(bare, /Tread \/32|Customer signature/);
  // A broken saved list falls back to the standard one.
  assert.equal(boxRows(inspectionHtml(s, [{ title: 3 }])), itemCount(DEFAULT_TEMPLATE));
  assert.equal(validChecklist([]), false);
  assert.equal(formPath("inspection"), "/tools/shop-forms/vehicle-inspection-checklist/");
});

test("the checklist splits into two even columns, a section in one", () => {
  const [a, b] = splitColumns(DEFAULT_TEMPLATE);
  const rows = (cs) => cs.reduce((n, c) => n + c.items.length + 1, 0);
  assert.equal(a.length + b.length, DEFAULT_TEMPLATE.length);
  assert.ok(Math.abs(rows(a) - rows(b)) <= 8);
  const [x, y] = splitColumns([{ title: "One", items: [{ label: "only" }] }]);
  assert.equal(x.length + y.length, 1);
  // Long lists print smaller.
  const long = [{ title: "Lots", items: Array.from({ length: 45 }, (_, i) => ({ id: `i${i}`, label: `Item ${i}` })) }];
  assert.match(inspectionHtml(DEFAULTS, long), /sf-dense/);
  assert.doesNotMatch(inspectionHtml(DEFAULTS), /sf-dense/);
});

test("the used car inspection", () => {
  const s = { ...DEFAULTS, form: "ppi" };
  const html = formHtml(s);
  assert.equal(boxRows(html), itemCount(PPI_TEMPLATE));
  assert.match(html, /Seller or dealer/);
  assert.match(html, /Road test/i);
  assert.match(html, /Estimated repairs, total/);
  assert.ok(html.includes(esc(DEFAULT_PPI_NOTE)));
  const off = ppiHtml({ ...s, roadTest: false, ppiCost: false, ppiNote: " " });
  assert.doesNotMatch(off, /Road test|Repairs needed|a warranty/i);
  assert.equal(boxRows(off), itemCount(PPI_TEMPLATE.filter((sec) => sec.id !== "drive")));
  assert.match(ppiHtml({ ...s, ppiNote: "<b>As is</b>" }), /&lt;b&gt;As is/);
  assert.equal(printHtml({ ...s, copies: 3 }).match(/<article/g).length, 3);
  assert.deepEqual(formSize(s), { w: 8.5, h: 11 });
  assert.equal(load({ form: "ppi" }).form, "ppi");
});
