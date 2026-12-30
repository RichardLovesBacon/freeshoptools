// Free Shop Tools: multi-point inspection form. Everything stays in this browser.
import {
  STATUS, TIRES, DEFAULT_TEMPLATE, DEFAULT_LIMITS, blankInspection, tireStatus, padStatus, batteryPct,
  summary, worthSaving, estimateHandoff, searchInspections, itemId,
} from "./inspect.js";
import { newId, vehicleText } from "../repair-invoice/jobs.js";
import { wireVin } from "../repair-invoice/vin-ui.js";
import { getAll, put, remove } from "../../assets/db.js";

const STORE_KEY = "fst.inspection.v1";
const TEMPLATE_KEY = "fst.inspection.template.v1";
const LIMITS_KEY = "fst.inspection.settings.v1";
const INVOICE_KEY = "fst.repairInvoice.v1";
const HANDOFF_KEY = "fst.meta.handoff";
const INVOICE_SAMPLE_SHOP = "Your Shop Name";
const BRAKE_ROWS = [["front", "Front"], ["rear", "Rear"]];

const $ = (id) => document.getElementById(id);
const form = $("insp");

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
}
function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
}

const validChecklist = (t) => Array.isArray(t) && t.every((s) => s && typeof s.title === "string" && Array.isArray(s.items)
  && s.items.every((i) => i && typeof i.id === "string" && typeof i.label === "string"));
const shopChecklist = () => { const t = readJson(TEMPLATE_KEY); return validChecklist(t) ? t : DEFAULT_TEMPLATE; };
const shopLimits = () => ({ ...DEFAULT_LIMITS, ...readJson(LIMITS_KEY) });

// Shop details from the invoice maker, unless they're still its sample.
function invoiceShop() {
  const shop = readJson(INVOICE_KEY)?.shop;
  return shop && shop.name && shop.name !== INVOICE_SAMPLE_SHOP ? shop : {};
}

function fresh(shop = invoiceShop(), tech = "") {
  const i = blankInspection(today(), shop, shopChecklist(), shopLimits());
  i.tech = tech;
  return i;
}

// A saved inspection, filled out with any fields added since it was saved.
function withDefaults(saved) {
  const base = blankInspection(saved.date || today());
  return {
    ...base, ...saved,
    shop: { ...base.shop, ...saved.shop },
    customer: { ...base.customer, ...saved.customer },
    vehicle: { ...base.vehicle, ...saved.vehicle },
    items: { ...saved.items },
    tires: Object.fromEntries(TIRES.map(([k]) => [k, { ...base.tires[k], ...saved.tires?.[k] }])),
    brakes: { ...base.brakes, ...saved.brakes },
    battery: { ...base.battery, ...saved.battery },
    checklist: validChecklist(saved.checklist) ? saved.checklist : structuredClone(DEFAULT_TEMPLATE),
    limits: { ...base.limits, ...saved.limits },
  };
}

function load() {
  const saved = readJson(STORE_KEY);
  return saved && typeof saved === "object" && saved.items ? withDefaults(saved) : fresh();
}

let insp = load();
const save = () => writeJson(STORE_KEY, insp);
const saveChecklist = () => writeJson(TEMPLATE_KEY, insp.checklist);
let editing = false;

function status(text) { $("status").textContent = text; }

// ---- Saved inspections ----
let saved = [];
let savedReady = false;
let dirty = false;        // set by user edits, so opening an inspection doesn't count as changing it
let timer = null;
const SAVE_DELAY_MS = 600;
const SAVED_ROWS = 50;

// Copies the open inspection into history right away. Returns the database write, which
// only leaving the page needs to wait for.
function writeRecord() {
  clearTimeout(timer);
  timer = null;
  if (!savedReady || !worthSaving(insp)) return Promise.resolve();
  insp.id ??= newId();
  insp.savedAt = new Date().toISOString();
  save();
  const record = structuredClone(insp);
  const i = saved.findIndex((r) => r.id === record.id);
  if (i >= 0) saved[i] = record; else saved.push(record);
  renderSaved();
  return put("inspections", record).catch(() => status("Saved inspections aren't available in this browser, so this one wasn't kept."));
}

function scheduleSave() {
  clearTimeout(timer);
  timer = setTimeout(writeRecord, SAVE_DELAY_MS);
}
const flush = () => (timer ? writeRecord() : Promise.resolve());

