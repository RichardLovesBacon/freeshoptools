// Free Shop Tools: tech hours log logic. No DOM or storage code, so it can be unit tested.
//
// For each tech and day the shop writes down two numbers: flag hours (the labor hours billed
// on the jobs the tech finished) and clock hours (the hours the tech was at work and paid for).
// Flag hours divided by clock hours is tech productivity, as in the shop KPI calculator.
// Dates are ISO "YYYY-MM-DD" calendar days with no time zone.

export const STORE_KEY = "fst.techHours.v1";
export const DEFAULT_SETTINGS = { weekStart: 1, overtimeAfter: 40 };
export const WEEK_STARTS = [[1, "Monday"], [0, "Sunday"], [6, "Saturday"]];
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const clean = (s) => String(s ?? "").trim();
const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));
const dayNumber = (iso) => { const [y, m, d] = iso.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const fromDay = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
export const addDays = (iso, n) => fromDay(dayNumber(iso) + n);
export const weekday = (iso) => new Date(dayNumber(iso) * 86400000).getUTCDay();

// "7.5", "7,5", "7:30" (hours and minutes) or "7h 30m" as hours, or null. Blank is null too.
export function parseHours(text) {
  const t = clean(text).toLowerCase();
  if (!t) return null;
  let m = t.match(/^(\d{1,2}):([0-5]\d)$/);
  if (m) return Number(m[1]) + Number(m[2]) / 60;
  m = t.match(/^(\d{1,2})\s*h(?:rs?)?\s*(?:(\d{1,2})\s*m(?:in)?)?$/);
  if (m) return Number(m[1]) + Number(m[2] || 0) / 60;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n <= 48 ? n : null;
}

// Hours to show: up to two decimals, no trailing zeros. 7.5 is "7.5", 8 is "8", 7.333 is "7.33".
export function hrs(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  return String(Math.round(n * 100) / 100);
}

export const pct = (flag, clock) => (clock > 0 ? Math.round((flag / clock) * 1000) / 10 : null);

export function load(raw) {
  let data = null;
  try { data = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { data = null; }
  const techs = Array.isArray(data?.techs) ? data.techs.filter((t) => t && t.id && clean(t.name)) : [];
  const days = data?.days && typeof data.days === "object" ? data.days : {};
  return { techs, days, settings: { ...DEFAULT_SETTINGS, ...(data?.settings || {}) } };
}

export function weekOf(iso, weekStart = DEFAULT_SETTINGS.weekStart) {
  const back = (weekday(iso) - weekStart + 7) % 7;
  const first = addDays(iso, -back);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

export function dayLabel(iso) {
  const [, m, d] = iso.split("-").map(Number);
  return `${DAY_NAMES[weekday(iso)]} ${m}/${d}`;
}

export function weekLabel(days) {
  const [y1, m1, d1] = days[0].split("-").map(Number);
  const [y2, m2, d2] = days[6].split("-").map(Number);
  const mon = (m) => MONTHS[m - 1].slice(0, 3);
  if (y1 !== y2) return `${mon(m1)} ${d1}, ${y1} to ${mon(m2)} ${d2}, ${y2}`;
  return `${mon(m1)} ${d1} to ${m1 === m2 ? "" : `${mon(m2)} `}${d2}, ${y2}`;
}

export const monthLabel = (ym) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

export function entry(state, iso, techId) {
  const e = state.days?.[iso]?.[techId] || {};
  return { flag: clean(e.flag), clock: clean(e.clock) };
}

// Sets one tech's flag or clock hours for a day, dropping days that end up empty.
export function setEntry(state, iso, techId, field, value) {
  const days = { ...state.days };
  const day = { ...(days[iso] || {}) };
  const e = { ...(day[techId] || {}), [field]: clean(value) };
  if (!e.flag && !e.clock) delete day[techId]; else day[techId] = e;
  if (Object.keys(day).length) days[iso] = day; else delete days[iso];
  return { ...state, days };
}

// Totals over a list of days, for each tech and for the shop.
export function totals(state, dates) {
  const rows = state.techs.map((t) => {
    let flag = 0, clock = 0, worked = 0;
    for (const d of dates) {
      const e = entry(state, d, t.id);
      const f = parseHours(e.flag) ?? 0, c = parseHours(e.clock) ?? 0;
      flag += f; clock += c;
      if (f || c) worked++;
    }
    const rate = Number(clean(t.rate).replace(/[$,]/g, ""));
    const hasRate = clean(t.rate) !== "" && Number.isFinite(rate) && rate > 0;
    return {
      id: t.id, name: t.name, flag, clock, worked,
      productivity: pct(flag, clock),
      pay: hasRate ? Math.round(flag * rate * 100) : null,
      rate: hasRate ? rate : null,
    };
  });
  const flag = rows.reduce((s, r) => s + r.flag, 0);
  const clock = rows.reduce((s, r) => s + r.clock, 0);
  return { rows, flag, clock, productivity: pct(flag, clock) };
}

export function monthDays(ym) {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`);
}

// Week totals with a note for anyone over the overtime line on clock hours.
export function week(state, iso) {
  const days = weekOf(iso, state.settings.weekStart);
  const t = totals(state, days);
  const over = state.settings.overtimeAfter;
  for (const r of t.rows) r.overtime = over > 0 && r.clock > over ? r.clock - over : 0;
  return { days, label: weekLabel(days), ...t };
}

export function money(cents) {
  const abs = Math.abs(Math.round(cents));
  return `${cents < 0 ? "-" : ""}$${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));

// One row per tech per day that has hours, for a spreadsheet or the payroll person.
export function toCsv(state, dates) {
  const lines = [["Date", "Tech", "Flag hours", "Clock hours", "Productivity %"].join(",")];
  for (const d of dates) {
    for (const t of state.techs) {
      const e = entry(state, d, t.id);
      if (!e.flag && !e.clock) continue;
      const f = parseHours(e.flag) ?? 0, c = parseHours(e.clock) ?? 0;
      lines.push([d, t.name, hrs(f), hrs(c), pct(f, c) ?? ""].map(csvCell).join(","));
    }
  }
  return lines.join("\n") + "\n";
}

export const isDate = isIso;
