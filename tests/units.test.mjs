import test from "node:test";
import assert from "node:assert/strict";
import { GROUPS, parseNumber, convert, format, fraction, wrenchRows, metricRows, torqueChart } from "../tools/unit-converter/units.js";

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} is not ${b}`);

test("numbers and fractions typed any way", () => {
  assert.equal(parseNumber("1-1/4"), 1.25);
  assert.equal(parseNumber("1 1/4"), 1.25);
  assert.equal(parseNumber("5/16"), 0.3125);
  assert.equal(parseNumber("3/8in"), 0.375);
  assert.equal(parseNumber('3/4"'), 0.75);
  assert.equal(parseNumber("1,5"), 1.5);
  assert.equal(parseNumber("1,250"), 1250);
  assert.equal(parseNumber("-40"), -40);
  assert.equal(parseNumber("-1 1/2"), -1.5);
  assert.equal(parseNumber(""), null);
  assert.equal(parseNumber("1/0"), null);
  assert.equal(parseNumber("abc"), null);
});

test("torque", () => {
  const t = convert("torque", "ftlb", 1);
  near(t.nm, 1.3558179483314);
  near(t.inlb, 12);
  near(convert("torque", "nm", 100).ftlb, 73.7562149, 1e-6);
  assert.equal(format(convert("torque", "nm", 10).inlb, 0), "89");
  near(convert("torque", "kgfm", 1).nm, 9.80665);
});

test("pressure, fluids, engine size, distance and weight", () => {
  near(convert("pressure", "psi", 1).kpa, 6.894757, 1e-6);
  assert.equal(format(convert("pressure", "bar", 2.4).psi, 1), "34.8");
  near(convert("liquid", "gal", 1).qt, 4);
  near(convert("liquid", "qt", 1).floz, 32);
  near(convert("liquid", "gal", 1).l, 3.785411784);
  assert.equal(format(convert("engine", "l", 5.7).ci, 0), "348");
  near(convert("distance", "mi", 1).km, 1.609344);
  near(convert("weight", "lb", 1).kg, 0.45359237);
  near(convert("weight", "lb", 1).oz, 16);
  near(convert("length", "in", 1).mm, 25.4);
  near(convert("length", "ft", 1).in, 12);
});

test("temperature and fuel economy", () => {
  near(convert("temp", "f", 212).c, 100);
  near(convert("temp", "c", -40).f, -40);
  near(convert("temp", "f", 32).c, 0);
  const e = convert("economy", "mpg", 30);
  assert.equal(format(e.l100, 1), "7.8");
  assert.equal(format(e.kml, 2), "12.75");
  near(convert("economy", "l100", e.l100).mpg, 30, 1e-9);
  assert.equal(convert("economy", "l100", 0), null);
  assert.equal(convert("economy", "mpg", -3), null);
});

test("bad input gives nothing", () => {
  assert.equal(convert("torque", "nm", null), null);
  assert.equal(convert("torque", "furlongs", 1), null);
  assert.equal(convert("nope", "nm", 1), null);
});

test("formatting", () => {
  assert.equal(format(1234.5678, 2), "1,234.57");
  assert.equal(format(2.5, 3), "2.5");
  assert.equal(format(-0.0001, 2), "0");
  assert.equal(format(NaN), "");
});

test("inch fractions to 1/64", () => {
  assert.equal(fraction(0.3125), "5/16");
  assert.equal(fraction(1.25), "1-1/4");
  assert.equal(fraction(10 / 25.4), "25/64");
  assert.equal(fraction(2), "2");
  assert.equal(fraction(0.001), "0");
  assert.equal(fraction(-0.5), "-1/2");
});

test("wrench charts", () => {
  const sae = wrenchRows();
  const r = Object.fromEntries(sae.map((x) => [x.sae, x]));
  assert.equal(r["3/4"].near, 19);
  near(r["3/4"].mm, 19.05);
  assert.equal(r["1/2"].near, 13);
  assert.equal(r["9/16"].near, 14);
  assert.equal(r["5/16"].near, 8);
  const mm = Object.fromEntries(metricRows().map((x) => [x.mm, x]));
  assert.equal(mm[19].near, "3/4");
  assert.equal(mm[10].near, "3/8");
  assert.equal(mm[13].near, "1/2");
});

test("torque chart steps", () => {
  const values = torqueChart().map((r) => r.value);
  assert.equal(values[0], 5);
  assert.ok(values.includes(50) && values.includes(60) && values.includes(150) && values.includes(175) && values.includes(300));
  assert.equal(values.at(-1), 300);
  assert.equal(format(torqueChart().find((r) => r.value === 100).ftlb, 1), "73.8");
  assert.ok(Object.keys(GROUPS).length >= 10);
});
