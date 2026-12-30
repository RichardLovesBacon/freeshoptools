import test from "node:test";
import assert from "node:assert/strict";
import { totals, lineTotal, toCents, money, nextNumber, blankLine, SAMPLE } from "../tools/repair-invoice/doc.js";
import { cleanVin, checkDigit, checkDigitOk, vinProblem, titleMake, engineText, parseDecode, parseRecalls, decodeUrl, recallsUrl, vinFromText } from "../tools/repair-invoice/vin.js";
import { worthSaving, summary, search, nextFreeNumber, asInvoice, forReturningCustomer } from "../tools/repair-invoice/jobs.js";

test("lineTotal", () => {
  assert.strictEqual(lineTotal({qty: "1.8", price: "135"}), 24300);
  assert.strictEqual(lineTotal({qty: "2", price: "89.50"}), 17900);
  assert.strictEqual(lineTotal({qty: "", price: "10"}), 0);
  assert.strictEqual(lineTotal({qty: "abc", price: "10"}), 0);
});

test("sample job totals", () => {
  const t = totals(SAMPLE.lines, SAMPLE.settings);
  assert.deepStrictEqual(t, {
    labor: 24300,
    parts: 25399,
    fees: 500,
    supplies: 1215,
    subtotal: 51414,
    discount: 0,
    taxable: 27114,
    tax: 1898,
    total: 53312,
    paid: 0,
    balance: 53312
  });
});

test("shop supplies cap", () => {
  assert.strictEqual(
    totals([{type: "labor", qty: "10", price: "150"}], {suppliesPct: "10", suppliesCap: "35"}).supplies,
    3500
  );
  assert.strictEqual(
    totals([{type: "labor", qty: "10", price: "150"}], {suppliesPct: "10", suppliesCap: ""}).supplies,
    15000
  );
  assert.strictEqual(
    totals([{type: "labor", qty: "10", price: "150"}], {suppliesPct: "", suppliesCap: "35"}).supplies,
    0
  );
});

test("taxing labor", () => {
  const lines = [{type: "labor", qty: "1", price: "100"}];
  assert.strictEqual(totals(lines, {taxPct: "10", taxLabor: false}).tax, 0);
  assert.strictEqual(totals(lines, {taxPct: "10", taxLabor: true}).tax, 1000);
});

test("discount is spread before tax", () => {
  const lines = [
    {type: "part", qty: "1", price: "100"},
    {type: "labor", qty: "1", price: "100"}
  ];
  const t = totals(lines, {taxPct: "10", taxParts: true, taxLabor: false, discount: "20"});
  assert.strictEqual(t.subtotal, 20000);
  assert.strictEqual(t.discount, 2000);
  assert.strictEqual(t.taxable, 9000);
  assert.strictEqual(t.tax, 900);
  assert.strictEqual(t.total, 18900);
});

test("discount can't exceed the bill", () => {
  assert.strictEqual(
    totals([{type: "part", qty: "1", price: "10"}], {discount: "50"}).total,
    0
  );
});

test("payments reduce the balance", () => {
  const t = totals([{type: "part", qty: "1", price: "100"}], {paid: "40"});
  assert.strictEqual(t.paid, 4000);
  assert.strictEqual(t.balance, 6000);
});

test("money", () => {
  assert.strictEqual(money(53312), "$533.12");
  assert.strictEqual(money(123456789), "$1,234,567.89");
  assert.strictEqual(money(-500), "-$5.00");
});

test("nextNumber", () => {
  assert.strictEqual(nextNumber("1001"), "1002");
  assert.strictEqual(nextNumber("RO-0099"), "RO-0100");
  assert.strictEqual(nextNumber("INV-12A"), "INV-13A");
  assert.strictEqual(nextNumber(""), "1001");
  assert.strictEqual(nextNumber("ABC"), "ABC-1");
});

test("blankLine", () => {
  assert.strictEqual(blankLine("labor").qty, "1.0");
  assert.strictEqual(blankLine("part").qty, "1");
  assert.strictEqual(blankLine().type, "labor");
});

test("toCents", () => {
  assert.strictEqual(toCents("12.345"), 1235);
  assert.strictEqual(toCents(""), 0);
  assert.strictEqual(toCents("x"), 0);
});

// ---- VIN lookup ----
test("VIN check digit", () => {
  assert.strictEqual(checkDigit("1HGCR2F31GA123456"), "1");
  assert.strictEqual(checkDigitOk("1HGCR2F31GA123456"), true);
  assert.strictEqual(checkDigitOk("1HGCR2F30GA123456"), false);
  assert.strictEqual(cleanVin(" 1hgcr2f31-ga123456 "), "1HGCR2F31GA123456");
});

test("VIN problems", () => {
  assert.strictEqual(vinProblem("1HGCR2F31GA123456"), null);
  assert.match(vinProblem("ABC"), /This one has 3/);
  assert.match(vinProblem("1HGCR2F31GA12345O"), /I, O or Q/);
});

