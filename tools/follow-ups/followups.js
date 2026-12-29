// Free Shop Tools: follow-up list logic. No DOM or storage code, so it can be unit tested.
//
// A follow-up is a customer and vehicle to get back in touch with about work they didn't have
// done: Soon and Now items from an inspection, or an estimate they didn't approve, or approved
// only part of. The page keeps follow-ups in IndexedDB ("followups") and suggests new ones from
// the saved inspections and jobs, which it reads but never changes.
import { summary as inspectionSummary, usDate } from "../inspection/inspect.js";
import { vehicleText } from "../repair-invoice/jobs.js";

export const DEFAULT_SETTINGS = {
  nowDays: 3,        // Now items the customer didn't have done: call again soon
  soonDays: 90,      // Soon items: about when they'll be due
  estimateDays: 2,   // an estimate nobody approved
  lookbackDays: 365, // older inspections and estimates aren't suggested
  message: "Hi {name}, it's {shop}. When your {vehicle} was in on {date}, we noted {items}. Would you like to get that booked in? Reply to this text or give us a call.",
};

export const STATUSES = {
  open: { label: "To call" },
  booked: { label: "Booked" },
  done: { label: "Done" },
  dropped: { label: "Not interested" },
};

export const VIEWS = {
  todo: { label: "To call" },
  booked: { label: "Booked" },
  closed: { label: "Done or not interested" },
  all: { label: "All follow-ups" },
};

export const GROUPS = {
  overdue: "Overdue",
  today: "Today",
  week: "This week",
  later: "Later",
};

// "Remind me again in" choices, in days.
export const SNOOZE = [[3, "3 days"], [7, "1 week"], [14, "2 weeks"], [30, "1 month"], [90, "3 months"], [180, "6 months"]];

// ---- Dates (ISO "YYYY-MM-DD", read as calendar days with no time zone) ----
const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const dayNumber = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};
export function addDays(iso, n) {
  const t = new Date((dayNumber(iso) + n) * 86400000);
  return t.toISOString().slice(0, 10);
}
export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

// ---- Vehicles ----
const clean = (s) => String(s || "").trim();
const lower = (s) => clean(s).toLowerCase();

// Two records are the same vehicle when their VINs match, or, without VINs, their plates, or,
// without either, the same customer with the same year, make and model.
export function sameVehicle(a, b) {
  const va = a.vehicle || {}, vb = b.vehicle || {};
  const vinA = clean(va.vin).toUpperCase(), vinB = clean(vb.vin).toUpperCase();
  if (vinA && vinB) return vinA === vinB;
  const plateA = clean(va.plate).toUpperCase().replace(/[\s-]/g, ""), plateB = clean(vb.plate).toUpperCase().replace(/[\s-]/g, "");
  if (plateA && plateB) return plateA === plateB;
  const who = (r) => lower(r.customer?.name) || clean(r.customer?.phone).replace(/\D/g, "");
  const car = (v) => lower(vehicleText(v));
  return !!who(a) && who(a) === who(b) && !!car(va) && car(va) === car(vb);
}

const contactOf = (c = {}) => ({ name: clean(c.name), phone: clean(c.phone), email: clean(c.email) });
const vehicleOf = (v = {}) => ({ year: clean(v.year), make: clean(v.make), model: clean(v.model), plate: clean(v.plate), vin: clean(v.vin) });
const reachable = (c) => !!(c.phone || c.email);

// ---- Items ----
// Estimate lines from an inspection end in "(needs attention now)" or "(needs attention soon)".
const LEVEL_TAG = /\s*\(needs attention (now|soon)\)\s*$/i;
export function itemFromLine(desc) {
  const m = clean(desc).match(LEVEL_TAG);
  return { text: clean(desc).replace(LEVEL_TAG, ""), level: m ? m[1].toLowerCase() : "" };
}
const norm = (s) => lower(s).replace(LEVEL_TAG, "").replace(/[^a-z0-9]+/g, " ").trim();

const invoices = (jobs) => jobs.filter((j) => j.type === "invoice");
const laborLines = (job) => (job.lines || []).filter((l) => l.type === "labor" && clean(l.desc));

// Invoice lines on or after a date for the same vehicle, normalized, to tell what was done.
function doneText(record, date, jobs) {
  return invoices(jobs)
    .filter((j) => isIso(j.date) && j.date >= date && sameVehicle(j, record))
    .flatMap((j) => (j.lines || []).map((l) => norm(l.desc)))
    .filter(Boolean);
}

// The Soon and Now items of an inspection that no invoice since then shows were done. An item
// counts as done when an invoice line for the vehicle starts with its name, as the lines the
// inspection hands to the invoice maker do.
export function inspectionItems(insp, jobs = []) {
  const done = doneText(insp, insp.date, jobs);
  return inspectionSummary(insp).flagged
    .filter((r) => !done.some((d) => d.startsWith(norm(r.label))))
    .map((r) => ({ text: r.note ? `${r.label} (${r.note})` : r.label, level: r.status }));
}

