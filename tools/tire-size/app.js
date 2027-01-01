// Free Shop Tools: tire size calculator page. The sizes typed save to this browser only.
import { STORE_KEY, EXAMPLE, parseSize, sizeLabel, describe, dims, compare, sameHeight, drawing, dotDate, loadFor, speedFor, trim, signed } from "./tire.js";

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

function load() {
  const q = new URLSearchParams(location.search);
  if (q.has("a")) return { a: q.get("a") || "", b: q.get("b") || "", dot: "" };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (saved && typeof saved === "object") return { a: String(saved.a ?? ""), b: String(saved.b ?? ""), dot: String(saved.dot ?? "") };
  } catch { /* storage blocked or corrupt */ }
  return { ...EXAMPLE, dot: "" };
}

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ a: $("tire-a").value, b: $("tire-b").value, dot: $("dot").value })); } catch { /* private mode */ }
}

// Keep the address bar in step, so the comparison can be bookmarked or texted.
function updateUrl(a, b) {
  const q = new URLSearchParams();
  if (a) q.set("a", sizeLabel(a));
  if (a && b) q.set("b", sizeLabel(b));
  const s = q.toString();
  history.replaceState(null, "", s ? `?${s}` : location.pathname);
}

function readOut(id, t) {
  const out = $(`read-${id}`);
  const input = $(`tire-${id}`);
  out.className = "tire-read";
  if (!t || t.error === "") { out.textContent = ""; input.setAttribute("aria-invalid", "false"); return; }
  if (t.error) {
    out.textContent = t.error;
    out.classList.add("bad");
    input.setAttribute("aria-invalid", "true");
    return;
  }
  input.setAttribute("aria-invalid", "false");
  out.textContent = describe(t);
  out.classList.add("ok");
}

const inch = (n, p = 1) => `${n.toFixed(p)} in`;

function row(name, a, b, d) {
  const tr = el("tr");
  tr.append(el("th", "", name));
  tr.lastChild.scope = "row";
  tr.append(el("td", "", a));
  if (b !== undefined) tr.append(el("td", "", b), el("td", "tire-diff", d));
  return tr;
}

function withMm(inches, mm) {
  const span = el("span", "", inch(inches));
  span.append(" ", el("small", "", `${Math.round(mm)} mm`));
  return span;
}

function cellRow(name, a, b, d) {
  const tr = el("tr");
  const th = el("th", "", name);
  th.scope = "row";
  tr.append(th);
  const td = (x, cls) => { const c = el("td", cls); c.append(x); return c; };
  tr.append(td(a));
  if (b !== undefined) tr.append(td(b), td(d, "tire-diff"));
  return tr;
}

// A size as a column heading, allowed to wrap after the slash on a narrow screen.
function setHead(th, text) {
  th.textContent = "";
  const i = text.indexOf("/");
  if (i < 0) { th.textContent = text; return; }
  th.append(text.slice(0, i + 1), document.createElement("wbr"), text.slice(i + 1));
}

function renderDims(a, b) {
  const tbody = $("dims").querySelector("tbody");
  tbody.textContent = "";
  const da = dims(a);
  const both = !!b;
  setHead($("col-a"), both ? sizeLabel(a).split(" ")[0] : "This size");
  $("col-b").hidden = $("col-d").hidden = !both;
  if (!both) {
    tbody.append(
      cellRow("Overall diameter", withMm(da.diameterIn, da.diameterMm)),
      cellRow("Width", withMm(da.widthIn, da.widthMm)),
      cellRow("Sidewall height", withMm(da.sidewallIn, da.sidewallMm)),
      row("Circumference", inch(da.circumferenceIn)),
      row("Revolutions per mile", String(Math.round(da.revsPerMile))),
    );
    return null;
  }
  const c = compare(a, b);
  setHead($("col-b"), sizeLabel(b).split(" ")[0]);
  const pct = `${signed(c.pct, 1)}%`;
  tbody.append(
    cellRow("Overall diameter", withMm(c.a.diameterIn, c.a.diameterMm), withMm(c.b.diameterIn, c.b.diameterMm), `${signed(c.diff.diameterIn, 2)} in (${pct})`),
    cellRow("Width", withMm(c.a.widthIn, c.a.widthMm), withMm(c.b.widthIn, c.b.widthMm), `${signed(c.diff.widthIn, 2)} in`),
    cellRow("Sidewall height", withMm(c.a.sidewallIn, c.a.sidewallMm), withMm(c.b.sidewallIn, c.b.sidewallMm), `${signed(c.diff.sidewallIn, 2)} in`),
    row("Circumference", inch(c.a.circumferenceIn), inch(c.b.circumferenceIn), `${signed(c.diff.circumferenceIn, 1)} in`),
    row("Revolutions per mile", String(Math.round(c.a.revsPerMile)), String(Math.round(c.b.revsPerMile)), signed(c.diff.revsPerMile, 0)),
  );
  return c;
}

