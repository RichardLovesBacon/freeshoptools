// Free Shop Tools: Labor Rate Calculator page. Inputs save to this browser only.
import { EXAMPLE, calculate, validate, sum, money } from "./labor.js";

const STORE_KEY = "fst.laborRate.v1";
const $ = (id) => document.getElementById(id);
const FIELDS = ["techs", "techWage", "burdenPct", "hoursPerWeek", "billedPct", "partsSales", "partsGpPct", "netProfitPct", "currentRate"];
const OVERHEAD = ["rent", "utilities", "insurance", "software", "staff", "other"];

function fill(values) {
  for (const f of FIELDS) $(f).value = values[f] ?? "";
  for (const f of OVERHEAD) $(f).value = values.overhead?.[f] ?? "";
}

function readInputs() {
  const num = (id) => ($(id).value === "" ? 0 : Number($(id).value));
  const inp = { overhead: {} };
  for (const f of FIELDS) inp[f] = num(f);
  for (const f of OVERHEAD) inp.overhead[f] = num(f);
  return inp;
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && typeof saved === "object") return { ...EXAMPLE, ...saved, overhead: { ...EXAMPLE.overhead, ...saved.overhead } };
  } catch { /* storage blocked or corrupt */ }
  return structuredClone(EXAMPLE);
}

function save(inp) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(inp)); } catch { /* private mode */ }
}

const pct = (x) => `${x.toFixed(1)}%`;

function render() {
  const inp = readInputs();
  save(inp);
  $("overhead-total").textContent = money(sum(inp.overhead));

  const issues = validate(inp);
  const list = $("issues");
  list.textContent = "";
  document.querySelectorAll("#calc input").forEach((el) => el.setAttribute("aria-invalid", "false"));
  for (const x of issues) {
    const li = document.createElement("li");
    li.textContent = x.message;
    list.append(li);
    const el = $(x.field.replace("overhead.", ""));
    if (el) el.setAttribute("aria-invalid", "true");
  }
  $("results").style.opacity = issues.length ? "0.45" : "1";
  if (issues.length) return;

  const r = calculate(inp);
  $("target-rate").firstChild.textContent = money(r.targetRate, true);
  $("mobile-target").textContent = money(r.targetRate, true);
  $("breakeven-rate").textContent = money(r.breakEvenRate, true);

  const cur = r.current;
  $("current-block").hidden = !cur;
  if (cur) {
    $("current-rate").textContent = money(cur.rate, true);
    const short = cur.gapPerHour > 0;
    $("gap-label").textContent = short ? "Short by, per hour" : "Above target, per hour";
    $("gap-hour").textContent = money(Math.abs(cur.gapPerHour), true);
    $("gap-hour").className = short ? "bad" : "good";
    $("gap-month").textContent = `${short ? "-" : "+"}${money(Math.abs(cur.gapPerMonth))}`;
    $("gap-month").className = short ? "bad" : "good";
    $("current-profit").textContent = `${money(cur.netProfit)} (${pct(cur.netProfitPct)})`;
    $("current-profit").className = cur.netProfit < 0 ? "bad" : "";
  }

  // Bar of what an hour pays for. If parts profit covers all overhead, that share is zero.
  const tech = Math.max(0, r.perHour.tech);
  const over = Math.max(0, r.perHour.overhead);
  const prof = Math.max(0, r.perHour.profit);
  const total = tech + over + prof || 1;
  $("seg-tech").style.width = `${(tech / total) * 100}%`;
  $("seg-overhead").style.width = `${(over / total) * 100}%`;
  $("seg-profit").style.width = `${(prof / total) * 100}%`;
  $("hourbar").setAttribute("aria-label",
    `Of each billed hour, ${money(tech, true)} pays technicians, ${money(over, true)} pays overhead and ${money(prof, true)} is profit.`);
  $("leg-tech").textContent = money(tech, true);
  $("leg-overhead").textContent = r.perHour.overhead < 0 ? "covered by parts" : money(over, true);
  $("leg-profit").textContent = money(prof, true);

  $("m-billed").textContent = Math.round(r.billedHours).toLocaleString("en-US");
  $("m-labor").textContent = money(r.laborSales);
  $("m-total").textContent = money(r.totalSales);
  $("m-profit").textContent = money(r.netProfit);
  $("m-labor-gp").textContent = pct(r.laborGpPct);
}

function init() {
  fill(load());
  $("calc").addEventListener("input", render);
  $("calc").addEventListener("submit", (e) => e.preventDefault());
  $("print").addEventListener("click", () => window.print());
  $("reset").addEventListener("click", () => {
    if (!confirm("Replace your numbers with the sample shop?")) return;
    fill(EXAMPLE);
    render();
  });
  render();
}

init();
