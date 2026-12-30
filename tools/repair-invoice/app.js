// Free Shop Tools: repair estimate, repair order and invoice maker. Everything stays in this browser.
import { DOC_TYPES, LINE_TYPES, SAMPLE, totals, lineTotal, money, blankLine } from "./doc.js";
import { newId, worthSaving, search, nextFreeNumber, asInvoice, forReturningCustomer } from "./jobs.js";
import { wireVin } from "./vin-ui.js";
import { wireCanned } from "./canned-ui.js";
import { withCanned, isEmptyLine } from "./canned.js";
import { getAll, put, remove } from "../../assets/db.js";

const STORE_KEY = "fst.repairInvoice.v1";
const $ = (id) => document.getElementById(id);
const form = $("doc");

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// The sample isn't saved as a job until the user writes over its customer, vehicle or lines.
function freshSample() {
  const s = structuredClone(SAMPLE);
  s.date = today();
  s.sample = true;
  return s;
}

// A saved document, filled out with any fields added since it was saved.
function withDefaults(saved) {
  const base = freshSample();
  delete base.sample;
  return { ...base, ...saved, shop: { ...base.shop, ...saved.shop }, customer: { ...base.customer, ...saved.customer },
    vehicle: { ...base.vehicle, ...saved.vehicle }, settings: { ...base.settings, ...saved.settings } };
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && Array.isArray(saved.lines)) {
      const d = withDefaults(saved);
      // Documents saved before job history existed: an untouched sample stays a sample.
      if (!d.id && d.customer.name === SAMPLE.customer.name) d.sample = true;
      return d;
    }
  } catch { /* storage blocked or corrupt */ }
  return freshSample();
}

let doc = load();

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(doc)); } catch { /* private mode */ }
}

// ---- Saved jobs ----
let jobs = [];
let jobsReady = false;
let jobDirty = false;     // set by user edits, so opening a job doesn't count as changing it
let jobTimer = null;
const JOB_SAVE_DELAY_MS = 600;

function status(text) { $("status").textContent = text; }

// Copies the open document into history right away; the database write finishes on its own,
// so switching to another document never waits for it.
function writeJob() {
  clearTimeout(jobTimer);
  jobTimer = null;
  if (!jobsReady || !worthSaving(doc)) return;
  doc.id ??= newId();
  doc.savedAt = new Date().toISOString();
  save();
  const record = structuredClone(doc);
  delete record.sample;
  const i = jobs.findIndex((j) => j.id === record.id);
  if (i >= 0) jobs[i] = record; else jobs.push(record);
  renderJobs();
  put("jobs", record).catch(() => status("Saved jobs aren't available in this browser, so this one wasn't kept in history."));
}

function scheduleJobSave() {
  clearTimeout(jobTimer);
  jobTimer = setTimeout(writeJob, JOB_SAVE_DELAY_MS);
}

// Save the open document now, before switching to another.
const flushJob = () => { if (jobTimer) writeJob(); };

