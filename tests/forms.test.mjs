import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULTS, DEFAULT_TERMS, load, esc, copies, storageLine, authorizationHtml, checkinHtml, keydropHtml,
  formHtml, pageCss, formSize, printHtml,
} from "../tools/shop-forms/forms.js";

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
