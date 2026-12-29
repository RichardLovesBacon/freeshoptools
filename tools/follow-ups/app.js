// Free Shop Tools: follow-up list. Follow-ups are kept in this browser's IndexedDB; saved
// inspections and jobs are read to suggest new ones, never changed.
import {
  DEFAULT_SETTINGS, STATUSES, VIEWS, GROUPS, SNOOZE, HOW, suggestions, fromSuggestion, fromForm, formProblem,
  logContact, snooze, setStatus, groupOf, listFollowups, counts, laterInvoice, messageText,
  telHref, smsHref, mailHref, estimateHandoff, daysBetween,
} from "./followups.js";
import { newId, vehicleText } from "../repair-invoice/jobs.js";
import { usDate } from "../inspection/inspect.js";
import { getAll, put, remove } from "../../assets/db.js";

const SETTINGS_KEY = "fst.followUps.v1";
const INVOICE_KEY = "fst.repairInvoice.v1";
const HANDOFF_KEY = "fst.meta.handoff";
const SUGGEST_SHOWN = 5;
const $ = (id) => document.getElementById(id);

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const shortDate = (iso) => usDate(iso).replace(new RegExp(`/${new Date().getFullYear()}$`), "");

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
}
const saved = readJson(SETTINGS_KEY) || {};
let settings = { ...DEFAULT_SETTINGS, ...saved, dismissed: Array.isArray(saved.dismissed) ? saved.dismissed : [] };
const saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* private mode */ } };
const shop = () => readJson(INVOICE_KEY)?.shop || {};

let followups = [];
let inspections = [];
let jobs = [];
let ready = false;
let editingId = null;
let showAllSuggestions = false;

function status(text) { $("status").textContent = text; }
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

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
function link(text, href, className, data = {}) {
  const a = el("a", className, text);
  a.href = href;
  Object.assign(a.dataset, data);
  return a;
}

// Updates the page right away; the database write finishes in the background.
async function store(f) {
  f.savedAt = new Date().toISOString();
  const i = followups.findIndex((x) => x.id === f.id);
  if (i >= 0) followups[i] = f; else followups.push(f);
  render();
  try {
    await put("followups", f);
  } catch {
    status("This browser couldn't save that follow-up. Check that it isn't in private mode.");
  }
}

const who = (f) => f.customer?.name || f.customer?.phone || "Customer";
const carText = (f) => [vehicleText(f.vehicle), f.vehicle?.plate].filter(Boolean).join(" \u00b7 ");

function itemList(items) {
  const ul = el("ul", "fu-items");
  for (const it of items) {
    const li = el("li");
    if (it.level === "now") li.append(el("i", "mk mk-now", "\u2717"), " ");
    else if (it.level === "soon") li.append(el("i", "mk mk-soon", "!"), " ");
    li.append(it.text);
    if (it.level) li.append(el("span", "sr-only", it.level === "now" ? " (needs attention now)" : " (needs attention soon)"));
    ul.append(li);
  }
  return ul;
}

// ---- Suggestions ----
function currentSuggestions() {
  return suggestions({ inspections, jobs, followups, dismissed: settings.dismissed, today: today(), settings });
}

function renderSuggestions() {
  const list = ready ? currentSuggestions() : [];
  $("suggest").hidden = !list.length;
  const box = $("sug-list");
  box.textContent = "";
  const shown = showAllSuggestions ? list : list.slice(0, SUGGEST_SHOWN);
  for (const s of shown) {
    const row = el("div", "fu-sug");
    row.dataset.key = s.key;
    const main = el("div", "fu-sug-main");
    const head = el("p", "fu-sug-head");
    head.append(el("b", "", s.customer.name || s.customer.phone));
    if (s.customer.name && s.customer.phone) head.append(" ", el("span", "fu-phone", s.customer.phone));
    main.append(head);
    main.append(el("p", "fu-meta", [vehicleText(s.vehicle), s.label].filter(Boolean).join(" \u00b7 ")));
    main.append(itemList(s.items));
    const side = el("div", "fu-sug-side");
    side.append(el("p", "fu-sug-due", `Call ${s.due <= today() ? "now" : `on ${shortDate(s.due)}`}`));
    const add = button("Add", { act: "add", key: s.key }, "btn btn-small btn-primary");
    const no = button("Not needed", { act: "dismiss", key: s.key }, "btn btn-small btn-quiet");
    for (const b of [add, no]) b.setAttribute("aria-label", `${b.textContent}: ${s.customer.name || s.customer.phone}, ${s.label}`);
    side.append(add, no);
    row.append(main, side);
    box.append(row);
  }
  const more = list.length - shown.length;
  $("sug-more").hidden = more <= 0;
  $("sug-more").textContent = `Show ${plural(more, "more suggestion")}`;
  $("sug-all").textContent = list.length > 1 ? `Add all ${list.length}` : "Add it";
  $("sug-none").textContent = list.length > 1 ? "Not needed, hide them all" : "Not needed";
}