test("make and engine text", () => {
  assert.strictEqual(titleMake("HONDA"), "Honda");
  assert.strictEqual(titleMake("MERCEDES-BENZ"), "Mercedes-Benz");
  assert.strictEqual(titleMake("BMW"), "BMW");
  assert.strictEqual(titleMake("LAND ROVER"), "Land Rover");
  assert.strictEqual(engineText({ DisplacementL: "2.4", EngineCylinders: "4", EngineConfiguration: "In-Line", FuelTypePrimary: "Gasoline" }), "2.4L 4-cyl");
  assert.strictEqual(engineText({ DisplacementL: "3.5", EngineCylinders: "6", EngineConfiguration: "V-Shaped", FuelTypePrimary: "Gasoline" }), "3.5L V6");
  assert.strictEqual(engineText({ DisplacementL: "6.7", EngineCylinders: "6", EngineConfiguration: "In-Line", FuelTypePrimary: "Diesel" }), "6.7L 6-cyl Diesel");
  assert.strictEqual(engineText({ FuelTypePrimary: "Electric" }), "Electric");
  assert.strictEqual(engineText({ DisplacementL: "5.0", EngineCylinders: "8", EngineConfiguration: "V-Shaped", FuelTypePrimary: "Gasoline" }), "5.0L V8");
});

