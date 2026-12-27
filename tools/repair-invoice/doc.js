// Free Shop Tools: repair estimate, work order and invoice maker. Totals logic only, no DOM.
// All money is whole cents.

export const DOC_TYPES = {
  estimate: { label: "Estimate", signature: "Customer authorization" },
  workorder: { label: "Repair Order", signature: "Customer authorization" },
  invoice: { label: "Invoice", signature: "Received by" },
};

export const LINE_TYPES = { labor: "Labor", part: "Part", fee: "Fee" };

export function toCents(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function lineTotal(line) {
  const qty = Number(line.qty);
  return Number.isFinite(qty) ? Math.round(qty * toCents(line.price)) : 0;
}

// settings: { taxPct, taxParts, taxLabor, taxFees, suppliesPct, suppliesCap, discount, paid }
export function totals(lines, s) {
  const sub = { labor: 0, part: 0, fee: 0 };
  for (const l of lines) {
    if (sub[l.type] !== undefined) sub[l.type] += lineTotal(l);
  }
  // Shop supplies: a share of labor, optionally capped.
  let supplies = Math.round(sub.labor * (Number(s.suppliesPct) || 0) / 100);
  const cap = toCents(s.suppliesCap);
  if (cap > 0) supplies = Math.min(supplies, cap);
  supplies = Math.max(0, supplies);

  const subtotal = sub.labor + sub.part + sub.fee + supplies;
  const discount = Math.min(Math.max(0, toCents(s.discount)), Math.max(0, subtotal));

  // The discount is spread across the whole bill, so each taxable part shrinks in proportion.
  const keep = subtotal > 0 ? (subtotal - discount) / subtotal : 0;
  let taxable = 0;
  if (s.taxParts) taxable += sub.part;
  if (s.taxLabor) taxable += sub.labor;
  if (s.taxFees) taxable += sub.fee + supplies;
  taxable = Math.round(taxable * keep);
  const tax = Math.round(taxable * (Number(s.taxPct) || 0) / 100);

  const total = subtotal - discount + tax;
  const paid = Math.max(0, toCents(s.paid));
  return { labor: sub.labor, parts: sub.part, fees: sub.fee, supplies, subtotal, discount, taxable, tax, total, paid, balance: total - paid };
}

export function money(cents) {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}$${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

// Next document number: keeps any prefix and zero padding, e.g. "RO-0099" -> "RO-0100".
export function nextNumber(current) {
  const m = String(current || "").match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return current ? `${current}-1` : "1001";
  const [, pre, digits, post] = m;
  const next = String(Number(digits) + 1).padStart(digits.length, "0");
  return `${pre}${next}${post}`;
}

export function blankLine(type = "labor") {
  return { type, desc: "", partNo: "", qty: type === "labor" ? "1.0" : "1", price: "" };
}

// Sample job so the page opens mid-use. Replaced by the shop's own entries.
export const SAMPLE = {
  type: "estimate",
  number: "1001",
  date: "",
  shop: { name: "Your Shop Name", address: "123 Main St, Springfield", phone: "(555) 010-0000", email: "", license: "" },
  customer: { name: "Sample Customer", phone: "(555) 010-0199", email: "" },
  vehicle: { year: "2016", make: "Honda", model: "Accord", engine: "", vin: "", plate: "", mileageIn: "88,412", mileageOut: "" },
  concern: "Grinding noise when braking, front.",
  lines: [
    { type: "labor", desc: "Replace front brake pads and rotors", partNo: "", qty: "1.8", price: "135" },
    { type: "part", desc: "Front brake pads, ceramic", partNo: "", qty: "1", price: "74.99" },
    { type: "part", desc: "Front brake rotor", partNo: "", qty: "2", price: "89.50" },
    { type: "fee", desc: "Brake fluid disposal", partNo: "", qty: "1", price: "5" },
  ],
  settings: { taxPct: "7", taxParts: true, taxLabor: false, taxFees: true, suppliesPct: "5", suppliesCap: "35", discount: "", paid: "" },
  notes: "Estimate valid for 30 days. Parts and labor warranty: 12 months or 12,000 miles.",
};
