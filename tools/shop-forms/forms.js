// Free Shop Tools: printable shop forms. Builds the blank forms as HTML, sized in inches for the
// printer. Everything the shop types goes through esc(), so the forms are safe to put in the page.
import { DEFAULT_TEMPLATE, DEFAULT_LIMITS, TIRES } from "../inspection/inspect.js";

export const STORE_KEY = "fst.shopForms.v1";

// Each form has its own page under /tools/shop-forms/<slug>/.
export const FORMS = {
  workorder: { label: "Work order", title: "Repair Order", slug: "work-order-template", number: "RO #" },
  estimate: { label: "Estimate", title: "Estimate", slug: "auto-repair-estimate-template", number: "Estimate #" },
  invoice: { label: "Invoice", title: "Invoice", slug: "auto-repair-invoice-template", number: "Invoice #" },
  authorization: { label: "Repair authorization", title: "Repair Authorization", slug: "repair-authorization-form" },
  checkin: { label: "Vehicle check-in sheet", title: "Vehicle Check-In", slug: "vehicle-check-in-sheet" },
  keydrop: { label: "Key drop envelope", title: "After-Hours Key Drop", slug: "key-drop-envelope" },
  inspection: { label: "Inspection checklist", title: "Vehicle Inspection", slug: "vehicle-inspection-checklist" },
  ppi: { label: "Used car inspection", title: "Used Car Inspection", slug: "used-car-inspection-checklist" },
};

export function formPath(form) {
  return `/tools/shop-forms/${FORMS[form].slug}/`;
}

// Paper for the key drop form. Half: two forms on a letter page, cut apart and put in an
// envelope. Env10: printed straight onto a #10 business envelope.
export const KEY_PAPERS = {
  half: { label: "Letter paper, two to a page, to cut apart", w: 8.5, h: 5.5 },
  env10: { label: "A #10 envelope (4 1/8 × 9 1/2 in)", w: 9.5, h: 4.125 },
};

export const DEFAULT_TERMS =
  "I authorize the repair work written above, along with the parts and materials it needs, and a road test as needed to check the work. " +
  "I understand you will call me for approval before doing any work not written above, or before the total goes over the amount I approve. " +
  "An express mechanic's lien is acknowledged on the vehicle to secure the amount of the repairs. " +
  "The shop is not responsible for loss or damage to the vehicle or to articles left in it in case of fire, theft or any other cause beyond its control.";

export const DEFAULT_DROP_NOTE =
  "Lock the vehicle, fill this in, put the keys inside, seal it and drop it through the slot. We'll call you once we've looked at it.";

export const DEFAULT_PPI_NOTE =
  "This reports what we could see and test on the date above, without taking anything apart. It isn't a warranty.";

// The used car checklist. Same shape as the inspection tool's checklist.
export const PPI_TEMPLATE = [
  { id: "body", title: "Body and frame", items: [
    "Paint and panel gaps (signs of past repairs)", "Rust: rockers, wheel wells, doors", "Frame and unibody",
    "Signs of flood: silt, rust under the seats, smell", "Glass, mirrors and lights", "Doors, hood and trunk",
  ] },
  { id: "hood", title: "Under the hood", items: [
    "Engine oil level and condition", "Coolant level and condition", "Transmission and brake fluid",
    "Belts and hoses", "Battery and charging", "Cold start: noises, smoke", "Signs of overheating",
  ] },
  { id: "under", title: "Under the vehicle", items: [
    "Fluid leaks", "Shocks and struts", "Steering, tie rods and ball joints", "Bushings and mounts", "CV axles and boots",
    "Exhaust and brake lines",
  ] },
  { id: "wheels", title: "Tires and brakes", items: [
    "Tire wear and age (DOT date)", "Tires match", "Brake pads, rotors and drums", "Parking brake",
  ] },
  { id: "inside", title: "Inside", items: [
    "Warning lights: all on at key-on, off running", "Odometer matches the wear and records", "AC and heat",
    "Windows, locks and mirrors", "Radio, screen and cameras", "Seats and seat belts", "Smell: smoke, mildew, coolant",
  ] },
  { id: "drive", title: "Road test", items: [
    "Starts and idles smoothly", "Acceleration and power", "Shifting", "Brakes: stops straight, no pulsing",
    "Steering: tracks straight, no play", "Noises: clunks, hums, whines", "Cruise control",
  ] },
].map((sec) => ({ ...sec, items: sec.items.map((label, i) => ({ id: `${sec.id}-${i}`, label })) }));