// What's left of an estimate: every labor line when it never became an invoice, or the labor
// lines missing from its invoice when only part of it was approved.
export function estimateItems(est, jobs = []) {
  const inv = invoices(jobs).filter((j) => j.fromId === est.id || (clean(j.number) && j.number === est.number));
  const lines = laborLines(est);
  if (!inv.length) return { approved: false, items: lines.map((l) => itemFromLine(l.desc)) };
  const onInvoice = new Set(inv.flatMap((j) => (j.lines || []).map((l) => norm(l.desc))));
  return { approved: true, items: lines.filter((l) => !onInvoice.has(norm(l.desc))).map((l) => itemFromLine(l.desc)) };
}

export const sourceKey = (kind, id) => `${kind === "inspection" ? "insp" : "est"}:${id}`;

// New follow-ups worth adding, soonest due first. Each source (an inspection or an estimate)
// is suggested once: never again after it's added or dismissed.
export function suggestions({ inspections = [], jobs = [], followups = [], dismissed = [], today, settings = DEFAULT_SETTINGS }) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const taken = new Set([...followups.map((f) => f.sourceKey).filter(Boolean), ...dismissed]);
  const recent = (date) => isIso(date) && date <= today && daysBetween(date, today) <= s.lookbackDays;
  const out = [];

  for (const insp of inspections) {
    const key = sourceKey("inspection", insp.id);
    if (taken.has(key) || !recent(insp.date)) continue;
    // A newer inspection of the same vehicle replaces this one.
    if (inspections.some((o) => o !== insp && isIso(o.date) && (o.date > insp.date || (o.date === insp.date && String(o.savedAt) > String(insp.savedAt))) && sameVehicle(o, insp))) continue;
    const customer = contactOf(insp.customer);
    if (!reachable(customer)) continue;
    const items = inspectionItems(insp, jobs);
    if (!items.length) continue;
    const due = addDays(insp.date, items.some((i) => i.level === "now") ? s.nowDays : s.soonDays);
    out.push({ key, kind: "inspection", sourceId: insp.id, date: insp.date, label: `Inspection ${usDate(insp.date)}`, customer, vehicle: vehicleOf(insp.vehicle), items, due });
  }

  for (const est of jobs.filter((j) => j.type === "estimate")) {
    const key = sourceKey("estimate", est.id);
    if (taken.has(key) || !recent(est.date)) continue;
    const customer = contactOf(est.customer);
    if (!reachable(customer)) continue;
    const { approved, items } = estimateItems(est, jobs);
    if (!items.length) continue;
    // An estimate never approved gets a day or two first: it may still be approved.
    if (!approved && daysBetween(est.date, today) < 1) continue;
    // An estimate made from an inspection is covered by that inspection's suggestion.
    const fromInspection = /^Found on multi-point inspection/.test(clean(est.concern))
      && inspections.some((i) => isIso(i.date) && i.date <= est.date && daysBetween(i.date, est.date) <= 14 && sameVehicle(i, est));
    if (fromInspection) continue;
    const due = addDays(est.date, approved && items.every((i) => i.level === "soon") ? s.soonDays : s.estimateDays);
    const label = `${approved ? "Declined on estimate" : "Estimate not approved"} ${clean(est.number)}`.trim();
    out.push({ key, kind: "estimate", sourceId: est.id, date: est.date, label, customer, vehicle: vehicleOf(est.vehicle), items, due });
  }
  return out.sort((a, b) => a.due.localeCompare(b.due) || a.date.localeCompare(b.date));
}

// ---- Follow-up records ----
// A suggestion added after its date is due today: overdue means a call you planned and missed.
export function fromSuggestion(sug, id, now, today = sug.due) {
  return {
    id,
    sourceKey: sug.key,
    source: sug.label,
    sourceDate: sug.date,
    customer: { ...sug.customer },
    vehicle: { ...sug.vehicle },
    items: sug.items.map((i) => ({ ...i })),
    due: sug.due < today ? today : sug.due,
    status: "open",
    notes: "",
    log: [],
    created: now,
  };
}

// One from the form. items is the text box: one item per line.
export function fromForm(form, id, now, today) {
  return {
    id,
    sourceKey: null,
    source: "",
    sourceDate: today,
    customer: contactOf(form),
    vehicle: vehicleOf(form),
    items: String(form.items || "").split(/\n+/).map(clean).filter(Boolean).map((text) => ({ text, level: "" })),
    due: isIso(form.due) ? form.due : today,
    status: "open",
    notes: clean(form.notes),
    log: [],
    created: now,
  };
}

