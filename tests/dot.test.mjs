import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { readTin, findPlant, lookup, decode, weekText, misreadFix, EXAMPLE } from "../tools/tire-dot-code/dot.js";
import { weekStart, dotDate } from "../tools/tire-size/tire.js";

const tires = JSON.parse(fs.readFileSync(new URL("../tools/tire-dot-code/plants.json", import.meta.url)));
const retreaders = JSON.parse(fs.readFileSync(new URL("../tools/tire-dot-code/retreaders.json", import.meta.url)));
const now = new Date(2026, 11, 31);

test("NHTSA's plant lists look right", () => {
  assert.ok(tires.plants.length > 1000);
  assert.ok(retreaders.plants.length > 1000);
  assert.ok(tires.plants.every((r) => /^[A-Z0-9]{3}$/.test(r[0]) && r.length === 7));
  assert.ok(retreaders.plants.every((r) => /^[A-Z0-9]{3}$/.test(r[0]) && r.length === 6));
  assert.match(tires.fetched, /^\d{4}-\d{2}-\d{2}$/);
});

test("week 01 is the first full Sunday-to-Saturday week, as in 49 CFR 574.5", () => {
  // The regulation's own example: 0109 is January 4 to 10, 2009.
  assert.equal(weekStart(1, 2009).toDateString(), new Date(2009, 0, 4).toDateString());
  const d = dotDate("0109", now);
  assert.equal(weekText(d.from, d.to), "January 4 to 10, 2009");
  // 2023 started on a Sunday, so week 1 starts on January 1.
  assert.equal(weekStart(1, 2023).toDateString(), new Date(2023, 0, 1).toDateString());
  // 2017 has 53 such weeks: its last starts on Sunday, December 31.
  assert.equal(weekText(dotDate("5317", now).from, dotDate("5317", now).to), "December 31, 2017 to January 6, 2018");
  assert.match(dotDate("5319", now).error, /2019 has no week 53/);
  assert.equal(weekText(dotDate("2319", now).from, dotDate("2319", now).to), "June 9 to 15, 2019");
  assert.equal(weekText(new Date(2020, 0, 26), new Date(2020, 1, 1)), "January 26 to February 1, 2020");
});

test("reads the parts of a DOT code however it's typed", () => {
  const a = readTin("DOT 14M 4HJ 7KA 2319");
  assert.deepEqual([a.plants, a.middle, a.dateCode], [["14M"], "4HJ 7KA", "2319"]);
  const b = readTin("dot14m4hj7ka2319");
  assert.deepEqual([b.plants[0], b.dateCode], ["14M", "2319"]);
  const old = readTin("DOT U2LL LMLR 5107");
  assert.deepEqual([old.plants[0], old.dateCode], ["U2", "5107"]);
  const spaced = readTin("4M 9L ABCD 2319");
  assert.deepEqual([spaced.plants, spaced.middle], [["4M"], "9L ABCD"]);
  assert.deepEqual(readTin("2319").plants, []);
  assert.equal(readTin("2319").dateCode, "2319");
  assert.equal(readTin("  ").empty, true);
  assert.equal(readTin("DOT 4M 9L 519").dateCode, "519");
  assert.deepEqual(readTin("14M").plants, ["14M", "14"]);
  assert.deepEqual(readTin("DOT-14M-4HJ7KA-2319").plants, ["14M"]);
  // Typed with spaces, a three-symbol first group is a three-symbol plant code.
  assert.deepEqual(readTin("DOT AAA 1519").plants, ["AAA"]);
  assert.deepEqual(readTin("AAA1519").plants, ["AAA", "AA"]);
});

test("finds the plant, by its new code or its old two-symbol one", () => {
  const m = findPlant("14M", tires);
  assert.equal(m.length, 1);
  assert.match(m[0].name, /MICHELIN/);
  assert.equal(m[0].state, "SOUTH CAROLINA");
  const old = findPlant("4M", tires);
  assert.equal(old[0].code, "14M");
  assert.deepEqual(findPlant("ZZZ", tires, retreaders), []);
  // Retreaders are in their own list, looked at when the tire plants don't have the code.
  const code = retreaders.plants.find((r) => !tires.plants.some((t) => t[0] === r[0]))[0];
  assert.equal(findPlant(code, tires, retreaders)[0].kind, "retread");
  assert.deepEqual(findPlant(code, tires), []);
});

test("an O or an I is tried as a zero or a one", () => {
  assert.equal(misreadFix("1O0"), "100");
  assert.equal(misreadFix("14M"), "");
  const typed = tires.plants.find((r) => r[0].includes("0") && !tires.plants.some((t) => t[0] === r[0].replace(/0/g, "O")));
  const l = lookup(readTin(`DOT ${typed[0].replace(/0/g, "O")} ABCDEF 2319`), tires);
  assert.equal(l.misread, true);
  assert.equal(l.code, typed[0]);
});

test("a code as typed wins over reading its O as a zero", () => {
  const code = retreaders.plants.find((r) => r[0].includes("O") && tires.plants.some((t) => t[0] === r[0].replace(/O/g, "0")));
  if (code) {
    const l = lookup(readTin(`DOT ${code[0]} 1519`), tires, retreaders);
    assert.deepEqual([l.code, l.misread, l.found[0].kind], [code[0], false, "retread"]);
  }
  // When both the code as typed and its zero reading are plants, the code as typed wins, even
  // when it's the second guess at the plant code.
  const list = { plants: [["10B", "0B", "A", "", "", "", 0], ["1OB", "", "B", "", "", "", 0]] };
  const both = lookup({ plants: ["1O", "1OB"] }, list);
  assert.deepEqual([both.code, both.misread], ["1OB", false]);
  assert.deepEqual([lookup({ plants: ["1OB"] }, { plants: [list.plants[0]] }).code, lookup({ plants: ["1OB"] }, { plants: [list.plants[0]] }).misread], ["10B", true]);
});

test("decodes a whole code: plant, layout, middle and date", () => {
  const d = decode(EXAMPLE, tires, retreaders, now);
  assert.equal(d.plantCode, "14M");
  assert.equal(d.layout, "new");
  assert.equal(d.middle, "4HJ7KA");
  assert.deepEqual([d.date.week, d.date.year, d.date.level], [23, 2019, "warn"]);
  assert.deepEqual(d.notes, []);
  const old = decode("DOT 4M 9L ABCD 0712", tires, retreaders, now);
  assert.deepEqual([old.plantCode, old.layout, old.middle], ["4M", "old", "9LABCD"]);
  assert.equal(old.date.level, "bad");
  // Two-symbol plant codes ended in April 2025.
  assert.match(decode("DOT 4M 9L 4025", tires, retreaders, now).notes.join(" "), /phased out/);
  assert.match(decode("DOT 14M 4HJ7KA", tires, retreaders, now).notes.join(" "), /No date code/);
  assert.match(decode("2319", tires, retreaders, now).notes.join(" "), /Only the date/);
  assert.match(decode("DOT 14M 4HJ7KA 2319 Q", tires, retreaders, now).notes.join(" "), /don't use the letter Q/);
  assert.equal(decode("", tires).empty, true);
});
