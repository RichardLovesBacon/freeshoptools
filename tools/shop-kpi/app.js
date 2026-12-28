// Free Shop Tools: Shop KPI calculator page. Numbers save to this browser only, one set per month.
import {
  INPUTS, LABELS, EXAMPLE, DEFAULT_TARGETS, clean, hasData, validate, calculate, status,
  monthKey, isMonthKey, addMonths, monthName, previousKey, history, toCsv, money, pct, fixed,
} from "./kpi.js";

const STORE_KEY = "fst.shopKpi.v1";
const $ = (id) => document.getElementById(id);
const TARGET_KEYS = Object.keys(DEFAULT_TARGETS);

// What each scorecard row needs, so an empty row can say what to fill in.
const NEEDS = {
  "k-cars": ["ros"],
  "k-aro": ["ros", "laborSales", "partsSales"],
  "k-elr": ["laborSales", "billedHours"],
  "k-hours": ["billedHours", "ros"],
  "k-laborGpPct": ["laborSales", "techPay"],
  "k-partsGpPct": ["partsSales", "partsCost"],
  "k-grossProfitPct": ["laborSales", "techPay", "partsSales", "partsCost"],
  "k-productivity": ["billedHours", "paidHours"],
  "k-netProfitPct": ["laborSales", "techPay", "partsSales", "partsCost", "otherExpenses"],
};

let state = load();

function load() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null"); } catch { /* storage blocked or corrupt */ }
  const lastMonth = addMonths(monthKey(), -1);
  if (!saved || typeof saved !== "object") {
    // First visit: show a sample month so the page isn't empty. It goes away once you move on.
    return { open: lastMonth, targets: { ...DEFAULT_TARGETS }, months: { [lastMonth]: { ...EXAMPLE, sample: true } } };
  }
  const months = saved.months && typeof saved.months === "object" ? saved.months : {};
  return {
    open: isMonthKey(saved.open) && saved.open <= monthKey() ? saved.open : lastMonth,
    targets: { ...DEFAULT_TARGETS, ...(saved.targets || {}) },
    months,
  };
}

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* private mode */ }
}

function fill() {
  const m = clean(state.months[state.open]);
  for (const k of INPUTS) $(k).value = m[k] === null ? "" : String(m[k]);
}

function fillTargets() {
  for (const k of TARGET_KEYS) {
    const v = state.targets[k];
    $(`t-${k}`).value = v === null || v === undefined ? "" : String(v);
  }
}

function readInputs() {
  const raw = {};
  for (const k of INPUTS) raw[k] = $(k).value;
  return clean(raw);
}

function goTo(key) {
  if (state.months[state.open]?.sample) delete state.months[state.open];
  state.open = key;
  fill();
  save();
  render();
}