// The form's problem, or null.
export function formProblem(form) {
  if (!clean(form.name) && !clean(form.phone)) return "Type the customer's name or phone number.";
  if (!clean(form.phone) && !clean(form.email)) return "Add a phone number or email, so there's a way to get in touch.";
  if (!String(form.items || "").trim()) return "Say what to follow up about, such as rear brakes.";
  return null;
}

export const HOW = { call: "Called", text: "Texted", email: "Emailed" };

export function logContact(f, how, today) {
  return { ...f, log: [...(f.log || []), { date: today, how }] };
}
export function snooze(f, days, today) {
  return { ...f, due: addDays(today, days), status: "open" };
}
export function setStatus(f, status, today) {
  return { ...f, status, log: [...(f.log || []), { date: today, how: status }] };
}
export const lastContact = (f) => [...(f.log || [])].reverse().find((l) => HOW[l.how]) || null;

export function groupOf(f, today) {
  if (f.due < today) return "overdue";
  if (f.due === today) return "today";
  if (daysBetween(today, f.due) <= 7) return "week";
  return "later";
}

const searchText = (f) => [f.customer?.name, f.customer?.phone, f.customer?.email, vehicleText(f.vehicle), f.vehicle?.plate,
  f.vehicle?.vin, f.source, f.notes, ...(f.items || []).map((i) => i.text)].join(" ").toLowerCase();
const digits = (s) => String(s || "").replace(/\D/g, "");

// The follow-ups for a view, in order: to call by due date, the others newest first.
export function listFollowups(list, { view = "todo", query = "" } = {}) {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const inView = {
    todo: (f) => f.status === "open",
    booked: (f) => f.status === "booked",
    closed: (f) => f.status === "done" || f.status === "dropped",
    all: () => true,
  }[view] || (() => true);
  return list
    .filter(inView)
    .filter((f) => words.every((w) => searchText(f).includes(w) || (digits(w).length >= 3 && digits(w) === w && digits(f.customer?.phone).includes(w))))
    .sort(view === "todo"
      ? (a, b) => a.due.localeCompare(b.due) || String(a.created).localeCompare(String(b.created))
      : (a, b) => String(b.savedAt || b.created).localeCompare(String(a.savedAt || a.created)));
}

export function counts(list, today) {
  const open = list.filter((f) => f.status === "open");
  const g = (name) => open.filter((f) => groupOf(f, today) === name).length;
  return { overdue: g("overdue"), today: g("today"), week: g("week"), later: g("later"), booked: list.filter((f) => f.status === "booked").length };
}

// A later invoice for the same vehicle suggests the work may have been done.
export function laterInvoice(f, jobs) {
  const after = f.sourceDate || "";
  return invoices(jobs)
    .filter((j) => isIso(j.date) && j.date > after && sameVehicle(j, f))
    .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}

// ---- Getting in touch ----
// "Rear brake pads" reads better mid-sentence as "rear brake pads"; "CV boots" stays as it is.
const midSentence = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
function listText(items) {
  const t = items.map((i) => midSentence(i.text));
  return t.length <= 1 ? t.join("") : `${t.slice(0, -1).join(", ")} and ${t[t.length - 1]}`;
}

export function messageText(f, shop = {}, template = DEFAULT_SETTINGS.message) {
  const first = clean(f.customer?.name).split(/\s+/)[0] || "there";
  const shopName = clean(shop.name) && shop.name !== "Your Shop Name" ? clean(shop.name) : "the shop";
  const values = {
    name: first,
    shop: shopName,
    vehicle: vehicleText(f.vehicle) || "vehicle",
    date: isIso(f.sourceDate) ? usDate(f.sourceDate).replace(/\/\d{4}$/, "") : "your last visit",
    items: listText(f.items || []) || "some work",
    phone: clean(shop.phone),
  };
  return String(template || DEFAULT_SETTINGS.message).replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m));
}

const dialable = (phone) => {
  const p = clean(phone);
  return (p.startsWith("+") ? "+" : "") + p.replace(/\D/g, "");
};
export const telHref = (phone) => `tel:${dialable(phone)}`;
// "?&body=" works on both iPhone and Android messaging apps.
export const smsHref = (phone, body) => `sms:${dialable(phone)}?&body=${encodeURIComponent(body)}`;
export const mailHref = (email, subject, body) =>
  `mailto:${encodeURIComponent(clean(email))}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

// What the invoice maker needs to start an estimate for this follow-up.
export function estimateHandoff(f) {
  return {
    kind: "estimate",
    from: "follow-up",
    customer: { name: f.customer?.name || "", phone: f.customer?.phone || "", email: f.customer?.email || "" },
    vehicle: { ...f.vehicle },
    concern: `Follow-up on work noted ${isIso(f.sourceDate) ? usDate(f.sourceDate) : "earlier"}.`,
    lines: (f.items || []).map((i) => ({ type: "labor", desc: i.text, partNo: "", qty: "1.0", price: "" })),
  };
}
