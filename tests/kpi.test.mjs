import test from "node:test";
import assert from "node:assert/strict";
import {
  EXAMPLE, DEFAULT_TARGETS, clean, hasData, validate, calculate, status, statuses,
  monthKey, isMonthKey, addMonths, monthName, previousKey, history, toCsv, money, pct, fixed,
} from "../tools/shop-kpi/kpi.js";

const near = (actual, expected, tol = 0.01) =>
  assert.ok(Math.abs(actual - expected) <= tol, `Expected ${expected}, got ${actual}`);

test("sample month", () => {
  const k = calculate(EXAMPLE);
  assert.equal(k.ros, 180);
  assert.equal(k.sales, 90000);
  near(k.carsPerDay, 8.18);
  near(k.aro, 500);
  near(k.hoursPerRo, 2.456);
  near(k.elr, 117.65);
  near(k.elrPct, 90.5);
  assert.equal(k.laborGp, 32000);
  near(k.laborGpPct, 61.54);
  assert.equal(k.partsGp, 17500);
  near(k.partsGpPct, 46.05);
  assert.equal(k.grossProfit, 49500);
  near(k.grossProfitPct, 55);
  near(k.productivity, 86.67);
  assert.equal(k.netProfit, 13500);
  near(k.netProfitPct, 15);
});

test("sample month against the usual targets", () => {
  assert.deepEqual(statuses(calculate(EXAMPLE), DEFAULT_TARGETS), {
    laborGpPct: "low", partsGpPct: "close", grossProfitPct: "close", productivity: "close", netProfitPct: "good",
  });
});

test("blank boxes are not zero, and only what needs them goes blank", () => {
  const k = calculate({ ...EXAMPLE, paidHours: "", otherExpenses: "", postedRate: "", daysOpen: "" });
  assert.equal(k.productivity, null);
  assert.equal(k.netProfit, null);
  assert.equal(k.netProfitPct, null);
  assert.equal(k.elrPct, null);
  assert.equal(k.carsPerDay, null);
  near(k.aro, 500);
  near(k.elr, 117.65);
  near(k.grossProfitPct, 55);
});

test("no parts sales: parts margin can't be worked out but gross profit can", () => {
  const k = calculate({ ...EXAMPLE, partsSales: 0, partsCost: 0 });
  assert.equal(k.partsGpPct, null);
  assert.equal(k.partsGp, 0);
  assert.equal(k.grossProfit, 32000);
  near(k.grossProfitPct, 61.54);
  near(k.aro, 52000 / 180);
});

test("zero repair orders or hours don't divide by zero", () => {
  const k = calculate({ ...EXAMPLE, ros: 0, billedHours: 0 });
  assert.equal(k.aro, null);
  assert.equal(k.elr, null);
  assert.equal(k.hoursPerRo, null);
  assert.equal(k.productivity, 0);
});

test("a loss shows as a negative net profit", () => {
  const k = calculate({ ...EXAMPLE, otherExpenses: 60000 });
  assert.equal(k.netProfit, -10500);
  assert.equal(status(k.netProfitPct, 10), "low");
});

test("clean and hasData", () => {
  assert.deepEqual(clean({ ros: "12", laborSales: "", junk: 5 }).ros, 12);
  assert.equal(clean({ laborSales: "" }).laborSales, null);
  assert.equal("junk" in clean({ junk: 5 }), false);
  assert.equal(hasData({}), false);
  assert.equal(hasData({ ros: "", sample: true }), false);
  assert.equal(hasData({ ros: 0 }), true);
  assert.equal(hasData(null), false);
});

test("validation", () => {
  assert.deepEqual(validate(EXAMPLE), []);
  assert.deepEqual(validate({}), []);
  const fields = (raw) => validate(raw).map((x) => x.field);
  assert.deepEqual(fields({ laborSales: -1 }), ["laborSales"]);
  assert.match(validate({ laborSales: -1 })[0].message, /Labor sales can't be negative/);
  assert.deepEqual(fields({ daysOpen: 40 }), ["daysOpen"]);
  assert.deepEqual(fields({ ros: 12.5 }), ["ros"]);
  assert.deepEqual(fields({ partsCost: "abc" }), ["partsCost"]);
  assert.deepEqual(fields({ ros: -2 }), ["ros"], "one message per box");
});

test("status bands", () => {
  assert.equal(status(70, 70), "good");
  assert.equal(status(65, 70), "close");
  assert.equal(status(64.9, 70), "low");
  assert.equal(status(null, 70), null);
  assert.equal(status(50, ""), null);
  assert.equal(status(50, null), null);
});

test("month keys", () => {
  assert.equal(monthKey(new Date(2026, 11, 27)), "2026-12");
  assert.equal(monthKey(new Date(2027, 0, 3)), "2027-01");
  assert.equal(addMonths("2026-12", 1), "2027-01");
  assert.equal(addMonths("2027-01", -1), "2026-12");
  assert.equal(addMonths("2026-03", -14), "2025-01");
  assert.equal(monthName("2026-11"), "November 2026");
  assert.equal(monthName("2026-11", true), "Nov 2026");
  assert.equal(isMonthKey("2026-11"), true);
  assert.equal(isMonthKey("2026-13"), false);
  assert.equal(isMonthKey("open"), false);
});

test("previous month skips empty months and later months", () => {
  const months = { "2026-08": EXAMPLE, "2026-09": {}, "2026-10": { ros: 150 }, "2026-12": EXAMPLE };
  assert.equal(previousKey(months, "2026-11"), "2026-10");
  assert.equal(previousKey(months, "2026-10"), "2026-08");
  assert.equal(previousKey(months, "2026-08"), null);
});

test("history is newest first and skips empty months", () => {
  const months = { "2026-10": { ...EXAMPLE, ros: 150 }, "2026-11": { ...EXAMPLE, sample: true }, "2026-09": { ros: "" } };
  const h = history(months);
  assert.deepEqual(h.map((x) => x.key), ["2026-11", "2026-10"]);
  assert.equal(h[0].sample, true);
  assert.equal(h[1].sample, false);
  assert.equal(h[1].kpis.ros, 150);
});

test("CSV has a header and one row per month, oldest first", () => {
  const csv = toCsv({ "2026-11": EXAMPLE, "2026-10": { ros: 150, laborSales: 40000 } });
  const lines = csv.trimEnd().split("\r\n");
  assert.equal(lines.length, 3);
  assert.ok(lines[0].startsWith("Month,Days open,Repair orders,"));
  assert.ok(lines[0].includes("Average repair order"));
  assert.ok(lines[1].startsWith("2026-10,,150,"));
  assert.ok(lines[2].startsWith("2026-11,22,180,442,510,52000,"));
  const cols = lines[0].split(",");
  const row = lines[2].split(",");
  assert.equal(row.length, cols.length);
  assert.equal(row[cols.indexOf("Average repair order")], "500");
  assert.equal(row[cols.indexOf("Effective labor rate")], "117.65");
});

test("formatting", () => {
  assert.equal(money(1234.5), "$1,235");
  assert.equal(money(1234.5, true), "$1,234.50");
  assert.equal(money(-10500), "-$10,500");
  assert.equal(money(null), "\u2014");
  assert.equal(pct(61.538), "61.5%");
  assert.equal(pct(null), "\u2014");
  assert.equal(fixed(2.456), "2.5");
  assert.equal(fixed(null), "\u2014");
});
