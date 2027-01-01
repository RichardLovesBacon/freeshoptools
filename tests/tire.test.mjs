import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseSize, sizeLabel, describe, dims, compare, sameHeight, drawing, dotDate, loadFor, speedFor, trim } from "../tools/tire-size/tire.js";

test("reads sizes however they're typed", () => {
  for (const s of ["225/45R17", "225/45r17", "225 45 17", "2254517", "225/45-17", " 225 / 45 R 17 ", "225/45/17"]) {
    const t = parseSize(s);
    assert.equal(t.error, undefined, s);
    assert.deepEqual([t.width, t.aspect, t.rim], [225, 45, 17], s);
  }
  const p = parseSize("P215/60R16 94T");
  assert.deepEqual([p.prefix, p.load, p.speed], ["P", 94, "T"]);
  assert.equal(sizeLabel(p), "P215/60R16 94T");
  const zr = parseSize("245/40ZR18 97Y XL");
  assert.equal(zr.zr, true);
  assert.equal(zr.xl, true);
  assert.equal(sizeLabel(zr), "245/40ZR18 97Y XL");
  const lt = parseSize("LT265/70R17 121/118S E");
  assert.deepEqual([lt.prefix, lt.load, lt.dualLoad, lt.speed, lt.loadRange], ["LT", 121, 118, "S", "E"]);
  assert.equal(parseSize("205/55R16 91H M+S").speed, "H");
  assert.equal(parseSize("225/50R17 94(Y)").speed, "(Y)");
});

test("reads flotation sizes", () => {
  const f = parseSize("33x12.50R15LT 108Q");
  assert.equal(f.kind, "flotation");
  assert.deepEqual([f.diameterIn, f.widthIn, f.rim, f.ltSuffix, f.load, f.speed], [33, 12.5, 15, true, 108, "Q"]);
  assert.equal(sizeLabel(f), "33x12.50R15LT 108Q");
  assert.equal(parseSize("35X12.5R20").widthIn, 12.5);
  assert.equal(dims(f).sidewallIn, 9);
});

test("says what's wrong with a bad size", () => {
  assert.equal(parseSize("").error, "");
  assert.match(parseSize("hello").error, /doesn't look like a tire size/);
  assert.match(parseSize("225/47R17").error, /goes up in fives/);
  assert.match(parseSize("925/45R17").error, /not a tire width/);
  assert.match(parseSize("225/45R17 40V").error, /load index/);
  assert.match(parseSize("225/45R17 94X").error, /speed rating/);
  assert.match(parseSize("225/45R17 94V banana").error, /BANANA/);
});

test("describes the size in words", () => {
  assert.equal(describe(parseSize("225/45R17")), "Metric (passenger), 225 mm wide, 45 series, on a 17 in wheel");
  assert.equal(describe(parseSize("LT245/75R16")), "LT (light truck), 245 mm wide, 75 series, on a 16 in wheel");
  assert.equal(describe(parseSize("33x12.50R15")), "33 in tall, 12.5 in wide, on a 15 in wheel");
});

test("dimensions match the published numbers", () => {
  const d = dims(parseSize("225/45R17"));
  assert.equal(d.diameterIn.toFixed(1), "25.0");
  assert.equal(d.widthIn.toFixed(1), "8.9");
  assert.equal(d.sidewallIn.toFixed(1), "4.0");
  assert.equal(Math.round(d.revsPerMile), 808);
  const t = dims(parseSize("265/70R17"));
  assert.equal(t.diameterIn.toFixed(1), "31.6");
  assert.equal(Math.round(t.diameterMm), 803);
});

test("comparing a plus size: close, speedometer and notes", () => {
  const c = compare(parseSize("225/65R17"), parseSize("235/60R18"));
  assert.equal(c.verdict.level, "ok");
  assert.match(c.verdict.text, /^2\.1% taller: within 3%/);
  assert.equal(c.speedo.find((s) => s.shown === 60), undefined);
  assert.equal(c.speedo[4].shown, 65);
  assert.equal(c.speedo[4].actual.toFixed(1), "66.3");
  const texts = c.notes.map((n) => n.text);
  assert.ok(texts.includes("At 60 on the speedometer you're really doing 61.2 mph (faster than it shows)."));
  assert.ok(texts.some((t) => /Different wheel size/.test(t)));
  assert.ok(texts.some((t) => /all-wheel drive/.test(t)));
  assert.ok(!c.notes.some((n) => n.bad));
});

test("a big jump warns, and so do lower load and speed ratings", () => {
  const c = compare(parseSize("265/70R17 115T"), parseSize("285/75R17 113S"));
  assert.equal(c.verdict.level, "warn");
  assert.match(c.verdict.text, /more than the usual 3%/);
  const bad = c.notes.filter((n) => n.bad).map((n) => n.text);
  assert.equal(bad.length, 2);
  assert.match(bad[0], /113 against 115\): 144 lb less per tire/);
  assert.match(bad[1], /S against T/);
  assert.ok(c.notes.some((n) => /20 mm wider/.test(n.text)));
  const lt = compare(parseSize("P265/70R17"), parseSize("LT265/70R17"));
  assert.ok(lt.notes.some((n) => n.bad && /light truck \(LT\)/.test(n.text)));
  assert.equal(compare(parseSize("225/45R17"), parseSize("225 45 17")).verdict.text, "Same overall height. The speedometer reads the same.");
});

