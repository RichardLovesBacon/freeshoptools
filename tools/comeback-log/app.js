// Free Shop Tools: comeback tracker. Every comeback is kept in this browser's localStorage.
import {
  STORE_KEY, CAUSES, STATUSES, PERIODS, load, newComeback, cost, daysAfter, range, summary, listItems, toCsv, money, usDate,
} from "./comebacks.js";

const $ = (id) => document.getElementById(id);
const FIELDS = ["date", "origDate", "ro", "tech", "vehicle", "customer", "repair", "concern", "hours", "parts", "other", "recovered", "status", "notes"];
const INVOICE_KEY = "fst.repairInvoice.v1";
let state = load(localStorage.getItem(STORE_KEY));
let editingId = null;

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch {
    status("This browser couldn't save that. Check that it isn't in private mode.");
  }
}

function status(text) { $("status").textContent = text; }

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined && text !== "") e.textContent = text;
  return e;
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const fmtHours = (h) => String(Math.round(h * 10) / 10);
const period = () => $("period").value;
// The repair order count belongs to the period it was typed for.
const roFor = (p) => state.settings.ros?.[p] ?? "";

// The labor rate from the invoice maker, the first time, as the value of an hour.
function startingHourValue() {
  if (state.settings.hourValue !== "") return;
  try {
    const lines = JSON.parse(localStorage.getItem(INVOICE_KEY) || "null")?.lines || [];
    const rate = lines.find((l) => l.type === "labor" && Number(l.price) > 0)?.price;
    if (rate) state.settings.hourValue = String(rate);
  } catch { /* none */ }
}

function render() {
  const p = period();
  const r = range(p, today());
  const hv = state.settings.hourValue;
  const s = summary(state.items, { ...r, hourValue: hv, roCount: roFor(p) });

  $("t-count").textContent = String(s.count);
  $("t-count-sub").textContent = [s.open ? `${s.open} being fixed` : "", s.notCounted ? `${s.notCounted} not counted` : ""].filter(Boolean).join(", ") || PERIODS[p].toLowerCase();
  $("t-rate").textContent = s.rate === null ? "\u2013" : `${s.rate}%`;
  $("t-rate-sub").textContent = s.rate === null ? "type your repair order count below" : `of ${roFor(p)} repair orders`;
  $("t-cost").textContent = money(s.cost);
  $("t-cost-sub").textContent = `${fmtHours(s.hours)} hours${s.recovered ? `, ${money(s.recovered)} paid back` : ""}`;
  $("tile-cost").classList.toggle("is-on", s.cost > 0);
  $("t-days").textContent = s.avgDays === null ? "\u2013" : String(s.avgDays);

  const fillTally = (id, rows, label) => {
    const body = $(id).tBodies[0];
    body.textContent = "";
    if (!rows.length) {
      const td = body.insertRow().insertCell();
      td.colSpan = 4;
      td.className = "note";
      td.textContent = "None in this period.";
    }
    for (const row of rows) {
      const tr = body.insertRow();
      const th = el("th", "", label(row.key));
      th.scope = "row";
      tr.append(th);
      for (const v of [String(row.count), fmtHours(row.hours), money(row.cost)]) {
        const td = tr.insertCell();
        td.className = "num";
        td.textContent = v;
      }
    }
  };
  fillTally("by-cause", s.byCause, (k) => CAUSES[k]?.label || k);
  fillTally("by-tech", s.byTech, (k) => k);
  $("not-counted").textContent = s.notCounted ? `${plural(s.notCounted, "return")} logged as declined work or not a comeback, not counted here.` : "";

  const rows = listItems(state.items, { query: $("search").value, period: p, today: today() });
  const body = $("list").tBodies[0];
  body.textContent = "";
  for (const c of rows) {
    const tr = body.insertRow();
    tr.dataset.id = c.id;
    if (!CAUSES[c.cause]?.counts) tr.className = "cb-not";
    if (c.id === editingId) tr.classList.add("is-open");
    const d = tr.insertCell();
    d.append(el("span", "", usDate(c.date)));
    const after = daysAfter(c);
    if (after !== null) d.append(el("small", "", `${plural(after, "day")} after`));
    const v = tr.insertCell();
    v.append(el("b", "", c.vehicle || c.customer || "Vehicle"));
    const meta = [c.vehicle ? c.customer : "", c.ro ? `RO ${c.ro}` : ""].filter(Boolean).join(", ");
    if (meta) v.append(el("small", "", meta));
    const w = tr.insertCell();
    if (c.repair) w.append(el("span", "", c.repair));
    if (c.concern) w.append(el("small", "", `Now: ${c.concern}`));
    if (c.notes) w.append(el("small", "core-notes", c.notes));
    const cause = tr.insertCell();
    cause.append(el("span", `cb-cause cause-${c.cause}`, CAUSES[c.cause]?.label || c.cause));
    if (c.tech) cause.append(el("small", "", c.tech));
    if (c.status === "open") cause.append(el("small", "bad", STATUSES.open));
    const money_ = tr.insertCell();
    money_.className = "num";
    money_.textContent = CAUSES[c.cause]?.counts ? money(cost(c, state.settings.hourValue)) : "";
    const act = tr.insertCell();
    act.className = "no-print";
    const b = el("button", "btn btn-small", "Edit");
    b.type = "button";
    b.dataset.act = "edit";
    act.append(b);
  }
  $("list-note").textContent = rows.length
    ? `${plural(rows.length, "entry", "entries")} in ${PERIODS[p].toLowerCase()}.`
    : state.items.length ? "Nothing matches in this period." : "No comebacks logged yet. That's the goal.";

  const techs = [...new Set(state.items.map((c) => (c.tech || "").trim()).filter(Boolean))].sort();
  $("tech-list").textContent = "";
  for (const t of techs) $("tech-list").append(new Option(t));
  if (document.activeElement !== $("roCount")) $("roCount").value = roFor(p);
  if (document.activeElement !== $("hourValue")) $("hourValue").value = state.settings.hourValue;
}

