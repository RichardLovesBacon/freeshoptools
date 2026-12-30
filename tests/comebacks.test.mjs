import test from "node:test";
import assert from "node:assert/strict";
import { load, newComeback, cost, daysAfter, range, summary, listItems, toCsv, toCents, hours, money, counts } from "../tools/comeback-log/comebacks.js";

const TODAY = "2026-12-30";
const items = [
  newComeback({ date: "2026-12-04", origDate: "2026-11-20", vehicle: "2016 Honda Accord", repair: "Front pads and rotors", concern: "Pulsing", cause: "part", tech: "Mike", hours: "1.2", parts: "89.50", recovered: "89.50", status: "closed" }, TODAY, "a"),
  newComeback({ date: "2026-12-18", origDate: "2026-12-15", vehicle: "2012 Ford F-150", repair: "Thermostat", concern: "Coolant leak at the housing", cause: "workmanship", tech: "Sam", hours: "0.8", parts: "6", other: "75" }, TODAY, "b"),
  newComeback({ date: "2026-12-22", origDate: "2026-12-01", vehicle: "2014 Chevy Malibu", repair: "Battery", concern: "No start", cause: "unrelated", tech: "Sam", hours: "0.5" }, TODAY, "c"),
  newComeback({ date: "2026-11-10", origDate: "2026-10-01", vehicle: "2019 Toyota RAV4", repair: "Misfire diagnosis, plugs", concern: "Misfire is back", cause: "diagnosis", tech: "Mike", hours: "2", parts: "40", status: "closed" }, TODAY, "d"),
];

test("cost: hours at the shop's rate, parts and extras, less what was paid back", () => {
  assert.equal(cost(items[0], "135"), 16200, "1.2 h at $135, parts fully recovered");
  assert.equal(cost(items[1], "135"), 10800 + 600 + 7500);
  assert.equal(cost(items[1], ""), 8100, "no hourly value: just parts and extras");
  assert.equal(cost({ hours: "1", parts: "10", recovered: "500" }, "100"), 0, "never below zero");
  assert.equal(toCents("$1,250.5"), 125050);
  assert.equal(toCents("-4"), 0);
  assert.equal(hours("1,5"), 1.5);
  assert.equal(money(19000), "$190.00");
});

test("days after the original repair", () => {
  assert.equal(daysAfter(items[0]), 14);
  assert.equal(daysAfter({ date: "2026-12-01", origDate: "" }), null);
  assert.equal(daysAfter({ date: "2026-12-01", origDate: "2026-12-05" }), null, "a date the wrong way round doesn't count");
});

test("periods counted back from today", () => {
  assert.deepEqual(range("month", TODAY), { from: "2026-12-01", to: TODAY });
  assert.deepEqual(range("last", TODAY), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(range("last", "2027-01-15"), { from: "2026-12-01", to: "2026-12-31" }, "January looks back into last year");
  assert.deepEqual(range("quarter", TODAY), { from: "2026-10-02", to: TODAY });
  assert.deepEqual(range("year", TODAY), { from: "2026-01-01", to: TODAY });
  assert.equal(range("all", TODAY).from, "0000-01-01");
});

test("a month's summary leaves out returns that weren't the shop's fault", () => {
  const s = summary(items, { ...range("month", TODAY), hourValue: "135", roCount: "212" });
  assert.equal(s.count, 2);
  assert.equal(s.notCounted, 1);
  assert.equal(s.open, 2, "the open ones include the unrelated return");
  assert.equal(s.hours, 2);
  assert.equal(s.cost, 16200 + 18900);
  assert.equal(s.recovered, 8950);
  assert.equal(s.rate, 0.9);
  assert.equal(s.avgDays, Math.round((14 + 3) / 2));
  assert.deepEqual(s.byCause.map((r) => [r.key, r.count]), [["workmanship", 1], ["part", 1]], "ties sort by cost");
  assert.deepEqual(s.byTech.map((r) => [r.key, r.count, r.cost]), [["Sam", 1, 18900], ["Mike", 1, 16200]]);
  assert.equal(summary(items, { ...range("month", TODAY) }).rate, null, "no repair order count, no rate");
  assert.equal(counts(items[2]), false);
});

test("the list: newest first, by period and search", () => {
  assert.deepEqual(listItems(items, { period: "all", today: TODAY }).map((c) => c.id), ["c", "b", "a", "d"]);
  assert.deepEqual(listItems(items, { period: "last", today: TODAY }).map((c) => c.id), ["d"]);
  assert.deepEqual(listItems(items, { period: "all", today: TODAY, query: "mike" }).map((c) => c.id), ["a", "d"]);
  assert.deepEqual(listItems(items, { period: "all", today: TODAY, query: "coolant" }).map((c) => c.id), ["b"]);
});

test("saved data survives junk", () => {
  assert.deepEqual(load("nope").items, []);
  assert.deepEqual(load(JSON.stringify({ items: [{ id: "x", date: "2026-12-01" }, { id: "y" }] })).items.map((c) => c.id), ["x"]);
});

test("spreadsheet", () => {
  const csv = toCsv([items[1]], "135").trim().split("\n");
  assert.equal(csv.length, 2);
  assert.ok(csv[0].startsWith("Came back,Original repair date,Days later,RO,Vehicle"));
  assert.equal(csv[1], "2026-12-18,2026-12-15,3,,2012 Ford F-150,,Thermostat,Coolant leak at the housing,Workmanship,Yes,Sam,0.8,6.00,75.00,0.00,189.00,Being fixed,");
});
