import test from "node:test";
import assert from "node:assert/strict";
import {
  newCar, withStatus, load, purge, displayName, parseLocal, localIso, clock, promisedText, promise,
  duration, quickTimes, columns, counts, pickedUpToday, techs, carTitle,
} from "../tools/shop-board/board.js";

const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).getTime();
const NOW = at(2026, 12, 30, 10, 0);
const H = 3600000;

test("moving a car restarts its clock, and picking it up stamps when it left", () => {
  const c = newCar({ vehicle: "2016 Honda Accord" }, NOW - 2 * H, "a");
  assert.equal(c.status, "checkin");
  const w = withStatus(c, "working", NOW);
  assert.equal(w.statusAt, NOW);
  assert.equal(w.createdAt, NOW - 2 * H);
  assert.equal(withStatus(w, "working", NOW + H), w, "same status changes nothing");
  assert.equal(withStatus(w, "nonsense", NOW), w);
  const g = withStatus(w, "gone", NOW + H);
  assert.equal(g.goneAt, NOW + H);
  assert.equal(withStatus(g, "ready", NOW + 2 * H).goneAt, null, "putting it back clears the pickup time");
});

test("load survives junk and fills in settings", () => {
  assert.deepEqual(load("not json").cars, []);
  assert.equal(load(null).settings.tvNames, "initial");
  const s = load(JSON.stringify({ cars: [{ id: "x", status: "ready" }, { id: "y", status: "lost" }, null], settings: { closeAt: "18:00" } }));
  assert.deepEqual(s.cars.map((c) => c.id), ["x"]);
  assert.equal(s.settings.closeAt, "18:00");
  assert.equal(s.settings.tvNames, "initial");
});

test("picked-up cars are kept for a while, then dropped", () => {
  const day = 24 * H;
  const cars = [
    { id: "on", status: "working", statusAt: 0 },
    { id: "recent", status: "gone", goneAt: NOW - 3 * day },
    { id: "old", status: "gone", goneAt: NOW - 31 * day },
  ];
  assert.deepEqual(purge(cars, NOW, 30).map((c) => c.id), ["on", "recent"]);
});

test("names on the TV", () => {
  assert.equal(displayName("  Dana   Whitfield ", "full"), "Dana Whitfield");
  assert.equal(displayName("Dana Whitfield", "initial"), "Dana W.");
  assert.equal(displayName("Mary Ann van der berg", "initial"), "Mary B.");
  assert.equal(displayName("Cher", "initial"), "Cher");
  assert.equal(displayName("Dana Whitfield", "none"), "");
  assert.equal(displayName("", "initial"), "");
});

test("promised times read the way the counter says them", () => {
  assert.equal(localIso(new Date(NOW)), "2026-12-30T10:00");
  assert.equal(parseLocal("2026-12-30T15:05").getTime(), at(2026, 12, 30, 15, 5));
  assert.equal(parseLocal("tomorrow"), null);
  assert.equal(clock(new Date(at(2026, 1, 1, 0, 5))), "12:05 AM");
  assert.equal(clock(new Date(at(2026, 1, 1, 12, 0))), "12:00 PM");
  assert.equal(promisedText(new Date(at(2026, 12, 30, 15, 0)), NOW), "3:00 PM");
  assert.equal(promisedText(new Date(at(2026, 12, 31, 8, 30)), NOW), "Tomorrow 8:30 AM");
  assert.equal(promisedText(new Date(at(2026, 12, 29, 17, 0)), NOW), "Yesterday 5:00 PM");
  assert.equal(promisedText(new Date(at(2027, 1, 2, 9, 0)), NOW), "Sat 1/2 9:00 AM");
});