function renderCauses(selected) {
  const box = $("causes");
  box.textContent = "";
  for (const [k, c] of Object.entries(CAUSES)) {
    const label = el("label", `cb-cause-opt${c.counts ? "" : " is-free"}`);
    const r = el("input");
    r.type = "radio";
    r.name = "cause";
    r.value = k;
    r.checked = k === selected;
    label.append(r);
    const text = el("span");
    text.append(el("b", "", c.label), el("small", "", c.hint));
    label.append(text);
    box.append(label);
  }
}

function openForm(c) {
  editingId = c?.id ?? null;
  $("entry").hidden = false;
  $("entry-h").textContent = c ? "Edit the comeback" : "Log a comeback";
  $("f-delete").hidden = !c;
  $("f-error").textContent = "";
  const base = c || newComeback({}, today(), "");
  for (const f of FIELDS) $(`f-${f}`).value = base[f] ?? "";
  renderCauses(base.cause);
  render();
  $("entry").scrollIntoView({ block: "nearest" });
  $("f-vehicle").focus();
}

function closeForm() {
  editingId = null;
  $("entry").hidden = true;
  render();
}

const newId = () => `cb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function onSave(e) {
  e.preventDefault();
  const fields = Object.fromEntries(FIELDS.map((f) => [f, $(`f-${f}`).value.trim()]));
  fields.cause = document.querySelector('input[name="cause"]:checked')?.value || "workmanship";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.date)) {
    $("f-error").textContent = "Pick the day the car came back.";
    return $("f-date").focus();
  }
  if (!fields.vehicle && !fields.customer && !fields.ro) {
    $("f-error").textContent = "Type the vehicle, the customer or the RO, so you can find it later.";
    return $("f-vehicle").focus();
  }
  if (fields.origDate && fields.origDate > fields.date) {
    $("f-error").textContent = "The original repair date is after the day it came back. Check the dates.";
    return $("f-origDate").focus();
  }
  const savedAt = new Date().toISOString();
  if (editingId) {
    state.items = state.items.map((c) => (c.id === editingId ? { ...c, ...fields, savedAt } : c));
  } else {
    state.items.push({ ...newComeback(fields, today(), newId()), savedAt });
  }
  save();
  status(editingId ? "Saved the changes." : `Logged the comeback${fields.vehicle ? ` on the ${fields.vehicle}` : ""}.`);
  // A new entry from an earlier month shows up even if the list was on this month.
  if (range(period(), today()).from > fields.date) $("period").value = "all";
  closeForm();
}

function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function init() {
  for (const [k, label] of Object.entries(PERIODS)) $("period").append(new Option(label, k));
  for (const [k, label] of Object.entries(STATUSES)) $("f-status").append(new Option(label, k));
  startingHourValue();
  $("period").value = "month";

  $("add").addEventListener("click", () => openForm(null));
  $("f-cancel").addEventListener("click", closeForm);
  $("cb-form").addEventListener("submit", onSave);
  $("f-delete").addEventListener("click", () => {
    if (!editingId || !confirm("Delete this comeback? This can't be undone, unless you have a backup.")) return;
    state.items = state.items.filter((c) => c.id !== editingId);
    save();
    status("Deleted.");
    closeForm();
  });
  $("list").addEventListener("click", (e) => {
    if (!e.target.closest('[data-act="edit"]')) return;
    const c = state.items.find((x) => x.id === e.target.closest("tr").dataset.id);
    if (c) openForm(c);
  });
  $("period").addEventListener("change", render);
  $("search").addEventListener("input", render);
  $("hourValue").addEventListener("input", () => { state.settings.hourValue = $("hourValue").value.trim(); save(); render(); });
  $("roCount").addEventListener("input", () => {
    state.settings.ros = { ...(state.settings.ros || {}), [period()]: $("roCount").value.trim() };
    save();
    render();
  });
  $("csv").addEventListener("click", () => {
    const rows = listItems(state.items, { period: period(), today: today() });
    download(`comebacks-${period()}-${today()}.csv`, toCsv(rows, state.settings.hourValue));
  });
  $("print").addEventListener("click", () => window.print());
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("entry").hidden) closeForm(); });
  render();
}

init();
