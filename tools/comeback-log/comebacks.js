// Free Shop Tools: comeback log logic. No DOM or storage code, so it can be unit tested.
//
// A comeback is a car back for the same problem after the shop worked on it. Logging each one,
// with what caused it and what it cost to put right, shows whether comebacks come from one
// kind of job, one tech or one parts supplier. Some returns aren't the shop's fault (a new,
// unrelated problem, or work the customer turned down), so they're logged but not counted.
// Dates are ISO "YYYY-MM-DD". Money is whole cents.

export const STORE_KEY = "fst.comebacks.v1";

export const CAUSES = {
  workmanship: { label: "Workmanship", hint: "something wasn't done right", counts: true },
  part: { label: "Part failed", hint: "a new part was faulty or failed early", counts: true },
  diagnosis: { label: "Misdiagnosis", hint: "the first repair didn't fix the problem", counts: true },
  other: { label: "Other shop cause", hint: "missed in the inspection, wrong info given, and so on", counts: true },
  declined: { label: "Declined work", hint: "the customer turned down what we recommended", counts: false },
  unrelated: { label: "Not a comeback", hint: "a new problem, unrelated to our work", counts: false },
};

export const STATUSES = { open: "Being fixed", closed: "Fixed" };

export const PERIODS = {
  month: "This month",
  last: "Last month",
  quarter: "Last 90 days",
  year: "This year",
  all: "Everything",
};

export const DEFAULT_SETTINGS = { hourValue: "" };

const clean = (s) => String(s ?? "").trim();
const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const dayNumber = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
export const daysBetween = (a, b) => (isIso(a) && isIso(b) ? dayNumber(b) - dayNumber(a) : null);
const addDays = (iso, n) => new Date((dayNumber(iso) + n) * 86400000).toISOString().slice(0, 10);

export function toCents(value) {
  const t = clean(value).replace(/[$,\s]/g, "");
  if (!t) return 0;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

export function hours(value) {
  const n = Number(clean(value).replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function money(cents) {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}$${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

export const usDate = (iso) => {
  if (!isIso(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${m}/${d}/${y}`;
};

export function newComeback(fields, today, id) {
  return {
    id, date: today, origDate: "", ro: "", vehicle: "", customer: "",
    repair: "", concern: "", cause: "workmanship", tech: "",
    hours: "", parts: "", other: "", recovered: "",
    status: "open", notes: "",
    ...fields,
  };
}

export function load(raw) {
  let data = null;
  try { data = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { data = null; }
  const items = Array.isArray(data?.items) ? data.items.filter((c) => c && c.id && isIso(c.date)) : [];
  return { items, settings: { ...DEFAULT_SETTINGS, ...(data?.settings || {}) } };
}

export const counts = (c) => !!CAUSES[c.cause]?.counts;

// What a comeback cost the shop: the hours to redo it at the shop's hourly value, the parts
// and anything else (a tow, a rental), less what a supplier paid back on a warranty claim.
export function cost(c, hourValue) {
  const time = Math.round(hours(c.hours) * toCents(hourValue));
  return Math.max(0, time + toCents(c.parts) + toCents(c.other) - toCents(c.recovered));
}

export function daysAfter(c) {
  const d = daysBetween(c.origDate, c.date);
  return d !== null && d >= 0 ? d : null;
}

// The first and last day of a period, counting back from today.
export function range(period, today) {
  const [y, m] = today.split("-").map(Number);
  const first = (yy, mm) => `${yy}-${String(mm).padStart(2, "0")}-01`;
  if (period === "month") return { from: first(y, m), to: today };
  if (period === "last") {
    const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1;
    return { from: first(ly, lm), to: addDays(first(y, m), -1) };
  }
  if (period === "quarter") return { from: addDays(today, -89), to: today };
  if (period === "year") return { from: `${y}-01-01`, to: today };
  return { from: "0000-01-01", to: "9999-12-31" };
}

export function inRange(items, { from, to }) {
  return items.filter((c) => c.date >= from && c.date <= to);
}

function tally(list, key, hourValue) {
  const map = new Map();
  for (const c of list) {
    const k = key(c);
    const row = map.get(k) || { key: k, count: 0, cost: 0, hours: 0 };
    row.count++;
    row.cost += cost(c, hourValue);
    row.hours += hours(c.hours);
    map.set(k, row);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.cost - a.cost || String(a.key).localeCompare(String(b.key)));
}

// The numbers for a period. The comeback rate needs the number of repair orders in the period.
export function summary(items, { from, to, hourValue = "", roCount = "" }) {
  const list = inRange(items, { from, to });
  const real = list.filter(counts);
  const ros = Math.round(Number(clean(roCount)));
  const after = real.map(daysAfter).filter((d) => d !== null);
  return {
    count: real.length,
    notCounted: list.length - real.length,
    open: list.filter((c) => c.status === "open").length,
    hours: real.reduce((s, c) => s + hours(c.hours), 0),
    cost: real.reduce((s, c) => s + cost(c, hourValue), 0),
    recovered: real.reduce((s, c) => s + toCents(c.recovered), 0),
    rate: ros > 0 ? Math.round((real.length / ros) * 1000) / 10 : null,
    avgDays: after.length ? Math.round(after.reduce((s, d) => s + d, 0) / after.length) : null,
    byCause: tally(real, (c) => c.cause, hourValue),
    byTech: tally(real, (c) => clean(c.tech) || "No tech named", hourValue),
  };
}

// Newest first, with a search over the words a counter person would remember.
export function listItems(items, { query = "", period = "all", today, cause = "" } = {}) {
  const r = range(period, today);
  const q = clean(query).toLowerCase();
  return inRange(items, r)
    .filter((c) => !cause || c.cause === cause)
    .filter((c) => !q || [c.vehicle, c.customer, c.ro, c.repair, c.concern, c.tech, c.notes].some((v) => clean(v).toLowerCase().includes(q)))
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.savedAt || "").localeCompare(String(a.savedAt || "")));
}

const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

export function toCsv(items, hourValue) {
  const head = ["Came back", "Original repair date", "Days later", "RO", "Vehicle", "Customer", "Original repair", "Concern now", "Cause", "Counts as a comeback", "Tech", "Hours to fix", "Parts", "Other cost", "Recovered", "Cost to the shop", "Status", "Notes"];
  const rows = items.map((c) => [
    c.date, c.origDate, daysAfter(c) ?? "", c.ro, c.vehicle, c.customer, c.repair, c.concern,
    CAUSES[c.cause]?.label || c.cause, counts(c) ? "Yes" : "No", c.tech, clean(c.hours),
    (toCents(c.parts) / 100).toFixed(2), (toCents(c.other) / 100).toFixed(2), (toCents(c.recovered) / 100).toFixed(2),
    (cost(c, hourValue) / 100).toFixed(2), STATUSES[c.status] || c.status, c.notes,
  ]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}
