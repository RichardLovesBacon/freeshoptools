// Free Shop Tools: multi-point inspection logic. No DOM code, so it can be unit tested.
//
// Each checklist item gets a status: "good", "soon" (needs attention soon) or "now" (needs
// attention now), or "" when it wasn't checked. Tire tread and brake pad readings set their
// own status from limits the shop chooses.

export const STATUS = {
  good: { label: "Good", long: "Good", mark: "\u2713" },
  soon: { label: "Soon", long: "Needs attention soon", mark: "!" },
  now: { label: "Now", long: "Needs attention now", mark: "\u2717" },
};
const RANK = { "": 0, good: 1, soon: 2, now: 3 };

export const TIRES = [["lf", "Left front"], ["rf", "Right front"], ["lr", "Left rear"], ["rr", "Right rear"]];
export const BRAKES = [["front", "Front brake pads"], ["rear", "Rear brake pads or shoes"]];

// A starting list. Shops add, rename and remove items to match their own sheet.
export const DEFAULT_TEMPLATE = [
  { id: "hood", title: "Under the hood", items: [
    ["oil", "Engine oil level and condition"], ["coolant", "Coolant level and condition"], ["brake-fluid", "Brake fluid"],
    ["ps-fluid", "Power steering fluid"], ["trans-fluid", "Transmission fluid"], ["washer", "Washer fluid"],
    ["belts", "Drive belts"], ["hoses", "Radiator and heater hoses"], ["air-filter", "Engine air filter"],
    ["cabin-filter", "Cabin air filter"], ["battery", "Battery, cables and terminals"],
  ] },
  { id: "lights", title: "Lights, wipers and glass", items: [
    ["headlights", "Headlights and high beams"], ["brake-lights", "Brake lights"], ["signals", "Turn signals and hazards"],
    ["wipers", "Wiper blades"], ["windshield", "Windshield chips and cracks"], ["horn", "Horn"],
  ] },
  { id: "under", title: "Under the vehicle", items: [
    ["shocks", "Shocks and struts"], ["steering", "Steering linkage and tie rod ends"], ["ball-joints", "Ball joints"],
    ["cv", "CV axles and boots"], ["exhaust", "Exhaust system"], ["leaks", "Fluid leaks"], ["brake-lines", "Brake lines and hoses"],
  ] },
  { id: "wheels", title: "Tires and brakes", items: [
    ["tire-wear", "Tire wear pattern and sidewalls"], ["rotors", "Rotors and drums"], ["parking-brake", "Parking brake"],
  ] },
].map((s) => ({ ...s, items: s.items.map(([id, label]) => ({ id, label })) }));

// Limits are "at or below". Tread is in 32nds of an inch, pads in millimetres.
export const DEFAULT_LIMITS = { treadSoon: 4, treadNow: 2, padSoon: 4, padNow: 2 };

// A new, empty inspection. It keeps its own copy of the checklist and limits, so changing the
// shop's checklist later doesn't change inspections already done.
export function blankInspection(today, shop = {}, checklist = DEFAULT_TEMPLATE, limits = DEFAULT_LIMITS) {
  return {
    date: today,
    tech: "",
    shop: { name: shop.name || "", phone: shop.phone || "", address: shop.address || "" },
    customer: { name: "", phone: "" },
    vehicle: { year: "", make: "", model: "", engine: "", vin: "", plate: "", mileage: "" },
    items: {},
    tires: Object.fromEntries(TIRES.map(([k]) => [k, { tread: "", psi: "" }])),
    brakes: { front: "", rear: "" },
    battery: { rated: "", tested: "" },
    notes: "",
    checklist: structuredClone(checklist),
    limits: { ...DEFAULT_LIMITS, ...limits },
  };
}

const checklistOf = (insp) => (Array.isArray(insp.checklist) ? insp.checklist : DEFAULT_TEMPLATE);
const limitsOf = (insp) => ({ ...DEFAULT_LIMITS, ...insp.limits });

const num = (v) => (String(v ?? "").trim() === "" ? NaN : Number(v));

// Status from a reading: "" when there's no reading.
export function readingStatus(value, soonAtOrBelow, nowAtOrBelow) {
  const v = num(value);
  if (!Number.isFinite(v)) return "";
  if (v <= nowAtOrBelow) return "now";
  if (v <= soonAtOrBelow) return "soon";
  return "good";
}

export const worst = (statuses) => statuses.reduce((w, s) => (RANK[s || ""] > RANK[w] ? s : w), "");

