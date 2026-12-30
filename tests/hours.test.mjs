import test from "node:test";
import assert from "node:assert/strict";
import {
  parseHours, hrs, pct, load, weekOf, dayLabel, weekLabel, monthLabel, monthDays, entry, setEntry, totals, week, toCsv, money,
} from "../tools/tech-hours/hours.js";

test("hours typed any way", () => {
  assert.equal(parseHours("7.5"), 7.5);
  assert.equal(parseHours("7,5"), 7.5);
  assert.equal(parseHours("7:30"), 7.5);
  assert.equal(parseHours("7:45"), 7.75);
  assert.equal(parseHours("8h 15m"), 8.25);
  assert.equal(parseHours("8 hrs"), 8);
  assert.equal(parseHours("0"), 0);
  assert.equal(parseHours(""), null);
  assert.equal(parseHours("7:75"), null);
  assert.equal(parseHours("60"), null, "more than two days in a day is a typo");
  assert.equal(parseHours("abc"), null);
  assert.equal(hrs(7.5), "7.5");
  assert.equal(hrs(8), "8");
  assert.equal(hrs(22 / 3), "7.33");
  assert.equal(hrs(null), "");
  assert.equal(pct(36, 40), 90);
  assert.equal(pct(10, 0), null);
});

test("weeks, days and months", () => {
  assert.deepEqual(weekOf("2026-12-30", 1), ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
  assert.equal(weekOf("2026-12-30", 0)[0], "2026-12-27", "weeks can start on Sunday");
  assert.equal(weekOf("2026-12-28", 1)[0], "2026-12-28", "a Monday starts its own week");
  assert.equal(weekOf("2026-12-26", 6)[0], "2026-12-26");
  assert.equal(dayLabel("2026-12-30"), "Wed 12/30");
  assert.equal(weekLabel(weekOf("2026-12-30", 1)), "Dec 28, 2026 to Jan 3, 2027");
  assert.equal(weekLabel(weekOf("2026-12-02", 1)), "Nov 30 to Dec 6, 2026");
  assert.equal(weekLabel(weekOf("2026-12-09", 1)), "Dec 7 to 13, 2026");
  assert.equal(monthLabel("2026-02"), "February 2026");
  assert.equal(monthDays("2028-02").length, 29);
  assert.equal(monthDays("2026-12")[30], "2026-12-31");
});

test("entries save, and empty ones disappear", () => {
  let s = load(null);
  s = setEntry(s, "2026-12-30", "a", "flag", " 7.5 ");
  s = setEntry(s, "2026-12-30", "a", "clock", "8");
  assert.deepEqual(entry(s, "2026-12-30", "a"), { flag: "7.5", clock: "8" });
  s = setEntry(s, "2026-12-30", "a", "flag", "");
  s = setEntry(s, "2026-12-30", "a", "clock", "");
  assert.deepEqual(s.days, {});
  assert.deepEqual(entry(s, "2026-12-31", "zzz"), { flag: "", clock: "" });
});

function shop() {
  let s = load(JSON.stringify({ techs: [{ id: "m", name: "Mike", rate: "30" }, { id: "s", name: "Sam", rate: "" }, { id: "x", name: "" }] }));
  const days = weekOf("2026-12-30", 1);
  for (const d of days.slice(0, 5)) {
    s = setEntry(s, d, "m", "flag", "9");
    s = setEntry(s, d, "m", "clock", "9:00");
    s = setEntry(s, d, "s", "flag", "6");
    s = setEntry(s, d, "s", "clock", "8");
  }
  return s;
}

test("week totals, productivity, flag pay and overtime", () => {
  const s = shop();
  assert.equal(s.techs.length, 2, "a tech with no name is dropped");
  const w = week(s, "2026-12-30");
  const [mike, sam] = w.rows;
  assert.deepEqual([mike.flag, mike.clock, mike.worked, mike.productivity, mike.pay, mike.overtime], [45, 45, 5, 100, 135000, 5]);
  assert.deepEqual([sam.flag, sam.clock, sam.productivity, sam.pay, sam.overtime], [30, 40, 75, null, 0]);
  assert.equal(w.flag, 75);
  assert.equal(w.clock, 85);
  assert.equal(w.productivity, 88.2);
  assert.equal(w.label, "Dec 28, 2026 to Jan 3, 2027");
  assert.equal(money(mike.pay), "$1,350.00");
});

test("month totals only count that month's days", () => {
  const t = totals(shop(), monthDays("2026-12"));
  assert.equal(t.flag, 4 * 15, "Dec 28 to 31 are in December");
  assert.equal(totals(shop(), monthDays("2027-01")).flag, 15);
});

test("a spreadsheet with one row per tech per day", () => {
  const csv = toCsv(shop(), ["2026-12-30", "2026-12-31"]).trim().split("\n");
  assert.equal(csv[0], "Date,Tech,Flag hours,Clock hours,Productivity %");
  assert.deepEqual(csv.slice(1), ["2026-12-30,Mike,9,9,100", "2026-12-30,Sam,6,8,75", "2026-12-31,Mike,9,9,100", "2026-12-31,Sam,6,8,75"]);
});
