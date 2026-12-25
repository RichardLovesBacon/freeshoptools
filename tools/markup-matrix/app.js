// Free Shop Tools: Markup Matrix page. All state lives in this browser (localStorage and the link).
import {
  EXAMPLE_TIERS, MODES, ROUNDING, SAMPLE_COSTS,
  toMultiplier, fromMultiplier, toCents, priceFor, validate, cliffs,
  formatMoney, toCSV, encodeTiers, decodeTiers,
} from "./matrix.js";

const STORE_KEY = "fst.markupMatrix.v1";
const $ = (sel) => document.querySelector(sel);

const state = load();

function clone(tiers) {
  return tiers.map((t) => ({ upTo: t.upTo, multiplier: t.multiplier }));
}

function load() {
  const fallback = { tiers: clone(EXAMPLE_TIERS), mode: "multiplier", rounding: "cents", smooth: false };
  const params = new URLSearchParams(location.hash.slice(1));
  const fromLink = decodeTiers(params.get("m"));
  if (fromLink) {
    return {
      tiers: fromLink,
      mode: MODES[params.get("mode")] ? params.get("mode") : "multiplier",
      rounding: ROUNDING[params.get("r")] ? params.get("r") : "cents",
      smooth: params.get("s") === "1",
    };
  }
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && Array.isArray(saved.tiers) && saved.tiers.length) {
      return { ...fallback, ...saved, tiers: clone(saved.tiers) };
    }
  } catch { /* storage blocked or corrupt: start from the example */ }
  return fallback;
}

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* private mode */ }
}

function shareURL() {
  const p = new URLSearchParams({ m: encodeTiers(state.tiers), mode: state.mode, r: state.rounding, s: state.smooth ? "1" : "0" });
  return `${location.origin}${location.pathname}#${p}`;
}

function trim(n, places) {
  return String(+n.toFixed(places));
}

function displayValue(m, mode) {
  if (!Number.isFinite(m)) return "";
  const f = fromMultiplier(m);
  if (mode === "multiplier") return trim(f.multiplier, 3);
  return trim(mode === "markup" ? f.markup : f.gp, 1);
}

function unitText(m) {
  if (!Number.isFinite(m)) return ["", "", ""];
  const f = fromMultiplier(m);
  return [`${trim(f.multiplier, 3)}\u00d7`, `${trim(f.markup, 1)}%`, `${trim(f.gp, 1)}%`];
}

function rangeFrom(i) {
  if (i === 0) return 0;
  const prev = state.tiers[i - 1].upTo;
  return prev === null ? null : toCents(prev) + 1;
}

const opts = () => ({ rounding: state.rounding, smooth: state.smooth });

// ---- tier table: rebuilt on structural changes only, so typing keeps focus ----

function renderTiers() {
  const body = $("#tiers tbody");
  body.textContent = "";
  $("#value-h").textContent = `${MODES[state.mode].label} (${MODES[state.mode].suffix})`;
  $("#tiers").dataset.mode = state.mode; // hides the read-only copy of the unit being entered
  state.tiers.forEach((t, i) => {
    const last = i === state.tiers.length - 1;
    const tr = document.createElement("tr");
    tr.dataset.index = i;

    const range = document.createElement("td");
    range.className = "range";
    const from = rangeFrom(i);
    const fromSpan = document.createElement("span");
    fromSpan.className = "from";
    range.append(fromSpan);
    if (last) {
      range.append(document.createTextNode(" and up"));
    } else {
      const up = document.createElement("input");
      up.type = "number"; up.min = "0.01"; up.step = "0.01"; up.inputMode = "decimal";
      up.value = t.upTo ?? "";
      up.dataset.field = "upTo";
      up.setAttribute("aria-label", `Tier ${i + 1} highest part cost in dollars`);
      range.append(up);
    }
    tr.append(range);

    const valTd = document.createElement("td");
    const val = document.createElement("input");
    val.type = "number"; val.step = state.mode === "multiplier" ? "0.01" : "0.1"; val.inputMode = "decimal";
    val.min = state.mode === "multiplier" ? "1" : "0";
    if (state.mode === "gp") val.max = "99.9";
    val.value = displayValue(t.multiplier, state.mode);
    val.dataset.field = "value";
    val.setAttribute("aria-label", `Tier ${i + 1} ${MODES[state.mode].label.toLowerCase()}`);
    valTd.append(val);
    tr.append(valTd);

    for (const cls of ["u-mult col-multiplier", "u-markup col-markup", "u-gp col-gp", "u-top"]) {
      const td = document.createElement("td");
      td.className = `num ${cls}`;
      tr.append(td);
    }
    const rm = document.createElement("td");
    if (state.tiers.length > 1) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "btn btn-quiet no-print"; b.textContent = "Remove";
      b.dataset.remove = i;
      b.setAttribute("aria-label", `Remove tier ${i + 1}`);
      rm.append(b);
    }
    tr.append(rm);
    body.append(tr);
  });
  update();
}

