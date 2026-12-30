// Free Shop Tools: shop unit converter. Nothing is saved; it's a calculator.
import { GROUPS, parseNumber, convert, format, fraction, wrenchRows, metricRows, torqueChart } from "./units.js";

const $ = (id) => document.getElementById(id);
const ORDER = ["torque", "pressure", "temp", "length", "liquid", "engine", "distance", "speed", "economy", "weight"];
// What each box starts with, so the page shows a conversion straight away.
const START = {
  torque: ["nm", 100], pressure: ["psi", 35], temp: ["f", 195], length: ["mm", 10], liquid: ["l", 4.7],
  engine: ["l", 5.7], distance: ["mi", 100], speed: ["mph", 65], economy: ["mpg", 30], weight: ["lb", 100],
};

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined && text !== "") e.textContent = text;
  return e;
}

function fill(group, from, raw) {
  const card = document.querySelector(`[data-group="${group}"]`);
  const v = parseNumber(raw);
  const out = convert(group, from, v);
  for (const input of card.querySelectorAll("input[data-unit]")) {
    const unit = input.dataset.unit;
    input.setAttribute("aria-invalid", String(unit === from && String(raw).trim() !== "" && out === null));
    if (unit === from) continue;
    input.value = out ? format(out[unit], GROUPS[group].units[unit].dp) : "";
  }
  if (group === "length") {
    const inches = out ? out.in : null;
    card.querySelector(".unit-frac").textContent = inches !== null && Math.abs(inches) < 1000 ? `\u2248 ${fraction(inches)} in` : "";
  }
}

function card(group) {
  const g = GROUPS[group];
  const c = el("section", "card unit-card");
  c.dataset.group = group;
  const h = el("h3", "", g.label);
  h.id = `g-${group}`;
  c.setAttribute("aria-labelledby", h.id);
  c.append(h);
  const row = el("div", "unit-row");
  for (const [k, u] of Object.entries(g.units)) {
    const label = el("label", "unit-field");
    const input = el("input");
    input.type = "text";
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.dataset.unit = k;
    input.setAttribute("aria-label", `${g.label} in ${u.name}`);
    label.append(input, el("span", "unit-name", u.label));
    if (group === "length" && k === "in") label.append(el("span", "unit-frac"));
    row.append(label);
  }
  c.append(row);
  return c;
}

function chartRows(id, rows, cells) {
  const body = $(id).tBodies[0];
  for (const r of rows) {
    const tr = body.insertRow();
    for (const [text, cls] of cells(r)) {
      const td = tr.insertCell();
      td.className = cls ?? "num";
      td.textContent = text;
    }
  }
}

const signedMm = (d) => `${d > 0 ? "+" : d < 0 ? "\u2212" : ""}${Math.abs(d).toFixed(2)} mm`;

function init() {
  const groups = $("groups");
  for (const g of ORDER) groups.append(card(g));
  groups.addEventListener("input", (e) => {
    const input = e.target.closest("input[data-unit]");
    if (input) fill(input.closest("[data-group]").dataset.group, input.dataset.unit, input.value);
  });
  // A tap on a box selects it, so a new number replaces the old one.
  groups.addEventListener("focusin", (e) => { if (e.target.matches("input[data-unit]")) e.target.select(); });
  for (const g of ORDER) {
    const [unit, value] = START[g];
    document.querySelector(`[data-group="${g}"] input[data-unit="${unit}"]`).value = String(value);
    fill(g, unit, String(value));
  }

  const chart = torqueChart();
  chartRows("torque-nm", chart, (r) => [[String(r.value)], [format(r.ftlb, 1)]]);
  chartRows("torque-ft", chart, (r) => [[String(r.value)], [format(r.nm, 1)]]);
  chartRows("wrench-sae", wrenchRows(), (r) => [[`${r.sae} in`, ""], [r.mm.toFixed(2)], [`${r.near} mm`], [signedMm(r.diff)]]);
  chartRows("wrench-mm", metricRows(), (r) => [[`${r.mm} mm`], [r.inches.toFixed(3)], [`${r.near} in`], [signedMm(r.diff)]]);

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-print]");
    if (!b) return;
    document.body.dataset.print = b.dataset.print;
    window.print();
  });
  window.addEventListener("afterprint", () => { delete document.body.dataset.print; });
}

init();
