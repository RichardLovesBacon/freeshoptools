// Free Shop Tools: VIN decoder and recall check. Only the VIN, or the year, make and model,
// is sent anywhere: to NHTSA's public vPIC and recalls APIs. Recent lookups stay in this browser.
import { cleanVin, vinProblem, checkDigitOk, decodeUrl, recallsUrl, parseDecode, parseRecalls, titleMake } from "../repair-invoice/vin.js";
import { getJson, recallNodes, OFFLINE } from "../repair-invoice/vin-ui.js";
import { specGroups, specText, vinParts, yearFromVin, makesUrl, modelsUrl, namesFrom, yearOptions,
  RECENT_KEY, parseRecent, addRecent, handoffVehicle } from "./decode.js";

const $ = (id) => document.getElementById(id);
const HANDOFF_KEY = "fst.meta.handoff";
let current = null;   // { vin, vehicle, name, groups } for the decode on screen

function status(text, bad = false) {
  $("status").textContent = text;
  $("status").classList.toggle("bad", bad);
}

// ---- Typing the VIN ----
function countText() {
  const vin = cleanVin($("vin").value);
  const el = $("vin-count");
  el.classList.remove("bad", "ok");
  if (!vin) { el.textContent = ""; return; }
  if (/[IOQ]/.test(vin)) { el.textContent = "VINs never use I, O or Q. Check for a 1 or a 0."; el.classList.add("bad"); return; }
  if (vin.length < 17) { el.textContent = `${vin.length} of 17 characters`; return; }
  if (vin.length > 17) { el.textContent = `${vin.length} characters: a VIN has 17.`; el.classList.add("bad"); return; }
  const y = yearFromVin(vin);
  const ok = checkDigitOk(vin);
  el.textContent = `17 characters. ${ok ? "Check digit adds up." : "Check digit doesn't add up: check for a typo."}${y ? ` Model year ${y.likely}.` : ""}`;
  el.classList.add(ok ? "ok" : "bad");
}

// ---- Decoding ----
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function renderSpecs(groups) {
  const box = $("specs");
  box.textContent = "";
  for (const g of groups) {
    const sec = el("section", "spec-group");
    sec.append(el("h3", "", g.title));
    const dl = el("dl");
    for (const [label, value] of g.rows) dl.append(el("dt", "", label), el("dd", "", value));
    sec.append(dl);
    box.append(sec);
  }
}

function renderParts(vin) {
  const box = $("parts");
  box.textContent = "";
  for (const p of vinParts(vin)) {
    const d = el("div", `vin-part${p.ok ? "" : " is-bad"}`);
    d.append(el("span", "vin-part-chars", p.chars),
      el("span", "vin-part-pos", p.from === p.to ? `Position ${p.from}` : `Positions ${p.from} to ${p.to}`),
      el("b", "", p.name), el("span", "vin-part-note", p.note));
    box.append(d);
  }
}

async function showRecalls(year, make, model, msgEl, listEl) {
  msgEl.textContent = "Checking recalls\u2026";
  msgEl.className = "";
  listEl.textContent = "";
  let list;
  try {
    list = parseRecalls(await getJson(recallsUrl(year, make, model)));
  } catch {
    msgEl.textContent = OFFLINE;
    msgEl.className = "bad";
    return;
  }
  const name = `${year} ${titleMake(make)} ${model}`;
  const serious = list.filter((r) => r.parkIt || r.parkOutside).length;
  msgEl.textContent = list.length
    ? `NHTSA lists ${list.length} recall${list.length === 1 ? "" : "s"} for the ${name}.${serious ? ` ${serious} ${serious === 1 ? "says" : "say"} not to drive it or to park it outside.` : ""}`
    : `NHTSA lists no recalls for the ${name}.`;
  if (serious) msgEl.className = "bad";
  if (list.length) listEl.append(recallNodes(list));
}