function renderRatings(list) {
  const box = $("ratings");
  box.textContent = "";
  for (const t of list) {
    const lines = [];
    if (t.load) {
      const l = loadFor(t.load);
      let s = `Load index ${t.load}: up to ${l.lb.toLocaleString("en-US")} lb (${l.kg.toLocaleString("en-US")} kg) per tire, ${(l.lb * 4).toLocaleString("en-US")} lb for four.`;
      if (t.dualLoad && loadFor(t.dualLoad)) s += ` ${loadFor(t.dualLoad).lb.toLocaleString("en-US")} lb each when run as duals.`;
      lines.push(s);
    }
    if (t.speed) {
      const sp = speedFor(t.speed);
      lines.push(sp.over ? `Speed rating (Y): over 186 mph.` : `Speed rating ${t.speed}: up to ${sp.mph} mph (${sp.kmh} km/h).`);
    } else if (t.zr) {
      lines.push("ZR: built for over 149 mph. The rating after the load index gives the exact speed.");
    }
    if (t.xl) lines.push("XL: extra load. It only carries its full load at the higher pressure on the sidewall.");
    if (t.loadRange) lines.push(`Load range ${t.loadRange}: ${{ B: 4, C: 6, D: 8, E: 10, F: 12, G: 14 }[t.loadRange]}-ply rated.`);
    if (!lines.length) continue;
    const div = el("div", "tire-rating");
    div.append(el("b", "", sizeLabel(t)));
    const ul = el("ul");
    for (const s of lines) ul.append(el("li", "", s));
    div.append(ul);
    box.append(div);
  }
  $("ratings-box").hidden = !box.childElementCount;
}

function renderSame(a) {
  const box = $("same");
  box.textContent = "";
  $("same-base").textContent = sizeLabel(a).split(" ")[0];
  const base = a.kind === "metric" ? a.rim : null;
  for (const g of sameHeight(a)) {
    const div = el("div", "same-row");
    div.append(el("span", "same-rim", `${g.rim} in${g.rim === base ? " (same)" : ""}`));
    const list = el("div", "same-sizes");
    for (const s of g.sizes) {
      const b = el("button", "btn btn-small same-size");
      b.type = "button";
      b.dataset.size = s.size;
      b.append(s.size, " ", el("small", "", `${signed(s.pct, 1)}%`));
      list.append(b);
    }
    div.append(list);
    box.append(div);
  }
  $("same-card").hidden = !box.childElementCount;
}