function addSuggestion(key) {
  const s = currentSuggestions().find((x) => x.key === key);
  if (!s) return;
  const f = fromSuggestion(s, newId(), new Date().toISOString(), today());
  store(f);
  status(`Added ${who(f)}, to call ${f.due <= today() ? "now" : `on ${shortDate(f.due)}`}.`);
}

function dismiss(keys) {
  settings.dismissed = [...new Set([...settings.dismissed, ...keys])];
  saveSettings();
  render();
}

// ---- The list ----
function dueText(f, now) {
  const d = daysBetween(now, f.due);
  if (d < 0) return `${plural(-d, "day")} overdue`;
  if (d === 0) return "Due today";
  if (d === 1) return "Due tomorrow";
  return `Due ${shortDate(f.due)}`;
}

function card(f, now) {
  const art = el("article", `fu-card st-${f.status}`);
  art.dataset.id = f.id;
  const group = f.status === "open" ? groupOf(f, now) : "";
  if (group === "overdue") art.classList.add("is-overdue");
  if (group === "today") art.classList.add("is-today");

  const head = el("div", "fu-head");
  const name = el("h4", "", who(f));
  head.append(name);
  head.append(el("span", `fu-due${group === "overdue" ? " bad" : ""}`, f.status === "open" ? dueText(f, now) : STATUSES[f.status].label));
  art.append(head);
  const meta = [f.customer?.name && f.customer?.phone, carText(f), f.source].filter(Boolean).join(" \u00b7 ");
  if (meta) art.append(el("p", "fu-meta", meta));
  art.append(itemList(f.items || []));

  const contacts = (f.log || []).filter((l) => HOW[l.how]).slice(-3).map((l) => `${HOW[l.how]} ${shortDate(l.date)}`);
  if (contacts.length) art.append(el("p", "fu-log", contacts.join(" \u00b7 ")));
  if (f.notes) art.append(el("p", "fu-notes", f.notes));
  if (f.status === "open" || f.status === "booked") {
    const inv = laterInvoice(f, jobs);
    if (inv) art.append(el("p", "fu-hint", `Invoice ${inv.number} on ${shortDate(inv.date)} was for this vehicle. Was the work done then?`));
  }

  const acts = el("div", "fu-actions no-print");
  const reach = el("div", "fu-reach");
  const phone = f.customer?.phone, email = f.customer?.email;
  const body = messageText(f, shop(), settings.message);
  if (phone) {
    reach.append(link("Call", telHref(phone), "btn btn-primary btn-small", { how: "call" }));
    reach.append(link("Text", smsHref(phone, body), "btn btn-small", { how: "text" }));
  }
  if (email) reach.append(link("Email", mailHref(email, `Your ${vehicleText(f.vehicle) || "vehicle"}`, body), "btn btn-small", { how: "email" }));
  if (phone || email) reach.append(button("Copy message", { act: "copy" }, "btn btn-small btn-quiet"));
  for (const a of reach.querySelectorAll("a")) a.setAttribute("aria-label", `${a.textContent} ${who(f)}`);
  acts.append(reach);

  const next = el("div", "fu-next");
  if (f.status === "open") next.append(button("Booked", { act: "booked" }));
  if (f.status === "open" || f.status === "booked") {
    next.append(button("Done", { act: "done" }), button("Not interested", { act: "dropped" }));
    const sel = el("select", "fu-snooze");
    sel.dataset.act = "snooze";
    sel.setAttribute("aria-label", `Remind me again about ${who(f)}`);
    sel.append(new Option("Remind me again\u2026", ""));
    for (const [days, label] of SNOOZE) sel.append(new Option(`in ${label}`, String(days)));
    next.append(sel);
  } else {
    next.append(button("Put back on the list", { act: "reopen" }));
  }
  acts.append(next);

  const more = el("div", "fu-more");
  more.append(button("Start an estimate", { act: "estimate" }, "btn btn-small btn-quiet"),
    button("Edit", { act: "edit" }, "btn btn-small btn-quiet"), button("Delete", { act: "delete" }, "btn btn-small btn-quiet"));
  acts.append(more);
  for (const b of acts.querySelectorAll("button")) b.setAttribute("aria-label", `${b.textContent} ${who(f)}`);
  art.append(acts);
  return art;
}

