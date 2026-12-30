// Free Shop Tools: printable shop forms. The shop's details and the options are saved in
// localStorage; the forms themselves are blank, for filling in by hand.
import {
  STORE_KEY, FORMS, KEY_PAPERS, DEFAULT_TERMS, MAX_COPIES, load, formHtml, printHtml, pageCss, formSize, copies,
} from "./forms.js";

const $ = (id) => document.getElementById(id);
const INVOICE_KEY = "fst.repairInvoice.v1";
const TEXT = ["shop", "address", "phone", "license", "terms", "storageDays", "storageFee", "keyPaper", "dropNote", "copies"];
const CHECKS = ["partsChoice", "phoneLog", "warnings", "belongings"];
const PX_PER_IN = 96;

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
}

let settings = load(readJson(STORE_KEY), readJson(INVOICE_KEY));

function save() {
  for (const k of TEXT) settings[k] = $(k).value;
  for (const k of CHECKS) settings[k] = $(k).checked;
  settings.copies = copies(settings.copies);
  try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}

// Draws the form at its real size and scales it down to fit the preview box.
function fitPreview() {
  const size = formSize(settings);
  const stage = $("stage");
  const prev = $("preview");
  const w = size.w * PX_PER_IN;
  const h = size.h * PX_PER_IN;
  prev.style.width = `${w}px`;
  prev.style.minHeight = `${h}px`;
  const natural = Math.max(h, prev.scrollHeight);
  const scale = Math.min(1, stage.clientWidth / w);
  prev.style.transform = `scale(${scale})`;
  stage.style.height = `${Math.floor(natural * scale)}px`;
}

function render() {
  const f = settings.form;
  for (const b of $("pick").children) b.setAttribute("aria-pressed", String(b.dataset.form === f));
  for (const box of document.querySelectorAll(".sf-opts")) box.hidden = box.dataset.form !== f;
  const env = f === "keydrop" && settings.keyPaper === "env10";
  $("copies-label").textContent = f === "keydrop" && !env ? "Pages (two forms each)" : env ? "Envelopes" : "Copies";
  $("paper-note").textContent = env
    ? "Load the envelopes in the printer's envelope tray or slot. In the print window, pick Envelope #10 as the paper size and set the margins to none."
    : "Prints two forms on each letter page with a line to cut along. Fold one and slip it in a coin or key envelope, or staple it to a plain one.";
  const named = String(settings.shop).trim();
  $("shop-hint").textContent = named ? named : "Add your shop's name";
  $("print").textContent = `Print ${FORMS[f].label.toLowerCase()}${copies(settings.copies) > 1 ? "s" : ""}`;

  const prev = $("preview");
  prev.className = `sf-scale sf-on-${f}`;
  prev.innerHTML = formHtml(settings);
  fitPreview();
}

function print() {
  save();
  const area = $("print-area");
  area.className = `print-area sf-print-area sf-print-${settings.form}${settings.form === "keydrop" ? ` sf-paper-${settings.keyPaper}` : ""}`;
  area.innerHTML = printHtml(settings);
  $("page-size").textContent = pageCss(settings);
  window.print();
  const n = copies(settings.copies);
  $("status").textContent = `Sent ${n} ${n === 1 ? "page" : "pages"} of the ${FORMS[settings.form].label.toLowerCase()} to the printer.`;
}

function pick(form) {
  if (!FORMS[form]) return;
  settings.form = form;
  save();
  const url = new URL(location.href);
  url.searchParams.set("form", form);
  history.replaceState(null, "", url);
  render();
}

function init() {
  document.body.classList.add("print-forms");
  const style = document.createElement("style");
  style.id = "page-size";
  document.head.append(style);

  for (const [k, f] of Object.entries(FORMS)) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn chip";
    b.dataset.form = k;
    b.textContent = f.label;
    $("pick").append(b);
  }
  for (const [k, p] of Object.entries(KEY_PAPERS)) $("keyPaper").append(new Option(p.label, k));
  $("copies").max = String(MAX_COPIES);

  const asked = new URLSearchParams(location.search).get("form");
  if (FORMS[asked]) settings.form = asked;

  for (const k of TEXT) $(k).value = settings[k];
  for (const k of CHECKS) $(k).checked = settings[k];
  $("shop-box").open = !String(settings.shop).trim();

  $("pick").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-form]");
    if (b) pick(b.dataset.form);
  });
  const main = document.querySelector("main");
  main.addEventListener("input", () => { save(); render(); });
  main.addEventListener("change", (e) => {
    if (e.target.id === "copies") e.target.value = String(copies(e.target.value));
    save();
    render();
  });
  $("reset-terms").addEventListener("click", () => {
    $("terms").value = DEFAULT_TERMS;
    save();
    render();
    $("status").textContent = "Put back the standard wording.";
  });
  $("print").addEventListener("click", print);
  window.addEventListener("resize", fitPreview);
  render();
}

init();
