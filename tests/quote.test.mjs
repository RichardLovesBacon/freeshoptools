import test from "node:test";
import assert from "node:assert/strict";
import { EXAMPLE, load, toCents, money, priceFor, gpPct, quantity, quoteFor, quotes, quoteText, estimateLines } from "../tools/tire-quote/quote.js";

const ex = () => structuredClone(EXAMPLE);

test("the example matches the tire pricing guide", () => {
  const q = quoteFor(ex(), ex().options[0]);
  assert.deepEqual(q.lines.map((l) => [l.name, l.qty, l.unit, l.total]), [
    ["Example tire, 225/65R17 102H", 4, 14999, 59996],
    ["Mount and balance", 4, 2500, 10000],
    ["TPMS service kit", 4, 750, 3000],
    ["Tire disposal", 4, 400, 1600],
  ]);
  assert.equal(q.taxable, 62996, "tax on the tires and kits only");
  assert.equal(q.tax, 4410);
  assert.equal(money(q.total), "$790.06");
  assert.equal(money(q.perTire), "$197.52");
  assert.equal(money(q.tireGp), "$37.99");
  assert.equal(q.tireGpPct, 25.3);
  assert.equal(money(q.perHour), "$100.00");
  assert.equal(money(q.short), "$35.00");
  assert.equal(money(q.laborNeeded), "$135.00");
  assert.equal(money(q.perTireLabor), "$33.75", "the guide's $135 for four");
});

test("per-job lines, untaxed tires and no tax", () => {
  const s = ex();
  s.qty = "2";
  s.taxTires = false;
  s.lines.push({ name: "Four-wheel alignment", amount: "99.99", per: "job", kind: "labor", tax: false });
  const q = quoteFor(s, s.options[0]);
  const align = q.lines.find((l) => l.name === "Four-wheel alignment");
  assert.deepEqual([align.qty, align.total], [1, 9999]);
  assert.equal(q.taxable, 1500, "only the two kits are taxed");
  assert.equal(q.tax, 105);
  assert.equal(q.total, 29998 + 5000 + 1500 + 800 + 9999 + 105);
  s.taxPct = "";
  assert.equal(quoteFor(s, s.options[0]).tax, 0);
});

test("blank lines are skipped, and a missing price is flagged", () => {
  const s = ex();
  s.lines.push({ name: "", amount: "", per: "tire", kind: "fee", tax: false });
  assert.equal(quoteFor(s, s.options[0]).lines.length, 4);
  const q = quoteFor(s, { name: "Premium", cost: "150", price: "" });
  assert.equal(q.missing, true);
  assert.equal(q.tireGp, null);
});

test("pricing at a gross profit target rounds up to .99", () => {
  assert.equal(priceFor(11200, 25), 14999);
  assert.equal(priceFor(10000, 0), 10099, "exactly $100.00 goes up to $100.99");
  assert.equal(priceFor(9000, 40), 15099);
  assert.equal(priceFor(null, 25), null);
  assert.equal(priceFor(10000, 99), null);
  assert.equal(gpPct(14999, 11200), 25.3);
  assert.equal(gpPct(0, 100), null);
});

test("money and quantities typed any way", () => {
  assert.equal(toCents("$1,149.50"), 114950);
  assert.equal(toCents(""), null);
  assert.equal(toCents("-3"), null);
  assert.equal(quantity("4"), 4);
  assert.equal(quantity("0"), null);
  assert.equal(quantity("2.5"), null);
  assert.equal(quantity("11"), null);
});

test("saved quotes load, and junk falls back to the example", () => {
  assert.deepEqual(load("not json"), EXAMPLE);
  const s = load(JSON.stringify({ qty: "2", options: [{ name: "A" }, {}, {}, {}], lines: [{ name: "Stem" }] }));
  assert.equal(s.options.length, 3, "three choices at most");
  assert.equal(s.options[0].cost, "");
  assert.equal(s.lines[0].per, "tire");
  assert.equal(s.taxPct, "7", "missing settings come from the example");
});

test("a text quote for three choices", () => {
  const s = ex();
  s.options = [
    { name: "Budget", cost: "80", price: "109.99" },
    { name: "Mid-range", cost: "112", price: "149.99" },
    { name: "Premium", cost: "150", price: "" },
  ];
  assert.equal(quotes(s).length, 3);
  assert.equal(quoteText(s, "Main Street Auto"), [
    "Main Street Auto: quote for 4 tires, 225/65R17 102H",
    "Budget: $618.86 out the door ($154.72 a tire)",
    "Mid-range: $790.06 out the door ($197.52 a tire)",
    "Includes mount and balance, TPMS service kit, tire disposal and 7% sales tax.",
  ].join("\n"));
});

test("lines for the estimate maker", () => {
  const s = ex();
  assert.deepEqual(estimateLines(s, s.options[0]), [
    { type: "part", desc: "Example tire, 225/65R17 102H", partNo: "", qty: "4", price: "149.99" },
    { type: "labor", desc: "Mount and balance, 4 tires", partNo: "", qty: "4", price: "25.00" },
    { type: "part", desc: "TPMS service kit", partNo: "", qty: "4", price: "7.50" },
    { type: "fee", desc: "Tire disposal", partNo: "", qty: "4", price: "4.00" },
  ]);
});