async function decode(raw, { scrolled = true } = {}) {
  const vin = cleanVin(raw);
  $("vin").value = vin;
  countText();
  const problem = vinProblem(vin);
  if (problem) { status(problem, true); $("vin").focus(); return; }
  status("Looking up the VIN\u2026");
  let json;
  try {
    json = await getJson(decodeUrl(vin));
  } catch {
    status(OFFLINE, true);
    return;
  }
  const d = parseDecode(json);
  if (d.error) { status(d.error, true); return; }
  const r = json.Results[0];
  const v = d.vehicle;
  const name = [v.year, v.make, v.model].filter(Boolean).join(" ");
  const groups = specGroups(r);
  current = { vin, vehicle: v, name, groups };

  $("veh-name").textContent = name;
  const drive = groups.flatMap((g) => g.rows).find(([l]) => l === "Drive")?.[1];
  const body = groups.flatMap((g) => g.rows).find(([l]) => l === "Body")?.[1];
  $("veh-sub").textContent = [v.engine, body, drive].filter(Boolean).join(" \u00b7 ");
  $("veh-vin").textContent = `VIN ${vin}`;
  const warn = d.warning || (!checkDigitOk(vin) ? "The VIN's check digit doesn't add up, so a character may be mistyped. Some imports don't use a check digit." : "");
  $("veh-warn").textContent = warn;
  $("veh-warn").hidden = !warn;
  renderSpecs(groups);
  renderParts(vin);
  $("result").hidden = false;
  status("");
  document.title = `${name} | VIN Decoder | Free Shop Tools`;
  try { history.replaceState(null, "", `?vin=${vin}`); } catch { /* file:// */ }

  saveRecent({ vin, name, engine: v.engine, at: new Date().toISOString() });
  if (scrolled) $("result").scrollIntoView({ block: "start", behavior: "smooth" });
  await showRecalls(v.year, v.make, d.recallModel, $("recall-msg"), $("recalls"));
}

// ---- Scanning ----
async function scanPhoto() {
  const input = $("scan-input");
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  status("Reading the photo\u2026");
  let found;
  try {
    const { scanVin } = await import("../repair-invoice/vin-scan.js");
    found = await scanVin(file, (text) => status(text));
  } catch {
    status("The scanner couldn't load or couldn't read that photo. The first scan needs an internet connection. You can also type the VIN in.", true);
    return;
  }
  if (!found) {
    status("No VIN found in that photo. Get close so the VIN or its barcode fills most of the picture, avoid glare, and hold steady. Or type the VIN in.", true);
    return;
  }
  await decode(found.vin);
  if (found.source !== "barcode" && !$("status").classList.contains("bad")) {
    status(`Read ${found.vin} from the photo. Check it against the car before you rely on it.`);
  }
}

// ---- Recent lookups ----
function readRecent() {
  try { return parseRecent(localStorage.getItem(RECENT_KEY)); } catch { return []; }
}

function saveRecent(entry) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify({ recent: addRecent(readRecent(), entry) })); } catch { /* private mode */ }
  renderRecent();
}

function renderRecent() {
  const list = readRecent();
  $("recent-card").hidden = !list.length;
  const ul = $("recent");
  ul.textContent = "";
  for (const r of list) {
    const li = el("li");
    const b = el("button", "recent-item");
    b.type = "button";
    b.dataset.vin = r.vin;
    b.append(el("b", "", r.name || r.vin), el("span", "", [r.engine, r.vin].filter(Boolean).join(" \u00b7 ")));
    li.append(b);
    ul.append(li);
  }
}

// ---- Recalls by year, make and model ----
function fillSelect(sel, names, prompt, label = (n) => n) {
  sel.textContent = "";
  sel.append(new Option(prompt, ""));
  for (const n of names) sel.append(new Option(label(n), n));
}

async function onYear() {
  const year = $("m-year").value;
  const make = $("m-make"), model = $("m-model");
  fillSelect(model, [], "Pick the make first");
  model.disabled = true;
  $("m-check").disabled = true;
  if (!year) { fillSelect(make, [], "Pick the year first"); make.disabled = true; return; }
  fillSelect(make, [], "Loading makes\u2026");
  make.disabled = true;
  try {
    const names = namesFrom(await getJson(makesUrl(year)), "make");
    fillSelect(make, names, names.length ? "Pick a make" : "No makes with recalls that year", titleMake);
    make.disabled = !names.length;
    $("m-msg").textContent = "";
  } catch {
    fillSelect(make, [], "Couldn't load makes");
    $("m-msg").textContent = OFFLINE;
  }
}