test("decode a VIN response", () => {
  const ok = parseDecode({ Results: [{ ErrorCode: "0", ErrorText: "0 - VIN decoded clean.", ModelYear: "2016", Make: "HONDA", Model: "Accord", Trim: "LX",
    DisplacementL: "2.4", EngineCylinders: "4", EngineConfiguration: "In-Line", FuelTypePrimary: "Gasoline" }] });
  assert.deepStrictEqual(ok.vehicle, { year: "2016", make: "Honda", model: "Accord LX", engine: "2.4L 4-cyl" });
  assert.strictEqual(ok.recallModel, "Accord");
  assert.strictEqual(ok.warning, null);
  const flagged = parseDecode({ Results: [{ ErrorCode: "1", ErrorText: "1 - Check Digit (9th position) does not calculate properly; more text",
    ModelYear: "2016", Make: "HONDA", Model: "Accord" }] });
  assert.match(flagged.warning, /Check Digit \(9th position\) does not calculate properly/);
  assert.doesNotMatch(flagged.warning, /1 - /);
  assert.match(parseDecode({ Results: [{ Make: "", Model: "" }] }).error, /didn't recognize/);
  assert.match(parseDecode({}).error, /didn't recognize/);
});

test("parse recalls newest first", () => {
  const list = parseRecalls({ results: [
    { NHTSACampaignNumber: "15V000000", ReportReceivedDate: "01/02/2015", Component: "AIR BAGS", Summary: "s1", parkIt: "False", parkOutSide: "True" },
    { NHTSACampaignNumber: "19V060000", ReportReceivedDate: "29/01/2019", Component: "FUEL", Summary: "s2", parkIt: "True", parkOutSide: "False" },
  ] });
  assert.strictEqual(list[0].campaign, "19V060000");
  assert.strictEqual(list[0].date, "2019-01-29");
  assert.strictEqual(list[0].parkIt, true);
  assert.strictEqual(list[1].date, "2015-02-01");
  assert.strictEqual(list[1].parkOutside, true);
  assert.strictEqual(list[1].parkIt, false);
  assert.deepStrictEqual(parseRecalls(null), []);
});

test("lookup URLs", () => {
  assert.ok(recallsUrl("2016", "Land Rover", "Range Rover").includes("make=Land%20Rover&model=Range%20Rover&modelYear=2016"));
  assert.ok(decodeUrl("1HG").endsWith("/DecodeVinValues/1HG?format=json"));
});

// ---- Saved jobs ----
test("which documents are saved as jobs", () => {
  assert.strictEqual(worthSaving({ ...structuredClone(SAMPLE), sample: true }), false);
  assert.strictEqual(worthSaving(structuredClone(SAMPLE)), true);
  assert.strictEqual(worthSaving({ customer: {}, vehicle: {}, lines: [{ desc: "", price: "" }] }), false);
  assert.strictEqual(worthSaving({ customer: {}, vehicle: {}, lines: [{ desc: "Oil change", price: "49.99" }] }), true);
});

test("job summary", () => {
  const s = summary({ ...structuredClone(SAMPLE), id: "a", savedAt: "2026-12-27T10:00:00Z", date: "2026-12-27" });
  assert.strictEqual(s.vehicle, "2016 Honda Accord");
  assert.strictEqual(s.total, 53312);
  assert.strictEqual(s.customer, "Sample Customer");
  assert.strictEqual(s.id, "a");
});

test("search saved jobs", () => {
  const job = (id, savedAt, customer, vehicle) => ({ ...structuredClone(SAMPLE), id, savedAt, customer, vehicle });
  const A = job("A", "2026-12-01T00:00:00Z", { name: "Pat Lee", phone: "(555) 010-0199", email: "" }, { year: "2016", make: "Honda", model: "Accord", plate: "ABC123", vin: "" });
  const B = job("B", "2026-12-20T00:00:00Z", { name: "Sam Ortiz", phone: "555-222-3333", email: "" }, { year: "2019", make: "Ford", model: "F-150", plate: "", vin: "" });
  const ids = (q) => search([A, B], q).map((r) => r.id);
  assert.deepStrictEqual(ids(""), ["B", "A"]);
  assert.deepStrictEqual(ids("honda"), ["A"]);
  assert.deepStrictEqual(ids("pat accord"), ["A"]);
  assert.deepStrictEqual(ids("5550100199"), ["A"]);
  assert.deepStrictEqual(ids("ABC123"), ["A"]);
  assert.deepStrictEqual(ids("zzz"), []);
  assert.deepStrictEqual(ids("2223333"), ["B"]);
});

test("next free number", () => {
  assert.strictEqual(nextFreeNumber("1001", [{ number: "1005" }, { number: "998" }]), "1006");
  assert.strictEqual(nextFreeNumber("RO-0099", []), "RO-0100");
});

test("make the invoice from an estimate", () => {
  const est = { ...structuredClone(SAMPLE), id: "x", savedAt: "t", sample: true };
  const inv = asInvoice(est, "2026-12-27");
  assert.strictEqual(inv.type, "invoice");
  assert.strictEqual(inv.date, "2026-12-27");
  assert.strictEqual(inv.fromId, "x");
  assert.strictEqual(inv.number, est.number);
  for (const k of ["id", "savedAt", "sample"]) assert.ok(!(k in inv), k);
  assert.deepStrictEqual(inv.lines, est.lines);
  assert.strictEqual(est.id, "x");
});

test("new job for a returning customer", () => {
  const old = { ...structuredClone(SAMPLE), id: "o", vehicle: { ...SAMPLE.vehicle, vin: "1HGCR2F31GA123456" } };
  const current = { ...structuredClone(SAMPLE), id: "c", shop: { ...SAMPLE.shop, name: "My Shop" } };
  const n = forReturningCustomer(old, current, "2026-12-27", "1010", [blankLine("labor")]);
  assert.deepStrictEqual(n.customer, old.customer);
  assert.strictEqual(n.vehicle.vin, "1HGCR2F31GA123456");
  assert.strictEqual(n.vehicle.mileageIn, "");
  assert.strictEqual(n.concern, "");
  assert.strictEqual(n.number, "1010");
  assert.strictEqual(n.type, "estimate");
  assert.strictEqual(n.shop.name, "My Shop");
  assert.strictEqual(n.settings.discount, "");
  assert.strictEqual(n.lines.length, 1);
  assert.ok(!("id" in n));
});

test("find a VIN in scanned text", () => {
  const v = "1HGCR2F31GA123456";
  assert.deepStrictEqual(vinFromText(`MFD BY HONDA\nVIN: ${v}\nGVWR 4321 LB`), { vin: v, how: "checked" });
  assert.deepStrictEqual(vinFromText(`I${v}`), { vin: v, how: "checked" }, "door barcode with a leading I");
  assert.deepStrictEqual(vinFromText("1HGCR 2F31G A123456"), { vin: v, how: "checked" }, "OCR split it up");
  assert.deepStrictEqual(vinFromText("1HGCR2F3IGA123456"), { vin: v, how: "checked" }, "an I read for a 1");
  assert.strictEqual(vinFromText("hello world"), null);
  assert.strictEqual(vinFromText(""), null);
});

test("a misread character is fixed with the check digit, only for OCR", () => {
  const v = "3FA6P0H78HR123456";
  assert.deepStrictEqual(vinFromText("3FA6P0H7BHR123456"), { vin: v, how: "corrected" }, "B read for 8");
  assert.deepStrictEqual(vinFromText("3FA6P0H7BHR123456", { correct: false }), { vin: "3FA6P0H7BHR123456", how: "unchecked" });
});

test("a VIN-shaped run whose check digit fails is offered, but two are not", () => {
  // Made up to fail the check digit, with nothing that looks like another character.
  assert.strictEqual(checkDigitOk("WMWXXXXXKXW000001"), false);
  assert.deepStrictEqual(vinFromText("WMWXXXXXKXW000001", { correct: false }), { vin: "WMWXXXXXKXW000001", how: "unchecked" });
  assert.strictEqual(vinFromText("WMWXXXXXKXW000001 WMWXXXXXKXW000002", { correct: false }), null);
});

test("an extra character from OCR is taken out with the check digit", () => {
  assert.deepStrictEqual(vinFromText("35FA6POH78HR123456"), { vin: "3FA6P0H78HR123456", how: "corrected" });
  assert.strictEqual(vinFromText("35FA6POH78HR123456", { correct: false }), null, "never for barcodes");
});
