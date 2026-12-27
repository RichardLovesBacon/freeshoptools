import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STATUS, TIRES, DEFAULT_TEMPLATE, DEFAULT_LIMITS, blankInspection, readingStatus, worst, tireStatus, padStatus,
  batteryPct, usDate, results, summary, worthSaving, estimateHandoff, searchInspections, itemId,
} from "../tools/inspection/inspect.js";

const blank = () => blankInspection("2026-12-27", { name: "Main Street Auto" });

test("the standard checklist has unique ids", () => {
  const ids = DEFAULT_TEMPLATE.flatMap((s) => s.items.map((i) => i.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 27);
  assert.deepEqual(Object.keys(STATUS), ["good", "soon", "now"]);
});

test("a blank inspection keeps its own copy of the checklist and limits", () => {
  const i = blank();
  assert.equal(i.shop.name, "Main Street Auto");
  assert.equal(i.shop.phone, "");
  assert.deepEqual(Object.keys(i.tires), TIRES.map(([k]) => k));
  assert.deepEqual(i.limits, DEFAULT_LIMITS);
  i.checklist[0].items.pop();
  assert.equal(DEFAULT_TEMPLATE[0].items.length, 11, "the standard checklist is untouched");
  const custom = blankInspection("2026-12-27", {}, [{ id: "x", title: "X", items: [] }], { treadSoon: 5 });
  assert.equal(custom.checklist[0].title, "X");
  assert.deepEqual(custom.limits, { ...DEFAULT_LIMITS, treadSoon: 5 });
});

test("readings are marked at or below each limit", () => {
  assert.equal(readingStatus("", 4, 2), "");
  assert.equal(readingStatus("abc", 4, 2), "");
  assert.equal(readingStatus("5", 4, 2), "good");
  assert.equal(readingStatus("4", 4, 2), "soon");
  assert.equal(readingStatus("3", 4, 2), "soon");
  assert.equal(readingStatus("2", 4, 2), "now");
  assert.equal(readingStatus(0, 4, 2), "now");
  assert.equal(tireStatus({ tread: "4" }, DEFAULT_LIMITS), "soon");
  assert.equal(tireStatus({ tread: "" }, DEFAULT_LIMITS), "");
  assert.equal(padStatus("2.5", DEFAULT_LIMITS), "soon");
  assert.equal(padStatus("1.5", { ...DEFAULT_LIMITS, padNow: 1 }), "soon");
});

test("worst status wins", () => {
  assert.equal(worst([]), "");
  assert.equal(worst(["good", "", "soon"]), "soon");
  assert.equal(worst(["soon", "now", "good"]), "now");
});

test("battery test as a share of rated cold cranking amps", () => {
  assert.equal(batteryPct({ rated: "600", tested: "450" }), 75);
  assert.equal(batteryPct({ rated: "", tested: "450" }), null);
  assert.equal(batteryPct({ rated: "0", tested: "450" }), null);
  assert.equal(batteryPct({ rated: "600", tested: "" }), null);
});

function sample() {
  const i = blank();
  i.items.oil = { status: "good", note: "" };
  i.items.belts = { status: "soon", note: "Cracking on the ribs" };
  i.items.wipers = { status: "now", note: "" };
  i.tires.lf.tread = "3";
  i.tires.rf.tread = "6";
  i.brakes.front = "2";
  return i;
}

test("results list checklist items, then tire and brake readings", () => {
  const r = results(sample());
  assert.equal(r.length, 27 + 2 + 1);
  assert.deepEqual(r.find((x) => x.id === "belts"), { id: "belts", section: "Under the hood", label: "Drive belts", status: "soon", note: "Cracking on the ribs" });
  assert.equal(r.find((x) => x.id === "horn").status, "");
  assert.deepEqual(r.find((x) => x.id === "tire-lf"), { id: "tire-lf", section: "Tires and brakes", label: "Left front tire", status: "soon", note: '3/32" tread' });
  assert.equal(r.find((x) => x.id === "tire-rf").status, "good");
  assert.equal(r.find((x) => x.id === "tire-lr"), undefined, "no reading, no line");
  assert.deepEqual(r.find((x) => x.id === "brake-front"), { id: "brake-front", section: "Tires and brakes", label: "Front brake pads", status: "now", note: "2 mm" });
});

test("the inspection's own limits are used", () => {
  const i = sample();
  i.limits = { ...i.limits, treadSoon: 6 };
  assert.equal(results(i).find((x) => x.id === "tire-rf").status, "soon");
});

test("summary counts and puts Now before Soon", () => {
  const s = summary(sample());
  assert.equal(s.good, 2);
  assert.equal(s.soon, 2);
  assert.equal(s.now, 2);
  assert.equal(s.unchecked, 24);
  assert.deepEqual(s.flagged.map((r) => r.id), ["wipers", "brake-front", "belts", "tire-lf"]);
});

test("only an inspection with something in it is worth saving", () => {
  assert.equal(worthSaving(blank()), false);
  const named = blank();
  named.customer.name = "Pat";
  assert.equal(worthSaving(named), true);
  const checked = blank();
  checked.items.horn = { status: "good" };
  assert.equal(worthSaving(checked), true);
  const tread = blank();
  tread.tires.rr.tread = "5";
  assert.equal(worthSaving(tread), true);
  const spaces = blank();
  spaces.customer.name = "   ";
  assert.equal(worthSaving(spaces), false);
});

test("the estimate gets the customer, the vehicle and a line per flagged item", () => {
  const i = sample();
  i.customer = { name: "Pat Jones", phone: "555-0199" };
  i.vehicle = { ...i.vehicle, year: "2017", make: "Ford", model: "Fusion", mileage: "84,210" };
  const h = estimateHandoff(i);
  assert.deepEqual(h.customer, { name: "Pat Jones", phone: "555-0199", email: "" });
  assert.equal(h.vehicle.mileageIn, "84,210");
  assert.equal(h.vehicle.mileageOut, "");
  assert.equal(h.vehicle.mileage, undefined);
  assert.equal(h.vehicle.make, "Ford");
  assert.equal(h.concern, "Found on multi-point inspection 12/27/2026.");
  assert.deepEqual(h.lines.map((l) => l.desc), [
    "Wiper blades (needs attention now)",
    "Front brake pads: 2 mm (needs attention now)",
    "Drive belts: Cracking on the ribs (needs attention soon)",
    'Left front tire: 3/32" tread (needs attention soon)',
  ]);
  assert.deepEqual(h.lines[0], { type: "labor", desc: "Wiper blades (needs attention now)", partNo: "", qty: "1.0", price: "" });
  assert.equal(estimateHandoff(blank()).lines.length, 0);
});

test("dates for people read month first", () => {
  assert.equal(usDate("2026-01-05"), "1/5/2026");
  assert.equal(usDate(""), "");
  assert.equal(usDate("next week"), "next week");
});

test("search matches every word, newest first", () => {
  const a = { ...blank(), id: "a", savedAt: "2026-12-01T10:00:00Z", customer: { name: "Pat Jones", phone: "555-0199" } };
  a.vehicle = { ...a.vehicle, year: "2017", make: "Ford", model: "Fusion", plate: "ABC123" };
  const b = { ...blank(), id: "b", savedAt: "2026-12-20T10:00:00Z", customer: { name: "Sam Lee", phone: "" } };
  b.vehicle = { ...b.vehicle, make: "Ford", model: "F-150" };
  assert.deepEqual(searchInspections([a, b]).map((r) => r.id), ["b", "a"]);
  assert.deepEqual(searchInspections([a, b], "ford").map((r) => r.id), ["b", "a"]);
  assert.deepEqual(searchInspections([a, b], "ford fusion").map((r) => r.id), ["a"]);
  assert.deepEqual(searchInspections([a, b], "abc123").map((r) => r.id), ["a"]);
  assert.deepEqual(searchInspections([a, b], "nobody").map((r) => r.id), []);
});

test("new checklist items get a unique id", () => {
  const t = structuredClone(DEFAULT_TEMPLATE);
  assert.equal(itemId("Spark plug wires", t), "c-spark-plug-wires");
  t[0].items.push({ id: "c-spark-plug-wires", label: "Spark plug wires" });
  assert.equal(itemId("Spark plug wires!", t), "c-spark-plug-wires-2");
  assert.equal(itemId("", t), "c-item");
});