test("same-height sizes stay within 2% and leave out the size itself", () => {
  const t = parseSize("225/45R17");
  const groups = sameHeight(t);
  assert.deepEqual(groups.map((g) => g.rim), [15, 16, 17, 18, 19, 20]);
  for (const g of groups) {
    assert.ok(g.sizes.length <= 3);
    for (const s of g.sizes) assert.ok(Math.abs(s.pct) <= 2, s.size);
  }
  assert.ok(!groups.flatMap((g) => g.sizes).some((s) => s.size === "225/45R17"));
  assert.ok(groups.find((g) => g.rim === 18).sizes.some((s) => s.size === "225/40R18"), "the usual plus-one size is there");
  assert.ok(groups.find((g) => g.rim === 16).sizes.some((s) => s.size === "205/55R16"), "the usual minus-one size is there");
});

test("load index and speed rating tables", () => {
  assert.deepEqual(loadFor(94), { index: 94, lb: 1477, kg: 670 });
  assert.equal(loadFor(121).lb, 3197);
  assert.equal(loadFor(66).lb, 661);
  assert.equal(loadFor(200), null);
  assert.equal(speedFor("V").mph, 149);
  assert.equal(speedFor("H").mph, 130);
  assert.ok(speedFor("H").rank < speedFor("V").rank && speedFor("U").rank < speedFor("H").rank);
  assert.equal(speedFor("Z"), null);
});

test("DOT date codes give the week, year and age", () => {
  const now = new Date(2026, 11, 30);
  const d = dotDate("2319", now);
  assert.deepEqual([d.week, d.year, d.monthName, d.age, d.level], [23, 2019, "June", "7 years, 6 months", "warn"]);
  assert.equal(dotDate("DOT U2LL LMLR 5107", now).year, 2007);
  assert.equal(dotDate("5107", now).level, "bad");
  assert.equal(dotDate("0124", now).level, "ok");
  assert.equal(dotDate("0124", now).age, "2 years, 11 months");
  assert.match(dotDate("519", now).error, /before 2000/);
  assert.match(dotDate("6019", now).error, /Week 60/);
  assert.match(dotDate("0129", now).error, /hasn't happened/);
  assert.match(dotDate("12", now).error, /last four digits/);
});

test("trim drops trailing zeros", () => {
  assert.equal(trim(2.10, 1), "2.1");
  assert.equal(trim(3, 1), "3");
});

test("the drawing is to scale and stands both tires on one ground line", () => {
  const a = parseSize("225/65R17"), b = parseSize("33x12.50R17");
  const d = drawing([a, b], { scale: 6 });
  const [ta, tb] = d.tires;
  assert.equal(ta.side.cy + ta.side.r, d.ground);
  assert.equal(tb.front.y + tb.front.h, d.ground);
  assert.ok(Math.abs(ta.side.r * 2 - dims(a).diameterIn * 6) < 1e-9);
  assert.ok(Math.abs(tb.front.h - 33 * 6) < 1e-9);
  assert.ok(Math.abs(tb.front.w - 12.5 * 6) < 1e-9);
  assert.ok(Math.abs(ta.side.wheelR * 2 - 17 * 6) < 1e-9);
  assert.ok(tb.side.cx - tb.side.r > ta.front.x + ta.front.w, "the second tire starts after the first");
  assert.ok(d.width > tb.front.x + tb.front.w && d.height > d.ground);
  assert.equal(drawing([a]).tires.length, 1);
});

test("the size chart on the page matches the calculator", () => {
  const html = fs.readFileSync(new URL("../tools/tire-size/index.html", import.meta.url), "utf8");
  const chart = html.slice(html.indexOf('class="tire-chart"'), html.indexOf("</table>", html.indexOf('class="tire-chart"')));
  const rows = [...chart.matchAll(/<tr><td>([^<]+)<\/td><td>([\d.]+)<\/td><td>([\d.]+)<\/td><td>([\d.]+)<\/td><td>(\d+)<\/td><\/tr>/g)];
  assert.ok(rows.length >= 30);
  for (const [, size, h, w, sw, revs] of rows) {
    const d = dims(parseSize(size));
    assert.deepEqual([h, w, sw, revs], [d.diameterIn.toFixed(1), d.widthIn.toFixed(1), d.sidewallIn.toFixed(1), String(Math.round(d.revsPerMile))], size);
  }
  // The inch lists in the text quote heights the calculator agrees with.
  const text = html.slice(html.indexOf("31, 33 and 35 inch"), html.indexOf("The right size for a vehicle"));
  for (const [, size, h] of text.matchAll(/(\d{3}\/\d{2}R\d{2}) \(([\d.]+) in\)/g)) assert.equal(dims(parseSize(size)).diameterIn.toFixed(1), h, size);
});
