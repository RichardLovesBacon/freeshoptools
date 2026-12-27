// Free Shop Tools: core charge tracker. Every core is kept in this browser's IndexedDB.
import {
  STATUSES, VIEWS, DEFAULT_SETTINGS, toCents, money, ageDays, isOverdue, newCore, withStatus,
  totals, bySupplier, listCores, returnList, suppliers, toCsv,
} from "./cores.js";
import { newId } from "../repair-invoice/jobs.js";
import { getAll, put, remove } from "../../assets/db.js";

const SETTINGS_KEY = "fst.coreTracker.v1";
const INVOICE_KEY = "fst.repairInvoice.v1";
const INVOICE_SAMPLE_SHOP = "Your Shop Name";
const $ = (id) => document.getElementById(id);
const FIELDS = ["part", "charge", "supplier", "date", "partNo", "invoice", "ro", "vehicle", "status", "returnedOn", "creditedOn", "credit", "memo", "notes"];

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const shortDate = (iso) => {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${Number(m[2])}/${Number(m[3])}/${m[1]}` : String(iso || "");
};

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
}

let settings = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_KEY) };
const saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* private mode */ } };
let cores = [];
let ready = false;
let editingId = null;
let returnSupplier = null;

function status(text) { $("status").textContent = text; }

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

function button(text, data, className = "btn btn-small") {
  const b = el("button", className, text);
  b.type = "button";
  Object.assign(b.dataset, data);
  return b;
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Updates the page right away; the database write finishes in the background.
async function store(core) {
  core.savedAt = new Date().toISOString();
  const i = cores.findIndex((c) => c.id === core.id);
  if (i >= 0) cores[i] = core; else cores.push(core);
  render();
  try {
    await put("cores", core);
  } catch {
    status("This browser couldn't save that core. Check that it isn't in private mode.");
  }
}

// ---- Rendering ----
function renderTiles() {
  const t = totals(cores, today(), settings.flagDays);
  $("t-open").textContent = money(t.openCents);
  $("t-open-n").textContent = plural(t.openCount, "core");
  $("t-ready").textContent = money(t.readyCents);
  $("t-ready-n").textContent = plural(t.readyCount, "core");
  $("t-overdue").textContent = money(t.overdueCents);
  $("t-overdue-n").textContent = `${plural(t.overdueCount, "core")} over ${settings.flagDays} days`;
  $("tile-overdue").classList.toggle("is-on", t.overdueCount > 0);
  $("t-lost").textContent = money(t.lostCents);
  $("t-lost-n").textContent = t.lostCount ? `${plural(t.lostCount, "core")} rejected or short` : "rejected or short credits";
  $("tile-lost").classList.toggle("is-on", t.lostCount > 0);
}

function renderList() {
  const now = today();
  const rows = listCores(cores, { view: $("view").value, query: $("search").value, today: now, flagDays: settings.flagDays });
  const body = $("cores").tBodies[0];
  body.textContent = "";
  for (const c of rows) {
    const tr = body.insertRow();
    tr.dataset.id = c.id;
    const overdue = isOverdue(c, now, settings.flagDays);
    if (overdue) tr.className = "is-overdue";
    if (c.id === editingId) tr.classList.add("is-open");

    const age = ageDays(c, now);
    const d = tr.insertCell();
    d.className = "c-date";
    d.append(el("span", "", shortDate(c.date)));
    if (age !== null) {
      const days = age <= 0 ? "today" : age === 1 ? "yesterday" : `${age} days ago`;
      const ageText = c.status === "returned" ? `returned ${days}` : age <= 0 ? "bought today" : plural(age, "day");
      d.append(el("small", overdue ? "bad" : "", ageText));
    }
    const part = tr.insertCell();
    part.append(el("b", "", c.part));
    if (c.partNo) part.append(el("small", "", c.partNo));
    if (c.notes) part.append(el("small", "core-notes", c.notes));
    const sup = tr.insertCell();
    sup.append(el("span", "", c.supplier));
    if (c.invoice) sup.append(el("small", "", `Inv. ${c.invoice}`));
    const job = tr.insertCell();
    if (c.ro) job.append(el("span", "", c.ro));
    if (c.vehicle) job.append(el("small", "", c.vehicle));
    const charge = tr.insertCell();
    charge.className = "num";
    charge.append(el("span", "", money(toCents(c.charge))));
    if (c.status === "credited" && String(c.credit).trim() !== "" && toCents(c.credit) !== toCents(c.charge)) {
      charge.append(el("small", "bad", `credited ${money(toCents(c.credit))}`));
    }

    const st = tr.insertCell();
    const sel = el("select", `core-status st-${c.status}`);
    sel.dataset.id = c.id;
    sel.setAttribute("aria-label", `Status of ${c.part}`);
    for (const [k, s] of Object.entries(STATUSES)) sel.append(new Option(s.label, k));
    sel.value = c.status;
    st.append(sel, el("span", "print-only", STATUSES[c.status]?.label || c.status));

    const act = tr.insertCell();
    act.className = "job-actions no-print";
    act.append(button("Edit", { act: "edit" }), button("Delete", { act: "delete" }, "btn btn-small btn-quiet"));
    for (const b of act.querySelectorAll("button")) b.setAttribute("aria-label", `${b.textContent} ${c.part}`);
  }
  const view = VIEWS[$("view").value] || VIEWS.open;
  const sum = rows.reduce((s, c) => s + toCents(c.charge), 0);
  $("list-count").textContent = rows.length ? plural(rows.length, "core") : "";
  $("list-total").textContent = rows.length ? money(sum) : "";
  $("cores").tFoot.hidden = !rows.length;
  const q = $("search").value.trim();
  $("list-note").textContent = !ready ? "This browser can't save cores. Private browsing modes sometimes block it."
    : !cores.length ? "No cores yet. Add the first one above when you buy a part with a core charge."
    : !rows.length ? (q ? `No cores match \u201c${q}\u201d in ${view.label.toLowerCase()}.` : `No cores in ${view.label.toLowerCase()}.`)
    : "";
}

function renderSuppliers() {
  const groups = bySupplier(cores, today(), settings.flagDays);
  const body = $("suppliers").tBodies[0];
  body.textContent = "";
  for (const g of groups) {
    const tr = body.insertRow();
    tr.dataset.supplier = g.supplier;
    tr.insertCell().textContent = g.supplier;
    for (const [text, cls] of [[g.count, "num"], [money(g.cents), "num"], [g.ready || "", "num"], [g.oldest === null ? "" : plural(g.oldest, "day"), g.overdue ? "num bad" : "num"]]) {
      const td = tr.insertCell();
      td.className = cls;
      td.textContent = text;
    }
    const td = tr.insertCell();
    td.className = "job-actions";
    const b = button(g.ready ? `Return list (${g.ready})` : "Return list", { act: "return" });
    b.disabled = !g.ready;
    b.setAttribute("aria-label", `Return list for ${g.supplier}`);
    td.append(b);
  }
  $("sup-note").textContent = groups.length ? "" : cores.length ? "Nothing open. Every core you've added has been settled."
    : "Your suppliers show up here once you add cores.";
  $("suppliers").hidden = !groups.length;
}

function renderSupplierList() {
  const list = $("supplier-list");
  list.textContent = "";
  for (const name of suppliers(cores)) list.append(new Option(name));
}

function render() {
  renderTiles();
  renderList();
  renderSuppliers();
  renderSupplierList();
  if (returnSupplier) renderReturn();
}

// ---- Adding and editing ----
const field = (k) => $(`f-${k}`);

function readForm() {
  const out = {};
  for (const k of FIELDS) out[k] = field(k).value.trim();
  return out;
}

function clearForm(keep = ["supplier", "date"]) {
  for (const k of FIELDS) if (!keep.includes(k)) field(k).value = "";
  if (!field("date").value) field("date").value = today();
  $("f-error").textContent = "";
}

function startEdit(core) {
  editingId = core.id;
  for (const k of FIELDS) field(k).value = core[k] ?? "";
  document.querySelector("#core-form .edit-only").hidden = false;
  $("entry-h").textContent = `Edit core: ${core.part}`;
  $("f-save").textContent = "Save changes";
  $("f-cancel").hidden = false;
  $("entry").scrollIntoView({ block: "start" });
  field("part").focus();
  renderList();
}

function stopEdit() {
  editingId = null;
  document.querySelector("#core-form .edit-only").hidden = true;
  $("entry-h").textContent = "Add a core";
  $("f-save").textContent = "Add core";
  $("f-cancel").hidden = true;
  clearForm();
  renderList();
}

function onSubmit(e) {
  e.preventDefault();
  if (!ready) return status("This browser can't save cores. Private browsing modes sometimes block it.");
  const f = readForm();
  const problems = [];
  if (!f.part) problems.push("Type what the part is.");
  if (f.charge === "" || !(toCents(f.charge) > 0)) problems.push("Type the core charge, such as 75.");
  $("f-error").textContent = problems.join(" ");
  field("part").setAttribute("aria-invalid", String(!f.part));
  field("charge").setAttribute("aria-invalid", String(!(toCents(f.charge) > 0)));
  if (problems.length) return (f.part ? field("charge") : field("part")).focus();
  f.charge = (toCents(f.charge) / 100).toFixed(2);
  if (f.credit !== "") f.credit = (toCents(f.credit) / 100).toFixed(2);
  if (editingId) {
    const old = cores.find((c) => c.id === editingId);
    const merged = withStatus({ ...old, ...f, date: f.date || old.date }, f.status || old.status, today());
    store(merged);
    stopEdit();
    status(`Saved the ${merged.part}.`);
  } else {
    const { status: _s, returnedOn: _r, creditedOn: _c, credit: _cr, memo: _m, ...fresh } = f;
    const core = newCore({ ...fresh, date: f.date || today() }, today(), newId());
    store(core);
    clearForm();
    field("part").focus();
    status(`Added the ${core.part}, ${money(toCents(core.charge))} core${core.supplier ? ` from ${core.supplier}` : ""}. The supplier and date stay filled in for the next one.`);
  }
}

function onStatusChange(e) {
  const sel = e.target.closest("select.core-status");
  if (!sel) return;
  const core = cores.find((c) => c.id === sel.dataset.id);
  if (!core) return;
  const next = withStatus(core, sel.value, today());
  store(next);
  const s = STATUSES[next.status];
  status(next.status === "credited"
    ? `${next.part}: credited ${money(toCents(next.credit))}. If the credit was short, press Edit and change the amount.`
    : `${next.part}: ${s.label.toLowerCase()}.`);
}

async function onListClick(e) {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const core = cores.find((c) => c.id === b.closest("tr").dataset.id);
  if (!core) return;
  if (b.dataset.act === "edit") startEdit(core);
  if (b.dataset.act === "delete") {
    if (!confirm(`Delete the ${core.part}${core.supplier ? ` from ${core.supplier}` : ""}? This can't be undone unless you have a backup.`)) return;
    cores = cores.filter((c) => c.id !== core.id);
    if (editingId === core.id) stopEdit();
    try { await remove("cores", core.id); } catch { /* already gone */ }
    render();
    status(`Deleted the ${core.part}.`);
  }
}

