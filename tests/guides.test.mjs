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