// The two tires side by side, to scale.
const SVG = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs, text) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, typeof v === "number" ? +v.toFixed(1) : v);
  if (text !== undefined) e.textContent = text;
  return e;
}
function renderDrawing(list) {
  const svg = $("draw");
  svg.textContent = "";
  const d = drawing(list);
  svg.setAttribute("viewBox", `0 0 ${d.width.toFixed(1)} ${d.height.toFixed(1)}`);
  const names = list.map((t) => sizeLabel(t).split(" ")[0]);
  svg.setAttribute("aria-label", "Drawn to scale: " + d.tires.map((t, i) => `${names[i]} is ${t.diameterIn.toFixed(1)} in tall and ${t.widthIn.toFixed(1)} in wide`).join("; ") + ".");
  const tallest = Math.min(...d.tires.map((t) => t.top));
  if (d.tires.length > 1 && d.tires.some((t) => t.top - tallest > 0.5)) {
    svg.append(svgEl("line", { x1: 0, x2: d.width, y1: tallest, y2: tallest, class: "tire-draw-top" }));
  }
  svg.append(svgEl("line", { x1: 0, x2: d.width, y1: d.ground, y2: d.ground, class: "tire-draw-ground" }));
  d.tires.forEach((t, i) => {
    const g = svgEl("g", { class: i ? "tire-draw-b" : "tire-draw-a" });
    const { cx, cy, r, wheelR } = t.side;
    g.append(svgEl("circle", { cx, cy, r, class: "tire-draw-rubber" }),
      svgEl("circle", { cx, cy, r: wheelR, class: "tire-draw-wheel" }),
      svgEl("circle", { cx, cy, r: wheelR * 0.28, class: "tire-draw-hub" }));
    const f = t.front;
    g.append(svgEl("rect", { x: f.x, y: f.y, width: f.w, height: f.h, rx: Math.min(f.w, f.h) * 0.22, class: "tire-draw-rubber" }));
    for (const k of [0.3, 0.5, 0.7]) g.append(svgEl("line", { x1: f.x + f.w * k, x2: f.x + f.w * k, y1: f.y + 4, y2: f.y + f.h - 4, class: "tire-draw-groove" }));
    g.append(svgEl("text", { x: t.textX, y: d.ground + 24, class: "tire-draw-name" }, names[i]),
      svgEl("text", { x: t.textX, y: d.ground + 52, class: "tire-draw-size" }, `${t.diameterIn.toFixed(1)} \u00d7 ${t.widthIn.toFixed(1)} in`));
    svg.append(g);
  });
}

function render() {
  const ta = parseSize($("tire-a").value), tb = parseSize($("tire-b").value);
  readOut("a", ta);
  readOut("b", tb);
  const a = ta.error === undefined ? ta : null;
  const b = a && tb.error === undefined ? tb : null;
  $("result").hidden = !a;
  if (!a) { $("same-card").hidden = true; updateUrl(null, null); return; }
  const c = renderDims(a, b);
  $("result-h").textContent = b ? "Compared" : sizeLabel(a).split(" ")[0];
  const verdict = $("verdict");
  verdict.className = "tire-verdict";
  const notes = $("notes");
  notes.textContent = "";
  const speedo = $("speedo").querySelector("tbody");
  speedo.textContent = "";
  $("speedo-box").hidden = !c;
  if (c) {
    verdict.textContent = c.verdict.text;
    verdict.classList.add(c.verdict.level);
    for (const n of c.notes) notes.append(el("li", n.bad ? "bad" : "", n.text));
    for (const s of c.speedo) {
      const tr = el("tr");
      tr.append(el("td", "", `${s.shown} mph`), el("td", "", `${s.actual.toFixed(1)} mph`));
      speedo.append(tr);
    }
  } else {
    verdict.textContent = "Type a second size to compare the two.";
  }
  renderDrawing(b ? [a, b] : [a]);
  renderRatings(b ? [a, b] : [a]);
  renderSame(a);
  updateUrl(a, b);
}

function renderAge() {
  const d = dotDate($("dot").value);
  const out = $("age");
  out.textContent = "";
  out.className = "tire-age";
  if (d.error !== undefined) {
    if (d.error) { out.textContent = d.error; out.classList.add("bad"); }
    return;
  }
  out.classList.add(d.level);
  out.append(el("b", "", `Made in week ${d.week} of ${d.year} (${d.monthName}): ${d.age} old.`), " ", d.advice);
}

const st = load();
$("tire-a").value = st.a;
$("tire-b").value = st.b;
$("dot").value = st.dot;
render();
renderAge();

$("sizes").addEventListener("input", () => { render(); save(); });
$("sizes").addEventListener("submit", (e) => e.preventDefault());
$("age-form").addEventListener("input", () => { renderAge(); save(); });
$("age-form").addEventListener("submit", (e) => e.preventDefault());
$("swap").addEventListener("click", () => {
  const a = $("tire-a").value;
  $("tire-a").value = $("tire-b").value;
  $("tire-b").value = a;
  render();
  save();
});
$("same").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-size]");
  if (!btn) return;
  $("tire-b").value = btn.dataset.size;
  render();
  save();
  $("result").scrollIntoView({ behavior: "smooth", block: "start" });
});