function renderList() {
  const now = today();
  const view = $("view").value;
  const rows = listFollowups(followups, { view, query: $("search").value });
  const box = $("fu-list");
  box.textContent = "";
  if (view === "todo") {
    for (const [g, label] of Object.entries(GROUPS)) {
      const inGroup = rows.filter((f) => groupOf(f, now) === g);
      if (!inGroup.length) continue;
      const sec = el("section", `fu-group fu-group-${g}`);
      sec.append(el("h3", "", `${label} (${inGroup.length})`));
      for (const f of inGroup) sec.append(card(f, now));
      box.append(sec);
    }
  } else {
    for (const f of rows) box.append(card(f, now));
  }
  const q = $("search").value.trim();
  $("list-note").textContent = !ready ? "This browser can't save follow-ups. Private browsing modes sometimes block it."
    : !followups.length ? "Nothing to follow up yet. Suggestions appear above as you save inspections and estimates, or press + Add one."
    : !rows.length ? (q ? `Nothing matches \u201c${q}\u201d in ${VIEWS[view].label.toLowerCase()}.` : `Nothing in ${VIEWS[view].label.toLowerCase()}.`)
    : "";
  $("print-title").textContent = `${VIEWS[view].label}, ${usDate(now)}`;
}

function renderTiles() {
  const c = counts(followups, today());
  const now = c.overdue + c.today;
  $("t-now").textContent = String(now);
  $("t-now-sub").textContent = c.overdue ? `${c.overdue} overdue` : "due today";
  $("tile-now").classList.toggle("is-on", now > 0);
  $("t-week").textContent = String(c.week);
  $("t-later").textContent = String(c.later);
  $("t-booked").textContent = String(c.booked);
}

function render() {
  renderTiles();
  renderSuggestions();
  renderList();
}

// ---- Actions ----
const byId = (id) => followups.find((f) => f.id === id);

function onListClick(e) {
  const target = e.target.closest("[data-act], [data-how]");
  const art = e.target.closest(".fu-card");
  if (!target || !art) return;
  const f = byId(art.dataset.id);
  if (!f) return;
  const now = today();
  if (target.dataset.how) {
    // Let the link open the dialer, messages or email, and note that it happened.
    store(logContact(f, target.dataset.how, now));
    status(`${HOW[target.dataset.how]} ${who(f)}. When you know, mark it Booked, Done or Not interested, or pick when to try again.`);
    return;
  }
  const act = target.dataset.act;
  if (act === "snooze") return;
  if (act === "booked" || act === "done" || act === "dropped") {
    store(setStatus(f, act, now));
    status(`${who(f)}: ${STATUSES[act].label.toLowerCase()}.${act === "booked" ? " It's under Booked until you mark it done." : ""}`);
  } else if (act === "reopen") {
    store({ ...setStatus(f, "open", now), due: f.due < now ? now : f.due });
    status(`${who(f)} is back on the call list.`);
  } else if (act === "copy") {
    const text = messageText(f, shop(), settings.message);
    navigator.clipboard?.writeText(text).then(() => status("Message copied. Paste it into your texting app or email."),
      () => status(text));
  } else if (act === "estimate") {
    try { localStorage.setItem(HANDOFF_KEY, JSON.stringify(estimateHandoff(f))); } catch { return status("This browser couldn't pass the follow-up to the invoice maker."); }
    location.href = "../repair-invoice/";
  } else if (act === "edit") {
    openForm(f);
  } else if (act === "delete") {
    if (!confirm(`Delete the follow-up for ${who(f)}? This can't be undone, unless you have a backup.`)) return;
    followups = followups.filter((x) => x.id !== f.id);
    render();
    remove("followups", f.id).catch(() => status("This browser couldn't delete that follow-up."));
    status(`Deleted the follow-up for ${who(f)}.`);
  }
}

function onListChange(e) {
  if (e.target.dataset.act !== "snooze" || !e.target.value) return;
  const f = byId(e.target.closest(".fu-card").dataset.id);
  const days = Number(e.target.value);
  const next = snooze(f, days, today());
  store(next);
  status(`${who(f)}: we'll remind you on ${shortDate(next.due)}.`);
}

// ---- Add and edit ----
const FORM = ["name", "phone", "email", "year", "make", "model", "plate", "items", "due", "notes"];

