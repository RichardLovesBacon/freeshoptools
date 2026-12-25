// Free Shop Tools: repair estimate, repair order and invoice maker. Everything stays in this browser.
import { DOC_TYPES, LINE_TYPES, SAMPLE, totals, lineTotal, money, nextNumber, blankLine } from "./doc.js";

const STORE_KEY = "fst.repairInvoice.v1";
const $ = (id) => document.getElementById(id);
const form = $("doc");

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function freshSample() {
  const s = structuredClone(SAMPLE);
  s.date = today();
  return s;
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && Array.isArray(saved.lines)) {
      const base = freshSample();
      return { ...base, ...saved, shop: { ...base.shop, ...saved.shop }, customer: { ...base.customer, ...saved.customer },
        vehicle: { ...base.vehicle, ...saved.vehicle }, settings: { ...base.settings, ...saved.settings } };
    }
  } catch { /* storage blocked or corrupt */ }
  return freshSample();
}

let doc = load();

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(doc)); } catch { /* private mode */ }
}

// Inputs whose id is a path into doc, such as "vehicle.vin" or "settings.taxPct".
const boundInputs = () => document.querySelectorAll("#doc [id]:is(input, textarea, select), .settings-card input[id]");
function getPath(obj, path) { return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj); }
function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  const target = keys.reduce((o, k) => (o[k] ??= {}), obj);
  target[last] = value;
}

