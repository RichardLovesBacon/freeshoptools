// Free Shop Tools: printable shop forms. Each form has its own page (main[data-form]); the shop's
// details and the options are shared between them and saved in localStorage. The forms are
// blank, for filling in by hand.
import {
  STORE_KEY, FORMS, KEY_PAPERS, DEFAULT_TERMS, MAX_COPIES, load, formHtml, printHtml, pageCss, formSize, copies,
  validChecklist, itemCount, DEFAULT_PPI_NOTE,
} from "./forms.js";
import { DEFAULT_TEMPLATE, DEFAULT_LIMITS } from "../inspection/inspect.js";

const $ = (id) => document.getElementById(id);
const INVOICE_KEY = "fst.repairInvoice.v1";
// The inspection tool's own checklist and limits, when the shop has changed them there.
const INSPECTION_TEMPLATE_KEY = "fst.inspection.template.v1";
const INSPECTION_LIMITS_KEY = "fst.inspection.settings.v1";
const TEXT = ["shop", "address", "phone", "license", "terms", "storageDays", "storageFee", "keyPaper", "dropNote", "estimateDays", "warranty", "ppiNote", "copies"];
const CHECKS = ["partsChoice", "phoneLog", "warnings", "belongings", "threeCs", "readings", "inspApproval", "roadTest", "ppiCost"];
const PX_PER_IN = 96;
const FORM = document.querySelector("main").dataset.form;

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
}

let settings = { ...load(readJson(STORE_KEY), readJson(INVOICE_KEY)), form: FORM };
const savedChecklist = readJson(INSPECTION_TEMPLATE_KEY);
const ctx = {
  checklist: validChecklist(savedChecklist) ? savedChecklist : DEFAULT_TEMPLATE,
  limits: { ...DEFAULT_LIMITS, ...readJson(INSPECTION_LIMITS_KEY) },
};

// Only the boxes on this page are read; the other forms' options stay as they were saved.
function save() {
  for (const k of TEXT) if ($(k)) settings[k] = $(k).value;
  for (const k of CHECKS) if ($(k)) settings[k] = $(k).checked;
  settings.copies = copies(settings.copies);
  try { localStorage.setItem(STORE_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}

// Draws the form at its real size and scales it down to fit the preview box.
function fitPreview() {
  const size = formSize(settings);
  const stage = $("stage");
  const prev = $("preview");
  const w = size.w * PX_PER_IN;
  prev.style.width = `${w}px`;
  prev.style.minHeight = `${size.h * PX_PER_IN}px`;
  const natural = Math.max(size.h * PX_PER_IN, prev.scrollHeight);
  const scale = Math.min(1, stage.clientWidth / w);
  prev.style.transform = `scale(${scale})`;
  stage.style.height = `${Math.floor(natural * scale)}px`;
}

function render() {
  const env = FORM === "keydrop" && settings.keyPaper === "env10";
  $("copies-label").textContent = FORM === "keydrop" && !env ? "Pages (two forms each)" : env ? "Envelopes" : "Copies";
  if ($("paper-note")) {
    $("paper-note").textContent = env
      ? "Load the envelopes in the printer's envelope tray or slot. In the print window, pick Envelope #10 as the paper size and set the margins to none."
      : "Prints two forms on each letter page with a line to cut along. Fold one and slip it in a coin or key envelope, or staple it to a plain one.";
  }
  const named = String(settings.shop).trim();
  $("shop-hint").textContent = named ? named : "Add your shop's name";
  const n = copies(settings.copies);
  $("print").textContent = `Print ${n > 1 ? `${n} ` : ""}${FORMS[FORM].label.toLowerCase()}${n > 1 ? "s" : ""}`;
  const prev = $("preview");
  prev.className = `sf-scale sf-on-${FORM}`;
  prev.innerHTML = formHtml(settings, ctx);
  fitPreview();
}

function print() {
  save();
  const area = $("print-area");
  area.className = `print-area sf-print-area sf-print-${FORM}${FORM === "keydrop" ? ` sf-paper-${settings.keyPaper}` : ""}`;
  area.innerHTML = printHtml(settings, ctx);
  $("page-size").textContent = pageCss(settings);
  window.print();
  const n = copies(settings.copies);
  const unit = FORM === "inspection" || FORM === "ppi" ? (n === 1 ? "copy" : "copies") : n === 1 ? "page" : "pages";
  $("status").textContent = `Sent ${n} ${unit} of the ${FORMS[FORM].label.toLowerCase()} to the printer.`;
}

function init() {
  document.body.classList.add("print-forms");
  const style = document.createElement("style");
  style.id = "page-size";
  document.head.append(style);

  if ($("keyPaper")) for (const [k, p] of Object.entries(KEY_PAPERS)) $("keyPaper").append(new Option(p.label, k));
  $("copies").max = String(MAX_COPIES);
  for (const k of TEXT) if ($(k)) $(k).value = settings[k];
  for (const k of CHECKS) if ($(k)) $(k).checked = settings[k];
  $("shop-box").open = !String(settings.shop).trim();
  if ($("checklist-note")) {
    $("checklist-note").textContent = validChecklist(savedChecklist)
      ? `Uses your own checklist from the inspection form, ${itemCount(ctx.checklist)} items. Change the items there.`
      : "Uses the standard checklist. To add, rename or remove items, change the checklist in the inspection form and it shows up here.";
  }

  const main = document.querySelector("main");
  main.addEventListener("input", () => { save(); render(); });
  main.addEventListener("change", (e) => {
    if (e.target.id === "copies") e.target.value = String(copies(e.target.value));
    save();
    render();
  });
  $("reset-terms")?.addEventListener("click", () => {
    $("terms").value = DEFAULT_TERMS;
    save();
    render();
    $("status").textContent = "Put back the standard wording.";
  });
  $("reset-ppi-note")?.addEventListener("click", () => {
    $("ppiNote").value = DEFAULT_PPI_NOTE;
    save();
    render();
    $("status").textContent = "Put back the standard wording.";
  });
  $("print").addEventListener("click", print);
  window.addEventListener("resize", fitPreview);
  render();
}

init();
