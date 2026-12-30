// Free Shop Tools: out-the-door tire quote. The setup and last quote are kept in localStorage.
import {
  STORE_KEY, KINDS, MAX_OPTIONS, EXAMPLE, load, toCents, money, priceFor, gpPct, quantity, quotes, quoteText, estimateLines,
} from "./quote.js";

const $ = (id) => document.getElementById(id);
const HANDOFF_KEY = "fst.meta.handoff";
const INVOICE_KEY = "fst.repairInvoice.v1";
const INVOICE_SAMPLE_SHOP = "Your Shop Name";
const SETTINGS = ["taxPct", "laborRate", "installHours", "gpTarget"];
const PRESETS = [
  { label: "Valve stems", line: { name: "Valve stem", per: "tire", kind: "part", tax: true } },
  { label: "TPMS relearn", line: { name: "TPMS relearn", per: "job", kind: "labor", tax: false } },
  { label: "Alignment", line: { name: "Four-wheel alignment", per: "job", kind: "labor", tax: false } },
  { label: "Road hazard", line: { name: "Road hazard coverage", per: "tire", kind: "fee", tax: false } },
  { label: "State tire fee", line: { name: "State tire fee", per: "tire", kind: "fee", tax: false } },
];

let state = load(localStorage.getItem(STORE_KEY));

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* private mode */ }
}

function status(text) { $("status").textContent = text; }

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined && text !== "") e.textContent = text;
  return e;
}

function input(type, value, attrs = {}) {
  const i = el("input");
  i.type = type;
  i.value = value ?? "";
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "data") Object.assign(i.dataset, v); else i.setAttribute(k, v);
  }
  return i;
}

function shopName() {
  try {
    const name = JSON.parse(localStorage.getItem(INVOICE_KEY) || "null")?.shop?.name || "";
    return name && name !== INVOICE_SAMPLE_SHOP ? name : "";
  } catch { return ""; }
}

// ---- Inputs ----
function renderOptions() {
  const body = $("options").tBodies[0];
  body.textContent = "";
  state.options.forEach((o, i) => {
    const tr = body.insertRow();
    tr.dataset.i = i;
    tr.insertCell().append(input("text", o.name, { "aria-label": `Tire choice ${i + 1}`, placeholder: ["Budget tire", "Mid-range tire", "Premium tire"][i], data: { field: "name" } }));
    for (const f of ["cost", "price"]) {
      const wrap = el("div", "unit-input");
      wrap.append(el("span", "unit", "$"));
      wrap.append(input("number", o[f], { min: "0", step: "0.01", inputmode: "decimal", "aria-label": `${f === "cost" ? "Your cost" : "Price"} each, choice ${i + 1}`, data: { field: f } }));
      tr.insertCell().append(wrap);
    }
    tr.insertCell().className = "num quote-gp";
    const rm = tr.insertCell();
    if (state.options.length > 1) {
      const b = el("button", "btn btn-quiet btn-small quote-x", "\u2715");
      b.type = "button";
      b.dataset.act = "remove";
      b.title = "Remove";
      b.setAttribute("aria-label", `Remove tire choice ${i + 1}`);
      rm.append(b);
    }
  });
  $("add-option").hidden = state.options.length >= MAX_OPTIONS;
}

function renderLines() {
  const body = $("lines").tBodies[0];
  body.textContent = "";
  state.lines.forEach((l, i) => {
    const tr = body.insertRow();
    tr.dataset.i = i;
    tr.insertCell().append(input("text", l.name, { "aria-label": `Line ${i + 1}`, data: { field: "name" } }));
    const wrap = el("div", "unit-input");
    wrap.append(el("span", "unit", "$"));
    wrap.append(input("number", l.amount, { min: "0", step: "0.01", inputmode: "decimal", "aria-label": `${l.name || "Line"} price`, data: { field: "amount" } }));
    tr.insertCell().append(wrap);
    const per = el("select");
    per.dataset.field = "per";
    per.setAttribute("aria-label", `${l.name || "Line"}: charged per tire or once`);
    per.append(new Option("a tire", "tire"), new Option("once a job", "job"));
    per.value = l.per;
    tr.insertCell().append(per);
    const kind = el("select");
    kind.dataset.field = "kind";
    kind.setAttribute("aria-label", `${l.name || "Line"}: kind`);
    for (const [k, label] of Object.entries(KINDS)) kind.append(new Option(label, k));
    kind.value = l.kind;
    tr.insertCell().append(kind);
    const tax = input("checkbox", "", { "aria-label": `Tax ${l.name || "this line"}`, data: { field: "tax" } });
    tax.checked = !!l.tax;
    const taxCell = tr.insertCell();
    taxCell.className = "quote-tax";
    taxCell.append(tax);
    const b = el("button", "btn btn-quiet btn-small quote-x", "\u2715");
    b.type = "button";
    b.dataset.act = "remove";
    b.title = "Remove";
    b.setAttribute("aria-label", `Remove ${l.name || "this line"}`);
    tr.insertCell().append(b);
  });
}

