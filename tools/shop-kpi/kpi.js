// Free Shop Tools: Shop KPI calculator logic. No DOM code, so it can be unit tested.
//
// One month of a shop's numbers goes in; the key numbers come out:
//   car count, average repair order, effective labor rate, hours per repair order,
//   labor, parts and total gross profit, tech productivity and net profit.
// A number left blank is "not entered" (null), not zero, and anything that needs it is null too.

export const INPUTS = [
  "daysOpen", "ros", "billedHours", "paidHours",
  "laborSales", "techPay", "partsSales", "partsCost", "postedRate", "otherExpenses",
];

export const LABELS = {
  daysOpen: "Days open",
  ros: "Repair orders",
  billedHours: "Hours billed",
  paidHours: "Hours techs were paid",
  laborSales: "Labor sales",
  techPay: "Tech pay",
  partsSales: "Parts sales",
  partsCost: "Parts cost",
  postedRate: "Posted labor rate",
  otherExpenses: "Everything else you spent",
};

// A sample month for a three-technician shop, to be replaced with the shop's own.
export const EXAMPLE = {
  daysOpen: 22,
  ros: 180,
  billedHours: 442,
  paidHours: 510,
  laborSales: 52000,
  techPay: 20000,
  partsSales: 38000,
  partsCost: 20500,
  postedRate: 130,
  otherExpenses: 36000,
};

// Common rules of thumb. Every shop can set its own.
export const DEFAULT_TARGETS = {
  laborGpPct: 70,
  partsGpPct: 50,
  grossProfitPct: 60,
  productivity: 90,
  netProfitPct: 10,
};

// Within this many percentage points under a target counts as "close".
export const CLOSE_POINTS = 5;

const num = (v) => (v === "" || v === null || v === undefined ? null : Number(v));

// Turns whatever was typed or stored into numbers, with null for blanks.
export function clean(raw = {}) {
  const m = {};
  for (const k of INPUTS) m[k] = num(raw[k]);
  return m;
}

export function hasData(raw) {
  if (!raw) return false;
  return INPUTS.some((k) => num(raw[k]) !== null);
}

export function validate(raw) {
  const m = clean(raw);
  const issues = [];
  for (const k of INPUTS) {
    const v = m[k];
    if (v === null) continue;
    if (!Number.isFinite(v)) issues.push({ field: k, message: `${LABELS[k]} needs to be a number.` });
    else if (v < 0) issues.push({ field: k, message: `${LABELS[k]} can't be negative.` });
  }
  const bad = new Set(issues.map((x) => x.field));
  if (!bad.has("daysOpen") && m.daysOpen !== null && m.daysOpen > 31) {
    issues.push({ field: "daysOpen", message: "Days open can't be more than 31 in a month." });
  }
  if (!bad.has("ros") && m.ros !== null && !Number.isInteger(m.ros)) {
    issues.push({ field: "ros", message: "Repair orders should be a whole number." });
  }
  return issues;
}

const div = (a, b) => (b > 0 ? a / b : null);

export function calculate(raw) {
  const m = clean(raw);
  const has = (...keys) => keys.every((k) => m[k] !== null);

  const sales = has("laborSales", "partsSales") ? m.laborSales + m.partsSales : null;
  const laborGp = has("laborSales", "techPay") ? m.laborSales - m.techPay : null;
  const partsGp = has("partsSales", "partsCost") ? m.partsSales - m.partsCost : null;
  const grossProfit = laborGp !== null && partsGp !== null ? laborGp + partsGp : null;
  const netProfit = grossProfit !== null && has("otherExpenses") ? grossProfit - m.otherExpenses : null;
  const elr = has("laborSales", "billedHours") ? div(m.laborSales, m.billedHours) : null;
  const pctOf = (part, whole) => (part !== null && whole !== null ? div(part * 100, whole) : null);

  return {
    ros: m.ros,
    sales,
    carsPerDay: has("ros", "daysOpen") ? div(m.ros, m.daysOpen) : null,
    aro: sales !== null && has("ros") ? div(sales, m.ros) : null,
    hoursPerRo: has("billedHours", "ros") ? div(m.billedHours, m.ros) : null,
    elr,
    elrPct: elr !== null && has("postedRate") ? div(elr * 100, m.postedRate) : null,
    laborGp,
    laborGpPct: pctOf(laborGp, m.laborSales),
    partsGp,
    partsGpPct: pctOf(partsGp, m.partsSales),
    grossProfit,
    grossProfitPct: pctOf(grossProfit, sales),
    productivity: has("billedHours", "paidHours") ? div(m.billedHours * 100, m.paidHours) : null,
    netProfit,
    netProfitPct: pctOf(netProfit, sales),
  };
}

