import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STATUSES, isOpen, toCents, money, daysBetween, ageDays, isOverdue, lostCents, newCore, withStatus,
  totals, bySupplier, listCores, returnList, suppliers, toCsv,
} from "../tools/core-tracker/cores.js";

const TODAY = "2026-12-27";
const core = (fields) => newCore(fields, "2026-12-01", fields.id || fields.part);

const SHELF = [
  core({ part: "Alternator", charge: "75", supplier: "NAPA Main St", date: "2026-11-02", status: "ready", invoice: "448812" }),
  core({ part: "Caliper", charge: "35.00", supplier: "napa main st ", date: "2026-12-18", status: "ready" }),
  core({ part: "Starter", charge: "40", supplier: "O'Reilly", date: "2026-12-20" }),
  core({ part: "AC compressor", charge: "150", supplier: "O'Reilly", date: "2026-11-20", status: "returned", returnedOn: "2026-11-21" }),
  core({ part: "Rack", charge: "120", supplier: "WorldPac", date: "2026-10-01", status: "rejected", returnedOn: "2026-10-10" }),
  core({ part: "Turbo", charge: "300", supplier: "WorldPac", date: "2026-09-01", status: "credited", credit: "250", creditedOn: "2026-10-01" }),
  core({ part: "Battery", charge: "22", supplier: "", date: "2026-12-26", status: "kept" }),
];

test("statuses split into open and closed", () => {
  assert.deepEqual(Object.keys(STATUSES).filter((k) => STATUSES[k].open), ["waiting", "ready", "returned"]);
  assert.equal(isOpen({ status: "ready" }), true);
  assert.equal(isOpen({ status: "kept" }), false);
  assert.equal(isOpen({ status: "nonsense" }), false);
});

test("money in and out", () => {
  assert.equal(toCents("75"), 7500);
  assert.equal(toCents("$1,234.567"), 123457);
  assert.equal(toCents(""), 0);
  assert.equal(toCents("abc"), 0);
  assert.equal(money(123457), "$1,234.57");
  assert.equal(money(-500), "-$5.00");
});

test("days between dates", () => {
  assert.equal(daysBetween("2026-12-01", "2026-12-27"), 26);
  assert.equal(daysBetween("2026-03-07", "2026-03-09"), 2, "daylight saving doesn't shift it");
  assert.equal(daysBetween("", "2026-12-27"), null);
});

test("age counts from purchase, or from return while waiting for credit", () => {
  assert.equal(ageDays(SHELF[0], TODAY), 55);
  assert.equal(ageDays(SHELF[3], TODAY), 36);
  assert.equal(ageDays(SHELF[4], TODAY), null, "closed cores have no age");
  assert.equal(isOverdue(SHELF[0], TODAY, 30), true);
  assert.equal(isOverdue(SHELF[0], TODAY, 60), false);
  assert.equal(isOverdue(SHELF[2], TODAY, 30), false);
  assert.equal(isOverdue(SHELF[3], TODAY, 30), true, "credit late");
  assert.equal(isOverdue({ ...SHELF[3], returnedOn: "2026-12-20" }, TODAY, 30), false);
});

test("lost money: rejected cores and short credits, not cores the customer kept", () => {
  assert.equal(lostCents(SHELF[4]), 12000);
  assert.equal(lostCents({ ...SHELF[4], credit: "20" }), 10000, "partial credit on a rejected core");
  assert.equal(lostCents(SHELF[5]), 5000);
  assert.equal(lostCents({ ...SHELF[5], credit: "" }), 0, "credited with no amount means in full");
  assert.equal(lostCents({ ...SHELF[5], credit: "350" }), 0, "never negative");
  assert.equal(lostCents(SHELF[6]), 0);
  assert.equal(lostCents(SHELF[0]), 0);
});

test("a new core starts waiting on the old part", () => {
  const c = newCore({ part: "Starter", charge: "40" }, TODAY, "x1");
  assert.equal(c.id, "x1");
  assert.equal(c.status, "waiting");
  assert.equal(c.date, TODAY);
  assert.equal(c.credit, "");
  assert.equal(newCore({ date: "2026-12-01" }, TODAY, "x2").date, "2026-12-01");
});