test("a car is late once its time passes, and due soon in the last hour", () => {
  const car = (promised, status = "working") => ({ promised, status });
  assert.deepEqual(promise(car("2026-12-30T09:30"), NOW), { text: "9:30 AM", late: true, soon: false });
  assert.deepEqual(promise(car("2026-12-30T10:45"), NOW), { text: "10:45 AM", late: false, soon: true });
  assert.deepEqual(promise(car("2026-12-30T14:00"), NOW), { text: "2:00 PM", late: false, soon: false });
  assert.equal(promise(car("2026-12-30T09:30", "ready"), NOW).late, false, "a ready car isn't late");
  assert.equal(promise(car(""), NOW), null);
});

test("time in status", () => {
  assert.equal(duration(20000), "just now");
  assert.equal(duration(25 * 60000), "25 min");
  assert.equal(duration(2 * H), "2 h");
  assert.equal(duration(2 * H + 5 * 60000), "2 h 5 min");
  assert.equal(duration(30 * H), "1 day");
  assert.equal(duration(80 * H), "3 days");
  assert.equal(duration(-5), "just now");
});

test("quick picks for the promised time", () => {
  const morning = quickTimes(at(2026, 12, 30, 10, 7), "17:30");
  assert.deepEqual(morning, [
    { label: "In 1 hour", value: "2026-12-30T11:15" },
    { label: "In 2 hours", value: "2026-12-30T12:15" },
    { label: "Today 5:30 PM", value: "2026-12-30T17:30" },
    { label: "Tomorrow 5:30 PM", value: "2026-12-31T17:30" },
  ]);
  const late = quickTimes(at(2026, 12, 31, 16, 45), "17:00");
  assert.deepEqual(late.map((q) => q.label), ["In 1 hour", "In 2 hours", "Tomorrow 5:00 PM"], "no 'today' pick once closing is under an hour away");
  assert.equal(late[2].value, "2027-01-01T17:00", "tomorrow rolls into the new year");
});

test("columns put late cars first, then the soonest promise, then the longest wait", () => {
  const cars = [
    { id: "a", status: "working", promised: "2026-12-30T15:00", statusAt: 1, tech: "Mike" },
    { id: "b", status: "working", promised: "", statusAt: 0, tech: "Sam" },
    { id: "c", status: "working", promised: "2026-12-30T09:00", statusAt: 5, tech: "mike" },
    { id: "d", status: "working", promised: "2026-12-30T12:00", statusAt: 2 },
    { id: "e", status: "parts", promised: "", statusAt: 0 },
    { id: "f", status: "gone", promised: "", statusAt: 0 },
  ];
  const cols = columns(cars, { now: NOW });
  assert.deepEqual(cols.working.map((c) => c.id), ["c", "d", "a", "b"]);
  assert.deepEqual(cols.parts.map((c) => c.id), ["e"]);
  assert.deepEqual(cols.checkin, []);
  assert.equal(Object.keys(cols).includes("gone"), false);
  assert.deepEqual(columns(cars, { now: NOW, tech: "Mike" }).working.map((c) => c.id), ["c", "a"], "the tech filter ignores case");
  assert.deepEqual(techs(cars), ["Mike", "Sam"]);
});

test("counts and today's pickups", () => {
  const cars = [
    { id: "a", status: "approval", promised: "2026-12-30T09:00" },
    { id: "b", status: "ready", promised: "2026-12-30T09:00" },
    { id: "c", status: "parts" },
    { id: "d", status: "gone", goneAt: at(2026, 12, 30, 8, 0) },
    { id: "e", status: "gone", goneAt: at(2026, 12, 30, 9, 0) },
    { id: "f", status: "gone", goneAt: at(2026, 12, 29, 17, 0) },
  ];
  assert.deepEqual(counts(cars, NOW), { inShop: 3, approval: 1, parts: 1, ready: 1, late: 1, goneToday: 2 });
  assert.deepEqual(pickedUpToday(cars, NOW).map((c) => c.id), ["e", "d"]);
});

test("car titles", () => {
  assert.equal(carTitle({ vehicle: "2016 Honda Accord", color: "Silver" }), "2016 Honda Accord, silver");
  assert.equal(carTitle({ vehicle: "", color: "" }), "Vehicle");
});
