// Free Shop Tools: oil change sticker printer. The setup is saved in localStorage; the mileage
// isn't, since it's different for every car.
import {
  STORE_KEY, SIZES, MILE_INTERVALS, MONTH_INTERVALS, OILS, OIL_TYPES, DEFAULTS,
  sticker, labelSize, perPage, copies, withCommas,
} from "./sticker.js";

const $ = (id) => document.getElementById(id);
const INVOICE_KEY = "fst.repairInvoice.v1";
const INVOICE_SAMPLE_SHOP = "Your Shop Name";
const TEXT = ["shop", "phone", "heading", "miles", "months", "unit", "oil", "oilType", "extra", "size", "customW", "customH", "paper", "copies"];
const CHECKS = ["showMiles", "showDate", "showServiced"];

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
}

// The shop's name and phone from the invoice maker, the first time this page opens.
function startingSettings() {
  const saved = readJson(STORE_KEY);
  if (saved) return { ...DEFAULTS, ...saved };
  const shop = readJson(INVOICE_KEY)?.shop || {};
  const named = shop.name && shop.name !== INVOICE_SAMPLE_SHOP;
  return { ...DEFAULTS, shop: named ? shop.name : "", phone: named ? shop.phone || "" : "" };
}

let settings = startingSettings();

function form() {
  const out = { mileage: $("mileage").value };
  for (const k of TEXT) out[k] = $(k).value;
  for (const k of CHECKS) out[k] = $(k).checked;
  return out;
}