export const DEFAULTS = {
  form: "authorization",
  shop: "",
  address: "",
  phone: "",
  license: "",
  copies: 1,
  terms: DEFAULT_TERMS,
  storageDays: "",
  storageFee: "",
  partsChoice: true,
  phoneLog: true,
  warnings: true,
  belongings: true,
  keyPaper: "half",
  dropNote: DEFAULT_DROP_NOTE,
  threeCs: true,
  estimateDays: "30",
  warranty: "",
  readings: true,
  inspApproval: true,
  ppiNote: DEFAULT_PPI_NOTE,
  roadTest: true,
  ppiCost: true,
};

export const MAX_COPIES = 50;
const INVOICE_SAMPLE_SHOP = "Your Shop Name";

export function esc(v) {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function copies(v) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, MAX_COPIES);
}

// A whole number of days or a dollar amount, or "" when it's blank or doesn't make sense.
function positive(v, money) {
  const t = String(v ?? "").replace(/[$,\s]/g, "");
  if (t === "") return "";
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) return "";
  return money ? String(Math.round(n * 100) / 100) : String(Math.round(n));
}

// Saved settings, or on the first visit the shop details from the invoice maker.
export function load(saved, invoice) {
  const s = { ...DEFAULTS };
  if (saved && typeof saved === "object") {
    for (const k of Object.keys(DEFAULTS)) {
      if (saved[k] === undefined || saved[k] === null) continue;
      s[k] = typeof DEFAULTS[k] === "boolean" ? saved[k] === true : typeof DEFAULTS[k] === "number" ? copies(saved[k]) : String(saved[k]);
    }
  } else {
    const shop = invoice?.shop;
    if (shop && shop.name && shop.name !== INVOICE_SAMPLE_SHOP) {
      s.shop = String(shop.name);
      s.address = String(shop.address || "");
      s.phone = String(shop.phone || "");
      s.license = String(shop.license || "");
    }
  }
  if (!FORMS[s.form]) s.form = DEFAULTS.form;
  if (!KEY_PAPERS[s.keyPaper]) s.keyPaper = DEFAULTS.keyPaper;
  if (!s.terms.trim()) s.terms = DEFAULT_TERMS;
  s.estimateDays = positive(s.estimateDays, false);
  s.storageDays = positive(s.storageDays, false);
  s.storageFee = positive(s.storageFee, true);
  return s;
}

export function money(v) {
  const n = Number(v);
  return `$${n.toFixed(n % 1 ? 2 : 0)}`;
}

// The storage sentence, when both the days and the daily fee are set.
export function storageLine(s) {
  const days = positive(s.storageDays, false);
  const fee = positive(s.storageFee, true);
  if (!days || !fee) return "";
  const d = Number(days) === 1 ? "1 day" : `${days} days`;
  return `Vehicles left more than ${d} after we tell you the work is finished are charged storage of ${money(fee)} a day.`;
}

function header(s, title, extra = "") {
  const details = [s.address, s.phone].filter((x) => String(x).trim()).map(esc).join(" &middot; ");
  const license = String(s.license).trim() ? `<p class="sf-license">${esc(s.license)}</p>` : "";
  return `<header class="sf-head">
  <div class="sf-shop"><p class="sf-shop-name">${esc(s.shop) || "&nbsp;"}</p>${details ? `<p class="sf-shop-details">${details}</p>` : ""}${license}</div>
  <div class="sf-title"><h2>${esc(title)}</h2>${extra}</div>
</header>`;
}

// A labelled blank to write on. Width is a share of the row.
function blank(label, grow = 1) {
  return `<span class="sf-blank" style="flex-grow:${grow}"><span class="sf-label">${esc(label)}</span></span>`;
}

function row(...cells) {
  return `<div class="sf-row">${cells.join("")}</div>`;
}

function lines(n, cls = "") {
  return `<div class="sf-lines ${cls}">${'<span class="sf-line"></span>'.repeat(n)}</div>`;
}

function box(label) {
  return `<span class="sf-check"><span class="sf-box"></span>${esc(label)}</span>`;
}

