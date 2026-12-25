import test from "node:test";
import assert from "node:assert/strict";
import {
  EXAMPLE, MARKUP_STEPS, MARGIN_STEPS, markupToMargin, marginToMarkup, fromCostPrice, priceFrom, solve,
  validate, discountImpact, validateDiscount, trim, money,
} from "../tools/markup-margin/margin.js";

function near(actual, expected, tol = 0.01) {
  assert.ok(Math.abs(actual - expected) <= tol, `Expected ${expected}, got ${actual}`);
}

test("markup and margin convert both ways", () => {
  near(markupToMargin(50), 33.333);
  near(markupToMargin(100), 50);
  near(marginToMarkup(50), 100);
  near(marginToMarkup(40), 66.667);
  assert.strictEqual(marginToMarkup(100), Infinity);
  for (const m of MARKUP_STEPS) near(marginToMarkup(markupToMargin(m)), m, 1e-9);
  for (const g of MARGIN_STEPS) near(markupToMargin(marginToMarkup(g)), g, 1e-9);
});

test("example: $100 cost at 50% markup", () => {
  const r = solve(EXAMPLE.cost, "markup", EXAMPLE.markupPct);
  assert.strictEqual(r.price, 150);
  assert.strictEqual(r.profit, 50);
  near(r.marginPct, 33.333);
  assert.strictEqual(r.multiplier, 1.5);
});

test("price from each kind of figure gives the same sale", () => {
  const cost = 80;
  for (const [kind, value] of [["price", 120], ["markup", 50], ["margin", 100 / 3], ["multiplier", 1.5]]) {
    near(priceFrom(cost, kind, value), 120, 1e-9);
  }
  assert.throws(() => priceFrom(10, "nonsense", 1));
  assert.ok(Number.isNaN(priceFrom(10, "margin", 100)));
});

test("selling below cost gives negative markup and margin", () => {
  const r = fromCostPrice(100, 80);
  assert.strictEqual(r.profit, -20);
  assert.strictEqual(r.markupPct, -20);
  assert.strictEqual(r.marginPct, -25);
});

test("validate", () => {
  assert.strictEqual(validate(100, "markup", 50), null);
  assert.strictEqual(validate(0, "markup", 50).field, "cost");
  assert.strictEqual(validate(100, "margin", 100).field, "margin");
  assert.strictEqual(validate(100, "price", 0).field, "price");
  assert.strictEqual(validate(100, "multiplier", -1).field, "multiplier");
  assert.strictEqual(validate(100, "markup", -100).field, "markup");
  assert.strictEqual(validate(100, "markup", NaN).field, "markup");
});

test("discount impact: 10% off at a 40% margin", () => {
  const x = discountImpact(40, 10);
  near(x.newMarginPct, 33.333);
  near(x.per100Before, 40);
  near(x.per100After, 30);
  near(x.profitDropPct, 25);
  near(x.extraSalesPct, 33.333);
  assert.strictEqual(x.losing, false);
});

test("discount as big as the margin leaves no profit", () => {
  const x = discountImpact(30, 30);
  assert.strictEqual(x.losing, true);
  assert.strictEqual(x.extraSalesPct, null);
  near(x.newMarginPct, 0);
  assert.ok(discountImpact(30, 40).newMarginPct < 0);
});

test("validateDiscount", () => {
  assert.deepStrictEqual(validateDiscount(40, 10), []);
  assert.strictEqual(validateDiscount(0, 10)[0].field, "d-margin");
  assert.strictEqual(validateDiscount(40, 100)[0].field, "d-discount");
});

test("formatting", () => {
  assert.strictEqual(trim(33.3333), "33.3");
  assert.strictEqual(trim(50), "50");
  assert.strictEqual(trim(1.5, 3), "1.5");
  assert.strictEqual(trim(NaN), "");
  assert.strictEqual(money(1234.5), "$1,234.50");
  assert.strictEqual(money(-20), "-$20.00");
});