test("changing status fills in the dates and the credit", () => {
  const c = core({ part: "Starter", charge: "40.00" });
  const ret = withStatus(c, "returned", TODAY);
  assert.equal(ret.returnedOn, TODAY);
  assert.equal(ret.creditedOn, "");
  const cr = withStatus(ret, "credited", "2027-01-10");
  assert.equal(cr.returnedOn, TODAY, "keeps the return date");
  assert.equal(cr.creditedOn, "2027-01-10");
  assert.equal(cr.credit, "40.00", "credited in full unless told otherwise");
  assert.equal(withStatus({ ...ret, credit: "30" }, "credited", TODAY).credit, "30");
  const direct = withStatus(c, "credited", TODAY);
  assert.equal(direct.returnedOn, TODAY, "credited straight away still records a return");
  const back = withStatus(cr, "ready", TODAY);
  assert.equal(back.returnedOn, "");
  assert.equal(back.creditedOn, "");
  assert.equal(c.status, "waiting", "the original isn't changed");
});

test("totals", () => {
  assert.deepEqual(totals(SHELF, TODAY, 30), {
    openCents: 30000, openCount: 4,
    readyCents: 11000, readyCount: 2,
    overdueCents: 22500, overdueCount: 2,
    lostCents: 17000, lostCount: 2,
    creditedCents: 25000,
  });
  assert.deepEqual(totals([], TODAY).openCount, 0);
});

test("open cores by supplier, names matched loosely", () => {
  const g = bySupplier(SHELF, TODAY, 30);
  assert.deepEqual(g.map((s) => [s.supplier, s.count, s.cents, s.ready, s.overdue, s.oldest]), [
    ["O'Reilly", 2, 19000, 0, 1, 36],
    ["NAPA Main St", 2, 11000, 2, 1, 55],
  ]);
  assert.equal(bySupplier([core({ part: "X", charge: "5" })], TODAY)[0].supplier, "No supplier");
});

test("lists by view and search, oldest first", () => {
  assert.deepEqual(listCores(SHELF, { today: TODAY }).map((c) => c.part), ["Alternator", "AC compressor", "Caliper", "Starter"]);
  assert.deepEqual(listCores(SHELF, { view: "overdue", today: TODAY, flagDays: 30 }).map((c) => c.part), ["Alternator", "AC compressor"]);
  assert.deepEqual(listCores(SHELF, { view: "closed" }).map((c) => c.part), ["Turbo", "Rack", "Battery"]);
  assert.equal(listCores(SHELF, { view: "all" }).length, 7);
  assert.deepEqual(listCores(SHELF, { view: "all", query: "napa" }).map((c) => c.part), ["Alternator", "Caliper"]);
  assert.deepEqual(listCores(SHELF, { view: "all", query: "448812" }).map((c) => c.part), ["Alternator"]);
  assert.deepEqual(listCores(SHELF, { view: "all", query: "$150" }).map((c) => c.part), ["AC compressor"]);
  assert.deepEqual(listCores(SHELF, { view: "nonsense", today: TODAY }).length, 4, "an unknown view shows open cores");
});

test("return list holds the ready cores for one supplier", () => {
  assert.deepEqual(returnList(SHELF, "NAPA Main St").map((c) => c.part), ["Alternator", "Caliper"]);
  assert.deepEqual(returnList(SHELF, "O'Reilly"), []);
  assert.deepEqual(returnList([core({ part: "X", charge: "5", status: "ready" })], "No supplier").map((c) => c.part), ["X"]);
});

test("supplier suggestions, most used first", () => {
  assert.deepEqual(suppliers(SHELF), ["NAPA Main St", "O'Reilly", "WorldPac"]);
});

test("CSV export quotes text and blocks spreadsheet formulas", () => {
  const csv = toCsv([
    core({ part: 'Caliper, "left"', charge: "35", supplier: "=HYPERLINK(\"x\")", date: "2026-12-18" }),
    core({ part: "Starter", charge: "40", date: "2026-12-20", status: "credited", credit: "40" }),
  ]);
  const lines = csv.trim().split("\r\n");
  assert.equal(lines[0], "Bought,Part,Part number,Supplier,Supplier invoice,Job or RO,Vehicle or customer,Core charge,Status,Returned,Credited,Credit amount,Credit memo,Notes");
  assert.equal(lines[1], `2026-12-18,"Caliper, ""left""",,"'=HYPERLINK(""x"")",,,,35.00,Waiting on old part,,,,,`);
  assert.equal(lines[2], "2026-12-20,Starter,,,,,,40.00,Credited,,,40.00,,");
});