function foundText(r) {
  const s = summary(r);
  const parts = [];
  if (s.now) parts.push(`${s.now} now`);
  if (s.soon) parts.push(`${s.soon} soon`);
  if (parts.length) return parts.join(", ");
  return s.good ? "All good" : "Nothing checked";
}

function renderSaved() {
  const rows = searchInspections(saved, $("saved-search").value);
  $("saved-count").textContent = saved.length ? `(${saved.length})` : "";
  const body = $("saved-table").tBodies[0];
  body.textContent = "";
  for (const r of rows.slice(0, SAVED_ROWS)) {
    const tr = body.insertRow();
    tr.dataset.id = r.id;
    if (r.id === insp.id) tr.className = "is-open";
    const vehicle = [vehicleText(r.vehicle), r.vehicle?.plate].filter(Boolean).join(", ");
    for (const text of [r.date, r.customer?.name || r.customer?.phone, vehicle, foundText(r)]) tr.insertCell().textContent = text || "";
    const td = tr.insertCell();
    td.className = "job-actions";
    const name = `inspection ${r.date}${r.customer?.name ? `, ${r.customer.name}` : ""}`;
    for (const [act, text] of [["open", r.id === insp.id ? "Open now" : "Open"], ["again", "New inspection"], ["delete", "Delete"]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = act === "delete" ? "btn btn-small btn-quiet" : "btn btn-small";
      b.dataset.act = act;
      b.textContent = text;
      if (act === "open" && r.id === insp.id) b.disabled = true;
      b.setAttribute("aria-label", `${text}: ${name}`);
      td.append(b);
    }
  }
  const q = $("saved-search").value.trim();
  $("saved-note").textContent = !savedReady ? "Saved inspections aren't available in this browser."
    : !saved.length ? "No saved inspections yet. They appear here as soon as you fill in a customer or vehicle, or check an item."
    : !rows.length ? `No saved inspections match \u201c${q}\u201d.`
    : rows.length > SAVED_ROWS ? `Showing the newest ${SAVED_ROWS} of ${rows.length}. Search to find older ones.` : "";
}

async function onSavedAction(e) {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const rec = saved.find((r) => r.id === b.closest("tr").dataset.id);
  if (!rec) return;
  flush();
  const who = rec.customer?.name ? ` for ${rec.customer.name}` : "";
  if (b.dataset.act === "open") {
    show(withDefaults(structuredClone(rec)));
    status(`Opened the inspection from ${rec.date}${who}.`);
    form.scrollIntoView({ block: "start" });
  } else if (b.dataset.act === "again") {
    const next = fresh(insp.shop, insp.tech);
    next.customer = { ...next.customer, ...rec.customer };
    next.vehicle = { ...next.vehicle, ...rec.vehicle, mileage: "" };
    show(next);
    status(`New inspection${who}, with the vehicle filled in. Enter today's mileage.`);
    $("vehicle.mileage").focus();
  } else if (b.dataset.act === "delete") {
    if (!confirm(`Delete the inspection from ${rec.date}${who}? This can't be undone unless you have a backup.`)) return;
    saved = saved.filter((r) => r.id !== rec.id);
    if (insp.id === rec.id) delete insp.id;
    try { await remove("inspections", rec.id); } catch { /* already gone */ }
    renderSaved();
    status(`Deleted the inspection from ${rec.date}${who}.`);
  }
}

async function loadSaved() {
  try {
    saved = await getAll("inspections");
    savedReady = true;
  } catch {
    savedReady = false;
  }
  renderSaved();
}

// ---- Fields ----
// Inputs whose id is a path into the inspection, such as "vehicle.vin" or "tires.lf.tread".
const boundInputs = () => document.querySelectorAll("#insp [id]:is(input, textarea), .settings-card input[id]");
const getPath = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((o, k) => (o[k] ??= {}), obj)[last] = value;
}