// ---- everything derived from the tiers ----

function update() {
  const rows = document.querySelectorAll("#tiers tbody tr");
  const issues = validate(state.tiers);
  const badTiers = new Set(issues.map((x) => x.tier));
  rows.forEach((tr) => {
    const i = Number(tr.dataset.index);
    const t = state.tiers[i];
    const [m, mk, gp] = unitText(t.multiplier);
    tr.querySelector(".u-mult").textContent = m;
    tr.querySelector(".u-markup").textContent = mk;
    tr.querySelector(".u-gp").textContent = gp;
    const top = tr.querySelector(".u-top");
    top.textContent = t.upTo !== null && Number.isFinite(t.multiplier) && !badTiers.has(i)
      ? formatMoney(priceFor(state.tiers, t.upTo, opts()).priceCents) : "";
    tr.querySelectorAll("input").forEach((inp) => inp.setAttribute("aria-invalid", badTiers.has(i) ? "true" : "false"));
    const from = tr.querySelector(".from");
    const f = rangeFrom(i);
    const isLast = i === state.tiers.length - 1;
    from.textContent = f === null ? "" : isLast ? formatMoney(f) : `${formatMoney(f)} to`;
  });

  const list = $("#issues");
  list.textContent = "";
  for (const x of issues) {
    const li = document.createElement("li");
    li.textContent = x.message;
    list.append(li);
  }

  const box = $("#cliffs");
  const found = issues.length ? [] : cliffs(state.tiers, { rounding: state.rounding });
  box.textContent = "";
  if (found.length) {
    const p = document.createElement("p");
    const word = found.length === 1 ? "boundary" : "boundaries";
    p.textContent = state.smooth
      ? `Smoothing is on: parts just above ${found.length} tier ${word} are priced at the cheaper tier's top price until the new multiplier catches up.`
      : `Price cliffs at ${found.length} tier ${word}: a part one cent dearer sells for less.`;
    const ul = document.createElement("ul");
    for (const c of found) {
      const li = document.createElement("li");
      li.textContent = `${formatMoney(c.edgeCents)} sells for ${formatMoney(c.belowCents)}, ` +
        `${formatMoney(c.edgeCents + 1)} sells for ${formatMoney(c.aboveCents)} (${formatMoney(c.dropCents)} less).`;
      ul.append(li);
    }
    box.append(p, ul);
    box.hidden = false;
  } else {
    box.hidden = true;
  }

  renderExamples(issues.length === 0);
  renderChecker(issues.length === 0);
  $("#print-settings").textContent =
    `Rounding: ${ROUNDING[state.rounding]}. Price cliffs ${state.smooth ? "smoothed" : "not smoothed"}.`;
  save();
}

function renderExamples(ok) {
  const body = $("#examples tbody");
  body.textContent = "";
  if (!ok) return;
  for (const cost of SAMPLE_COSTS) {
    const r = priceFor(state.tiers, cost, opts());
    const tr = document.createElement("tr");
    const cells = [formatMoney(r.costCents), String(r.tier + 1), formatMoney(r.priceCents),
      formatMoney(r.profitCents), `${r.gp.toFixed(1)}%`];
    cells.forEach((text, k) => {
      const td = document.createElement("td");
      td.className = "num";
      td.textContent = text;
      if (k === 2 && r.smoothed) {
        const pill = document.createElement("span");
        pill.className = "pill pill-warn";
        pill.textContent = "smoothed";
        td.prepend(pill, " ");
      }
      tr.append(td);
    });
    body.append(tr);
  }
}

