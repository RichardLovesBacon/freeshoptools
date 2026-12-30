// Free Shop Tools: shop status board logic. No DOM or storage code, so it can be unit tested.
//
// The board is every car in the shop and where it stands: checked in, being worked on,
// waiting on the customer's approval, waiting on parts, or ready to go. Picked-up cars leave
// the board and are kept for a while so a mistake can be undone. Times are milliseconds
// since 1970, and a promised time is a local "YYYY-MM-DDTHH:MM" string, the way a
// datetime-local input gives it.

export const STORE_KEY = "fst.shopBoard.v1";

export const STATUSES = {
  checkin: { label: "Checked in", short: "Checked in" },
  working: { label: "Being worked on", short: "Working" },
  approval: { label: "Waiting on approval", short: "Approval" },
  parts: { label: "Waiting on parts", short: "Parts" },
  ready: { label: "Ready for pickup", short: "Ready" },
  gone: { label: "Picked up", short: "Picked up" },
};
// The columns on the board, left to right.
export const BOARD = ["checkin", "working", "approval", "parts", "ready"];

export const NAME_MODES = {
  full: "Full names",
  initial: "First name and last initial",
  none: "No names, just the vehicle",
};

export const DEFAULT_SETTINGS = { tvNames: "initial", closeAt: "17:30", keepDays: 30 };

const clean = (s) => String(s ?? "").trim();
const MIN = 60000, HOUR = 3600000, DAY = 86400000;

export function newCar(fields, now, id) {
  return {
    id,
    customer: "", phone: "", vehicle: "", color: "", plate: "", ro: "",
    work: "", tech: "", promised: "", notes: "",
    status: "checkin",
    createdAt: now, statusAt: now, goneAt: null,
    ...fields,
  };
}

// Moving a car resets its "time in this status" clock. Picking it up stamps when it left.
export function withStatus(car, status, now) {
  if (!STATUSES[status] || car.status === status) return car;
  return { ...car, status, statusAt: now, goneAt: status === "gone" ? now : null };
}

export function load(raw) {
  let data = null;
  try { data = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { data = null; }
  const cars = Array.isArray(data?.cars) ? data.cars.filter((c) => c && c.id && STATUSES[c.status]) : [];
  return { cars, settings: { ...DEFAULT_SETTINGS, ...(data?.settings || {}) } };
}

// Picked-up cars older than keepDays are dropped.
export function purge(cars, now, keepDays = DEFAULT_SETTINGS.keepDays) {
  return cars.filter((c) => c.status !== "gone" || now - (c.goneAt ?? c.statusAt ?? 0) < keepDays * DAY);
}

// "John Smith" as the TV shows it: in full, as "John S.", or not at all.
export function displayName(name, mode) {
  const n = clean(name).replace(/\s+/g, " ");
  if (mode === "none" || !n) return "";
  if (mode !== "initial") return n;
  const parts = n.split(" ");
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

// ---- Times ----
export function parseLocal(text) {
  const m = clean(text).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function localIso(date) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}T${p(date.getHours())}:${p(date.getMinutes())}`;
}

export function clock(date) {
  const h = date.getHours(), m = date.getMinutes();
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

// When a car was promised, said the way the counter would say it.
export function promisedText(date, now) {
  const days = Math.round((dayStart(date) - dayStart(new Date(now))) / DAY);
  if (days === 0) return clock(date);
  if (days === 1) return `Tomorrow ${clock(date)}`;
  if (days === -1) return `Yesterday ${clock(date)}`;
  return `${DAYS[date.getDay()]} ${date.getMonth() + 1}/${date.getDate()} ${clock(date)}`;
}

// The promise on a car that isn't ready yet: late once the time has passed, due soon within the hour.
export function promise(car, now) {
  const when = parseLocal(car.promised);
  if (!when) return null;
  const open = car.status !== "ready" && car.status !== "gone";
  const left = when.getTime() - now;
  return { text: promisedText(when, now), late: open && left < 0, soon: open && left >= 0 && left <= HOUR };
}

export function duration(ms) {
  const m = Math.max(0, Math.floor(ms / MIN));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "1 day" : `${d} days`;
}

// Quick picks for the promised time: an hour or two from now (rounded up to the quarter
// hour), the end of today, and tomorrow at the same closing time.
export function quickTimes(now, closeAt = DEFAULT_SETTINGS.closeAt) {
  const base = new Date(now);
  const quarter = (ms) => { const d = new Date(ms); d.setSeconds(0, 0); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15); return d; };
  const [ch, cm] = (clean(closeAt).match(/^(\d{1,2}):(\d{2})$/) || [, "17", "30"]).slice(1).map(Number);
  const close = new Date(base.getFullYear(), base.getMonth(), base.getDate(), ch, cm);
  const tomorrow = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, ch, cm);
  const picks = [
    { label: "In 1 hour", value: localIso(quarter(now + HOUR)) },
    { label: "In 2 hours", value: localIso(quarter(now + 2 * HOUR)) },
  ];
  if (close.getTime() > now + HOUR) picks.push({ label: `Today ${clock(close)}`, value: localIso(close) });
  picks.push({ label: `Tomorrow ${clock(tomorrow)}`, value: localIso(tomorrow) });
  return picks;
}

// ---- The board ----
// Late cars first, then the soonest promise, then the car that has waited longest.
function order(now) {
  return (a, b) => {
    const pa = promise(a, now), pb = promise(b, now);
    if (!!pa?.late !== !!pb?.late) return pa?.late ? -1 : 1;
    const ta = parseLocal(a.promised)?.getTime() ?? Infinity, tb = parseLocal(b.promised)?.getTime() ?? Infinity;
    if (ta !== tb) return ta - tb;
    return (a.statusAt ?? 0) - (b.statusAt ?? 0);
  };
}

export function columns(cars, { now, tech = "" } = {}) {
  const out = Object.fromEntries(BOARD.map((s) => [s, []]));
  for (const c of cars) {
    if (!out[c.status]) continue;
    if (tech && clean(c.tech).toLowerCase() !== tech.toLowerCase()) continue;
    out[c.status].push(c);
  }
  for (const s of BOARD) out[s].sort(order(now));
  return out;
}

export function counts(cars, now) {
  const on = cars.filter((c) => BOARD.includes(c.status));
  const today = dayStart(new Date(now));
  return {
    inShop: on.length,
    approval: on.filter((c) => c.status === "approval").length,
    parts: on.filter((c) => c.status === "parts").length,
    ready: on.filter((c) => c.status === "ready").length,
    late: on.filter((c) => promise(c, now)?.late).length,
    goneToday: cars.filter((c) => c.status === "gone" && (c.goneAt ?? 0) >= today).length,
  };
}

// Picked up since midnight, newest first, for the undo list under the board.
export function pickedUpToday(cars, now) {
  const today = dayStart(new Date(now));
  return cars.filter((c) => c.status === "gone" && (c.goneAt ?? 0) >= today).sort((a, b) => b.goneAt - a.goneAt);
}

export function techs(cars) {
  const seen = new Map();
  for (const c of cars) {
    const t = clean(c.tech);
    if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export function carTitle(car) {
  const v = clean(car.vehicle);
  const color = clean(car.color);
  return [v || "Vehicle", color ? color.toLowerCase() : ""].filter(Boolean).join(", ");
}