function fitTextarea(el) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + 2}px`;
}

function fillFields() {
  for (const el of boundInputs()) {
    const v = getPath(insp, el.id);
    if (v !== undefined) el.value = v;
  }
  form.querySelectorAll("textarea").forEach(fitTextarea);
}

function numberInput(id, label, attrs) {
  const el = document.createElement("input");
  Object.assign(el, { id, type: "number", min: "0", ...attrs });
  el.setAttribute("aria-label", label);
  return el;
}

function buildReadings() {
  const tires = $("tire-table").tBodies[0];
  for (const [k, name] of TIRES) {
    const tr = tires.insertRow();
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = name;
    tr.append(th);
    tr.insertCell().append(numberInput(`tires.${k}.tread`, `${name} tread depth in 32nds of an inch`, { max: "32", step: "1", inputMode: "numeric" }));
    tr.insertCell().append(numberInput(`tires.${k}.psi`, `${name} tire pressure in psi`, { max: "150", step: "1", inputMode: "numeric" }));
    tr.insertCell().id = `res-tire-${k}`;
  }
  const brakes = $("brake-table").tBodies[0];
  for (const [k, name] of BRAKE_ROWS) {
    const tr = brakes.insertRow();
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = name;
    tr.append(th);
    tr.insertCell().append(numberInput(`brakes.${k}`, `${name} brake pads or shoes, millimetres left`, { max: "30", step: "0.5", inputMode: "decimal" }));
    tr.insertCell().id = `res-brake-${k}`;
  }
}

function mark(statusKey) {
  const s = STATUS[statusKey];
  const span = document.createElement("span");
  span.className = `res res-${statusKey}`;
  const i = document.createElement("i");
  i.className = `mk mk-${statusKey}`;
  i.setAttribute("aria-hidden", "true");
  i.textContent = s.mark;
  span.append(i, el("span", "res-label", s.label));
  return span;
}

// ---- Checklist ----
function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function itemRow(item) {
  const r = insp.items[item.id] || {};
  const row = el("div", "insp-item");
  row.dataset.item = item.id;
  let label;
  if (editing) {
    label = el("input", "insp-label-edit");
    label.value = item.label;
    label.placeholder = "Name of the item";
    label.dataset.rename = item.id;
    label.setAttribute("aria-label", "Checklist item name");
  } else {
    label = el("span", "insp-label", item.label);
    label.id = `lbl-${item.id}`;
  }
  const group = el("div", "insp-status");
  group.setAttribute("role", "group");
  if (editing) group.setAttribute("aria-label", item.label); else group.setAttribute("aria-labelledby", label.id);
  for (const [k, s] of Object.entries(STATUS)) {
    const b = el("button", `st st-${k}`);
    b.type = "button";
    b.dataset.status = k;
    b.title = s.long;
    b.setAttribute("aria-pressed", String(r.status === k));
    const m = el("span", "mk", s.mark);
    m.setAttribute("aria-hidden", "true");
    b.append(m, el("span", "st-label", s.label));
    group.append(b);
  }
  const note = el("input", "insp-note");
  note.value = r.note || "";
  note.placeholder = "Note";
  note.dataset.note = item.id;
  note.setAttribute("aria-label", `Note: ${item.label}`);
  row.append(label, group, note);
  if (editing) {
    const x = el("button", "x-btn", "\u00d7");
    x.type = "button";
    x.dataset.drop = item.id;
    x.setAttribute("aria-label", `Remove ${item.label || "this item"} from the checklist`);
    row.append(x);
  }
  row.classList.toggle("has-note", !!note.value.trim());
  row.classList.toggle("is-flagged", r.status === "soon" || r.status === "now");
  return row;
}

function renderSections() {
  const box = $("sections");
  box.textContent = "";
  for (const section of insp.checklist) {
    const sec = el("section", "insp-section");
    sec.dataset.section = section.id;
    const head = el("div", "insp-section-head");
    head.append(el("h2", "", section.title));
    if (!editing && section.items.length) {
      const rest = el("button", "btn btn-small no-print", "Mark the rest good");
      rest.type = "button";
      rest.dataset.rest = section.id;
      rest.setAttribute("aria-label", `Mark the rest of ${section.title} good`);
      head.append(rest);
    }
    sec.append(head);
    for (const item of section.items) sec.append(itemRow(item));
    if (editing) {
      const add = el("button", "btn btn-small no-print", "+ Add item");
      add.type = "button";
      add.dataset.add = section.id;
      add.setAttribute("aria-label", `Add an item to ${section.title}`);
      sec.append(add);
    }
    box.append(sec);
  }
}

const findItem = (id) => insp.checklist.flatMap((s) => s.items).find((i) => i.id === id);

function setStatus(id, value) {
  insp.items[id] = { ...insp.items[id], status: value };
  const row = $("sections").querySelector(`[data-item="${CSS.escape(id)}"]`);
  row?.querySelectorAll("[data-status]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.status === value)));
  row?.classList.toggle("is-flagged", value === "soon" || value === "now");
}

function onSectionsClick(e) {
  const st = e.target.closest("[data-status]");
  if (st) {
    const id = st.closest("[data-item]").dataset.item;
    // Tapping the chosen status again clears it.
    setStatus(id, insp.items[id]?.status === st.dataset.status ? "" : st.dataset.status);
    return changed();
  }
  const rest = e.target.closest("[data-rest]");
  if (rest) {
    const section = insp.checklist.find((s) => s.id === rest.dataset.rest);
    let n = 0;
    for (const item of section.items) {
      if (!insp.items[item.id]?.status) { setStatus(item.id, "good"); n++; }
    }
    status(n ? `Marked ${n} item${n === 1 ? "" : "s"} in ${section.title} good.` : `Everything in ${section.title} is already marked.`);
    return changed();
  }
  const add = e.target.closest("[data-add]");
  if (add) {
    const section = insp.checklist.find((s) => s.id === add.dataset.add);
    section.items.push({ id: itemId("item", insp.checklist), label: "" });
    saveChecklist();
    renderSections();
    const rows = $("sections").querySelectorAll(`[data-section="${CSS.escape(section.id)}"] .insp-label-edit`);
    rows[rows.length - 1]?.focus();
    return changed();
  }
  const drop = e.target.closest("[data-drop]");
  if (drop) {
    for (const s of insp.checklist) s.items = s.items.filter((i) => i.id !== drop.dataset.drop);
    delete insp.items[drop.dataset.drop];
    saveChecklist();
    renderSections();
    return changed();
  }
}

function setEditing(on) {
  if (!on) {
    // Items left without a name are dropped.
    for (const s of insp.checklist) s.items = s.items.filter((i) => i.label.trim());
    saveChecklist();
  }
  editing = on;
  $("edit-list").setAttribute("aria-pressed", String(on));
  $("edit-bar").hidden = !on;
  renderSections();
  update();
  if (on) $("edit-bar").scrollIntoView({ block: "nearest" });
}

// ---- Totals and the summary ----
function renderFound(box, title, list) {
  box.textContent = "";
  box.hidden = !list.length;
  if (!list.length) return;
  box.append(el("h3", "", `${title} (${list.length})`));
  const ul = el("ul");
  for (const r of list) {
    const li = el("li");
    const m = el("i", `mk mk-${r.status}`, STATUS[r.status].mark);
    m.setAttribute("aria-hidden", "true");
    li.append(m, el("b", "", r.label));
    if (r.note) li.append(`: ${r.note}`);
    ul.append(li);
  }
  box.append(ul);
}

function markEmpty() {
  form.querySelectorAll(".opt").forEach((e) => e.classList.toggle("is-empty", !e.value.trim()));
  form.querySelectorAll(".opt-cell").forEach((c) => c.classList.toggle("is-empty", !c.querySelector("input").value.trim()));
  form.querySelectorAll(".insp-item").forEach((row) => {
    const note = row.querySelector(".insp-note");
    row.classList.toggle("has-note", !!note.value.trim());
  });
}

function update() {
  const s = summary(insp);
  const checked = s.good + s.soon + s.now;
  $("counts").textContent = checked
    ? `${s.now} now \u00b7 ${s.soon} soon \u00b7 ${s.good} good${s.unchecked ? ` \u00b7 ${s.unchecked} not checked` : ""}`
    : "Nothing checked yet. Tap Good, Soon or Now on each item.";
  $("summary").classList.toggle("print-hide", !checked);
  renderFound($("found-now"), "Needs attention now", s.flagged.filter((r) => r.status === "now"));
  renderFound($("found-soon"), "Needs attention soon", s.flagged.filter((r) => r.status === "soon"));
  for (const [k] of TIRES) {
    const cell = $(`res-tire-${k}`);
    cell.textContent = "";
    const st = tireStatus(insp.tires[k], insp.limits);
    if (st) cell.append(mark(st));
  }
  for (const [k] of BRAKE_ROWS) {
    const cell = $(`res-brake-${k}`);
    cell.textContent = "";
    const st = padStatus(insp.brakes[k], insp.limits);
    if (st) cell.append(mark(st));
  }
  const pct = batteryPct(insp.battery);
  $("battery-pct").textContent = pct === null ? "" : `${Math.round(pct)}% of rated`;
  markEmpty();
  const who = insp.customer.name || vehicleText(insp.vehicle);
  document.title = `Inspection${who ? ` ${who}` : ""} ${insp.date || ""} | Free Shop Tools`.replace(/\s+/g, " ");
  save();
  if (dirty) {
    dirty = false;
    scheduleSave();
  }
}

function changed() {
  dirty = true;
  update();
}

function onInput(e) {
  const t = e.target;
  if (t.dataset.note) {
    insp.items[t.dataset.note] = { ...insp.items[t.dataset.note], note: t.value };
  } else if (t.dataset.rename) {
    const item = findItem(t.dataset.rename);
    if (item) item.label = t.value;
    saveChecklist();
  } else if (t.id && getPath(insp, t.id) !== undefined) {
    setPath(insp, t.id, t.value);
    if (t.id.startsWith("limits.")) writeJson(LIMITS_KEY, insp.limits);
  } else {
    return;
  }
  if (t.tagName === "TEXTAREA") fitTextarea(t);
  changed();
}

function show(next) {
  insp = next;
  fillFields();
  renderSections();
  vin.hide();
  dirty = false;
  update();
  renderSaved();
}

function newInspection() {
  const kept = worthSaving(insp) && savedReady;
  if (!confirm(kept
    ? "Start a new inspection? This one stays in Saved inspections. Your shop details and checklist carry over."
    : "Start a new inspection? Your shop details and checklist stay. Everything else is cleared.")) return;
  flush();
  show(fresh(insp.shop, insp.tech));
  status(kept ? "Started a new inspection. The last one is in Saved inspections." : "Started a new inspection.");
  $("customer.name").focus();
}

async function toEstimate() {
  const h = estimateHandoff(insp);
  if (!h.lines.length) return status("Nothing is marked Soon or Now yet, so there's nothing to put on an estimate.");
  // Keep this inspection before leaving the page.
  await writeRecord();
  writeJson(HANDOFF_KEY, { kind: "estimate", ...h });
  location.href = "../repair-invoice/";
}

// The VIN decoder leaves a vehicle here and opens this page: start a new inspection for it.
function takeHandoff() {
  const h = readJson(HANDOFF_KEY);
  if (!h || h.kind !== "inspection" || !h.vehicle || typeof h.vehicle !== "object") return;
  try { localStorage.removeItem(HANDOFF_KEY); } catch { /* private mode */ }
  flush();
  const next = fresh(insp.shop, insp.tech);
  for (const k of ["year", "make", "model", "engine", "vin"]) next.vehicle[k] = String(h.vehicle[k] ?? "");
  show(next);
  dirty = true;
  update();
  const car = [next.vehicle.year, next.vehicle.make, next.vehicle.model].filter(Boolean).join(" ") || "this vehicle";
  status(`New inspection for the ${car}, from the VIN decoder. Add the customer and today's mileage.`);
  $("customer.name").focus();
}

