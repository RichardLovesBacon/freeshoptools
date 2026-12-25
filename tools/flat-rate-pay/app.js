// Free Shop Tools: Flat Rate Pay Calculator page. Inputs save to this browser only.
import { EXAMPLE, calculate, validate, money, hours } from "./pay.js";

const STORE_KEY = "fst.flatRatePay.v1";
const $ = (id) => document.getElementById(id);
const NUMBERS = ["flatRate", "guaranteeHours", "stepHours", "stepRate", "flagHours", "clockHours",
  "chargebackHours", "weeksPerYear", "minWage", "hourlyOffer", "shopRate"];

function fill(values) {
  for (const f of NUMBERS) $(f).value = values[f] ?? "";
  $("overtime").checked = !!values.overtime;
}

function readInputs() {
  const inp = { overtime: $("overtime").checked };
  for (const f of NUMBERS) inp[f] = $(f).value === "" ? 0 : Number($(f).value);
  return inp;
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && typeof saved === "object") return { ...EXAMPLE, ...saved };
  } catch { /* storage blocked or corrupt */ }
  return { ...EXAMPLE };
}

function save(inp) {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(inp)); } catch { /* private mode */ }
}

const pct = (x) => `${Math.round(x)}%`;
const signed = (x) => `${x < 0 ? "-" : "+"}${money(Math.abs(x))}`;

function render() {
  const inp = readInputs();
  save(inp);

  const issues = validate(inp);
  const list = $("issues");
  list.textContent = "";
  document.querySelectorAll("#calc input").forEach((el) => el.setAttribute("aria-invalid", "false"));
  for (const x of issues) {
    const li = document.createElement("li");
    li.textContent = x.message;
    list.append(li);
    $(x.field)?.setAttribute("aria-invalid", "true");
  }
  $("results").style.opacity = issues.length ? "0.45" : "1";
  if (issues.length) return;

  const r = calculate(inp);
  const w = r.week;
  $("weekly").firstChild.textContent = money(w.total);
  $("mobile-weekly").textContent = money(w.total);
  $("effective").textContent = `${money(w.effectiveHourly)}/hr`;
  $("efficiency").textContent = pct(w.efficiencyPct);
  $("yearly").textContent = money(r.yearly, false);

  $("paid-label").textContent = w.usedGuarantee ? "Flag hours paid (guarantee)" : "Flag hours paid";
  $("paid-hours").textContent = hours(w.paidHours);
  $("flat-pay").textContent = money(w.flatPay);
  $("minwage-row").hidden = w.minWageTopUp <= 0;
  $("minwage").textContent = money(w.minWageTopUp);
  $("ot-row").hidden = w.otHours <= 0;
  $("ot-label").textContent = `Overtime premium, ${hours(w.otHours)} hrs`;
  $("ot").textContent = money(w.otPremium);

  const c = r.compare;
  $("compare-block").hidden = !c;
  if (c) {
    $("compare-h").textContent = `Compared with ${money(c.hourlyRate)}/hr`;
    $("hourly-label").textContent = `Hourly pay for ${hours(inp.clockHours)} hrs`;
    $("hourly-total").textContent = money(c.hourlyTotal);
    const ahead = c.difference >= 0;
    $("diff-label").textContent = ahead ? "Flat rate earns more" : "Flat rate earns less";
    $("diff").textContent = signed(c.difference);
    $("diff").className = ahead ? "good" : "bad";
    $("diff-year").textContent = `${c.yearlyDifference < 0 ? "-" : "+"}${money(Math.abs(c.yearlyDifference), false)}`;
    $("diff-year").className = ahead ? "good" : "bad";
    $("breakeven").textContent = c.breakEvenFlag === null
      ? "out of reach"
      : `${hours(c.breakEvenFlag)} (${pct(c.breakEvenPct)})`;
  }

  const s = r.shop;
  $("shop-block").hidden = !s;
  if (s) {
    $("shop-sales").textContent = money(s.laborSales);
    $("shop-cost").textContent = money(s.payPerFlagHour);
    $("shop-gp").textContent = pct(s.laborGpPct);
    $("shop-gp").className = s.laborGpPct < 0 ? "bad" : "";
  }

  const tbody = $("eff-table").tBodies[0];
  tbody.textContent = "";
  for (const row of r.byEfficiency) {
    const tr = tbody.insertRow();
    const paid = money(row.total) + (row.usedGuarantee ? " (guarantee)" : "");
    for (const text of [pct(row.pct), hours(row.flagHours), paid, `${money(row.effectiveHourly)}/hr`]) {
      tr.insertCell().textContent = text;
    }
  }
  $("eff-note").textContent = `Same pay plan and ${hours(inp.clockHours)} hours at work, flagging more or less. Your week is ${pct(w.efficiencyPct)}.`;
}

function init() {
  fill(load());
  $("calc").addEventListener("input", render);
  $("calc").addEventListener("change", render);
  $("calc").addEventListener("submit", (e) => e.preventDefault());
  $("print").addEventListener("click", () => window.print());
  $("reset").addEventListener("click", () => {
    if (!confirm("Replace your numbers with the sample?")) return;
    fill(EXAMPLE);
    render();
  });
  render();
}

init();
