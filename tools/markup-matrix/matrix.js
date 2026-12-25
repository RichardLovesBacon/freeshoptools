// Free Shop Tools: Markup Matrix pricing logic. No DOM code here, so it can be unit tested.
//
// A matrix is a list of tiers sorted by upper bound. Tier i covers part costs above the
// previous tier's upper bound, up to and including its own. The last tier has upTo = null
// and covers everything above. Each tier stores a multiplier (price = cost x multiplier).
// All money is handled in whole cents to avoid floating point drift.

export const MODES = {
  multiplier: { label: "Multiplier", suffix: "\u00d7" },
  markup: { label: "Markup", suffix: "%" },
  gp: { label: "Gross profit", suffix: "%" },
};

// An example to edit, not advice: shops set these from their own costs and goals.
export const EXAMPLE_TIERS = [
  { upTo: 5, multiplier: 3.0 },
  { upTo: 10, multiplier: 2.5 },
  { upTo: 25, multiplier: 2.2 },
  { upTo: 50, multiplier: 2.0 },
  { upTo: 100, multiplier: 1.8 },
  { upTo: 250, multiplier: 1.6 },
  { upTo: 500, multiplier: 1.45 },
  { upTo: 1000, multiplier: 1.35 },
  { upTo: null, multiplier: 1.25 },
];

export const ROUNDING = {
  cents: "Exact cents",
  nickel: "Round up to 5\u00a2",
  ninetynine: "Round up to .99",
};

export function toMultiplier(mode, value) {
  const v = Number(value);
  if (!Number.isFinite(v)) return NaN;
  if (mode === "multiplier") return v;
  if (mode === "markup") return 1 + v / 100;
  if (mode === "gp") return v >= 100 ? NaN : 1 / (1 - v / 100);
  throw new Error(`unknown mode ${mode}`);
}

export function fromMultiplier(m) {
  return { multiplier: m, markup: (m - 1) * 100, gp: (1 - 1 / m) * 100 };
}

export function toCents(dollars) {
  return Math.round(Number(dollars) * 100);
}

export function roundCents(cents, rule = "cents") {
  const c = Math.round(cents);
  if (rule === "nickel") return Math.ceil(c / 5) * 5;
  if (rule === "ninetynine") {
    // Smallest price ending in .99 that is at least c.
    const dollars = Math.floor(c / 100);
    const candidate = dollars * 100 + 99;
    return candidate >= c ? candidate : candidate + 100;
  }
  return c;
}

export function tierIndex(tiers, costCents) {
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    if (t.upTo === null || costCents <= toCents(t.upTo)) return i;
  }
  return tiers.length - 1;
}

// Highest price any cheaper tier can reach: used so price never drops when cost rises.
function floorFromLowerTiers(tiers, index) {
  let floor = 0;
  for (let j = 0; j < index; j++) {
    floor = Math.max(floor, toCents(tiers[j].upTo) * tiers[j].multiplier);
  }
  return floor;
}

export function priceFor(tiers, cost, { rounding = "cents", smooth = false } = {}) {
  const costCents = toCents(cost);
  const i = tierIndex(tiers, costCents);
  const m = tiers[i].multiplier;
  let raw = costCents * m;
  let smoothed = false;
  if (smooth) {
    const floor = floorFromLowerTiers(tiers, i);
    if (floor > raw) {
      raw = floor;
      smoothed = true;
    }
  }
  const priceCents = roundCents(raw, rounding);
  const profitCents = priceCents - costCents;
  return {
    tier: i,
    multiplier: m,
    costCents,
    priceCents,
    profitCents,
    gp: priceCents > 0 ? (profitCents / priceCents) * 100 : 0,
    smoothed,
  };
}

// Problems a shop should fix before using the matrix.
export function validate(tiers) {
  const issues = [];
  if (!tiers.length) {
    issues.push({ type: "empty", message: "Add at least one tier." });
    return issues;
  }
  tiers.forEach((t, i) => {
    const last = i === tiers.length - 1;
    if (!Number.isFinite(t.multiplier) || t.multiplier < 1) {
      issues.push({ type: "below-cost", tier: i, message: `Tier ${i + 1} sells parts below cost.` });
    }
    if (last && t.upTo !== null) {
      issues.push({ type: "no-top", tier: i, message: "The last tier should cover everything above." });
    }
    if (!last) {
      if (t.upTo === null || !(Number(t.upTo) > 0)) {
        issues.push({ type: "bad-bound", tier: i, message: `Tier ${i + 1} needs an upper cost.` });
      } else if (i > 0 && tiers[i - 1].upTo !== null && toCents(t.upTo) <= toCents(tiers[i - 1].upTo)) {
        issues.push({ type: "order", tier: i, message: `Tier ${i + 1} must go higher than tier ${i}.` });
      }
    }
  });
  return issues;
}

// Price cliffs: at each boundary, a part one cent dearer can sell for less than the boundary part.
export function cliffs(tiers, { rounding = "cents" } = {}) {
  const out = [];
  for (let i = 0; i < tiers.length - 1; i++) {
    if (tiers[i].upTo === null) continue;
    const edge = toCents(tiers[i].upTo);
    const below = roundCents(edge * tiers[i].multiplier, rounding);
    const above = roundCents((edge + 1) * tiers[i + 1].multiplier, rounding);
    if (above < below) {
      out.push({ tier: i, edgeCents: edge, belowCents: below, aboveCents: above, dropCents: below - above });
    }
  }
  return out;
}

// Part costs shown in the example price table.
export const SAMPLE_COSTS = [1, 5, 10, 25, 50, 75, 100, 250, 500, 1000, 2000];

export function formatMoney(cents) {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}$${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

export function toCSV(tiers) {
  const rows = [["Cost from", "Cost up to", "Multiplier", "Markup %", "Gross profit %"]];
  let from = 0;
  for (const t of tiers) {
    const f = fromMultiplier(t.multiplier);
    rows.push([
      (from / 100).toFixed(2),
      t.upTo === null ? "and up" : Number(t.upTo).toFixed(2),
      f.multiplier.toFixed(3),
      f.markup.toFixed(1),
      f.gp.toFixed(1),
    ]);
    if (t.upTo !== null) from = toCents(t.upTo) + 1;
  }
  return rows.map((r) => r.join(",")).join("\n") + "\n";
}

// Compact form for a shareable link: "5:3,10:2.5,...,:1.25".
export function encodeTiers(tiers) {
  return tiers.map((t) => `${t.upTo === null ? "" : t.upTo}:${+t.multiplier.toFixed(4)}`).join(",");
}

export function decodeTiers(text) {
  if (!text) return null;
  const tiers = [];
  for (const part of String(text).split(",")) {
    const [up, m] = part.split(":");
    const multiplier = Number(m);
    const upTo = up === "" ? null : Number(up);
    if (!Number.isFinite(multiplier) || (upTo !== null && !Number.isFinite(upTo))) return null;
    tiers.push({ upTo, multiplier });
  }
  return tiers.length ? tiers : null;
}