function fitTextarea(el) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + 2}px`;
}

function fillFields() {
  $("type").value = doc.type;
  for (const el of boundInputs()) {
    const v = getPath(doc, el.id);
    if (v === undefined) continue;
    if (el.type === "checkbox") el.checked = !!v; else el.value = v;
  }
  document.querySelectorAll("#doc textarea").forEach(fitTextarea);
}

function tidyDocMoney() {
  for (const l of doc.lines) if (l.price !== "" && Number.isFinite(Number(l.price))) l.price = Number(l.price).toFixed(2);
}

function cell(cls, label, child) {
  const td = document.createElement("td");
  td.className = cls;
  if (label) td.dataset.l = label;
  if (child) td.append(child);
  return td;
}

function input(field, value, attrs = {}) {
  const el = document.createElement("input");
  el.dataset.field = field;
  el.value = value ?? "";
  Object.assign(el, attrs);
  return el;
}

function descBox(value, i) {
  const t = document.createElement("textarea");
  t.className = "desc";
  t.rows = 1;
  t.dataset.field = "desc";
  t.placeholder = "Description";
  t.value = value ?? "";
  t.setAttribute("aria-label", `Line ${i + 1} description`);
  return t;
}

// Money fields are tidied to two decimals when the user leaves them.
function tidyMoney(el) {
  if (el.value === "" || !Number.isFinite(Number(el.value))) return false;
  const fixed = Number(el.value).toFixed(2);
  if (fixed === el.value) return false;
  el.value = fixed;
  return true;
}

function markEmpty() {
  document.querySelectorAll("#doc .opt").forEach((el) => el.classList.toggle("is-empty", !el.value.trim()));
  document.querySelectorAll("#doc .opt-cell").forEach((c) => c.classList.toggle("is-empty", !c.querySelector("input").value.trim()));
  $("lines").classList.toggle("no-partno", doc.lines.every((l) => !String(l.partNo || "").trim()));
}

function renderLines() {
  const body = $("lines").querySelector("tbody");
  body.textContent = "";
  doc.lines.forEach((line, i) => {
    const tr = document.createElement("tr");
    tr.dataset.index = i;
    const sel = document.createElement("select");
    sel.dataset.field = "type";
    sel.setAttribute("aria-label", `Line ${i + 1} type`);
    for (const [v, label] of Object.entries(LINE_TYPES)) sel.append(new Option(label, v));
    sel.value = line.type;
    tr.append(
      cell("c-type", "Type", sel),
      cell("c-desc", "", descBox(line.desc, i)),
      cell("c-part", "Part no.", input("partNo", line.partNo, { ariaLabel: `Line ${i + 1} part number` })),
      cell("c-qty", line.type === "labor" ? "Hours" : "Qty", input("qty", line.qty, { type: "number", step: "0.1", min: "0", inputMode: "decimal", className: "num", ariaLabel: `Line ${i + 1} quantity or hours` })),
      cell("c-price", "Price", input("price", line.price, { type: "number", step: "0.01", inputMode: "decimal", className: "num", ariaLabel: `Line ${i + 1} price` })),
      cell("c-total", "", null),
    );
    const x = document.createElement("button");
    x.type = "button"; x.className = "x-btn"; x.dataset.remove = i; x.textContent = "\u00d7";
    x.setAttribute("aria-label", `Remove line ${i + 1}`);
    tr.append(cell("c-x", "", x));
    body.append(tr);
  });
  body.querySelectorAll("textarea").forEach(fitTextarea);
  update();
}

function update() {
  const t = totals(doc.lines, doc.settings);
  document.querySelectorAll("#lines tbody tr").forEach((tr) => {
    const line = doc.lines[Number(tr.dataset.index)];
    tr.querySelector(".c-total").textContent = money(lineTotal(line));
    tr.classList.toggle("empty-line", !line.desc && !line.price);
    tr.querySelector(".c-qty").dataset.l = line.type === "labor" ? "Hours" : "Qty";
  });
  $("t-labor").textContent = money(t.labor);
  $("t-parts").textContent = money(t.parts);
  $("t-fees").textContent = money(t.fees);
  $("t-supplies").textContent = money(t.supplies);
  $("t-tax").textContent = money(t.tax);
  $("t-taxrate").textContent = doc.settings.taxPct ? `(${doc.settings.taxPct}%)` : "";
  $("t-total").textContent = money(t.total);
  $("t-balance").textContent = money(t.balance);
  // On paper, leave out rows that are zero.
  $("row-supplies").classList.toggle("print-hide", t.supplies === 0);
  $("row-discount").classList.toggle("print-hide", t.discount === 0);
  $("row-paid").classList.toggle("print-hide", t.paid === 0);
  $("row-balance").classList.toggle("print-hide", t.paid === 0);
  const info = DOC_TYPES[doc.type] || DOC_TYPES.estimate;
  markEmpty();
  $("doc-title").textContent = info.label;
  $("sign-label").textContent = info.signature;
  document.title = `${info.label} ${doc.number || ""} | Free Shop Tools`.replace("  ", " ");
  save();
}

function onInput(e) {
  const el = e.target;
  const tr = el.closest("#lines tbody tr");
  if (tr && el.dataset.field) {
    const line = doc.lines[Number(tr.dataset.index)];
    line[el.dataset.field] = el.value;
    if (el.dataset.field === "type" && el.value === "labor" && line.qty === "1") line.qty = "1.0";
  } else if (el.id) {
    setPath(doc, el.id, el.type === "checkbox" ? el.checked : el.value);
  }
  if (el.tagName === "TEXTAREA") fitTextarea(el);
  update();
}

function addLine(type) {
  doc.lines.push(blankLine(type));
  renderLines();
  const rows = document.querySelectorAll("#lines tbody tr");
  rows[rows.length - 1]?.querySelector('[data-field="desc"]')?.focus();
}

function newDocument() {
  if (!confirm("Start a new document? Your shop details and settings stay. The current customer, vehicle and lines are cleared.")) return;
  doc = {
    ...doc,
    number: nextNumber(doc.number),
    date: today(),
    customer: { name: "", phone: "", email: "" },
    vehicle: { year: "", make: "", model: "", vin: "", plate: "", mileageIn: "", mileageOut: "" },
    concern: "",
    lines: [blankLine("labor"), blankLine("part")],
    settings: { ...doc.settings, discount: "", paid: "" },
  };
  fillFields();
  renderLines();
  $("customer.name").focus();
}

function onBlur(e) {
  const el = e.target;
  const isMoney = el.dataset.field === "price" || ["settings.discount", "settings.paid", "settings.suppliesCap"].includes(el.id);
  if (isMoney && tidyMoney(el)) onInput({ target: el });
}

function init() {
  form.addEventListener("focusout", onBlur);
  document.querySelector(".settings-card").addEventListener("focusout", onBlur);
  tidyDocMoney();
  fillFields();
  renderLines();
  form.addEventListener("input", onInput);
  form.addEventListener("change", onInput);
  form.addEventListener("submit", (e) => e.preventDefault());
  document.querySelector(".settings-card").addEventListener("input", onInput);
  document.querySelector(".settings-card").addEventListener("change", onInput);
  $("type").addEventListener("change", (e) => { doc.type = e.target.value; update(); });
  form.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]");
    if (add) addLine(add.dataset.add);
    const rm = e.target.closest("[data-remove]");
    if (rm) { doc.lines.splice(Number(rm.dataset.remove), 1); renderLines(); }
  });
  $("print").addEventListener("click", () => {
    document.querySelectorAll("#doc textarea").forEach(fitTextarea);
    window.print();
  });
  $("new-doc").addEventListener("click", newDocument);
  $("reset").addEventListener("click", () => {
    if (!confirm("Replace everything with the sample job, including your shop details?")) return;
    doc = freshSample();
    tidyDocMoney();
    fillFields();
    renderLines();
  });
}

init();
