import test from "node:test";
import assert from "node:assert/strict";
import { parseMiles, addMonths, usDate, sticker, labelSize, perPage, copies } from "../tools/oil-change-sticker/sticker.js";

test("mileage typed any way", () => {
  assert.equal(parseMiles("45,312"), 45312);
  assert.equal(parseMiles(" 45312 mi"), 45312);
  assert.equal(parseMiles("45.3k"), 45300);
  assert.equal(parseMiles("72 000 km"), 72000);
  assert.equal(parseMiles(""), null);
  assert.equal(parseMiles("lots"), null);
  assert.equal(parseMiles("-5"), null);
});

test("months later, held to the end of a short month", () => {
  assert.equal(addMonths("2026-12-30", 6), "2027-06-30");
  assert.equal(addMonths("2026-08-31", 6), "2027-02-28");
  assert.equal(addMonths("2027-08-31", 6), "2028-02-29");
  assert.equal(addMonths("2026-10-15", 3), "2027-01-15");
  assert.equal(addMonths("2026-01-31", 12), "2027-01-31");
  assert.equal(addMonths("nope", 3), "");
  assert.equal(usDate("2027-06-03"), "6/3/2027");
});

test("the sticker for a 5,000 mile, 6 month service", () => {
  const s = sticker({ mileage: "45,312", miles: "5000", months: "6", shop: " Main Street Auto ", phone: "(555) 010-0123" }, "2026-12-30");
  assert.equal(s.ok, true);
  assert.equal(s.miles, "50,312\u00a0mi");
  assert.equal(s.date, "6/30/2027");
  assert.equal(s.either, "or by date, whichever comes first");
  assert.equal(s.oil, "0W-20 Full synthetic");
  assert.equal(s.serviced, "Serviced 12/30/2026 at 45,312\u00a0mi");
  assert.equal(s.shop, "Main Street Auto");
  assert.equal(s.nextMiles, 50312);
  assert.equal(s.nextDate, "2027-06-30");
});

test("kilometers, date only and mileage only", () => {
  assert.equal(sticker({ mileage: "80000", miles: "8000", unit: "km" }, "2026-12-30").miles, "88,000\u00a0km");
  const dateOnly = sticker({ mileage: "", showMiles: false, months: "3" }, "2026-12-30");
  assert.equal(dateOnly.ok, true, "no mileage needed when only the date is shown");
  assert.equal(dateOnly.miles, "");
  assert.equal(dateOnly.date, "3/30/2027");
  assert.equal(dateOnly.either, "");
  assert.equal(dateOnly.serviced, "Serviced 12/30/2026");
  const milesOnly = sticker({ mileage: "1000", showDate: false, showServiced: false }, "2026-12-30");
  assert.equal(milesOnly.date, "");
  assert.equal(milesOnly.serviced, "");
});

test("explains what's missing", () => {
  const s = sticker({ mileage: "", miles: "100", months: "30" }, "2026-12-30");
  assert.equal(s.ok, false);
  assert.deepEqual(s.errors.map((e) => e.field), ["mileage", "miles", "months"]);
  assert.equal(sticker({ showMiles: false, showDate: false }, "2026-12-30").errors[0].field, "showMiles");
});

test("label sizes and how many fit on a letter page", () => {
  assert.deepEqual(labelSize({ size: "2.25x1.25" }), { w: 2.25, h: 1.25 });
  assert.deepEqual(labelSize({ size: "custom", customW: "3.5", customH: "2" }), { w: 3.5, h: 2 });
  assert.deepEqual(labelSize({ size: "custom", customW: "40", customH: "x" }), { w: 2, h: 2 }, "silly sizes fall back");
  assert.deepEqual(perPage({ w: 2, h: 2 }), { across: 3, down: 4, total: 12 });
  assert.deepEqual(perPage({ w: 2.25, h: 1.25 }), { across: 3, down: 7, total: 21 });
  assert.equal(copies("0"), 1);
  assert.equal(copies("500"), 60);
  assert.equal(copies("3"), 3);
});