const vin = wireVin({
  vehicle: () => insp.vehicle,
  fill(fields) {
    for (const [k, v] of Object.entries(fields)) {
      insp.vehicle[k] = v;
      const input = $(`vehicle.${k}`);
      if (input) input.value = v;
    }
    changed();
  },
});

function init() {
  buildReadings();
  fillFields();
  renderSections();
  update();
  form.addEventListener("input", onInput);
  form.addEventListener("submit", (e) => e.preventDefault());
  document.querySelector(".settings-card").addEventListener("input", onInput);
  $("sections").addEventListener("click", onSectionsClick);
  $("print").addEventListener("click", () => {
    form.querySelectorAll("textarea").forEach(fitTextarea);
    window.print();
  });
  $("to-estimate").addEventListener("click", toEstimate);
  $("new-insp").addEventListener("click", newInspection);
  $("edit-list").addEventListener("click", () => setEditing(!editing));
  $("edit-done").addEventListener("click", () => setEditing(false));
  $("edit-reset").addEventListener("click", () => {
    if (!confirm("Put back the standard checklist? Items you added are removed, and items you removed come back.")) return;
    insp.checklist = structuredClone(DEFAULT_TEMPLATE);
    try { localStorage.removeItem(TEMPLATE_KEY); } catch { /* private mode */ }
    renderSections();
    changed();
  });
  $("saved-table").addEventListener("click", onSavedAction);
  $("saved-search").addEventListener("input", renderSaved);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flush(); });
  window.addEventListener("pagehide", () => { flush(); });
  loadSaved().then(takeHandoff);
}

init();