function paragraphs(text) {
  return String(text).split(/\n\s*\n|\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join("");
}

function customerVehicle(mileageOut = false) {
  return `<section class="sf-section sf-two">
  <div><h3>Customer</h3>
    ${row(blank("Name"))}
    ${row(blank("Phone"), blank("Other phone"))}
    ${row(blank("Email"))}
    ${row(blank("Address"))}
  </div>
  <div><h3>Vehicle</h3>
    ${row(blank("Year", 0.6), blank("Make"), blank("Model"))}
    ${row(blank("Color", 0.8), blank("Plate", 1))}
    ${row(blank("VIN"))}
    ${mileageOut ? row(blank("Mileage in"), blank("Mileage out"), blank("Engine")) : row(blank("Mileage in"), blank("Engine"))}
  </div>
</section>`;
}

function signature(who = "Customer signature") {
  return `<div class="sf-sign">${blank(who, 3)}${blank("Date", 1)}</div>`;
}

export function authorizationHtml(s) {
  const st = storageLine(s);
  const work = Array.from({ length: 6 }, () => '<tr><td></td><td></td></tr>').join("");
  const phoneRows = Array.from({ length: 3 }, () => "<tr><td></td><td></td><td></td><td></td><td></td></tr>").join("");
  return `<article class="sf-page sf-letter sf-auth">
${header(s, FORMS.authorization.title, `<p class="sf-ro"><span>RO #</span><span>Date</span></p>`)}
${customerVehicle()}
<section class="sf-section">
  <h3>What the customer says is wrong</h3>
  ${lines(2)}
</section>
<section class="sf-section">
  <h3>Work authorized</h3>
  <table class="sf-work"><thead><tr><th>Work</th><th>Estimate</th></tr></thead><tbody>${work}</tbody>
  <tfoot><tr><th>Estimated total, with parts, labor, fees and tax</th><td></td></tr></tfoot></table>
</section>
<section class="sf-section sf-approve">
  <p><span class="sf-box"></span> <b>Diagnosis first.</b> I authorize up to <span class="sf-amount"></span> to find the cause. Call me with an estimate before any repairs.</p>
  <p><span class="sf-box"></span> <b>Call me before</b> the total goes over <span class="sf-amount"></span>.</p>
  <p class="sf-reach">Best way to reach me: ${box("Call")} ${box("Text")} ${box("Email")}</p>
  ${s.partsChoice ? `<p class="sf-parts">Replaced parts: ${box("Return them to me")} ${box("You may throw them away")} <span class="sf-small">Parts sent back for a core charge or warranty claim can't be returned.</span></p>` : ""}
</section>
<section class="sf-terms">${paragraphs(s.terms)}${st ? `<p>${esc(st)}</p>` : ""}</section>
${signature()}
<div class="sf-row sf-printed">${blank("Printed name", 3)}${blank("Written up by", 1)}</div>
${s.phoneLog ? `<section class="sf-section sf-log">
  <h3>Approvals by phone</h3>
  <table class="sf-calls"><thead><tr><th>Date and time</th><th>Work added</th><th>Amount</th><th>New total</th><th>Approved by, staff</th></tr></thead><tbody>${phoneRows}</tbody></table>
</section>` : ""}
</article>`;
}

// A plain top view of a car, with the four sides labelled, for marking damage.
export const CAR_SVG = `<svg class="sf-car" viewBox="0 0 440 210" role="img" aria-label="Outline of a car seen from above, front to the left">
  <g fill="none" stroke="#000" stroke-width="2" stroke-linejoin="round">
    <path d="M60 55 Q62 32 95 30 L330 30 Q385 32 392 60 L395 150 Q385 178 330 180 L95 180 Q62 178 60 155 Z"/>
    <path d="M140 42 Q132 105 140 168 L178 160 Q172 105 178 50 Z"/>
    <path d="M300 48 Q310 105 300 162 L332 168 Q344 105 332 42 Z"/>
    <path d="M178 50 L300 48 M178 160 L300 162"/>
    <path d="M73 70 Q68 105 73 140"/>
    <rect x="82" y="16" width="44" height="14" rx="5"/><rect x="82" y="180" width="44" height="14" rx="5"/>
    <rect x="298" y="16" width="44" height="14" rx="5"/><rect x="298" y="180" width="44" height="14" rx="5"/>
    <path d="M158 30 L150 20 L136 20 M158 180 L150 190 L136 190"/>
  </g>
  <g font-family="Arial, sans-serif" font-size="13" text-anchor="middle" fill="#000">
    <text x="22" y="109" transform="rotate(-90 22 105)">FRONT</text>
    <text x="420" y="109" transform="rotate(90 420 105)">REAR</text>
    <text x="236" y="207">DRIVER SIDE</text>
    <text x="236" y="12">PASSENGER SIDE</text>
  </g>
</svg>`;

export function checkinHtml(s) {
  const fuel = ["E", "1/4", "1/2", "3/4", "F"].map((f) => `<span class="sf-fuel-mark"><span class="sf-circle"></span>${f}</span>`).join("");
  const warn = s.warnings ? `<p class="sf-warn"><b>Warning lights on:</b> ${["Check engine", "ABS", "Airbag", "Tire pressure", "Battery", "Oil"].map(box).join(" ")} ${box("Other")}<span class="sf-fill"></span></p>` : "";
  return `<article class="sf-page sf-letter sf-checkin">
${header(s, FORMS.checkin.title, `<p class="sf-ro"><span>RO #</span><span>Date and time in</span></p>`)}
${customerVehicle()}
<section class="sf-section sf-two sf-arrive">
  <div>
    <p><b>Promised by</b> <span class="sf-fill"></span></p>
    <p>${box("Waiting")} ${box("Dropping off")} ${box("Needs a ride")} ${box("Loaner or rental")}</p>
  </div>
  <div>
    <p class="sf-fuel"><b>Fuel</b> ${fuel}</p>
    <p>${box("Wheel lock key")} ${box("Spare key")} ${box("Remote")}</p>
  </div>
</section>
${warn}
<section class="sf-section sf-condition">
  <h3>Condition when it came in</h3>
  <div class="sf-car-wrap">${CAR_SVG}
    <p class="sf-legend">Mark the drawing: <b>D</b> dent &middot; <b>S</b> scratch &middot; <b>C</b> chip &middot; <b>X</b> cracked or broken &middot; <b>R</b> rust &middot; <b>M</b> missing</p>
  </div>
  ${row(blank("Glass, wheels and tires"))}
  ${row(blank("Inside"))}
</section>
<section class="sf-section">
  <h3>What the customer says is wrong</h3>
  ${lines(3)}
</section>
${s.belongings ? `<section class="sf-section">${row(blank("Valuables or items left in the vehicle"))}</section>` : ""}
<p class="sf-agree">I've looked over the vehicle's condition with the shop and agree with what's marked above.</p>
${signature()}
<div class="sf-row sf-printed">${blank("Printed name", 3)}${blank("Checked in by", 1)}</div>
</article>`;
}

export function keydropHtml(s) {
  const paper = KEY_PAPERS[s.keyPaper] ? s.keyPaper : "half";
  const note = String(s.dropNote ?? "").trim();
  return `<article class="sf-page sf-key sf-key-${paper}">
${header(s, FORMS.keydrop.title)}
${note ? `<p class="sf-drop-note">${esc(note)}</p>` : ""}
<div class="sf-key-body">
  <div>
    ${row(blank("Name"))}
    ${row(blank("Best phone"))}
    ${row(blank("Year", 0.5), blank("Make"), blank("Model"))}
    ${row(blank("Color"), blank("Plate"), blank("Mileage"))}
    ${paper === "half" ? `${row(blank("Email"))}${row(blank("Where it's parked"))}` : ""}
  </div>
  <div>
    <p class="sf-key-q">What's wrong, or what you'd like done</p>
    ${lines(paper === "half" ? 5 : 3)}
  </div>
</div>
<div class="sf-key-foot">
  <p>${box("Call me with an estimate before any work")} ${box("OK to do the work above up to")} <span class="sf-amount"></span></p>
  <p>${box("Call")} ${box("Text")} &nbsp; <b>Need it back by</b> <span class="sf-fill sf-short"></span></p>
  ${signature("Signature")}
</div>
</article>`;
}

// A table of blank rows to write in. Columns are [heading, width in inches or "" for the rest].
function table(cls, cols, rows) {
  const head = cols.map(([h, w]) => `<th${w ? ` style="width:${w}in"` : ""}>${esc(h)}</th>`).join("");
  const body = Array.from({ length: rows }, () => `<tr>${"<td></td>".repeat(cols.length)}</tr>`).join("");
  return `<table class="${cls}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function totalsBox(kind) {
  const rows = ["Parts", "Labor", "Shop supplies", "Sublet and fees", "Tax"];
  const last = kind === "invoice" ? ["Total", "Paid", "Balance due"] : [kind === "estimate" ? "Estimated total" : "Total"];
  return `<table class="sf-totals"><tbody>${rows.map((r) => `<tr><th>${r}</th><td></td></tr>`).join("")}${last.map((r) => `<tr class="sf-total"><th>${r}</th><td></td></tr>`).join("")}</tbody></table>`;
}

// The work order, estimate and invoice share one layout: customer and vehicle, what's wrong,
// parts and labor tables, and totals. The top and the bottom differ.
export function documentHtml(s, kind) {
  const f = FORMS[kind];
  const days = positive(s.estimateDays, false);
  const top = {
    workorder: s.threeCs
      ? `<section class="sf-section"><h3>Concern, cause and correction</h3>${table("sf-cs", [["Concern: what the customer says", ""], ["Cause: what we found", ""], ["Correction: what we did", ""]], 3)}</section>`
      : `<section class="sf-section"><h3>What the customer says is wrong</h3>${lines(2)}</section>`,
    estimate: `<section class="sf-section"><h3>What the customer says is wrong</h3>${lines(2)}</section>`,
    invoice: `<section class="sf-section"><h3>Work performed</h3>${lines(3)}</section>`,
  }[kind];
  const labor = kind === "workorder" ? [["Labor", ""], ["Tech", 0.8], ["Hours", 0.6], ["Rate", 0.7], ["Amount", 0.9]] : [["Labor", ""], ["Hours", 0.6], ["Rate", 0.7], ["Amount", 0.9]];
  const warranty = String(s.warranty ?? "").trim();
  const bottom = {
    workorder: `<p class="sf-agree">I authorize the work above, along with the parts and materials it needs. Call me for approval before doing anything else or going over the estimate.</p>
${signature()}
<div class="sf-row sf-printed">${blank("Printed name", 3)}${blank("Written up by", 1)}</div>
<section class="sf-section"><h3>Tech notes and recommendations</h3>${lines(2)}</section>`,
    estimate: `<p class="sf-agree">${days ? `This estimate is good for ${Number(days) === 1 ? "1 day" : `${days} days`}. ` : ""}We'll call you for approval before doing any work not listed above or going over the estimated total.</p>
<p class="sf-approve-line">${box("Approved")} ${box("Declined")} ${box("Call me to talk it over")}</p>
<section class="sf-section"><h3>Recommended, can wait</h3>${lines(2)}</section>
${signature()}
<div class="sf-row sf-printed">${blank("Printed name", 3)}${blank("Written up by", 1)}</div>`,
    invoice: `<p class="sf-pay"><b>Paid by</b> ${box("Cash")} ${box("Card")} ${box("Check #")}<span class="sf-fill sf-short"></span> ${box("Other")}<span class="sf-fill sf-short"></span></p>
${warranty ? `<p class="sf-warranty">${esc(warranty)}</p>` : ""}
${signature("Received by")}
<section class="sf-section"><h3>Recommended for next time</h3>${lines(2)}</section>
<p class="sf-thanks">Thank you for your business.</p>`,
  }[kind];
  return `<article class="sf-page sf-letter sf-doc sf-${kind}">
${header(s, f.title, `<p class="sf-ro"><span>${esc(f.number)}</span><span>Date</span></p>`)}
${customerVehicle(kind !== "estimate")}
${top}
<section class="sf-section">${table("sf-parts", [["Qty", 0.5], ["Part number", 1.5], ["Part", ""], ["Price each", 0.9], ["Amount", 0.9]], 8)}</section>
<section class="sf-section sf-lower">
  <div>${table("sf-labor", labor, 5)}</div>
  ${totalsBox(kind)}
</section>
${bottom}
</article>`;
}

// The shop's own checklist from the inspection tool, when it's a usable one.
export function validChecklist(t) {
  return Array.isArray(t) && t.length > 0 && t.every((sec) => sec && typeof sec.title === "string" && Array.isArray(sec.items)
    && sec.items.every((i) => i && typeof i.label === "string"));
}

export function itemCount(checklist) {
  return checklist.reduce((n, sec) => n + sec.items.filter((i) => i.label.trim()).length, 0);
}

// Splits the sections into two columns of about the same length. A section stays in one column.
export function splitColumns(checklist) {
  const secs = checklist.map((sec) => ({ ...sec, items: sec.items.filter((i) => i.label.trim()) })).filter((sec) => sec.items.length);
  const size = (sec) => sec.items.length + 1;
  const total = secs.reduce((n, sec) => n + size(sec), 0);
  let best = 0;
  let bestDiff = Infinity;
  let run = 0;
  for (let i = 0; i <= secs.length; i++) {
    const diff = Math.abs(total - 2 * run);
    if (diff < bestDiff) { bestDiff = diff; best = i; }
    if (i < secs.length) run += size(secs[i]);
  }
  return [secs.slice(0, best), secs.slice(best)];
}

const MARKS = '<th class="sf-mk" title="Good">&#10003;</th><th class="sf-mk" title="Needs attention soon">!</th><th class="sf-mk" title="Needs attention now">&#10007;</th>';
const BOXES = '<td class="sf-mk"><span class="sf-box"></span></td>'.repeat(3);

function checkTable(sections) {
  if (!sections.length) return "<div></div>";
  const body = sections.map((sec) => `<tr class="sf-sec"><th colspan="4">${esc(sec.title)}</th></tr>`
    + sec.items.map((i) => `<tr><td>${esc(i.label)}</td>${BOXES}</tr>`).join("")).join("");
  return `<table class="sf-checks"><thead><tr><th>Item</th>${MARKS}</tr></thead><tbody>${body}</tbody></table>`;
}

const LEGEND = '<p class="sf-legend sf-marks"><b>&#10003;</b> Good &middot; <b>!</b> Needs attention soon &middot; <b>&#10007;</b> Needs attention now &middot; leave blank if not checked</p>';

function checklistBlock(checklist) {
  const [a, b] = splitColumns(checklist);
  const dense = itemCount(checklist) > 40 ? " sf-dense" : "";
  return `<section class="sf-section sf-two sf-checklist${dense}">${checkTable(a)}${checkTable(b)}</section>`;
}

function recommendTable(title, rows) {
  return table("sf-recs", [[title, ""], ["Now or soon", 1], ["Estimate", 0.9]], rows);
}

export function inspectionHtml(s, checklist = DEFAULT_TEMPLATE, limits = DEFAULT_LIMITS) {
  const list = validChecklist(checklist) ? checklist : DEFAULT_TEMPLATE;
  const lim = { ...DEFAULT_LIMITS, ...limits };
  const tires = `<table class="sf-tires"><thead><tr><th>Tire</th><th>Tread /32</th><th>Pressure</th></tr></thead><tbody>${TIRES.map(([, label]) => `<tr><th>${esc(label)}</th><td></td><td></td></tr>`).join("")}</tbody></table>`;
  const readings = s.readings ? `<section class="sf-section sf-two sf-readings">
  ${tires}
  <div>
    ${row(blank("Front pads, mm"), blank("Rear pads, mm"))}
    ${row(blank("Battery rated CCA"), blank("Tested CCA"))}
    <p class="sf-small">Tread: soon at ${esc(lim.treadSoon)}/32 or less, now at ${esc(lim.treadNow)}/32 or less. Pads: soon at ${esc(lim.padSoon)} mm or less, now at ${esc(lim.padNow)} mm or less.</p>
  </div>
</section>` : "";
  const approval = s.inspApproval ? `<p class="sf-approve-line"><b>Recommended work:</b> ${box("Approved")} ${box("Only what's marked")} ${box("Not today")}</p>
${signature()}` : "";
  return `<article class="sf-page sf-letter sf-insp">
${header(s, FORMS.inspection.title, `<p class="sf-ro"><span>RO #</span><span>Date</span></p>`)}
<section class="sf-section sf-mini">
  ${row(blank("Customer", 2), blank("Phone", 1))}
  ${row(blank("Year", 0.5), blank("Make"), blank("Model"), blank("Mileage", 0.8))}
  ${row(blank("VIN", 2), blank("Plate", 1))}
</section>
${LEGEND}
${checklistBlock(list)}
${readings}
<section class="sf-section">${recommendTable("Recommended work", 5)}</section>
${approval}
<div class="sf-row sf-printed">${blank("Inspected by", 3)}${blank("Date", 1)}</div>
</article>`;
}

export function ppiHtml(s) {
  const list = s.roadTest ? PPI_TEMPLATE : PPI_TEMPLATE.filter((sec) => sec.id !== "drive");
  const note = String(s.ppiNote ?? "").trim();
  const cost = s.ppiCost ? `<section class="sf-section">${table("sf-recs", [["Repairs needed", ""], ["Now or soon", 1], ["Estimate", 0.9]], 4)
    .replace("</tbody></table>", '</tbody><tfoot><tr class="sf-total"><th colspan="2">Estimated repairs, total</th><td></td></tr></tfoot></table>')}</section>` : "";
  return `<article class="sf-page sf-letter sf-insp sf-ppi">
${header(s, FORMS.ppi.title, `<p class="sf-ro"><span>RO #</span><span>Date</span></p>`)}
<section class="sf-section sf-mini">
  ${row(blank("Prepared for", 1.6), blank("Phone", 1), blank("Seller or dealer", 1.4))}
  ${row(blank("Year", 0.5), blank("Make"), blank("Model"), blank("Mileage", 0.8), blank("Asking price", 0.8))}
  ${row(blank("VIN", 2), blank("Color", 0.6), blank("Plate", 0.6))}
</section>
<p class="sf-paper">${box("VIN matches on the dash, door and title")} ${box("Open recalls checked")} ${box("History report seen")} ${box("Service records seen")}</p>
${LEGEND}
${checklistBlock(list)}
<section class="sf-section sf-ppi-read">
  ${row(blank("Tread /32: LF"), blank("RF"), blank("LR"), blank("RR"), blank("Pads mm: front"), blank("rear"))}
  ${row(blank("Scan tool: stored codes", 2), blank("Pending codes", 1.4), blank("Monitors not ready", 1.4))}
</section>
${cost}
<section class="sf-section">${row(blank("Summary for the buyer"))}${lines(1)}</section>
${note ? `<p class="sf-small sf-ppi-note">${esc(note)}</p>` : ""}
<div class="sf-row sf-printed">${blank("Inspected by", 3)}${blank("Date", 1)}</div>
</article>`;
}

// ctx carries the shop's own inspection checklist and limits, read from the inspection tool.
export function formHtml(s, ctx = {}) {
  if (s.form === "workorder" || s.form === "estimate" || s.form === "invoice") return documentHtml(s, s.form);
  if (s.form === "checkin") return checkinHtml(s);
  if (s.form === "keydrop") return keydropHtml(s);
  if (s.form === "inspection") return inspectionHtml(s, ctx.checklist, ctx.limits);
  if (s.form === "ppi") return ppiHtml(s);
  return authorizationHtml(s);
}

// The page size for the print window.
export function pageCss(s) {
  if (s.form === "keydrop" && s.keyPaper === "env10") return "@page { size: 9.5in 4.125in; margin: 0; }";
  if (s.form === "keydrop") return "@page { size: letter; margin: 0; }";
  return "@page { size: letter; margin: 0.4in; }";
}

// The size the form is drawn at, in inches, for the preview.
export function formSize(s) {
  if (s.form === "keydrop") return { ...KEY_PAPERS[s.keyPaper in KEY_PAPERS ? s.keyPaper : "half"] };
  return { w: 8.5, h: 11 };
}

// Every page to print. On letter paper the key drop form goes two to a page, so each copy is a
// page with two forms on it.
export function printHtml(s, ctx = {}) {
  const n = copies(s.copies);
  const one = formHtml(s, ctx);
  if (s.form === "keydrop" && s.keyPaper !== "env10") {
    return Array.from({ length: n }, () => `<div class="sf-sheet">${one}<div class="sf-cut" aria-hidden="true"></div>${one}</div>`).join("");
  }
  return Array.from({ length: n }, () => one).join("");
}