function saveSettings() {
  const f = form();
  delete f.mileage;
  settings = { ...settings, ...f };
  try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

// One sticker, at its real size in inches.
function label(s, size) {
  const box = el("div", "oil-label");
  box.style.width = `${size.w}in`;
  box.style.height = `${size.h}in`;
  box.append(el("p", "ol-head", s.heading));
  if (s.miles) box.append(el("p", "ol-miles", s.miles));
  if (s.date) box.append(el("p", s.miles ? "ol-date" : "ol-miles", s.date));
  if (s.either) box.append(el("p", "ol-either", s.either));
  if (s.oil) box.append(el("p", "ol-oil", s.oil));
  if (s.extra) box.append(el("p", "ol-extra", s.extra));
  if (s.serviced) box.append(el("p", "ol-served", s.serviced));
  if (s.shop || s.phone) {
    // Name and phone each stay in one piece, so a line breaks between them, not inside the name.
    const shop = el("p", "ol-shop");
    if (s.shop) shop.append(el("span", "ol-name", s.shop));
    if (s.shop && s.phone) shop.append(" ");
    if (s.phone) shop.append(el("span", "ol-phone", s.phone));
    box.append(shop);
  }
  return box;
}

// Starts large and shrinks the text until everything fits on the label.
function fit(box, size) {
  let pt = Math.min(size.h * 9, size.w * 7);
  box.style.fontSize = `${pt}pt`;
  while (pt > 5 && (box.scrollHeight > box.clientHeight + 1 || box.scrollWidth > box.clientWidth + 1)) {
    pt *= 0.94;
    box.style.fontSize = `${pt.toFixed(2)}pt`;
  }
  return pt;
}

function showErrors(errors) {
  for (const id of ["mileage", "miles", "months", "showMiles"]) {
    const e = errors.find((x) => x.field === id);
    $(`err-${id}`).textContent = e ? e.text : "";
    if ($(id).type !== "checkbox") $(id).setAttribute("aria-invalid", e ? "true" : "false");
  }
}

let current = null;

function render() {
  const f = form();
  const km = f.unit === "km";
  $("mileage-label").textContent = km ? "Odometer now (km)" : "Mileage now";
  $("miles-unit").textContent = km ? "km" : "mi";
  for (const b of $("miles-chips").children) b.setAttribute("aria-pressed", String(b.dataset.value === f.miles));
  for (const b of $("months-chips").children) b.setAttribute("aria-pressed", String(b.dataset.value === f.months));
  for (const e of document.querySelectorAll(".custom-size")) e.hidden = f.size !== "custom";

  const size = labelSize(f);
  // Before a mileage is typed, preview with a sample so the shop can see the layout.
  const typed = f.mileage.trim() !== "";
  const s = sticker(typed ? f : { ...f, mileage: "45312" }, today());
  showErrors(s.ok ? [] : s.errors);
  const stage = $("preview");
  stage.textContent = "";
  current = null;
  if (!s.ok) {
    $("preview-note").textContent = "Fix the highlighted box to see the sticker.";
    $("print").disabled = true;
    return;
  }
  const box = label(s, size);
  stage.append(box);
  const pt = fit(box, size);
  current = { s, size, pt, typed };
  const n = copies(f.copies);
  const sheet = perPage(size);
  $("preview-note").textContent = [
    typed ? "" : "Sample: type the mileage to make this car's sticker.",
    `Actual size, ${size.w} \u00d7 ${size.h} in.`,
    f.paper === "sheet" ? `${sheet.total} fit on a letter page.` : "",
    n > 1 ? `Prints ${n} copies.` : "",
  ].filter(Boolean).join(" ");
  $("print").disabled = false;
}

function print() {
  render();
  if (!current) return;
  if (!current.typed) {
    $("err-mileage").textContent = "Type the mileage on the car now, then print.";
    $("mileage").setAttribute("aria-invalid", "true");
    $("mileage").focus();
    return;
  }
  const f = form();
  const { s, size, pt } = current;
  const area = $("print-area");
  area.textContent = "";
  const sheet = f.paper === "sheet";
  const n = copies(f.copies);
  area.className = `print-area ${sheet ? "on-sheet" : "on-label"}`;
  if (sheet) area.style.gridTemplateColumns = `repeat(${perPage(size).across}, ${size.w}in)`;
  else area.style.gridTemplateColumns = "";
  for (let i = 0; i < n; i++) {
    const box = label(s, size);
    box.style.fontSize = `${pt.toFixed(2)}pt`;
    area.append(box);
  }
  $("page-size").textContent = sheet
    ? "@page { size: letter; margin: 0.4in; }"
    : `@page { size: ${size.w}in ${size.h}in; margin: 0; }`;
  saveSettings();
  window.print();
  $("status").textContent = `Sent the sticker for ${s.miles || s.date} to the printer.`;
}

function chips(box, values, fmt) {
  for (const v of values) {
    const b = el("button", "btn btn-small chip", fmt(v));
    b.type = "button";
    b.dataset.value = String(v);
    box.append(b);
  }
}

function init() {
  document.body.classList.add("print-stickers");
  const style = document.createElement("style");
  style.id = "page-size";
  document.head.append(style);

  for (const [k, s] of Object.entries(SIZES)) $("size").append(new Option(s.label, k));
  for (const o of OILS) $("oil-list").append(new Option(o));
  for (const o of OIL_TYPES) $("oil-type-list").append(new Option(o));
  chips($("miles-chips"), MILE_INTERVALS, (v) => withCommas(v));
  chips($("months-chips"), MONTH_INTERVALS, (v) => `${v} months`);

  for (const k of TEXT) $(k).value = settings[k] ?? DEFAULTS[k];
  for (const k of CHECKS) $(k).checked = settings[k] !== false;
  $("setup").open = !settings.shop;

  $("miles-chips").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-value]");
    if (b) { $("miles").value = b.dataset.value; saveSettings(); render(); }
  });
  $("months-chips").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-value]");
    if (b) { $("months").value = b.dataset.value; saveSettings(); render(); }
  });
  document.querySelector("main").addEventListener("input", (e) => {
    if (e.target.id !== "mileage") saveSettings();
    render();
  });
  document.querySelector("main").addEventListener("change", () => { saveSettings(); render(); });
  $("mileage").addEventListener("keydown", (e) => { if (e.key === "Enter") print(); });
  $("print").addEventListener("click", print);
  render();
  $("mileage").focus();
}

init();
