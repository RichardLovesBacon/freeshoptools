// Free Shop Tools: the canned jobs panel under the invoice maker's lines. The list itself and
// the rules for it are in canned.js; this file only draws the panel and handles taps.

import { LINE_TYPES, blankLine } from "./doc.js";
import { STORE_KEY, parseStore, saveCanned, saveProblem, findByName, removeCanned, markUsed, listCanned,
  summaryText, suggestName, cleanLines, addStarters } from "./canned.js";
import { newId } from "./jobs.js";

// host: { lines() -> the document's lines now, add(job) -> adds a canned job's lines, status(text) }
export function wireCanned(host) {
  const panel = document.getElementById("canned");
  const openBtn = document.getElementById("canned-open");
  const q = (sel) => panel.querySelector(sel);
  const pick = q(".canned-pick"), editor = q(".canned-edit");
  const search = q(".canned-search"), listEl = q(".canned-list"), hint = q(".canned-hint");
  const manageBtn = q('[data-canned="manage"]');

  let jobs = [];
  let managing = false;
  let edit = null;   // { id, lines } while the save or change form is open

  const read = () => {
    try { jobs = parseStore(localStorage.getItem(STORE_KEY)).jobs; } catch { jobs = []; }
  };
  const write = () => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ jobs }));
      return true;
    } catch {
      host.status("Canned jobs can't be saved in this browser, for example in a private window.");
      return false;
    }
  };

  function button(text, act, cls = "btn btn-small", label = "") {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.dataset.canned = act;
    b.textContent = text;
    if (label) b.setAttribute("aria-label", label);
    return b;
  }

  function render() {
    const rows = listCanned(jobs, search.value);
    listEl.textContent = "";
    listEl.classList.toggle("is-managing", managing);
    for (const j of rows) {
      const item = document.createElement(managing ? "div" : "button");
      item.className = "canned-item";
      item.dataset.id = j.id;
      const name = document.createElement("b");
      name.textContent = j.name;
      const sub = document.createElement("span");
      sub.textContent = summaryText(j);
      const text = document.createElement("span");
      text.className = "canned-item-text";
      text.append(name, sub);
      item.append(text);
      if (managing) {
        const acts = document.createElement("span");
        acts.className = "canned-item-acts";
        acts.append(button("Change", "change", "btn btn-small", `Change ${j.name}`),
          button("Delete", "delete", "btn btn-small btn-quiet", `Delete ${j.name}`));
        item.append(acts);
      } else {
        item.type = "button";
        item.dataset.canned = "add";
        item.setAttribute("aria-label", `Add ${j.name}: ${summaryText(j)}`);
      }
      listEl.append(item);
    }
    search.hidden = jobs.length < 7;
    q('[data-canned="starters"]').hidden = jobs.length > 0;
    manageBtn.hidden = !jobs.length;
    manageBtn.setAttribute("aria-pressed", String(managing));
    manageBtn.textContent = managing ? "Done changing" : "Change or delete";
    hint.textContent = !jobs.length
      ? "No canned jobs yet. Write the lines for a job you do often, then save them here, or start with a few common jobs and put in your own hours and prices."
      : !rows.length ? `No canned jobs match \u201c${search.value.trim()}\u201d.`
      : managing ? "Change a job's lines or name, or delete it."
      : "Tap a job to add its lines to this document.";
  }

  function open() {
    read();
    managing = false;
    showEditor(false);
    panel.hidden = false;
    openBtn.setAttribute("aria-expanded", "true");
    render();
    (search.hidden ? listEl.querySelector("button") || q('[data-canned="save"]') : search).focus();
  }

  function close() {
    panel.hidden = true;
    edit = null;
    openBtn.setAttribute("aria-expanded", "false");
    openBtn.focus();
  }

  function showEditor(on) {
    editor.hidden = !on;
    pick.hidden = on;
    if (!on) edit = null;
  }

  // ---- The save and change form ----
  function row(line, i) {
    const r = document.createElement("div");
    r.className = "canned-row";
    r.dataset.index = i;
    const sel = document.createElement("select");
    sel.dataset.cf = "type";
    sel.setAttribute("aria-label", `Line ${i + 1} type`);
    for (const [v, label] of Object.entries(LINE_TYPES)) sel.append(new Option(label, v));
    sel.value = line.type;
    const field = (f, label, attrs = {}) => {
      const el = document.createElement("input");
      el.dataset.cf = f;
      el.value = line[f] ?? "";
      el.setAttribute("aria-label", `Line ${i + 1} ${label}`);
      Object.assign(el, attrs);
      return el;
    };
    const wrap = (cls, lbl, child) => {
      const d = document.createElement("label");
      d.className = cls;
      if (lbl) {
        const s = document.createElement("span");
        s.className = "lbl";
        s.textContent = lbl;
        d.append(s);
      }
      d.append(child);
      return d;
    };
    const x = button("\u00d7", "drop-line", "x-btn", `Remove line ${i + 1}`);
    r.append(
      wrap("cr-desc", "Description", field("desc", "description")),
      wrap("cr-type", "Type", sel),
      wrap("cr-part", "Part no.", field("partNo", "part number")),
      wrap("cr-qty", line.type === "labor" ? "Hours" : "Qty", field("qty", "quantity or hours", { type: "number", step: "0.1", min: "0", inputMode: "decimal" })),
      wrap("cr-price", "Price", field("price", "price", { type: "number", step: "0.01", inputMode: "decimal" })),
      x,
    );
    return r;
  }

  function renderRows() {
    const box = q(".canned-rows");
    box.textContent = "";
    edit.lines.forEach((l, i) => box.append(row(l, i)));
  }

  function startEdit(title, name, lines, id = null) {
    edit = { id, lines: lines.map((l) => ({ ...l })) };
    q(".canned-edit-title").textContent = title;
    q(".canned-name").value = name;
    q(".canned-problem").textContent = "";
    showEditor(true);
    renderRows();
    q(".canned-name").focus();
    q(".canned-name").select();
  }

  function commit() {
    const name = q(".canned-name").value.trim();
    const problem = saveProblem(jobs, { name, lines: edit.lines }, edit.id);
    if (problem) {
      q(".canned-problem").textContent = problem;
      return;
    }
    read();
    const same = findByName(jobs, name);
    if (!edit.id && same && !confirm(`Replace the canned job \u201c${same.name}\u201d with these lines?`)) return;
    const res = saveCanned(jobs, { name, lines: edit.lines }, newId(), new Date().toISOString(), edit.id);
    const before = jobs;
    jobs = res.list;
    if (!write()) { jobs = before; return; }
    const n = res.job.lines.length;
    host.status(`${res.replaced ? "Updated" : "Saved"} the canned job \u201c${res.job.name}\u201d, ${n} line${n === 1 ? "" : "s"}.`);
    showEditor(false);
    render();
    listEl.querySelector(`[data-id="${CSS.escape(res.job.id)}"]`)?.scrollIntoView({ block: "nearest" });
  }

  function onClick(e) {
    const b = e.target.closest("[data-canned]");
    if (!b) return;
    const act = b.dataset.canned;
    const id = b.closest("[data-id]")?.dataset.id;
    const job = id && jobs.find((j) => j.id === id);
    if (act === "add" && job) {
      host.add(job);
      jobs = markUsed(jobs, job.id);
      write();
      panel.hidden = true;
      openBtn.setAttribute("aria-expanded", "false");
    } else if (act === "save") {
      const lines = cleanLines(host.lines());
      if (!lines.length) {
        hint.textContent = "Write the lines for the job on this document first, then save them here.";
        return;
      }
      startEdit("Save these lines as a canned job", suggestName(lines), lines);
    } else if (act === "starters") {
      read();
      const res = addStarters(jobs, () => newId());
      jobs = res.list;
      if (write()) host.status(`Added ${res.added} common jobs. Press Change or delete to put in your own hours and prices.`);
      render();
    } else if (act === "manage") {
      managing = !managing;
      render();
    } else if (act === "close") {
      close();
    } else if (act === "change" && job) {
      startEdit(`Change \u201c${job.name}\u201d`, job.name, job.lines, job.id);
    } else if (act === "delete" && job) {
      if (!confirm(`Delete the canned job \u201c${job.name}\u201d? Estimates you've already written keep their lines.`)) return;
      jobs = removeCanned(jobs, job.id);
      write();
      host.status(`Deleted the canned job \u201c${job.name}\u201d.`);
      render();
      (listEl.querySelector('[data-canned="change"]') || q('[data-canned="save"]')).focus();
    } else if (act === "add-line" && edit) {
      edit.lines.push(blankLine(edit.lines.length ? "part" : "labor"));
      renderRows();
      q(".canned-rows .canned-row:last-child [data-cf=desc]").focus();
    } else if (act === "drop-line" && edit) {
      edit.lines.splice(Number(b.closest(".canned-row").dataset.index), 1);
      renderRows();
    } else if (act === "commit" && edit) {
      commit();
    } else if (act === "cancel") {
      showEditor(false);
      render();
    }
  }

  function onInput(e) {
    const el = e.target;
    if (el === search) { render(); return; }
    const r = el.closest(".canned-row");
    if (!r || !edit || !el.dataset.cf) return;
    const line = edit.lines[Number(r.dataset.index)];
    line[el.dataset.cf] = el.value;
    if (el.dataset.cf === "type") {
      r.querySelector(".cr-qty .lbl").textContent = el.value === "labor" ? "Hours" : "Qty";
    }
  }

  openBtn.addEventListener("click", () => (panel.hidden ? open() : close()));
  panel.addEventListener("click", onClick);
  panel.addEventListener("input", onInput);
  panel.addEventListener("change", onInput);
  panel.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches("input") && edit) { e.preventDefault(); commit(); }
  });
  // Escape backs out of the form, then closes the panel, when focus is in the panel or nowhere.
  document.addEventListener("keydown", (e) => {
    const at = document.activeElement;
    if (e.key !== "Escape" || panel.hidden || !(panel.contains(at) || at === document.body || !at)) return;
    e.preventDefault();
    if (edit) {
      showEditor(false);
      render();
      (manageBtn.hidden ? openBtn : manageBtn).focus();
    } else close();
  });

  return { close: () => { if (!panel.hidden) close(); } };
}
