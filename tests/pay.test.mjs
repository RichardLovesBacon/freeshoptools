import test from "node:test";
import assert from "node:assert/strict";
import { EXAMPLE, calculate, validate, week, hourlyWeek, flagHoursFor, flagPay, money, hours } from "../tools/flat-rate-pay/pay.js";

function near(actual, expected, tol = 0.01) {
  assert.ok(Math.abs(actual - expected) <= tol, `Expected ${expected}, got ${actual}`);
}

test("example week", () => {
  const w = week(EXAMPLE);
  assert.strictEqual(w.earnedHours, 47);
  assert.strictEqual(w.paidHours, 47);
  assert.strictEqual(w.usedGuarantee, false);
  assert.strictEqual(w.flatPay, 1316);
  assert.strictEqual(w.minWageTopUp, 0);
  near(w.regularRate, 31.3333, 0.001);
  assert.strictEqual(w.otHours, 2);
  near(w.otPremium, 31.3333, 0.001);
  near(w.total, 1347.33);
  near(w.effectiveHourly, 32.08);
  near(w.efficiencyPct, 114.29);
});

test("example yearly and comparison with hourly", () => {
  const r = calculate(EXAMPLE);
  near(r.yearly, 67366.67, 0.05);
  assert.strictEqual(r.compare.hourlyTotal, 1290); // 30 x 40 + 45 x 2
  near(r.compare.difference, 57.33);
  near(r.compare.breakEvenFlag, 46);
  near(r.compare.breakEvenPct, 109.52);
  // At the break-even flag hours, flat rate pay equals the hourly pay.
  near(week(EXAMPLE, r.compare.breakEvenFlag).total, r.compare.hourlyTotal, 1e-6);
});

test("shop view", () => {
  const { shop } = calculate(EXAMPLE);
  assert.strictEqual(shop.laborSales, 6240);
  near(shop.payPerFlagHour, 28.07);
  near(shop.laborGpPct, 78.41);
});

test("guarantee covers a slow week", () => {
  const w = week({ ...EXAMPLE, flagHours: 30 });
  assert.strictEqual(w.earnedHours, 29);
  assert.strictEqual(w.paidHours, 40);
  assert.strictEqual(w.usedGuarantee, true);
  assert.strictEqual(w.flatPay, 1120);
});

test("minimum wage top-up", () => {
  const w = week({ ...EXAMPLE, flatRate: 5, guaranteeHours: 0, flagHours: 40, clockHours: 40, chargebackHours: 0 });
  assert.strictEqual(w.flatPay, 200);
  near(w.minWageTopUp, 90);
  near(w.total, 290);
  assert.strictEqual(w.otPremium, 0);
});

test("higher rate applies only above the step", () => {
  const plan = { ...EXAMPLE, stepHours: 40, stepRate: 32 };
  assert.strictEqual(week(plan).flatPay, 1344); // 40 x 28 + 7 x 32
  assert.strictEqual(flagPay(30, plan), 840);
});

test("overtime off", () => {
  const w = week({ ...EXAMPLE, overtime: false });
  assert.strictEqual(w.otHours, 0);
  assert.strictEqual(w.otPremium, 0);
  assert.strictEqual(w.total, 1316);
  assert.strictEqual(hourlyWeek({ ...EXAMPLE, overtime: false }), 1260);
});

test("no comparison or shop view when left blank", () => {
  const r = calculate({ ...EXAMPLE, hourlyOffer: 0, shopRate: 0 });
  assert.strictEqual(r.compare, null);
  assert.strictEqual(r.shop, null);
});

test("efficiency table rises with efficiency", () => {
  const rows = calculate(EXAMPLE).byEfficiency;
  assert.strictEqual(rows.length, 8);
  assert.strictEqual(rows[0].pct, 70);
  assert.strictEqual(rows.at(-1).pct, 150);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].total >= rows[i - 1].total);
});

test("flagHoursFor edge cases", () => {
  assert.strictEqual(flagHoursFor(500, EXAMPLE), 0); // the guarantee already pays more
  assert.strictEqual(flagHoursFor(1e9, EXAMPLE), null);
});

test("validate", () => {
  assert.deepStrictEqual(validate(EXAMPLE), []);
  for (const [change, field] of [
    [{ flatRate: 0 }, "flatRate"],
    [{ clockHours: 0 }, "clockHours"],
    [{ stepRate: 32, stepHours: 0 }, "stepHours"],
    [{ weeksPerYear: 53 }, "weeksPerYear"],
  ]) {
    const issues = validate({ ...EXAMPLE, ...change });
    assert.strictEqual(issues.length, 1, JSON.stringify(change));
    assert.strictEqual(issues[0].field, field);
  }
});

test("formatting", () => {
  assert.strictEqual(money(1347.333), "$1,347.33");
  assert.strictEqual(money(-5), "-$5.00");
  assert.strictEqual(money(NaN), "\u2014");
  assert.strictEqual(hours(46.04), "46");
});
