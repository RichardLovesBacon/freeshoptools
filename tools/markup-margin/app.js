// Free Shop Tools: Markup vs Margin Calculator page. Inputs save to this browser only.
import {
  EXAMPLE, MARKUP_STEPS, MARGIN_STEPS, solve, validate, discountImpact, validateDiscount,
  markupToMargin, marginToMarkup, trim, money,
} from "./margin.js";

const STORE_KEY = "fst.markupMargin.v1";
const $ = (id) => document.getElementById(id);
const KINDS = ["price", "markup", "margin", "multiplier"];
const num = (id) => ($(id).value.trim() === "" ? NaN : Number($(id).value));

// The figure the user typed last. Changing the cost keeps it fixed.
let anchor = "markup";

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && typeof saved === "object" && KINDS.includes(saved.anchor)) return saved;
  } catch { /* storage blocked or corrupt */ }
  return { cost: EXAMPLE.cost, anchor: "markup", value: EXAMPLE.markupPct, discount: { ...EXAMPLE.discount } };
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      cost: num("cost"), anchor, value: num(anchor),
      discount: { marginPct: num("d-margin"), discountPct: num("d-discount") },
    }));
  } catch { /* private mode */ }
}

function show(list, issues) {
  list.textContent = "";
  for (const x of issues) {
    const li = document.createElement("li");
    li.textContent = x.message;
    list.append(li);
    $(x.field)?.setAttribute("aria-invalid", "true");
  }
}

const FORMAT = {
  price: (r) => r.price.toFixed(2),
  markup: (r) => trim(r.markupPct, 1),
  margin: (r) => trim(r.marginPct, 1),
  multiplier: (r) => trim(r.multiplier, 3),
};

function renderConvert() {
  document.querySelectorAll("#convert input").forEach((el) => el.setAttribute("aria-invalid", "false"));
  const cost = num("cost"), value = num(anchor);
  const others = KINDS.filter((k) => k !== anchor);
  if (Number.isNaN(value)) {
    for (const k of others) $(k).value = "";
    show($("issues"), []);
    $("answer").textContent = "";
    return;
  }
  const issue = validate(cost, anchor, value);
  show($("issues"), issue ? [issue] : []);
  if (issue) {
    $("answer").textContent = "";
    return;
  }
  const r = solve(cost, anchor, value);
  for (const k of others) $(k).value = FORMAT[k](r);
  $("answer").textContent =
    `${money(r.price)} on a ${money(r.cost)} cost is a ${trim(r.markupPct)}% markup and a ${trim(r.marginPct)}% margin, ${money(r.profit)} gross profit.`;
  $("answer").className = r.profit < 0 ? "answer bad" : "answer";
}

function renderDiscount() {
  document.querySelectorAll("#discount input").forEach((el) => el.setAttribute("aria-invalid", "false"));
  const g = num("d-margin"), d = num("d-discount");
  const issues = validateDiscount(g, d);
  show($("d-issues"), issues);
  $("d-results").style.opacity = issues.length ? "0.45" : "1";
  if (issues.length) return;
  const x = discountImpact(g, d);
  $("d-new-margin").textContent = `${trim(x.newMarginPct)}%`;
  $("d-new-margin").className = x.newMarginPct < 0 ? "bad" : "";
  $("d-per100").textContent = `${money(x.per100Before)} \u2192 ${money(x.per100After)}`;
  $("d-drop").textContent = `${trim(Math.min(x.profitDropPct, 999))}%`;
  $("d-extra").textContent = x.losing ? "not possible, no profit left" : `${trim(x.extraSalesPct)}% more`;
  $("d-extra").className = x.losing ? "bad" : "";
}

function renderTables() {
  const fill = (id, rows) => {
    const tbody = $(id).tBodies[0];
    for (const cells of rows) {
      const tr = tbody.insertRow();
      for (const text of cells) tr.insertCell().textContent = text;
    }
  };
  fill("markup-table", MARKUP_STEPS.map((m) => [`${m}%`, `${trim(markupToMargin(m))}%`, `${trim(1 + m / 100, 2)}\u00d7`]));
  fill("margin-table", MARGIN_STEPS.map((g) => [`${g}%`, `${trim(marginToMarkup(g))}%`, `${trim(1 / (1 - g / 100), 2)}\u00d7`]));
}

function init() {
  const s = load();
  $("cost").value = Number.isFinite(s.cost) ? s.cost : "";
  anchor = s.anchor;
  $(anchor).value = Number.isFinite(s.value) ? s.value : "";
  $("d-margin").value = s.discount?.marginPct ?? EXAMPLE.discount.marginPct;
  $("d-discount").value = s.discount?.discountPct ?? EXAMPLE.discount.discountPct;

  $("convert").addEventListener("input", (e) => {
    if (e.target.dataset.kind) anchor = e.target.dataset.kind;
    renderConvert();
    save();
  });
  $("discount").addEventListener("input", () => { renderDiscount(); save(); });
  for (const f of ["convert", "discount"]) $(f).addEventListener("submit", (e) => e.preventDefault());

  renderTables();
  renderConvert();
  renderDiscount();
}

init();