async function onMake() {
  const year = $("m-year").value, make = $("m-make").value;
  const model = $("m-model");
  $("m-check").disabled = true;
  if (!make) { fillSelect(model, [], "Pick the make first"); model.disabled = true; return; }
  fillSelect(model, [], "Loading models\u2026");
  model.disabled = true;
  try {
    const names = namesFrom(await getJson(modelsUrl(year, make)), "model");
    fillSelect(model, names, names.length ? "Pick a model" : "No models with recalls");
    model.disabled = !names.length;
    $("m-msg").textContent = "";
  } catch {
    fillSelect(model, [], "Couldn't load models");
    $("m-msg").textContent = OFFLINE;
  }
}

// ---- Handing the vehicle to the estimate or inspection ----
function handoff(kind, page) {
  if (!current) return;
  const vehicle = handoffVehicle(current.vin, current.vehicle);
  const h = kind === "estimate"
    ? { kind, from: "vin", customer: {}, vehicle, concern: "", lines: [] }
    : { kind, from: "vin", vehicle };
  try {
    localStorage.setItem(HANDOFF_KEY, JSON.stringify(h));
  } catch {
    status("This browser won't let the page save anything, so the vehicle can't be passed on. Copy the VIN instead.", true);
    return;
  }
  location.href = page;
}

async function copySpecs() {
  if (!current) return;
  const text = specText(current.vin, current.name, current.groups);
  try {
    await navigator.clipboard.writeText(text);
    status("Copied the specs. Paste them into a parts order, a note or a text.");
  } catch {
    status("This browser wouldn't copy. Select the specs on the page and copy them instead.", true);
  }
}

function init() {
  fillSelect($("m-year"), yearOptions(), "Pick a year");
  $("vin").addEventListener("input", countText);
  $("vin-form").addEventListener("submit", (e) => { e.preventDefault(); decode($("vin").value); });
  $("scan").addEventListener("click", () => $("scan-input").click());
  $("scan-input").addEventListener("change", scanPhoto);
  $("to-estimate").addEventListener("click", () => handoff("estimate", "../repair-invoice/"));
  $("to-inspection").addEventListener("click", () => handoff("inspection", "../inspection/"));
  $("copy").addEventListener("click", copySpecs);
  // NHTSA's VIN search can't be filled in from a link, so copy the VIN for pasting there.
  $("nhtsa-vin").addEventListener("click", () => {
    if (!current) return;
    const { vin } = current;
    Promise.resolve().then(() => navigator.clipboard.writeText(vin)).then(
      () => status(`Copied ${vin}. Paste it into the search box on NHTSA's recalls page.`),
      () => status(`Type ${vin} into the search box on NHTSA's recalls page.`));
  });
  $("print").addEventListener("click", () => window.print());
  $("recent").addEventListener("click", (e) => {
    const b = e.target.closest("[data-vin]");
    if (b) decode(b.dataset.vin);
  });
  $("recent-clear").addEventListener("click", () => {
    try { localStorage.removeItem(RECENT_KEY); } catch { /* private mode */ }
    renderRecent();
  });
  $("m-year").addEventListener("change", onYear);
  $("m-make").addEventListener("change", onMake);
  $("m-model").addEventListener("change", () => { $("m-check").disabled = !$("m-model").value; });
  $("model-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const year = $("m-year").value, make = $("m-make").value, model = $("m-model").value;
    if (year && make && model) showRecalls(year, make, model, $("m-msg"), $("m-recalls"));
  });
  renderRecent();
  // A link such as /tools/vin-decoder/?vin=... decodes straight away.
  const fromUrl = new URLSearchParams(location.search).get("vin");
  if (fromUrl) decode(fromUrl, { scrolled: false });
}

init();
