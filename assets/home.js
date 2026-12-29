// Free Shop Tools: home page. Shows, under each everyday tool, where things stand in this
// browser: saved jobs and inspections, calls due, and money waiting on cores. Nothing is sent anywhere.
import { getAll } from "./db.js";
import { search, vehicleText } from "../tools/repair-invoice/jobs.js";
import { DOC_TYPES } from "../tools/repair-invoice/doc.js";
import { totals, money, DEFAULT_SETTINGS } from "../tools/core-tracker/cores.js";
import { counts, suggestions } from "../tools/follow-ups/followups.js";

const line = (key) => document.querySelector(`[data-status="${key}"]`);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function records(store) {
  try { return await getAll(store); } catch { return []; }
}

function show(key, parts, warn = false) {
  const el = line(key);
  if (!el || !parts.length) return;
  el.textContent = parts.join(" \u00b7 ");
  el.classList.toggle("is-warn", warn);
}

async function jobs() {
  const all = await records("jobs");
  if (!all.length) return;
  const last = search(all)[0];
  const name = `${(DOC_TYPES[last.type] || DOC_TYPES.estimate).label} ${last.number}`;
  show("jobs", [plural(all.length, "saved job"), `Last: ${name}${last.customer ? ` for ${last.customer}` : ""}`]);
}

async function inspections() {
  const all = await records("inspections");
  if (!all.length) return;
  const last = [...all].sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)))[0];
  const who = last.customer?.name || vehicleText(last.vehicle);
  show("inspections", [plural(all.length, "saved inspection"), ...(who ? [`Last: ${who}`] : [])]);
}

async function cores() {
  const all = await records("cores");
  if (!all.length) return;
  let flagDays = DEFAULT_SETTINGS.flagDays;
  try { flagDays = JSON.parse(localStorage.getItem("fst.coreTracker.v1") || "{}").flagDays || flagDays; } catch { /* default */ }
  const t = totals(all, today(), flagDays);
  if (!t.openCount) return show("cores", ["No cores waiting"]);
  const parts = [`${money(t.openCents)} waiting on ${plural(t.openCount, "core")}`];
  if (t.readyCount) parts.push(`${t.readyCount} ready to send back`);
  if (t.overdueCount) parts.push(`${t.overdueCount} overdue`);
  show("cores", parts, t.overdueCount > 0);
}

async function followups() {
  const [list, insp, saved] = await Promise.all([records("followups"), records("inspections"), records("jobs")]);
  let settings = {};
  try { settings = JSON.parse(localStorage.getItem("fst.followUps.v1") || "{}") || {}; } catch { /* default */ }
  const fresh = suggestions({ inspections: insp, jobs: saved, followups: list, dismissed: settings.dismissed || [], today: today(), settings }).length;
  if (!list.length && !fresh) return;
  const c = counts(list, today());
  const due = c.overdue + c.today;
  const parts = [due ? `${plural(due, "customer")} to call today` : "Nothing to call today"];
  if (c.overdue) parts.push(`${c.overdue} overdue`);
  if (fresh) parts.push(plural(fresh, "new suggestion"));
  show("followups", parts, c.overdue > 0);
}

jobs();
inspections();
followups();
cores();