// ---- Return lists ----
function shopName() {
  const shop = readJson(INVOICE_KEY)?.shop;
  return shop && shop.name && shop.name !== INVOICE_SAMPLE_SHOP ? [shop.name, shop.phone].filter(Boolean).join(" \u00b7 ") : "";
}

function renderReturn() {
  const list = returnList(cores, returnSupplier);
  $("ret-shop").textContent = shopName();
  $("ret-h").textContent = `Cores to return to ${returnSupplier}`;
  $("ret-meta").textContent = `${plural(list.length, "core")} \u00b7 ${shortDate(today())}`;
  const body = $("ret-table").tBodies[0];
  body.textContent = "";
  for (const c of list) {
    const tr = body.insertRow();
    tr.insertCell().className = "ret-check";
    for (const [text, cls] of [[c.part, ""], [c.partNo, ""], [c.invoice, ""], [shortDate(c.date), ""], [money(toCents(c.charge)), "num"]]) {
      const td = tr.insertCell();
      td.textContent = text;
      if (cls) td.className = cls;
    }
  }
  $("ret-total").textContent = money(list.reduce((s, c) => s + toCents(c.charge), 0));
  $("ret-done").disabled = !list.length;
}

function openReturn(supplier) {
  returnSupplier = supplier;
  renderReturn();
  $("return-list").hidden = false;
  $("return-list").scrollIntoView({ block: "start" });
}