// "good" at or above the target, "close" within CLOSE_POINTS under it, "low" below that.
export function status(value, target) {
  if (value === null || value === undefined || target === null || target === undefined || target === "") return null;
  const t = Number(target);
  if (!Number.isFinite(t)) return null;
  if (value >= t) return "good";
  if (value >= t - CLOSE_POINTS) return "close";
  return "low";
}

export function statuses(k, targets = DEFAULT_TARGETS) {
  const out = {};
  for (const key of Object.keys(DEFAULT_TARGETS)) out[key] = status(k[key], targets[key]);
  return out;
}

// ---- months ----

const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];

export function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function isMonthKey(key) {
  return typeof key === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(key);
}

export function addMonths(key, n) {
  const [y, mo] = key.split("-").map(Number);
  const i = y * 12 + (mo - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

export function monthName(key, short = false) {
  const [y, mo] = key.split("-").map(Number);
  const name = MONTHS[mo - 1];
  return short ? `${name.slice(0, 3)} ${y}` : `${name} ${y}`;
}

// The latest month before `key` that has numbers in it.
export function previousKey(months, key) {
  const earlier = Object.keys(months).filter((k) => isMonthKey(k) && k < key && hasData(months[k])).sort();
  return earlier.length ? earlier[earlier.length - 1] : null;
}

// Every month with numbers, newest first, with its results.
export function history(months) {
  return Object.keys(months)
    .filter((k) => isMonthKey(k) && hasData(months[k]))
    .sort()
    .reverse()
    .map((key) => ({ key, sample: !!months[key].sample, inputs: clean(months[key]), kpis: calculate(months[key]) }));
}

const CSV_KPIS = [
  ["Cars per day", "carsPerDay"],
  ["Average repair order", "aro"],
  ["Effective labor rate", "elr"],
  ["Hours per repair order", "hoursPerRo"],
  ["Labor gross profit", "laborGp"],
  ["Labor gross profit %", "laborGpPct"],
  ["Parts gross profit", "partsGp"],
  ["Parts gross profit %", "partsGpPct"],
  ["Total gross profit", "grossProfit"],
  ["Total gross profit %", "grossProfitPct"],
  ["Tech productivity %", "productivity"],
  ["Net profit", "netProfit"],
  ["Net profit %", "netProfitPct"],
];

const csvNum = (v) => (v === null || !Number.isFinite(v) ? "" : String(Math.round(v * 100) / 100));

// Oldest month first, so it reads left to right as a spreadsheet chart.
export function toCsv(months) {
  const rows = [["Month", ...INPUTS.map((k) => LABELS[k]), ...CSV_KPIS.map(([label]) => label)]];
  for (const h of history(months).reverse()) {
    rows.push([h.key, ...INPUTS.map((k) => csvNum(h.inputs[k])), ...CSV_KPIS.map(([, k]) => csvNum(h.kpis[k]))]);
  }
  return rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\r\n") + "\r\n";
}

// ---- formatting ----

export function money(x, cents = false) {
  if (x === null || !Number.isFinite(x)) return "\u2014";
  const sign = x < 0 ? "-" : "";
  const d = cents ? 2 : 0;
  return sign + "$" + Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function pct(x) {
  return x === null || !Number.isFinite(x) ? "\u2014" : `${x.toFixed(1)}%`;
}

export function fixed(x, d = 1) {
  return x === null || !Number.isFinite(x) ? "\u2014" : x.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
