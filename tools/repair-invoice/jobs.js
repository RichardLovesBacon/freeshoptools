// Free Shop Tools: saved job history for the invoice maker. No DOM or storage code; the page
// keeps jobs in IndexedDB through assets/db.js. A job is a full copy of a document plus an id
// and the time it was last saved.

import { totals, nextNumber } from "./doc.js";

export function newId(now = Date.now(), rand = Math.random) {
  return `${now.toString(36)}-${Math.floor(rand() * 1e9).toString(36)}`;
}

export const vehicleText = (v = {}) => [v.year, v.make, v.model].map((s) => String(s || "").trim()).filter(Boolean).join(" ");

// Only documents with something of the customer's in them belong in history.
export function worthSaving(doc) {
  if (doc.sample) return false;
  const c = doc.customer || {}, v = doc.vehicle || {};
  return [c.name, c.phone, c.email, v.vin, v.plate, doc.concern].some((s) => String(s || "").trim())
    || (doc.lines || []).some((l) => String(l.desc || "").trim() && String(l.price || "").trim());
}

export function summary(job) {
  return {
    id: job.id,
    savedAt: job.savedAt,
    type: job.type,
    number: job.number || "",
    date: job.date || "",
    customer: job.customer?.name || "",
    phone: job.customer?.phone || "",
    vehicle: vehicleText(job.vehicle),
    plate: job.vehicle?.plate || "",
    vin: job.vehicle?.vin || "",
    total: totals(job.lines || [], job.settings || {}).total,
  };
}

const digits = (s) => String(s || "").replace(/\D/g, "");

// Every word of the query has to appear in the job's number, customer, phone, vehicle, plate
// or VIN. A word of digits also matches the phone number with its punctuation removed, so
// "5550100199" finds "(555) 010-0199". Newest first.
export function search(jobs, query = "") {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const rows = jobs.map(summary).filter((s) => {
    const hay = [s.number, s.customer, s.phone, s.vehicle, s.plate, s.vin, s.type].join(" ").toLowerCase();
    const phone = digits(s.phone);
    return words.every((w) => hay.includes(w) || (digits(w).length >= 3 && digits(w) === w && phone.includes(w)));
  });
  return rows.sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
}

// The number after the highest one used so far, keeping the prefix of the current one.
export function nextFreeNumber(current, jobs) {
  const trailing = (n) => Number(String(n || "").match(/(\d+)\D*$/)?.[1] ?? NaN);
  let best = current;
  for (const j of jobs) {
    if (trailing(j.number) > trailing(best) || !Number.isFinite(trailing(best))) best = j.number;
  }
  return nextNumber(best);
}

// Copies get no id: the page gives a document one when it is first saved as a job.
const unsaved = (d) => {
  const copy = structuredClone(d);
  for (const k of ["id", "savedAt", "fromId", "sample"]) delete copy[k];
  return copy;
};

// A copy that becomes the invoice for the same job: same number, lines and vehicle, today's date.
export function asInvoice(doc, today) {
  return { ...unsaved(doc), type: "invoice", date: today, fromId: doc.id || null };
}

// A blank estimate for a returning customer and vehicle, keeping the shop and settings of the
// document open now.
export function forReturningCustomer(job, current, today, number, blankLines) {
  return {
    ...unsaved(current),
    type: "estimate",
    number,
    date: today,
    customer: { ...job.customer },
    vehicle: { ...job.vehicle, mileageIn: "", mileageOut: "" },
    concern: "",
    lines: blankLines,
    settings: { ...current.settings, discount: "", paid: "" },
  };
}
