import test from "node:test";
import assert from "node:assert/strict";
import { toMultiplier, fromMultiplier, roundCents, tierIndex, priceFor, cliffs, validate, encodeTiers, decodeTiers, toCSV, formatMoney, EXAMPLE_TIERS } from "../tools/markup-matrix/matrix.js";

test("toMultiplier converts each mode", () => {
  assert.strictEqual(toMultiplier("multiplier", 2), 2);
  assert.strictEqual(toMultiplier("markup", 100), 2);
  assert.strictEqual(toMultiplier("gp", 50), 2);
  assert.ok(Number.isNaN(toMultiplier("gp", 100)));
});

test("fromMultiplier gives all three units", () => {
  assert.deepStrictEqual(fromMultiplier(2), { multiplier: 2, markup: 100, gp: 50 });
});

test("roundCents rules", () => {
  assert.strictEqual(roundCents(1001, "cents"), 1001);
  assert.strictEqual(roundCents(1001, "nickel"), 1005);
  assert.strictEqual(roundCents(1000, "nickel"), 1000);
  assert.strictEqual(roundCents(1000, "ninetynine"), 1099);
  assert.strictEqual(roundCents(1099, "ninetynine"), 1099);
  assert.strictEqual(roundCents(1100, "ninetynine"), 1199);
});

test("tierIndex uses inclusive upper bounds", () => {
  const tiers = [
    { upTo: 10, multiplier: 2 },
    { upTo: 50, multiplier: 1.5 },
    { upTo: null, multiplier: 1.2 }
  ];
  assert.strictEqual(tierIndex(tiers, 1000), 0);
  assert.strictEqual(tierIndex(tiers, 1001), 1);
  assert.strictEqual(tierIndex(tiers, 5000), 1);
  assert.strictEqual(tierIndex(tiers, 5001), 2);
});

test("priceFor basic", () => {
  const tiers = [
    { upTo: 10, multiplier: 2 },
    { upTo: 50, multiplier: 1.5 },
    { upTo: null, multiplier: 1.2 }
  ];
  const result = priceFor(tiers, 10);
  assert.strictEqual(result.priceCents, 2000);
  assert.strictEqual(result.profitCents, 1000);
  assert.strictEqual(result.gp, 50);
  assert.strictEqual(result.tier, 0);
  assert.strictEqual(result.smoothed, false);
});

test("priceFor smoothing removes the cliff", () => {
  const tiers = [
    { upTo: 10, multiplier: 2 },
    { upTo: 50, multiplier: 1.5 },
    { upTo: null, multiplier: 1.2 }
  ];
  assert.strictEqual(priceFor(tiers, 10.01).priceCents, 1502);
  const result = priceFor(tiers, 10.01, { smooth: true });
  assert.strictEqual(result.priceCents, 2000);
  assert.strictEqual(result.smoothed, true);
});

test("cliffs finds price drops at boundaries", () => {
  const tiers = [
    { upTo: 10, multiplier: 2 },
    { upTo: 50, multiplier: 1.5 },
    { upTo: null, multiplier: 1.2 }
  ];
  const result = cliffs(tiers);
  assert.strictEqual(result.length, 2);
  assert.deepStrictEqual(result[0], {
    tier: 0,
    edgeCents: 1000,
    belowCents: 2000,
    aboveCents: 1502,
    dropCents: 498
  });
});

test("validate catches problems", () => {
  assert.deepStrictEqual(validate(EXAMPLE_TIERS), []);
  const result = validate([{ upTo: 10, multiplier: 0.9 }, { upTo: null, multiplier: 1.2 }]);
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].type, "below-cost");
  const result2 = validate([
    { upTo: 10, multiplier: 2 },
    { upTo: 5, multiplier: 1.5 },
    { upTo: null, multiplier: 1.2 }
  ]);
  assert.strictEqual(result2.length, 1);
  assert.strictEqual(result2[0].type, "order");
  const result3 = validate([{ upTo: 10, multiplier: 2 }]);
  assert.strictEqual(result3.length, 1);
  assert.strictEqual(result3[0].type, "no-top");
  const result4 = validate([]);
  assert.strictEqual(result4.length, 1);
  assert.strictEqual(result4[0].type, "empty");
});

test("encode and decode round trip", () => {
  assert.deepStrictEqual(decodeTiers(encodeTiers(EXAMPLE_TIERS)), EXAMPLE_TIERS);
  assert.strictEqual(decodeTiers("abc"), null);
  assert.strictEqual(decodeTiers(""), null);
});

test("toCSV", () => {
  const tiers = [
    { upTo: 10, multiplier: 2 },
    { upTo: null, multiplier: 1.25 }
  ];
  const csv = toCSV(tiers);
  const lines = csv.split("\n");
  assert.strictEqual(lines[0], "Cost from,Cost up to,Multiplier,Markup %,Gross profit %");
  assert.strictEqual(lines[1], "0.00,10.00,2.000,100.0,50.0");
  assert.strictEqual(lines[2], "10.01,and up,1.250,25.0,20.0");
});

test("formatMoney", () => {
  assert.strictEqual(formatMoney(123456), "$1,234.56");
  assert.strictEqual(formatMoney(-50), "-$0.50");
  assert.strictEqual(formatMoney(0), "$0.00");
});
