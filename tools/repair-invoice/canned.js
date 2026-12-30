// Free Shop Tools: canned jobs for the invoice maker, the lines a shop writes again and again
// (a front brake job, an oil change) saved under a name and added to an estimate in one tap.
// No DOM code. The page keeps the list in localStorage under STORE_KEY, so backups include it.

import { lineTotal, money } from "./doc.js";

export const STORE_KEY = "fst.cannedJobs.v1";
export const NAME_MAX = 80;

const str = (v) => String(v ?? "");
const words = (q) => str(q).toLowerCase().split(/\s+/).filter(Boolean);

// A line with nothing typed in it, like the blank labor and part lines a new estimate starts with.
export function isEmptyLine(l) {
  return !str(l.desc).trim() && !str(l.price).trim() && !str(l.partNo).trim();
}

// Copies of the lines worth keeping, with only the fields a line has.
export function cleanLines(lines = []) {
  return lines.filter((l) => l && !isEmptyLine(l)).map((l) => ({
    type: ["labor", "part", "fee"].includes(l.type) ? l.type : "part",
    desc: str(l.desc).trim(),
    partNo: str(l.partNo).trim(),
    qty: str(l.qty).trim(),
    price: str(l.price).trim(),
  }));
}

export const cannedTotal = (job) => (job.lines || []).reduce((t, l) => t + lineTotal(l), 0);

// "3 lines, $388.48" or "2 lines, prices not set".
export function summaryText(job) {
  const n = (job.lines || []).length;
  const count = `${n} line${n === 1 ? "" : "s"}`;
  const priced = (job.lines || []).some((l) => str(l.price).trim());
  return priced ? `${count}, ${money(cannedTotal(job))}` : `${count}, prices not set`;
}

export function parseStore(text) {
  try {
    const s = JSON.parse(text || "null");
    if (s && Array.isArray(s.jobs)) {
      return { jobs: s.jobs.filter((j) => j && typeof j.id === "string" && typeof j.name === "string" && Array.isArray(j.lines)) };
    }
  } catch { /* corrupt */ }
  return { jobs: [] };
}

const sameName = (a, b) => str(a).trim().toLowerCase() === str(b).trim().toLowerCase();
export const findByName = (list, name) => list.find((j) => sameName(j.name, name));

// A name for the save form to start with: the first labor line, else the first line.
export function suggestName(lines = []) {
  const kept = cleanLines(lines);
  const first = kept.find((l) => l.type === "labor" && l.desc) || kept.find((l) => l.desc);
  return first ? first.desc.slice(0, NAME_MAX) : "";
}

// What's wrong with a canned job before saving, or "" when it can be saved.
export function saveProblem(list, { name, lines }, id = null) {
  if (!str(name).trim()) return "Give the canned job a name, such as \u201cFront brakes, pads and rotors\u201d.";
  if (!cleanLines(lines).length) return "A canned job needs at least one line with a description.";
  const other = findByName(list, name);
  if (other && other.id !== id && id) return `There's already a canned job called \u201c${other.name}\u201d. Pick another name.`;
  return "";
}

// Saves a new canned job, or replaces one: the one with this id, else the one with the same name.
// Returns { list, job, replaced }.
export function saveCanned(list, { name, lines }, newId, now = new Date().toISOString(), id = null) {
  const old = (id && list.find((j) => j.id === id)) || findByName(list, name);
  const job = {
    id: old?.id ?? newId,
    name: str(name).trim().slice(0, NAME_MAX),
    lines: cleanLines(lines),
    uses: old?.uses ?? 0,
    usedAt: old?.usedAt ?? "",
    savedAt: now,
  };
  const rest = list.filter((j) => j.id !== job.id);
  return { list: [...rest, job], job, replaced: !!old };
}

export const removeCanned = (list, id) => list.filter((j) => j.id !== id);

export function markUsed(list, id, now = new Date().toISOString()) {
  return list.map((j) => (j.id === id ? { ...j, uses: (j.uses || 0) + 1, usedAt: now } : j));
}

// The document's lines with the canned job's added at the end. Blank lines are dropped first,
// so a new estimate's two empty starter lines don't sit above the job.
export function withCanned(docLines, job) {
  return [...docLines.filter((l) => !isEmptyLine(l)), ...cleanLines(job.lines)];
}

// Most used first, then by name. Every word of the query has to appear in the name or a line.
export function listCanned(list, query = "") {
  const ws = words(query);
  return list
    .filter((j) => {
      const hay = [j.name, ...j.lines.flatMap((l) => [l.desc, l.partNo])].join(" ").toLowerCase();
      return ws.every((w) => hay.includes(w));
    })
    .sort((a, b) => (b.uses || 0) - (a.uses || 0) || a.name.localeCompare(b.name));
}

// Common jobs to start from. No hours or prices: those are the shop's own.
const L = (desc) => ({ type: "labor", desc, partNo: "", qty: "", price: "" });
const P = (desc, qty = "1") => ({ type: "part", desc, partNo: "", qty, price: "" });
export const STARTERS = [
  { name: "Oil and filter change", lines: [L("Change engine oil and filter, check fluids and tire pressures"), P("Engine oil, quarts", "5"), P("Oil filter")] },
  { name: "Front brakes, pads and rotors", lines: [L("Replace front brake pads and rotors"), P("Front brake pads"), P("Front brake rotor", "2")] },
  { name: "Rear brakes, pads and rotors", lines: [L("Replace rear brake pads and rotors"), P("Rear brake pads"), P("Rear brake rotor", "2")] },
  { name: "Battery replacement", lines: [L("Test battery and charging system, replace battery"), P("Battery")] },
  { name: "Check engine light diagnosis", lines: [L("Diagnose check engine light: scan codes, test and pinpoint the cause")] },
  { name: "Tire rotation and balance", lines: [L("Rotate and balance four tires, set pressures")] },
  { name: "Coolant flush", lines: [L("Drain and refill cooling system, bleed air, check for leaks"), P("Coolant, gallons", "2")] },
  { name: "Engine and cabin air filters", lines: [L("Replace engine air filter and cabin air filter"), P("Engine air filter"), P("Cabin air filter")] },
];

// Adds the starters whose names aren't taken yet. ids: a function giving a new id each call.
export function addStarters(list, ids, now = new Date().toISOString()) {
  let out = list;
  let added = 0;
  for (const s of STARTERS) {
    if (findByName(out, s.name)) continue;
    out = saveCanned(out, s, ids(), now).list;
    added++;
  }
  return { list: out, added };
}