function closeReturn() {
  returnSupplier = null;
  $("return-list").hidden = true;
}

function markReturned() {
  const list = returnList(cores, returnSupplier);
  if (!list.length) return;
  for (const c of list) store(withStatus(c, "returned", today()));
  const supplier = returnSupplier;
  closeReturn();
  status(`Marked ${plural(list.length, "core")} returned to ${supplier}. Set each one to Credited when the credit shows up on the statement.`);
}

function printReturn() {
  document.body.classList.add("print-return");
  window.print();
}

function downloadCsv() {
  const blob = new Blob([toCsv(cores)], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `core-charges-${today()}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function init() {
  for (const [k, s] of Object.entries(STATUSES)) field("status").append(new Option(s.label, k));
  for (const [k, v] of Object.entries(VIEWS)) $("view").append(new Option(v.label, k));
  $("view").value = "open";
  $("flagDays").value = settings.flagDays;
  clearForm([]);
  $("core-form").addEventListener("submit", onSubmit);
  $("f-cancel").addEventListener("click", stopEdit);
  $("cores").addEventListener("change", onStatusChange);
  $("cores").addEventListener("click", onListClick);
  $("view").addEventListener("change", renderList);
  $("search").addEventListener("input", renderList);
  $("suppliers").addEventListener("click", (e) => {
    const b = e.target.closest('[data-act="return"]');
    if (b) openReturn(b.closest("tr").dataset.supplier);
  });
  $("ret-print").addEventListener("click", printReturn);
  $("ret-done").addEventListener("click", markReturned);
  $("ret-close").addEventListener("click", closeReturn);
  window.addEventListener("afterprint", () => document.body.classList.remove("print-return"));
  $("print-list").addEventListener("click", () => window.print());
  $("csv").addEventListener("click", downloadCsv);
  $("flagDays").addEventListener("input", () => {
    const n = Math.round(Number($("flagDays").value));
    if (!(n >= 1 && n <= 365)) return;
    settings.flagDays = n;
    saveSettings();
    render();
  });
  try {
    cores = await getAll("cores");
    ready = true;
  } catch {
    ready = false;
  }
  render();
}

init();
