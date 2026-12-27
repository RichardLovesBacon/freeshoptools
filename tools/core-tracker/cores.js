// Free Shop Tools: core charge tracker logic. No DOM code, so it can be unit tested.
//
// A core is the old part a supplier wants back when they sell a rebuilt or remanufactured
// one. The shop pays a core charge up front and gets it back as a credit once the old part
// is returned and accepted. Money is whole cents inside this module.

export const STATUSES = {
  waiting: { label: "Waiting on old part", short: "Waiting", open: true },
  ready: { label: "Ready to return", short: "Ready", open: true },
  returned: { label: "Returned, waiting for credit", short: "Returned", open: true },
  credited: { label: "Credited", short: "Credited", open: false },
  rejected: { label: "Rejected by supplier", short: "Rejected", open: false },
  kept: { label: "Customer kept it", short: "Kept", open: false },
};

export const DEFAULT_SETTINGS = { flagDays: 30 };

export const isOpen = (core) => !!STATUSES[core.status]?.open;

export function toCents(value) {
  const n = Number(String(value ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function money(cents) {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}$${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

// Whole days from one "YYYY-MM-DD" date to another, or null if either is missing.
export function daysBetween(from, to) {
  const a = Date.parse(`${from}T00:00:00Z`), b = Date.parse(`${to}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : null;
}

// How long a core has been in its current stage: since it was bought, or since it was
// returned for one waiting on a credit. null once it's closed.
export function ageDays(core, today) {
  if (!isOpen(core)) return null;
  return daysBetween(core.status === "returned" ? core.returnedOn || core.date : core.date, today);
}

export const isOverdue = (core, today, flagDays) => {
  const age = ageDays(core, today);
  return age !== null && age > flagDays;
};

// What the shop is out of pocket on a closed core: a rejected core loses the charge, less
// any partial credit, and a short credit loses the difference. A core the customer kept
// was charged to them, so it isn't a loss.
export function lostCents(core) {
  const charge = toCents(core.charge);
  if (core.status === "rejected") return Math.max(0, charge - toCents(core.credit));
  if (core.status === "credited" && String(core.credit ?? "").trim() !== "") return Math.max(0, charge - toCents(core.credit));
  return 0;
}

export function newCore(fields, today, id) {
  return {
    id,
    date: today,
    part: "", partNo: "", supplier: "", invoice: "", ro: "", vehicle: "", charge: "",
    status: "waiting",
    returnedOn: "", creditedOn: "", credit: "", memo: "", notes: "",
    ...fields,
  };
}

// Moving a core to a new status fills in the dates it implies, keeping any already set.
export function withStatus(core, status, today) {
  const next = { ...core, status };
  if (["returned", "credited", "rejected"].includes(status) && !next.returnedOn) next.returnedOn = today;
  if (status === "credited") {
    if (!next.creditedOn) next.creditedOn = today;
    if (String(next.credit ?? "").trim() === "") next.credit = next.charge;
  }
  if (status === "waiting" || status === "ready") { next.returnedOn = ""; next.creditedOn = ""; }
  if (status === "returned") next.creditedOn = "";
  return next;
}

export function totals(cores, today, flagDays = DEFAULT_SETTINGS.flagDays) {
  const t = { openCents: 0, openCount: 0, readyCents: 0, readyCount: 0, overdueCents: 0, overdueCount: 0, lostCents: 0, lostCount: 0, creditedCents: 0 };
  for (const c of cores) {
    const charge = toCents(c.charge);
    if (isOpen(c)) {
      t.openCents += charge; t.openCount++;
      if (c.status === "ready") { t.readyCents += charge; t.readyCount++; }
      if (isOverdue(c, today, flagDays)) { t.overdueCents += charge; t.overdueCount++; }
    } else {
      const lost = lostCents(c);
      if (lost) { t.lostCents += lost; t.lostCount++; }
      if (c.status === "credited") t.creditedCents += toCents(c.credit === "" ? c.charge : c.credit);
    }
  }
  return t;
}

// Open cores grouped by supplier, the most money first.
export function bySupplier(cores, today, flagDays = DEFAULT_SETTINGS.flagDays) {
  const groups = new Map();
  for (const c of cores.filter(isOpen)) {
    const name = String(c.supplier || "").trim() || "No supplier";
    const key = name.toLowerCase();
    const g = groups.get(key) ?? { supplier: name, count: 0, cents: 0, ready: 0, overdue: 0, oldest: null };
    g.count++;
    g.cents += toCents(c.charge);
    if (c.status === "ready") g.ready++;
    if (isOverdue(c, today, flagDays)) g.overdue++;
    const age = ageDays(c, today);
    if (age !== null && (g.oldest === null || age > g.oldest)) g.oldest = age;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.cents - a.cents || a.supplier.localeCompare(b.supplier));
}

export const VIEWS = {
  open: { label: "Open", test: (c) => isOpen(c) },
  overdue: { label: "Overdue", test: (c, today, days) => isOverdue(c, today, days) },
  waiting: { label: "Waiting on old part", test: (c) => c.status === "waiting" },
  ready: { label: "Ready to return", test: (c) => c.status === "ready" },
  returned: { label: "Returned, waiting for credit", test: (c) => c.status === "returned" },
  closed: { label: "Closed", test: (c) => !isOpen(c) },
  all: { label: "All", test: () => true },
};

// Cores in a view whose text holds every word of the query, oldest first.
export function listCores(cores, { view = "open", query = "", today, flagDays = DEFAULT_SETTINGS.flagDays } = {}) {
  const test = (VIEWS[view] || VIEWS.open).test;
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const text = (c) => [c.part, c.partNo, c.supplier, c.invoice, c.ro, c.vehicle, c.memo, c.notes, money(toCents(c.charge))].join(" ").toLowerCase();
  return cores
    .filter((c) => test(c, today, flagDays) && words.every((w) => text(c).includes(w)))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.part).localeCompare(String(b.part)));
}

// Cores ready to go back to one supplier, for the driver's return list.
export function returnList(cores, supplier) {
  const key = String(supplier || "").trim().toLowerCase();
  return listCores(cores, { view: "ready" }).filter((c) => (String(c.supplier || "").trim().toLowerCase() || "no supplier") === key);
}

// Supplier names used so far, for the suggestions list, most used first.
export function suppliers(cores) {
  const counts = new Map();
  for (const c of cores) {
    const name = String(c.supplier || "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const e = counts.get(key) ?? { name, n: 0 };
    e.n++;
    counts.set(key, e);
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).map((e) => e.name);
}

const CSV_COLUMNS = [
  ["Bought", "date"], ["Part", "part"], ["Part number", "partNo"], ["Supplier", "supplier"], ["Supplier invoice", "invoice"],
  ["Job or RO", "ro"], ["Vehicle or customer", "vehicle"], ["Core charge", "charge"], ["Status", "status"],
  ["Returned", "returnedOn"], ["Credited", "creditedOn"], ["Credit amount", "credit"], ["Credit memo", "memo"], ["Notes", "notes"],
];

function csvCell(v) {
  let s = String(v ?? "");
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(cores) {
  const rows = [CSV_COLUMNS.map(([h]) => h)];
  for (const c of listCores(cores, { view: "all" })) {
    rows.push(CSV_COLUMNS.map(([, k]) => {
      if (k === "status") return STATUSES[c.status]?.label || c.status;
      if (k === "charge" || k === "credit") return String(c[k] ?? "").trim() === "" ? "" : (toCents(c[k]) / 100).toFixed(2);
      return c[k];
    }));
  }
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