const JOB_ROWS = 50;
function renderJobs() {
  const rows = search(jobs, $("jobs-search").value);
  $("jobs-count").textContent = jobs.length ? `(${jobs.length})` : "";
  const body = $("jobs-table").tBodies[0];
  body.textContent = "";
  for (const r of rows.slice(0, JOB_ROWS)) {
    const tr = body.insertRow();
    tr.dataset.id = r.id;
    if (r.id === doc.id) tr.className = "is-open";
    const label = `${(DOC_TYPES[r.type] || DOC_TYPES.estimate).label} ${r.number}`;
    for (const [text, cls] of [[r.date, ""], [label, ""], [r.customer || r.phone, ""], [[r.vehicle, r.plate].filter(Boolean).join(", "), ""], [money(r.total), "num"]]) {
      const td = tr.insertCell();
      td.textContent = text;
      if (cls) td.className = cls;
    }
    const td = tr.insertCell();
    td.className = "job-actions";
    for (const [act, text] of [["open", r.id === doc.id ? "Open now" : "Open"], ["again", "New job"], ["delete", "Delete"]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = act === "delete" ? "btn btn-small btn-quiet" : "btn btn-small";
      b.dataset.job = act;
      b.textContent = text;
      if (act === "open" && r.id === doc.id) b.disabled = true;
      b.setAttribute("aria-label", `${text}: ${label}${r.customer ? `, ${r.customer}` : ""}`);
      td.append(b);
    }
  }
  const q = $("jobs-search").value.trim();
  $("jobs-note").textContent = !jobsReady ? "Saved jobs aren't available in this browser."
    : !jobs.length ? "No saved jobs yet. They appear here as soon as you fill in a customer, vehicle or line."
    : !rows.length ? `No saved jobs match \u201c${q}\u201d.`
    : rows.length > JOB_ROWS ? `Showing the newest ${JOB_ROWS} of ${rows.length}. Search to find older ones.` : "";
}

function showDoc(next) {
  doc = next;
  tidyDocMoney();
  fillFields();
  hideVinPanel();
  renderLines();
  renderJobs();
}

async function onJobAction(e) {
  const b = e.target.closest("[data-job]");
  if (!b) return;
  const job = jobs.find((j) => j.id === b.closest("tr").dataset.id);
  if (!job) return;
  flushJob();
  const name = `${(DOC_TYPES[job.type] || DOC_TYPES.estimate).label} ${job.number}`;
  if (b.dataset.job === "open") {
    showDoc(withDefaults(structuredClone(job)));
    status(`Opened ${name}.`);
    $("doc").scrollIntoView({ block: "start" });
  } else if (b.dataset.job === "again") {
    showDoc(forReturningCustomer(job, doc, today(), nextFreeNumber(doc.number, jobs), [blankLine("labor"), blankLine("part")]));
    status(`New estimate ${doc.number} for ${job.customer?.name || "this customer"}, with the vehicle filled in.`);
    $("concern").focus();
  } else if (b.dataset.job === "delete") {
    if (!confirm(`Delete ${name}${job.customer?.name ? ` for ${job.customer.name}` : ""}? This can't be undone unless you have a backup.`)) return;
    jobs = jobs.filter((j) => j.id !== job.id);
    if (doc.id === job.id) delete doc.id;
    try { await remove("jobs", job.id); } catch { /* already gone */ }
    renderJobs();
    status(`Deleted ${name}.`);
  }
}

async function loadJobs() {
  try {
    jobs = await getAll("jobs");
    jobsReady = true;
  } catch {
    jobsReady = false;
  }
  renderJobs();
}

// Inputs whose id is a path into doc, such as "vehicle.vin" or "settings.taxPct".
const boundInputs = () => document.querySelectorAll("#doc [id]:is(input, textarea, select), .settings-card input[id]");
function getPath(obj, path) { return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj); }
function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  const target = keys.reduce((o, k) => (o[k] ??= {}), obj);
  target[last] = value;
}