export function tireStatus(tire, limits) { return readingStatus(tire?.tread, limits.treadSoon, limits.treadNow); }
export function padStatus(mm, limits) { return readingStatus(mm, limits.padSoon, limits.padNow); }

// Battery test as a share of the rated cold cranking amps, or null without both numbers.
export function batteryPct(b) {
  const rated = num(b?.rated), tested = num(b?.tested);
  return rated > 0 && tested >= 0 ? (tested / rated) * 100 : null;
}

// Everything checked, flattened: checklist items, then a line per tire and brake reading.
export function results(insp, template = checklistOf(insp), limits = limitsOf(insp)) {
  const out = [];
  for (const section of template) {
    for (const item of section.items) {
      const r = insp.items?.[item.id] || {};
      out.push({ id: item.id, section: section.title, label: item.label, status: r.status || "", note: r.note || "" });
    }
  }
  for (const [k, name] of TIRES) {
    const t = insp.tires?.[k] || {};
    const status = tireStatus(t, limits);
    if (status) out.push({ id: `tire-${k}`, section: "Tires and brakes", label: `${name} tire`, status, note: `${num(t.tread)}/32" tread` });
  }
  for (const [k, name] of BRAKES) {
    const status = padStatus(insp.brakes?.[k], limits);
    if (status) out.push({ id: `brake-${k}`, section: "Tires and brakes", label: name, status, note: `${num(insp.brakes[k])} mm` });
  }
  return out;
}

export function summary(insp, template = checklistOf(insp), limits = limitsOf(insp)) {
  const all = results(insp, template, limits);
  const count = (s) => all.filter((r) => r.status === s).length;
  const order = { now: 0, soon: 1 };
  return {
    good: count("good"),
    soon: count("soon"),
    now: count("now"),
    unchecked: all.filter((r) => !r.status).length,
    flagged: all.filter((r) => r.status === "now" || r.status === "soon").sort((a, b) => order[a.status] - order[b.status]),
  };
}

// Worth keeping in history: something about the customer or vehicle, or anything checked.
export function worthSaving(insp) {
  const c = insp.customer || {}, v = insp.vehicle || {};
  return [c.name, c.phone, v.vin, v.plate, v.make].some((s) => String(s || "").trim())
    || Object.values(insp.items || {}).some((r) => r.status || String(r.note || "").trim())
    || Object.values(insp.tires || {}).some((t) => String(t.tread || "").trim())
    || [insp.brakes?.front, insp.brakes?.rear].some((s) => String(s || "").trim());
}

// "2026-12-27" as "12/27/2026"; anything else is left as it is.
export function usDate(iso) {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${Number(m[2])}/${Number(m[3])}/${m[1]}` : String(iso || "");
}

// What the invoice maker needs to start an estimate from this inspection: one labor line per
// flagged item, worst first, with the price left for the shop to fill in.
export function estimateHandoff(insp, template = checklistOf(insp), limits = limitsOf(insp)) {
  const { flagged } = summary(insp, template, limits);
  const { mileage, ...vehicle } = insp.vehicle || {};
  return {
    customer: { name: insp.customer?.name || "", phone: insp.customer?.phone || "", email: "" },
    vehicle: { ...vehicle, mileageIn: mileage || "", mileageOut: "" },
    concern: `Found on multi-point inspection ${usDate(insp.date)}`.trim() + ".",
    lines: flagged.map((r) => ({
      type: "labor",
      desc: `${r.label}${r.note ? `: ${r.note}` : ""} (${STATUS[r.status].long.toLowerCase()})`,
      partNo: "",
      qty: "1.0",
      price: "",
    })),
  };
}

// Newest first; every word of the query has to appear in the customer, phone, vehicle,
// plate, VIN or date.
export function searchInspections(list, query = "") {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  const text = (i) => [i.customer?.name, i.customer?.phone, i.vehicle?.year, i.vehicle?.make, i.vehicle?.model,
    i.vehicle?.plate, i.vehicle?.vin, i.date].join(" ").toLowerCase();
  return list.filter((i) => words.every((w) => text(i).includes(w)))
    .sort((a, b) => String(b.savedAt).localeCompare(String(a.savedAt)));
}

// A short id for a new checklist item, unique within the template.
export function itemId(label, template) {
  const base = String(label).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "item";
  const used = new Set(template.flatMap((s) => s.items.map((i) => i.id)));
  let id = `c-${base}`, n = 2;
  while (used.has(id)) id = `c-${base}-${n++}`;
  return id;
}