function openForm(f = null) {
  editingId = f?.id || null;
  const values = f ? {
    ...f.customer, ...f.vehicle, items: (f.items || []).map((i) => i.text).join("\n"), due: f.due, notes: f.notes,
  } : { due: today() };
  for (const k of FORM) $(`f-${k}`).value = values[k] || "";
  $("form-title").textContent = f ? `Edit the follow-up for ${who(f)}` : "Add a follow-up";
  $("f-save").textContent = f ? "Save changes" : "Add follow-up";
  $("f-error").textContent = "";
  $("fu-form").hidden = false;
  $("add-open").hidden = true;
  $("f-name").focus();
  $("fu-form").scrollIntoView({ block: "nearest" });
}

function closeForm() {
  editingId = null;
  $("fu-form").hidden = true;
  $("add-open").hidden = false;
}

function onSubmit(e) {
  e.preventDefault();
  const form = Object.fromEntries(FORM.map((k) => [k, $(`f-${k}`).value]));
  const problem = formProblem(form);
  $("f-error").textContent = problem || "";
  if (problem) return;
  const now = today();
  const fresh = fromForm(form, editingId || newId(), new Date().toISOString(), now);
  if (editingId) {
    const old = byId(editingId);
    // Keep the item levels and history; take everything typed in the form.
    const levels = new Map((old.items || []).map((i) => [i.text, i.level]));
    store({ ...old, customer: fresh.customer, vehicle: { ...old.vehicle, ...fresh.vehicle }, items: fresh.items.map((i) => ({ ...i, level: levels.get(i.text) || "" })), due: fresh.due, notes: fresh.notes });
    status(`Saved the follow-up for ${who(fresh)}.`);
  } else {
    store(fresh);
    status(`Added ${who(fresh)}, to call ${fresh.due <= now ? "now" : `on ${shortDate(fresh.due)}`}.`);
  }
  closeForm();
}

// ---- Settings ----
function showSettings() {
  $("message").value = settings.message;
  for (const k of ["nowDays", "soonDays", "estimateDays"]) $(k).value = settings[k];
}

function onSettingsInput(e) {
  const k = e.target.id;
  if (k === "message") settings.message = e.target.value;
  else {
    const v = Number(e.target.value);
    if (e.target.value === "" || !Number.isInteger(v) || v < 0) return;
    settings[k] = v;
  }
  saveSettings();
  render();
}

// ---- Start ----
async function load() {
  try {
    [followups, inspections, jobs] = await Promise.all([getAll("followups"), getAll("inspections"), getAll("jobs")]);
    ready = true;
  } catch {
    ready = false;
  }
  render();
}

for (const [k, v] of Object.entries(VIEWS)) $("view").append(new Option(v.label, k));
showSettings();
$("view").addEventListener("change", renderList);
$("search").addEventListener("input", renderList);
$("fu-list").addEventListener("click", onListClick);
$("fu-list").addEventListener("change", onListChange);
$("sug-list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  if (b.dataset.act === "add") addSuggestion(b.dataset.key);
  else { dismiss([b.dataset.key]); status("Hidden. Show hidden suggestions again from the settings below."); }
});
$("sug-more").addEventListener("click", () => { showAllSuggestions = true; renderSuggestions(); });
$("sug-all").addEventListener("click", () => {
  const list = currentSuggestions();
  const stamp = new Date().toISOString();
  for (const s of list) store(fromSuggestion(s, newId(), stamp, today()));
  status(`Added ${plural(list.length, "follow-up")}.`);
});
$("sug-none").addEventListener("click", () => {
  const list = currentSuggestions();
  dismiss(list.map((s) => s.key));
  status(`Hid ${plural(list.length, "suggestion")}. Show them again from the settings below.`);
});
$("add-open").addEventListener("click", () => openForm());
$("f-cancel").addEventListener("click", closeForm);
$("fu-form").addEventListener("submit", onSubmit);
$("message").addEventListener("input", onSettingsInput);
for (const k of ["nowDays", "soonDays", "estimateDays"]) $(k).addEventListener("input", onSettingsInput);
$("message-reset").addEventListener("click", () => { settings.message = DEFAULT_SETTINGS.message; saveSettings(); showSettings(); render(); });
$("undismiss").addEventListener("click", () => {
  const n = settings.dismissed.length;
  settings.dismissed = [];
  saveSettings();
  render();
  status(n ? `${plural(n, "hidden suggestion")} can be suggested again.` : "No suggestions were hidden.");
});
$("print-list").addEventListener("click", () => window.print());
// Saved inspections and jobs may change in another tab: look again when coming back.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") load(); });
load();