function renderChecker(ok) {
  const raw = $("#check-cost").value;
  const price = $("#check-price");
  const meta = $("#check-meta");
  const cost = Number(raw);
  if (!ok) { price.textContent = "\u2014"; meta.textContent = "Fix the matrix above first."; return; }
  if (raw === "" || !Number.isFinite(cost) || cost < 0) { price.textContent = "\u2014"; meta.textContent = "Enter what the part costs you."; return; }
  const r = priceFor(state.tiers, cost, opts());
  price.textContent = formatMoney(r.priceCents);
  meta.textContent = `Tier ${r.tier + 1}, ${formatMoney(r.profitCents)} profit, ${r.gp.toFixed(1)}% gross profit` +
    (r.smoothed ? ", raised to avoid a price cliff" : "");
}

// ---- events ----

function onTierInput(e) {
  const inp = e.target.closest("input");
  if (!inp) return;
  const i = Number(inp.closest("tr").dataset.index);
  if (inp.dataset.field === "upTo") {
    state.tiers[i].upTo = inp.value === "" ? 0 : Number(inp.value);
  } else {
    state.tiers[i].multiplier = toMultiplier(state.mode, inp.value);
  }
  update();
}

function addTier() {
  const n = state.tiers.length;
  const lastBound = n > 1 ? state.tiers[n - 2].upTo : 0;
  const upTo = lastBound ? lastBound * 2 : 100;
  const m = state.tiers[n - 1]?.multiplier ?? 1.5;
  state.tiers.splice(Math.max(0, n - 1), 0, { upTo, multiplier: m });
  renderTiers();
  const inputs = document.querySelectorAll(`#tiers tbody tr[data-index="${Math.max(0, n - 1)}"] input`);
  inputs[0]?.focus();
}

function removeTier(i) {
  state.tiers.splice(i, 1);
  state.tiers[state.tiers.length - 1].upTo = null; // the top tier always covers everything above
  renderTiers();
}

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function init() {
  const rounding = $("#rounding");
  for (const [value, label] of Object.entries(ROUNDING)) rounding.append(new Option(label, value));
  $("#mode").value = state.mode;
  rounding.value = state.rounding;
  $("#smooth").checked = state.smooth;

  $("#mode").addEventListener("change", (e) => { state.mode = e.target.value; renderTiers(); });
  rounding.addEventListener("change", (e) => { state.rounding = e.target.value; update(); });
  $("#smooth").addEventListener("change", (e) => { state.smooth = e.target.checked; update(); });
  $("#tiers tbody").addEventListener("input", onTierInput);
  $("#tiers tbody").addEventListener("click", (e) => {
    const b = e.target.closest("[data-remove]");
    if (b) removeTier(Number(b.dataset.remove));
  });
  $("#add-tier").addEventListener("click", addTier);
  $("#check-cost").addEventListener("input", () => renderChecker(validate(state.tiers).length === 0));
  $("#copy-link").addEventListener("click", async () => {
    const url = shareURL();
    try { await navigator.clipboard.writeText(url); toast("Link copied. Bookmark it or send it to a colleague."); }
    catch { history.replaceState(null, "", url); toast("Link is in the address bar. Copy it from there."); }
  });
  $("#csv").addEventListener("click", () => download("parts-markup-matrix.csv", toCSV(state.tiers), "text/csv"));
  $("#print").addEventListener("click", () => window.print());
  $("#reset").addEventListener("click", () => {
    if (!confirm("Replace your matrix with the example tiers?")) return;
    state.tiers = clone(EXAMPLE_TIERS);
    history.replaceState(null, "", location.pathname);
    renderTiers();
  });
  renderTiers();
}

init();
