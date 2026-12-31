// Free Shop Tools: tire DOT code lookup page.
import { decode, weekText, EXAMPLE } from "./dot.js";

const STORE_KEY = "fst.tireDot.v1";
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

let tires = null;
let retreaders = null;
let retreadersLoading = null;

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

// The retreaders list is bigger and rarely needed, so it's only fetched for a code the tire
// plants don't have.
function loadRetreaders() {
  retreadersLoading ??= getJson("retreaders.json").then((d) => { retreaders = d; }).catch(() => { retreadersLoading = null; });
  return retreadersLoading;
}

function place(p) {
  return [p.city, p.state, p.country].filter(Boolean).join(", ");
}

// The code split into its parts, each labelled.
function parts(d) {
  const row = el("div", "dot-parts");
  const add = (text, label, cls) => {
    if (!text) return;
    const part = el("div", `dot-part ${cls}`);
    part.append(el("span", "dot-sym", text), el("span", "dot-lbl", label));
    row.append(part);
  };
  add(d.plantCode, "Plant", "dot-p-plant");
  add(d.middle, d.layout === "old" ? "Size and other codes" : "Manufacturer's code", "dot-p-mid");
  add(d.tin.dateCode, "Week and year", "dot-p-date");
  return row;
}

function render() {
  const out = $("result");
  out.replaceChildren();
  const text = $("dot").value;
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ dot: text })); } catch { /* private mode */ }
  if (!tires) return;
  const d = decode(text, tires, retreaders);
  if (d.empty) return;
  // A three-symbol code not checked against the retreaders yet may be one of theirs, even when a
  // guess (an O read as a zero, or an old two-symbol code) found a tire plant: check, then redo.
  if (!retreaders && d.plant && d.plant.code !== d.tin.plants.find((p) => p.length === 3) && d.tin.plants.some((p) => p.length === 3)) {
    loadRetreaders().then(() => { if (retreaders) render(); });
  }

  const card = el("section", "card dot-result");
  card.setAttribute("aria-label", "What the DOT code means");
  card.append(parts(d));

  // When it was made.
  const age = el("div", "dot-block");
  age.append(el("h2", "", "Made"));
  if (!d.date) {
    age.append(el("p", "note", "Add the date code, the last four digits, to see when it was made."));
  } else if (d.date.error) {
    age.append(el("p", "tire-age bad", d.date.error));
  } else {
    const p = el("p", `tire-age ${d.date.level}`);
    p.append(el("b", "", `Week ${d.date.week}, ${weekText(d.date.from, d.date.to)}: ${d.date.age} old.`), " ", d.date.advice);
    age.append(p);
  }
  card.append(age);

  // Who made it.
  const plant = el("div", "dot-block");
  plant.append(el("h2", "", "Factory"));
  const found = d.plant?.found ?? [];
  if (!d.plant) {
    plant.append(el("p", "note", "Add the symbols just after DOT to look up the factory."));
  } else if (found.length) {
    for (const f of found) {
      const box = el("div", "dot-plant");
      box.append(el("p", "dot-plant-name", f.name));
      if (place(f)) box.append(el("p", "", place(f)));
      const codes = f.old ? `Plant code ${f.code}, formerly ${f.old}` : `Plant code ${f.code}`;
      box.append(el("p", "note", `${codes}. ${f.kind === "retread" ? "A retreader, so this tire was retreaded here." : "A tire factory."}${f.closed ? " NHTSA lists this plant as closed, so the tire may be old." : ""}`));
      plant.append(box);
    }
    if (found.length > 1) plant.append(el("p", "note", "NHTSA lists more than one plant with this old code. The rest of the code or the brand on the sidewall can tell them apart."));
    if (found[0].kind === "tire") plant.append(el("p", "note", "The factory isn't always the brand on the sidewall: many tires are made for another brand."));
  } else if (d.plantCode.length === 3 && !retreaders) {
    plant.append(el("p", "note", "Looking in NHTSA's list of retreaders..."));
    loadRetreaders().then(() => { if (retreaders) render(); else showMissing(plant, d); });
  } else {
    showMissing(plant, d);
  }
  card.append(plant);

  // The middle part. A retread's code has none: only the retreader's plant and the date.
  if (d.middle && found[0]?.kind === "retread") {
    const mid = el("div", "dot-block");
    mid.append(el("h2", "", "Other symbols"));
    mid.append(el("p", "", `${d.middle}: a retread's DOT code is only the retreader's plant code and the date it was retreaded. Other symbols nearby may be left from the tire's original DOT code.`));
    card.append(mid);
  } else if (d.middle) {
    const mid = el("div", "dot-block");
    mid.append(el("h2", "", d.layout === "old" ? "Size and other codes" : "Manufacturer's code"));
    mid.append(el("p", "", d.layout === "old"
      ? `${d.middle}: on older codes, the first one or two symbols stand for the tire size, and the rest is an optional code, often for the brand the tire was made for. Each maker keeps its own list.`
      : `${d.middle}: the tire maker's own code for the size, type and sometimes the brand it was made for. Makers don't publish these.`));
    card.append(mid);
  }

  if (d.notes.length) {
    const ul = el("ul", "dot-notes");
    for (const n of d.notes) ul.append(el("li", "", n));
    card.append(ul);
  }
  out.append(card);
}

function showMissing(box, d) {
  box.querySelector(".note")?.remove();
  const codes = (d.tin.plants ?? []).join(" or ");
  box.append(el("p", "tire-age warn", `${codes || d.plantCode} isn't in NHTSA's list of tire plants${retreaders ? " or retreaders" : ""}. Check each symbol on the tire: the plant code is the two or three symbols just after DOT.`));
}

async function init() {
  let saved = "";
  try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null")?.dot ?? ""; } catch { /* corrupt */ }
  const q = new URLSearchParams(location.search).get("dot");
  $("dot").value = q ?? saved;
  $("dot-form").addEventListener("submit", (e) => e.preventDefault());
  $("dot").addEventListener("input", render);
  $("example").addEventListener("click", () => { $("dot").value = EXAMPLE; render(); $("dot").focus(); });
  $("clear").addEventListener("click", () => { $("dot").value = ""; render(); $("dot").focus(); });
  try {
    tires = await getJson("plants.json");
    const when = new Date(`${tires.fetched}T12:00:00`);
    $("plants-date").textContent = `last updated ${when.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`;
  } catch {
    $("result").replaceChildren(el("p", "tire-age bad", "The list of plant codes didn't load. Check the connection and reload the page."));
    return;
  }
  render();
}

init();