function renderSettings() {
  for (const k of SETTINGS) $(k).value = state[k] ?? "";
  $("taxTires").checked = !!state.taxTires;
  $("qty").value = state.qty;
  $("size").value = state.size || "";
}

// ---- Results ----
function quoteCard(q, i) {
  const card = el("article", "card quote-card");
  const name = (q.option.name || "").trim() || (state.options.length > 1 ? `Choice ${i + 1}` : "Tires");
  card.append(el("h2", "", name));
  if (q.missing) {
    card.append(el("p", "note", "Type the price each to see the quote."));
    return card;
  }
  const big = el("p", "big-number", money(q.total));
  big.append(el("small", "", " out the door"));
  card.append(big);
  card.append(el("p", "quote-per", `${money(q.perTire)} a tire, tax included`));

  const table = el("table", "quote-table");
  const head = table.createTHead().insertRow();
  for (const [t, c] of [["Line", ""], ["Qty", "num"], ["Each", "num"], ["Total", "num"]]) { const th = el("th", c, t); th.scope = "col"; head.append(th); }
  const body = table.createTBody();
  for (const l of q.lines) {
    const tr = body.insertRow();
    tr.insertCell().textContent = l.name;
    for (const [v, c] of [[String(l.qty), "num"], [money(l.unit), "num"], [money(l.total), "num"]]) { const td = tr.insertCell(); td.className = c; td.textContent = v; }
  }
  const foot = table.createTFoot();
  const tax = foot.insertRow();
  const taxLabel = tax.insertCell();
  taxLabel.colSpan = 3;
  taxLabel.textContent = q.taxPct ? `Sales tax, ${q.taxPct}% on ${money(q.taxable)}` : "Sales tax";
  const taxVal = tax.insertCell();
  taxVal.className = "num";
  taxVal.textContent = money(q.tax);
  const tot = foot.insertRow();
  tot.className = "quote-total";
  const totLabel = tot.insertCell();
  totLabel.colSpan = 3;
  totLabel.textContent = "Out the door";
  const totVal = tot.insertCell();
  totVal.className = "num";
  totVal.textContent = money(q.total);
  card.append(table);

  // For the shop only: never printed on the customer's copy.
  const checks = el("ul", "quote-checks no-print");
  if (q.tireGp !== null) {
    const thin = q.tireGpPct !== null && q.tireGpPct < 15;
    checks.append(el("li", thin ? "bad" : "", `Tires: ${money(q.tireGp)} gross profit each, ${q.tireGpPct}% of the price.`));
  }
  if (q.perHour !== null && q.rate !== null && q.labor > 0) {
    if (q.short > 0) {
      checks.append(el("li", "bad", `The labor on this quote earns ${money(q.perHour)} an hour, ${money(q.short)} under your ${money(q.rate)} rate. To earn the full rate it needs to come to ${money(q.laborNeeded)}, or ${money(q.perTireLabor)} a tire.`));
    } else {
      checks.append(el("li", "good", `The labor on this quote earns ${money(q.perHour)} an hour, at or above your ${money(q.rate)} rate.`));
    }
  }
  if (checks.children.length) card.append(checks);
  const est = el("button", "btn btn-small no-print", "Make an estimate");
  est.type = "button";
  est.dataset.act = "estimate";
  est.dataset.i = i;
  card.append(est);
  return card;
}

function renderResults() {
  const qty = quantity(state.qty);
  $("qty-error").textContent = qty ? "" : "Type how many tires, from 1 to 10.";
  $("qty").setAttribute("aria-invalid", String(!qty));
  for (const b of $("qty-chips").children) b.setAttribute("aria-pressed", String(b.dataset.value === String(state.qty).trim()));
  const qs = quotes(state);
  // Gross profit next to each tire choice.
  for (const tr of $("options").tBodies[0].rows) {
    const o = state.options[tr.dataset.i];
    const g = gpPct(toCents(o.price), toCents(o.cost));
    tr.querySelector(".quote-gp").textContent = g === null ? "" : `${g}%`;
  }
  const target = Number(state.gpTarget);
  $("suggest").disabled = !(target >= 0 && target < 95) || !state.options.some((o) => toCents(o.cost) !== null);
  $("suggest-note").textContent = state.gpTarget !== "" && target >= 0 && target < 95
    ? `Prices each tire at ${target}% gross profit on your cost, rounded up to the next .99.` : "";

  const box = $("quote-cards");
  box.textContent = "";
  if (!qty) return;
  qs.forEach((q, i) => box.append(quoteCard(q, i)));
  const text = quoteText(state, shopName());
  $("quote-text").textContent = text;
  $("copy").disabled = !text;
  $("print").disabled = !text;
  $("print-shop").textContent = shopName();
}

