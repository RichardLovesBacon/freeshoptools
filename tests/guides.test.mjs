// The guides quote worked examples from the tools. These checks fail if a tool's sample or
// logic changes and the guide that quotes it isn't updated to match.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { totals, money, lineTotal, SAMPLE } from "../tools/repair-invoice/doc.js";
import { checkDigit } from "../tools/repair-invoice/vin.js";
import { EXAMPLE_TIERS, priceFor, fromMultiplier, formatMoney } from "../tools/markup-matrix/matrix.js";
import { DEFAULT_LIMITS } from "../tools/inspection/inspect.js";
import { loadFor, speedFor, dotDate } from "../tools/tire-size/tire.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const guide = (slug) => fs.readFileSync(path.join(ROOT, "guides", slug, "index.html"), "utf8");

test("estimate guide matches the estimate maker's sample job", () => {
  const html = guide("auto-repair-estimate");
  const t = totals(SAMPLE.lines, SAMPLE.settings);
  for (const k of ["labor", "supplies", "tax", "total"]) assert.ok(html.includes(money(t[k])), `${k} ${money(t[k])}`);
  for (const line of SAMPLE.lines) assert.ok(html.includes(money(lineTotal(line))), line.desc);
  assert.ok(html.includes(`${SAMPLE.settings.suppliesPct}% of labor, up to $${SAMPLE.settings.suppliesCap}`));
  assert.ok(html.includes(`${SAMPLE.settings.taxPct}% on parts, fees and supplies`));
  assert.ok(html.includes(SAMPLE.notes));
  assert.ok(html.includes(SAMPLE.vehicle.mileageIn));
});

test("VIN guide: the sample's check digit and the year chart are right", () => {
  const html = guide("how-to-read-a-vin");
  const vin = html.match(/sample VIN ([A-Z0-9]{17})/)[1];
  assert.equal(checkDigit(vin), vin[8]);
  const rows = [...html.matchAll(/<tr><td>([A-Z0-9])<\/td><td>(\d{4})<\/td><td>(\d{4})<\/td><\/tr>/g)];
  assert.equal(rows.length, 30);
  for (const [, c, a, b] of rows) {
    assert.ok(!/[IOQUZ0]/.test(c), `${c} is never a model year character`);
    assert.equal(Number(b) - Number(a), 30);
  }
  assert.deepEqual(rows.slice(0, 3).map((r) => r[1] + r[2]), ["A1980", "B1981", "C1982"]);
  assert.equal(rows.find((r) => r[1] === "T")[3], "2026");
  assert.equal(rows.find((r) => r[1] === "9")[2], "2009");
});

test("parts matrix guide matches the matrix tool's example tiers", () => {
  const html = guide("parts-markup-matrix");
  for (const t of EXAMPLE_TIERS) {
    const { gp } = fromMultiplier(t.multiplier);
    assert.ok(html.includes(`<td>${Number.isInteger(t.multiplier) ? t.multiplier.toFixed(1) : t.multiplier}&times;</td>`), `multiplier ${t.multiplier}`);
    assert.ok(html.includes(`${gp.toFixed(1)}%`), `gross profit ${gp}`);
  }
  // The month of parts in the guide, priced by the tool.
  const basket = [[40, 8], [30, 40], [15, 150], [3, 700]];
  let cost = 0, sales = 0;
  for (const [n, c] of basket) {
    const p = priceFor(EXAMPLE_TIERS, c);
    assert.ok(html.includes(formatMoney(p.priceCents).replace(".00", "")), `price for ${c}`);
    cost += n * p.costCents;
    sales += n * p.priceCents;
  }
  assert.ok(html.includes(formatMoney(cost).replace(".00", "")));
  assert.ok(html.includes(formatMoney(sales).replace(".00", "")));
  assert.ok(html.includes(`${(((sales - cost) / sales) * 100).toFixed(1)}%`));
  // The price cliff example.
  assert.ok(html.includes(formatMoney(priceFor(EXAMPLE_TIERS, 50).priceCents)));
  assert.ok(html.includes(formatMoney(priceFor(EXAMPLE_TIERS, 50.01).priceCents)));
});

test("inspection guide uses the form's default tread limits", () => {
  const html = guide("multi-point-inspection");
  assert.ok(html.includes(`tread at ${DEFAULT_LIMITS.treadSoon}/32" Soon and ${DEFAULT_LIMITS.treadNow}/32" Now`));
});

test("tire guides and the tire tool page quote the tool's tables", () => {
  const tool = fs.readFileSync(path.join(ROOT, "tools", "tire-size", "index.html"), "utf8");
  for (const html of [tool, guide("how-to-price-tires")]) assert.ok(!/\bNaN\b/.test(html));
  assert.ok(tool.includes(`94 is ${loadFor(94).lb.toLocaleString("en-US")} lb`));
  for (const [c, mph] of [["T", 118], ["H", 130], ["V", 149], ["W", 168], ["Y", 186]]) {
    assert.equal(speedFor(c).mph, mph);
    assert.ok(tool.includes(`${c} is ${mph}`) || tool.includes(`${c} the speed`), c);
  }
  const age = guide("tire-age");
  const d = dotDate("2319", new Date(2026, 11, 30));
  assert.equal(d.age, "7 years, 6 months");
  assert.ok(age.includes("June 2019, so it's seven and a half years old"));
  assert.ok(age.includes("<b>2319</b> means week 23 of 2019"));
});

test("tire pricing guide: the out-the-door quote adds up", () => {
  const html = guide("how-to-price-tires");
  const cents = (n) => Math.round(n * 100);
  const tires = 4 * cents(149.99), mount = 4 * cents(25), kits = 4 * cents(7.5), disposal = 4 * cents(4);
  const tax = Math.round((tires + kits) * 0.07);
  const total = tires + mount + kits + disposal + tax;
  const $ = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
  for (const c of [tires, mount, kits, disposal, tax]) assert.ok(html.includes(`<td>${$(c)}</td>`), $(c));
  assert.ok(html.includes(`<b>${$(total)}</b>`));
  assert.ok(html.includes(`<b>${$(Math.round(total / 4))} a tire, out the door</b>`));
  assert.ok(html.includes(`${((149.99 - 112) / 149.99 * 100).toFixed(1)}% gross profit`));
  assert.ok(html.includes(`$${(135 / 4).toFixed(2)} a tire`));
});

test("customer-supplied parts guide: the brake job sums are right", () => {
  const html = guide("customer-supplied-parts");
  const labor = 1.8 * 135, parts = 74.99 + 179.0, gp = Math.round(parts / 2);
  assert.ok(html.includes(`$${labor.toFixed(2)} of labor`));
  assert.ok(html.includes(`$${parts.toFixed(2)}`));
  assert.ok(html.includes(`$${gp} of gross profit`));
  assert.ok(html.includes(`$${labor + gp}, which is $${((labor + gp) / 1.8).toFixed(2)} an hour`));
});