const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
function listWords(words) {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

// Change from the previous month, with the arrow pointing the way it moved. Up is better for all of these.
function change(cur, prev, kind, prevName) {
  if (cur === null || prev === null || cur === undefined || prev === undefined) return { text: "", cls: "" };
  const d = cur - prev;
  const tiny = kind === "money" ? 0.005 : kind === "count" ? 0.5 : 0.05;
  if (Math.abs(d) < tiny) return { text: `Same as ${prevName}`, cls: "" };
  const amount = kind === "money" ? money(Math.abs(d), true)
    : kind === "count" ? String(Math.round(Math.abs(d)))
    : kind === "hours" ? fixed(Math.abs(d))
    : `${fixed(Math.abs(d))} pts`;
  return d > 0 ? { text: `\u25B2 ${amount} from ${prevName}`, cls: "chg-up" } : { text: `\u25BC ${amount} from ${prevName}`, cls: "chg-down" };
}

function setRow(id, { value, sub = "", chg = { text: "", cls: "" }, st = null, target = null }, m) {
  const row = $(id);
  const missing = NEEDS[id].filter((k) => m[k] === null).map((k) => lower(LABELS[k]));
  const empty = value === "\u2014";
  row.querySelector(".kpi-val").textContent = value;
  row.querySelector(".kpi-sub").textContent = empty && missing.length ? `Add ${listWords(missing)}` : sub;
  const c = row.querySelector(".kpi-chg");
  c.textContent = chg.text;
  c.className = `kpi-chg ${chg.cls}`.trim();
  row.classList.toggle("is-empty", empty);
  for (const s of ["good", "close", "low"]) row.classList.toggle(`is-${s}`, st === s);
  const flag = row.querySelector(".kpi-flag");
  if (flag) {
    const t = Number(target);
    flag.textContent = st === "good" ? `\u2713 On target (${t}%)`
      : st === "close" ? `Close to your ${t}% target`
      : st === "low" ? `Below your ${t}% target`
      : "";
    flag.hidden = !st;
  }
}

const TIPS = {
  laborGpPct: (t) => `<b>Labor gross profit is under your ${t}% target.</b> The rate you collect is low for what you pay your techs. Check discounts, free diagnosis and jobs that ran over the book time, then see what rate you need with the <a href="../labor-rate/">labor rate calculator</a>.`,
  partsGpPct: (t) => `<b>Parts gross profit is under your ${t}% target.</b> Check your parts prices with a <a href="../markup-matrix/">parts markup matrix</a>, and look for parts sold at cost on warranty and comeback jobs.`,
  grossProfitPct: (t) => `<b>Total gross profit is under your ${t}% target.</b> Labor and parts are each close to target, but together they add up short. Small price changes on both make the difference.`,
  productivity: (t) => `<b>Tech productivity is under your ${t}% target.</b> Techs were paid for hours you didn't bill. Waiting for parts or approvals, diagnosis you didn't charge for and slow days are the usual causes.`,
  netProfitPct: (t) => `<b>Net profit is under your ${t}% target.</b> The <a href="../labor-rate/">labor rate calculator</a> works out the rate you'd need to hit it with your costs.`,
};

function renderTips(st) {
  const shown = TARGET_KEYS.filter((k) => st[k] === "close" || st[k] === "low");
  // Total gross profit only gets its own tip when labor and parts don't already explain it.
  const tips = shown.filter((k) => k !== "grossProfitPct" || !(shown.includes("laborGpPct") || shown.includes("partsGpPct")));
  $("tips").innerHTML = tips.map((k) => `<li>${TIPS[k](Number(state.targets[k]))}</li>`).join("");
  $("tips-card").hidden = tips.length === 0;
}

function renderHistory() {
  const rows = history(state.months);
  const tbody = $("history").querySelector("tbody");
  tbody.textContent = "";
  for (const h of rows) {
    const k = h.kpis;
    const tr = document.createElement("tr");
    if (h.key === state.open) tr.className = "is-current";
    const cell = (text, cls = "") => {
      const td = document.createElement("td");
      td.textContent = text;
      if (cls) td.className = cls;
      tr.append(td);
      return td;
    };
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = monthName(h.key, true);
    if (h.sample) {
      const s = document.createElement("small");
      s.textContent = " (sample)";
      th.append(s);
    }
    tr.append(th);
    const flagged = (key) => (status(k[key], state.targets[key]) === "low" ? "bad" : "");
    cell(k.ros === null ? "\u2014" : String(k.ros));
    cell(money(k.aro, true));
    cell(money(k.elr, true));
    cell(pct(k.laborGpPct), flagged("laborGpPct"));
    cell(pct(k.partsGpPct), flagged("partsGpPct"));
    cell(pct(k.grossProfitPct), flagged("grossProfitPct"));
    cell(money(k.netProfit), k.netProfit !== null && k.netProfit < 0 ? "bad" : "");
    const open = cell("", "no-print");
    if (h.key !== state.open) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn-small";
      b.dataset.key = h.key;
      b.textContent = "Open";
      b.setAttribute("aria-label", `Open ${monthName(h.key)}`);
      open.append(b);
    }
    tbody.append(tr);
  }
  $("history").hidden = rows.length === 0;
  $("history-empty").hidden = rows.length > 0;
  $("csv").disabled = rows.length === 0;
}