function renderAll() {
  renderSettings();
  renderOptions();
  renderLines();
  renderResults();
}

function change() {
  save();
  renderResults();
}

function init() {
  for (const n of [1, 2, 4, 6]) {
    const b = el("button", "btn btn-small chip", String(n));
    b.type = "button";
    b.dataset.value = String(n);
    $("qty-chips").append(b);
  }
  for (const p of PRESETS) {
    const b = el("button", "btn btn-small", `+ ${p.label}`);
    b.type = "button";
    b.dataset.preset = p.label;
    $("presets").append(b);
  }
  const blank = el("button", "btn btn-small", "+ Another line");
  blank.type = "button";
  blank.dataset.preset = "";
  $("presets").append(blank);

  $("qty-chips").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-value]");
    if (!b) return;
    state.qty = b.dataset.value;
    $("qty").value = state.qty;
    change();
  });
  $("qty").addEventListener("input", () => { state.qty = $("qty").value; change(); });
  $("size").addEventListener("input", () => { state.size = $("size").value; change(); });
  for (const k of SETTINGS) $(k).addEventListener("input", () => { state[k] = $(k).value; change(); });
  $("taxTires").addEventListener("change", () => { state.taxTires = $("taxTires").checked; change(); });

  $("options").addEventListener("input", (e) => {
    const f = e.target.dataset.field;
    if (!f) return;
    state.options[e.target.closest("tr").dataset.i][f] = e.target.value;
    change();
  });
  $("options").addEventListener("click", (e) => {
    if (!e.target.closest('[data-act="remove"]')) return;
    state.options.splice(Number(e.target.closest("tr").dataset.i), 1);
    save();
    renderOptions();
    renderResults();
  });
  $("add-option").addEventListener("click", () => {
    if (state.options.length >= MAX_OPTIONS) return;
    state.options.push({ name: "", cost: "", price: "" });
    save();
    renderOptions();
    renderResults();
    $("options").tBodies[0].lastElementChild.querySelector("input").focus();
  });
  $("suggest").addEventListener("click", () => {
    let n = 0;
    for (const o of state.options) {
      const p = priceFor(toCents(o.cost), state.gpTarget);
      if (p !== null) { o.price = (p / 100).toFixed(2); n++; }
    }
    save();
    renderOptions();
    renderResults();
    status(n ? `Priced ${n === 1 ? "the tire" : `${n} tires`} at ${state.gpTarget}% gross profit.` : "Type your cost for each tire first.");
  });

  const lineEvent = (e) => {
    const f = e.target.dataset.field;
    if (!f) return;
    const l = state.lines[e.target.closest("tr").dataset.i];
    l[f] = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    change();
  };
  $("lines").addEventListener("input", lineEvent);
  $("lines").addEventListener("change", lineEvent);
  $("lines").addEventListener("click", (e) => {
    if (!e.target.closest('[data-act="remove"]')) return;
    state.lines.splice(Number(e.target.closest("tr").dataset.i), 1);
    save();
    renderLines();
    renderResults();
  });
  $("presets").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-preset]");
    if (!b) return;
    const p = PRESETS.find((x) => x.label === b.dataset.preset);
    state.lines.push({ name: "", amount: "", per: "tire", kind: "fee", tax: false, ...(p ? p.line : {}) });
    save();
    renderLines();
    renderResults();
    const row = $("lines").tBodies[0].lastElementChild;
    row.querySelector(p ? '[data-field="amount"]' : '[data-field="name"]').focus();
  });

  $("reset").addEventListener("click", () => {
    if (!confirm("Start over with the example quote? Your install lines and settings go back to the example.")) return;
    state = structuredClone(EXAMPLE);
    save();
    renderAll();
    status("Back to the example quote.");
  });

  $("copy").addEventListener("click", async () => {
    const text = $("quote-text").textContent;
    try {
      await navigator.clipboard.writeText(text);
      status("Copied the quote. Paste it into a text or an email.");
    } catch {
      const r = document.createRange();
      r.selectNodeContents($("quote-text"));
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      status("Select the quote below and copy it.");
    }
  });
  $("print").addEventListener("click", () => window.print());
  $("quote-cards").addEventListener("click", (e) => {
    const b = e.target.closest('[data-act="estimate"]');
    if (!b) return;
    const option = state.options[Number(b.dataset.i)];
    const size = (state.size || "").trim();
    const handoff = {
      kind: "estimate",
      from: "tire-quote",
      customer: {},
      vehicle: {},
      concern: `Tire quote: ${state.qty} ${(option.name || "tires").trim()}${size ? `, ${size}` : ""}.`,
      lines: estimateLines(state, option),
    };
    try { localStorage.setItem(HANDOFF_KEY, JSON.stringify(handoff)); } catch { return status("This browser couldn't pass the quote to the estimate maker."); }
    location.href = "/tools/repair-invoice/";
  });

  renderAll();
}

init();
