import test from "node:test";
import assert from "node:assert/strict";
import { totals, lineTotal, toCents, money, nextNumber, blankLine, SAMPLE } from "../tools/repair-invoice/doc.js";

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