function render() {
  const raw = state.months[state.open] || {};
  const m = clean(raw);
  $("month-name").textContent = monthName(state.open);
  $("next-month").disabled = state.open >= monthKey();
  $("sample-note").hidden = !raw.sample;
  $("clear-month").hidden = !hasData(raw) || !!raw.sample;

  const issues = validate(m);
  const list = $("issues");
  list.textContent = "";
  document.querySelectorAll("#calc input").forEach((el) => el.setAttribute("aria-invalid", "false"));
  for (const x of issues) {
    const li = document.createElement("li");
    li.textContent = x.message;
    list.append(li);
    $(x.field).setAttribute("aria-invalid", "true");
  }
  $("results").classList.toggle("is-stale", issues.length > 0);

  const k = calculate(m);
  const pk = previousKey(state.months, state.open);
  const p = pk ? calculate(state.months[pk]) : {};
  const pn = pk ? monthName(pk, true).split(" ")[0] : "";
  $("compare-note").textContent = !hasData(raw) ? `Type in your numbers for ${monthName(state.open)}.`
    : pk ? `Arrows compare with ${monthName(pk)}.`
    : "Fill in another month to see the change month to month.";

  const t = state.targets;
  const st = {};
  for (const key of TARGET_KEYS) st[key] = status(k[key], t[key]);

  setRow("k-cars", { value: k.ros === null ? "\u2014" : k.ros.toLocaleString("en-US"),
    sub: k.carsPerDay !== null ? `${fixed(k.carsPerDay)} a day` : "", chg: change(k.ros, p.ros, "count", pn) }, m);
  setRow("k-aro", { value: money(k.aro, true), sub: k.sales !== null ? `${money(k.sales)} in sales` : "", chg: change(k.aro, p.aro, "money", pn) }, m);
  setRow("k-elr", { value: k.elr === null ? "\u2014" : `${money(k.elr, true)}/hr`,
    sub: k.elrPct !== null ? `${Math.round(k.elrPct)}% of your posted rate` : "", chg: change(k.elr, p.elr, "money", pn) }, m);
  setRow("k-hours", { value: fixed(k.hoursPerRo), sub: k.hoursPerRo !== null ? "billed hours per car" : "", chg: change(k.hoursPerRo, p.hoursPerRo, "hours", pn) }, m);
  setRow("k-laborGpPct", { value: pct(k.laborGpPct), sub: k.laborGp !== null ? money(k.laborGp) : "",
    chg: change(k.laborGpPct, p.laborGpPct, "pct", pn), st: st.laborGpPct, target: t.laborGpPct }, m);
  setRow("k-partsGpPct", { value: pct(k.partsGpPct), sub: k.partsGp !== null ? money(k.partsGp) : "",
    chg: change(k.partsGpPct, p.partsGpPct, "pct", pn), st: st.partsGpPct, target: t.partsGpPct }, m);
  setRow("k-grossProfitPct", { value: pct(k.grossProfitPct), sub: k.grossProfit !== null ? money(k.grossProfit) : "",
    chg: change(k.grossProfitPct, p.grossProfitPct, "pct", pn), st: st.grossProfitPct, target: t.grossProfitPct }, m);
  setRow("k-productivity", { value: pct(k.productivity),
    sub: k.productivity !== null ? `${fixed(m.billedHours, 0)} of ${fixed(m.paidHours, 0)} paid hours billed` : "",
    chg: change(k.productivity, p.productivity, "pct", pn), st: st.productivity, target: t.productivity }, m);
  setRow("k-netProfitPct", { value: pct(k.netProfitPct), sub: k.netProfit !== null ? money(k.netProfit) : "",
    chg: change(k.netProfitPct, p.netProfitPct, "pct", pn), st: st.netProfitPct, target: t.netProfitPct }, m);
  $("k-netProfitPct").querySelector(".kpi-val").classList.toggle("bad", k.netProfit !== null && k.netProfit < 0);

  $("mobile-aro").textContent = money(k.aro);
  $("mobile-gp").textContent = pct(k.grossProfitPct);

  renderTips(issues.length ? {} : st);
  renderHistory();
}

function downloadCsv() {
  const blob = new Blob([toCsv(state.months)], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `shop-kpis-${monthKey()}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function init() {
  fill();
  fillTargets();
  $("calc").addEventListener("input", () => {
    const m = readInputs();
    if (hasData(m)) state.months[state.open] = m;
    else delete state.months[state.open];
    save();
    render();
  });
  $("calc").addEventListener("submit", (e) => e.preventDefault());
  $("targets").addEventListener("input", (e) => {
    const k = e.target.id.replace(/^t-/, "");
    if (!TARGET_KEYS.includes(k)) return;
    state.targets[k] = e.target.value === "" ? null : Number(e.target.value);
    save();
    render();
  });
  $("reset-targets").addEventListener("click", () => {
    state.targets = { ...DEFAULT_TARGETS };
    fillTargets();
    save();
    render();
  });
  $("prev-month").addEventListener("click", () => goTo(addMonths(state.open, -1)));
  $("next-month").addEventListener("click", () => { if (state.open < monthKey()) goTo(addMonths(state.open, 1)); });
  $("history").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-key]");
    if (!b) return;
    goTo(b.dataset.key);
    $("month-name").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("clear-sample").addEventListener("click", () => {
    delete state.months[state.open];
    fill();
    save();
    render();
    $("ros").focus();
  });
  $("clear-month").addEventListener("click", () => {
    if (!confirm(`Clear the numbers for ${monthName(state.open)}?`)) return;
    delete state.months[state.open];
    fill();
    save();
    render();
  });
  $("print").addEventListener("click", () => window.print());
  $("csv").addEventListener("click", downloadCsv);
  render();
}

init();
