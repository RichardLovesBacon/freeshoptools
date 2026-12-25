import test from "node:test";
import assert from "node:assert/strict";
import { EXAMPLE, calculate, validate, sum, money, WEEKS_PER_MONTH } from "../tools/labor-rate/labor.js";

function near(actual, expected, tol = 0.01) {
  assert.ok(Math.abs(actual - expected) <= tol, `Expected ${expected}, got ${actual}`);
}

test("sum adds overhead items", () => {
  assert.strictEqual(sum({a: 1, b: "2", c: ""}), 3);
});

test("example shop numbers", () => {
  const r = calculate(EXAMPLE);
  near(r.paidHours, 520);
  near(r.billedHours, 442);
  near(r.techCost, 19968);
  assert.strictEqual(r.overhead, 30000);
  near(r.partsProfit, 15750);
  near(r.laborSales, 46432.94, 0.05);
  near(r.targetRate, 105.05, 0.01);
  near(r.breakEvenRate, 77.42, 0.01);
  near(r.netProfit / r.totalSales, 0.15, 1e-9);
});

test("per-hour breakdown adds up to the target rate", () => {
  const r = calculate(EXAMPLE);
  near(r.perHour.tech + r.perHour.overhead + r.perHour.profit, r.targetRate, 1e-6);
});

test("current rate comparison", () => {
  const r = calculate(EXAMPLE);
  assert.strictEqual(r.current.rate, 95);
  near(r.current.gapPerHour, 10.05, 0.01);
  near(r.current.gapPerMonth, r.current.gapPerHour * 442, 0.01);
  assert.ok(r.current.netProfit < r.netProfit);
});

test("no current rate gives null", () => {
  assert.strictEqual(calculate({...EXAMPLE, currentRate: 0}).current, null);
});

test("zero profit target equals break-even", () => {
  const r = calculate({...EXAMPLE, netProfitPct: 0});
  near(r.targetRate, r.breakEvenRate, 1e-9);
});

test("more parts profit lowers the needed rate", () => {
  assert.ok(calculate({...EXAMPLE, partsGpPct: 55}).targetRate < calculate(EXAMPLE).targetRate);
});

test("validate", () => {
  assert.deepStrictEqual(validate(EXAMPLE), []);
  const result1 = validate({...EXAMPLE, techs: 0});
  assert.strictEqual(result1.length, 1);
  assert.strictEqual(result1[0].field, "techs");
  const result2 = validate({...EXAMPLE, netProfitPct: 100});
  assert.strictEqual(result2.length, 1);
  assert.strictEqual(result2[0].field, "netProfitPct");
  const result3 = validate({...EXAMPLE, overhead: {...EXAMPLE.overhead, rent: -5}});
  assert.strictEqual(result3.length, 1);
  assert.strictEqual(result3[0].field, "overhead.rent");
});

test("money", () => {
  assert.strictEqual(money(1234.5), "$1,235");
  assert.strictEqual(money(1234.5, true), "$1,234.50");
  assert.strictEqual(money(-50), "-$50");
  assert.strictEqual(money(NaN), "\u2014");
});

test("weeks per month", () => {
  near(WEEKS_PER_MONTH, 4.3333, 0.0001);
});
