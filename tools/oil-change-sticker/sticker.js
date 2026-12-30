// Free Shop Tools: oil change sticker logic. No DOM code, so it can be unit tested.
//
// Works out the next service from today's mileage and date, and describes the label sizes
// the page can print on. Dates are ISO "YYYY-MM-DD" calendar days with no time zone.

export const STORE_KEY = "fst.oilSticker.v1";

// Label sizes in inches. "Custom" takes the width and height the shop types in.
export const SIZES = {
  "2x2": { w: 2, h: 2, label: "2 \u00d7 2 in (most window stickers and clings)" },
  "2.25x1.25": { w: 2.25, h: 1.25, label: "2.25 \u00d7 1.25 in (common thermal label rolls)" },
  "2.5x2": { w: 2.5, h: 2, label: "2.5 \u00d7 2 in" },
  "3x2": { w: 3, h: 2, label: "3 \u00d7 2 in" },
  custom: { w: 2, h: 2, label: "Custom size" },
};

export const MILE_INTERVALS = [3000, 5000, 7500, 10000];
export const MONTH_INTERVALS = [3, 6, 12];
export const OILS = ["0W-16", "0W-20", "5W-20", "5W-30", "10W-30", "0W-40", "5W-40", "15W-40"];
export const OIL_TYPES = ["Full synthetic", "Synthetic blend", "Conventional", "High mileage", "Diesel"];

export const DEFAULTS = {
  shop: "", phone: "",
  heading: "Next service due",
  miles: "5000", months: "6", unit: "mi",
  oil: "0W-20", oilType: "Full synthetic",
  extra: "",
  size: "2x2", customW: "2", customH: "2",
  paper: "label", copies: "1",
  showDate: true, showMiles: true, showServiced: true,
};

const clean = (s) => String(s ?? "").trim();

// "45,312", "45312 mi" or "45.3k" as a whole number, or null.
export function parseMiles(text) {
  const t = clean(text).toLowerCase().replace(/[,\s]|mi(les)?|km/g, "");
  if (!t) return null;
  const k = t.match(/^(\d+(?:\.\d+)?)k$/);
  const n = k ? Number(k[1]) * 1000 : Number(t);
  return Number.isFinite(n) && n >= 0 && n < 10000000 ? Math.round(n) : null;
}

export const withCommas = (n) => Math.round(n).toLocaleString("en-US");

const isIso = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ""));

// Months later, held to the last day of a short month: Aug 31 plus 6 months is Feb 28 (or 29).
export function addMonths(iso, months) {
  if (!isIso(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  const total = m - 1 + Number(months);
  const ny = y + Math.floor(total / 12), nm = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${String(nm + 1).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

export const usDate = (iso) => {
  if (!isIso(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${m}/${d}/${y}`;
};

// Everything the sticker says, or the reason it can't be made yet.
export function sticker(input, today) {
  const s = { ...DEFAULTS, ...input };
  const unit = s.unit === "km" ? "km" : "mi";
  const errors = [];
  const now = parseMiles(s.mileage);
  const every = parseMiles(s.miles);
  const months = Number(s.months);
  if (s.showMiles) {
    if (now === null) errors.push({ field: "mileage", text: `Type the ${unit === "km" ? "odometer reading" : "mileage"} on the car now.` });
    if (every === null || every < 500) errors.push({ field: "miles", text: `The interval should be at least 500 ${unit}.` });
  }
  if (s.showDate && !(Number.isInteger(months) && months >= 1 && months <= 24)) {
    errors.push({ field: "months", text: "The months should be a whole number from 1 to 24." });
  }
  if (!s.showMiles && !s.showDate) errors.push({ field: "showMiles", text: "Show the next mileage, the next date, or both." });
  if (errors.length) return { ok: false, errors };

  const nextMiles = s.showMiles ? now + every : null;
  const nextDate = s.showDate ? addMonths(today, months) : "";
  const oil = [clean(s.oil), clean(s.oilType)].filter(Boolean).join(" ");
  return {
    ok: true,
    heading: clean(s.heading) || DEFAULTS.heading,
    miles: nextMiles === null ? "" : `${withCommas(nextMiles)}\u00a0${unit}`,
    date: usDate(nextDate),
    either: s.showMiles && s.showDate ? "or by date, whichever comes first" : "",
    oil,
    extra: clean(s.extra),
    serviced: s.showServiced ? `Serviced ${usDate(today)}${now !== null && s.showMiles ? ` at ${withCommas(now)}\u00a0${unit}` : ""}` : "",
    shop: clean(s.shop),
    phone: clean(s.phone),
    nextMiles, nextDate,
  };
}

// The label size in inches, from a preset or the shop's own.
export function labelSize(input) {
  const s = { ...DEFAULTS, ...input };
  if (s.size !== "custom") return { w: SIZES[s.size]?.w ?? 2, h: SIZES[s.size]?.h ?? 2 };
  const n = (v, d) => { const x = Number(v); return Number.isFinite(x) && x >= 0.75 && x <= 6 ? x : d; };
  return { w: n(s.customW, 2), h: n(s.customH, 2) };
}

// How many labels fit on a letter page with 0.4 in margins and a 0.15 in gap to cut along.
export function perPage({ w, h }) {
  const across = Math.max(1, Math.floor((8.5 - 0.8 + 0.15) / (w + 0.15)));
  const down = Math.max(1, Math.floor((11 - 0.8 + 0.15) / (h + 0.15)));
  return { across, down, total: across * down };
}

export function copies(value) {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), 60) : 1;
}