function fitTextarea(el) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight + 2}px`;
}

function fillFields() {
  $("type").value = doc.type;
  for (const el of boundInputs()) {
    const v = getPath(doc, el.id);
    if (v === undefined) continue;
    if (el.type === "checkbox") el.checked = !!v; else el.value = v;
  }
  document.querySelectorAll("#doc textarea").forEach(fitTextarea);
}

function tidyDocMoney() {
  for (const l of doc.lines) if (l.price !== "" && Number.isFinite(Number(l.price))) l.price = Number(l.price).toFixed(2);
}

function cell(cls, label, child) {
  const td = document.createElement("td");
  td.className = cls;
  if (label) td.dataset.l = label;
  if (child) td.append(child);
  return td;
}

function input(field, value, attrs = {}) {
  const el = document.createElement("input");
  el.dataset.field = field;
  el.value = value ?? "";
  Object.assign(el, attrs);
  return el;
}

function descBox(value, i) {
  const t = document.createElement("textarea");
  t.className = "desc";
  t.rows = 1;
  t.dataset.field = "desc";
  t.placeholder = "Description";
  t.value = value ?? "";
  t.setAttribute("aria-label", `Line ${i + 1} description`);
  return t;
}

// Money fields are tidied to two decimals when the user leaves them.
function tidyMoney(el) {
  if (el.value === "" || !Number.isFinite(Number(el.value))) return false;
  const fixed = Number(el.value).toFixed(2);
  if (fixed === el.value) return false;
  el.value = fixed;
  return true;
}

function markEmpty() {
  document.querySelectorAll("#doc .opt").forEach((el) => el.classList.toggle("is-empty", !el.value.trim()));
  document.querySelectorAll("#doc .opt-cell").forEach((c) => c.classList.toggle("is-empty", !c.querySelector("input").value.trim()));
  $("lines").classList.toggle("no-partno", doc.lines.every((l) => !String(l.partNo || "").trim()));
}

function renderLines() {
  const body = $("lines").querySelector("tbody");
  body.textContent = "";
  doc.lines.forEach((line, i) => {
    const tr = document.createElement("tr");
    tr.dataset.index = i;
    const sel = document.createElement("select");
    sel.dataset.field = "type";
    sel.setAttribute("aria-label", `Line ${i + 1} type`);
    for (const [v, label] of Object.entries(LINE_TYPES)) sel.append(new Option(label, v));
    sel.value = line.type;
    tr.append(
      cell("c-type", "Type", sel),
      cell("c-desc", "", descBox(line.desc, i)),
      cell("c-part", "Part no.", input("partNo", line.partNo, { ariaLabel: `Line ${i + 1} part number` })),
      cell("c-qty", line.type === "labor" ? "Hours" : "Qty", input("qty", line.qty, { type: "number", step: "0.1", min: "0", inputMode: "decimal", className: "num", ariaLabel: `Line ${i + 1} quantity or hours` })),
      cell("c-price", "Price", input("price", line.price, { type: "number", step: "0.01", inputMode: "decimal", className: "num", ariaLabel: `Line ${i + 1} price` })),
      cell("c-total", "", null),
    );
    const x = document.createElement("button");
    x.type = "button"; x.className = "x-btn"; x.dataset.remove = i; x.textContent = "\u00d7";
    x.setAttribute("aria-label", `Remove line ${i + 1}`);
    tr.append(cell("c-x", "", x));
    body.append(tr);
  });
  body.querySelectorAll("textarea").forEach(fitTextarea);
  update();
}

function update() {
  const t = totals(doc.lines, doc.settings);
  document.querySelectorAll("#lines tbody tr").forEach((tr) => {
    const line = doc.lines[Number(tr.dataset.index)];
    tr.querySelector(".c-total").textContent = money(lineTotal(line));
    tr.classList.toggle("empty-line", !line.desc && !line.price);
    tr.querySelector(".c-qty").dataset.l = line.type === "labor" ? "Hours" : "Qty";
  });
  $("t-labor").textContent = money(t.labor);
  $("t-parts").textContent = money(t.parts);
  $("t-fees").textContent = money(t.fees);
  $("t-supplies").textContent = money(t.supplies);
  $("t-tax").textContent = money(t.tax);
  $("t-taxrate").textContent = doc.settings.taxPct ? `(${doc.settings.taxPct}%)` : "";
  $("t-total").textContent = money(t.total);
  $("t-balance").textContent = money(t.balance);
  // On paper, leave out rows that are zero.
  $("row-supplies").classList.toggle("print-hide", t.supplies === 0);
  $("row-discount").classList.toggle("print-hide", t.discount === 0);
  $("row-paid").classList.toggle("print-hide", t.paid === 0);
  $("row-balance").classList.toggle("print-hide", t.paid === 0);
  const info = DOC_TYPES[doc.type] || DOC_TYPES.estimate;
  markEmpty();
  $("doc-title").textContent = info.label;
  $("sign-label").textContent = info.signature;
  document.title = `${info.label} ${doc.number || ""} | Free Shop Tools`.replace("  ", " ");
  $("to-invoice").hidden = doc.type === "invoice";
  save();
  if (jobDirty) {
    jobDirty = false;
    scheduleJobSave();
  }
}

function onInput(e) {
  const el = e.target;
  if (el.closest("#canned")) return;   // the canned jobs panel handles its own fields
  const tr = el.closest("#lines tbody tr");
  if (tr && el.dataset.field) {
    const line = doc.lines[Number(tr.dataset.index)];
    line[el.dataset.field] = el.value;
    if (el.dataset.field === "type" && el.value === "labor" && line.qty === "1") line.qty = "1.0";
  } else if (el.id) {
    setPath(doc, el.id, el.type === "checkbox" ? el.checked : el.value);
  }
  // Writing over the sample's customer, vehicle or lines makes it a real job.
  if (tr || !/^(shop|settings)\./.test(el.id || "")) delete doc.sample;
  if (el.tagName === "TEXTAREA") fitTextarea(el);
  jobDirty = true;
  update();
}

function addLine(type) {
  doc.lines.push(blankLine(type));
  jobDirty = true;
  renderLines();
  const rows = document.querySelectorAll("#lines tbody tr");
  rows[rows.length - 1]?.querySelector('[data-field="desc"]')?.focus();
}

async function newDocument() {
  const kept = worthSaving(doc) && jobsReady;
  if (!confirm(kept
    ? "Start a new document? This one stays in Saved jobs. Your shop details and settings carry over."
    : "Start a new document? Your shop details and settings stay. The current customer, vehicle and lines are cleared.")) return;
  flushJob();
  const next = {
    ...doc,
    type: "estimate",
    number: nextFreeNumber(doc.number, jobs),
    date: today(),
    customer: { name: "", phone: "", email: "" },
    vehicle: { year: "", make: "", model: "", engine: "", vin: "", plate: "", mileageIn: "", mileageOut: "" },
    concern: "",
    lines: [blankLine("labor"), blankLine("part")],
    settings: { ...doc.settings, discount: "", paid: "" },
  };
  for (const k of ["id", "savedAt", "fromId", "sample"]) delete next[k];
  showDoc(next);
  jobDirty = false;
  status(kept ? "Started a new estimate. The last one is in Saved jobs." : "Started a new estimate.");
  $("customer.name").focus();
}

function makeInvoice() {
  flushJob();
  const from = DOC_TYPES[doc.type]?.label || "estimate";
  const hadJob = worthSaving(doc) && jobsReady;
  if (hadJob && !doc.id) writeJob();
  showDoc(asInvoice(doc, today()));
  jobDirty = true;
  update();
  status(hadJob ? `Made invoice ${doc.number} from the ${from.toLowerCase()}. The ${from.toLowerCase()} is kept in Saved jobs as it was.` : `Switched to an invoice.`);
}

// ---- VIN lookup and recalls ----
const vin = wireVin({
  vehicle: () => doc.vehicle,
  fill(fields) {
    for (const [k, v] of Object.entries(fields)) {
      setPath(doc, `vehicle.${k}`, v);
      $(`vehicle.${k}`).value = v;
    }
    if (Object.keys(fields).some((k) => k !== "vin")) {
      delete doc.sample;
      jobDirty = true;
      update();
    }
  },
});
const hideVinPanel = () => vin.hide();

// ---- Canned jobs ----
const blank = (v) => !String(v ?? "").trim();
wireCanned({
  status,
  lines: () => doc.lines,
  add(job) {
    const start = doc.lines.filter((l) => !isEmptyLine(l)).length;
    doc.lines = withCanned(doc.lines, job);
    delete doc.sample;
    tidyDocMoney();
    jobDirty = true;
    renderLines();
    const added = doc.lines.slice(start);
    const rows = [...document.querySelectorAll("#lines tbody tr")].slice(start);
    const gaps = added.some((l) => blank(l.qty) || blank(l.price));
    status(`Added \u201c${job.name}\u201d, ${added.length} line${added.length === 1 ? "" : "s"}.${gaps ? " Fill in the hours and prices that are blank." : ""}`);
    // Go straight to the first blank hours or price, so the counter person can type it.
    const i = added.findIndex((l) => blank(l.qty) || blank(l.price));
    if (i >= 0) rows[i].querySelector(`[data-field="${blank(added[i].qty) ? "qty" : "price"}"]`).focus();
    else rows[0]?.scrollIntoView({ block: "nearest" });
  },
});

// ---- An estimate started from the inspection form ----
const HANDOFF_KEY = "fst.meta.handoff";

// The inspection form leaves the flagged items here and opens this page.
function takeHandoff() {
  let h;
  try {
    h = JSON.parse(localStorage.getItem(HANDOFF_KEY) || "null");
    localStorage.removeItem(HANDOFF_KEY);
  } catch { return; }
  if (!h || h.kind !== "estimate" || !Array.isArray(h.lines)) return;
  flushJob();
  const next = {
    ...doc,
    type: "estimate",
    number: nextFreeNumber(doc.number, jobs),
    date: today(),
    customer: { name: "", phone: "", email: "", ...h.customer },
    vehicle: { year: "", make: "", model: "", engine: "", vin: "", plate: "", mileageIn: "", mileageOut: "", ...h.vehicle },
    concern: String(h.concern || ""),
    lines: h.lines.length ? h.lines.map((l) => ({ ...blankLine(l.type), ...l })) : [blankLine("labor"), blankLine("part")],
    settings: { ...doc.settings, discount: "", paid: "" },
  };
  for (const k of ["id", "savedAt", "fromId", "sample"]) delete next[k];
  showDoc(next);
  jobDirty = true;
  update();
  if (h.from === "vin") {
    const car = [doc.vehicle.year, doc.vehicle.make, doc.vehicle.model].filter(Boolean).join(" ") || "this vehicle";
    status(`New estimate ${doc.number} for the ${car}, from the VIN decoder. Add the customer, their concern and the work.`);
    $("customer.name").focus();
    return;
  }
  if (h.from === "tire-quote") {
    status(`New estimate ${doc.number} from the tire quote, with ${h.lines.length} line${h.lines.length === 1 ? "" : "s"}. Add the customer and vehicle, and check the tax and shop supplies settings match the quote.`);
    $("customer.name").focus();
    return;
  }
  status(`New estimate ${doc.number} from the ${h.from === "follow-up" ? "follow-up" : "inspection"}, with ${h.lines.length} line${h.lines.length === 1 ? "" : "s"}. Add the hours and prices, and parts for each repair.`);
}

function onBlur(e) {
  const el = e.target;
  const isMoney = el.dataset.field === "price" || ["settings.discount", "settings.paid", "settings.suppliesCap"].includes(el.id);
  if (isMoney && tidyMoney(el)) onInput({ target: el });
}

function init() {
  // A link can ask for a type, such as ?type=workorder from the printable forms, as long as
  // nothing has been typed in yet.
  const askedType = new URLSearchParams(location.search).get("type");
  if (DOC_TYPES[askedType] && !worthSaving(doc)) doc.type = askedType;
  form.addEventListener("focusout", onBlur);
  document.querySelector(".settings-card").addEventListener("focusout", onBlur);
  tidyDocMoney();
  fillFields();
  renderLines();
  form.addEventListener("input", onInput);
  form.addEventListener("change", onInput);
  form.addEventListener("submit", (e) => e.preventDefault());
  document.querySelector(".settings-card").addEventListener("input", onInput);
  document.querySelector(".settings-card").addEventListener("change", onInput);
  $("type").addEventListener("change", (e) => { doc.type = e.target.value; jobDirty = true; update(); });
  $("to-invoice").addEventListener("click", makeInvoice);
  $("jobs-table").addEventListener("click", onJobAction);
  $("jobs-search").addEventListener("input", renderJobs);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushJob(); });
  window.addEventListener("pagehide", () => { flushJob(); });
  form.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]");
    if (add) addLine(add.dataset.add);
    const rm = e.target.closest("[data-remove]");
    if (rm) { doc.lines.splice(Number(rm.dataset.remove), 1); jobDirty = true; renderLines(); }
  });
  $("print").addEventListener("click", () => {
    document.querySelectorAll("#doc textarea").forEach(fitTextarea);
    window.print();
  });
  $("new-doc").addEventListener("click", newDocument);
  $("reset").addEventListener("click", () => {
    if (!confirm("Replace everything with the sample job, including your shop details?")) return;
    flushJob();
    showDoc(freshSample());
  });
  loadJobs().then(takeHandoff);
}

init();
