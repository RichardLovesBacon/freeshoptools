// Free Shop Tools: tech hours log. Everything is kept in this browser's localStorage.
import {
  STORE_KEY, WEEK_STARTS, load, weekOf, dayLabel, monthLabel, monthDays, entry, setEntry, totals, week,
  parseHours, hrs, money, toCsv, addDays, isDate,
} from "./hours.js";

const $ = (id) => document.getElementById(id);

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

let state = load(localStorage.getItem(STORE_KEY));
const fromUrl = new URLSearchParams(location.search).get("day");
let day = isDate(fromUrl) ? fromUrl : today();

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch {
    status("This browser couldn't save the hours. Check that it isn't in private mode.");
  }
}

function status(text) { $("status").textContent = text; }

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined && text !== "") e.textContent = text;
  return e;
}

const pctText = (p) => (p === null ? "\u2013" : `${p}%`);

function renderTabs(w) {
  const tabs = $("day-tabs");
  tabs.textContent = "";
  for (const d of w.days) {
    const t = totals(state, [d]);
    const b = el("button", "btn day-tab");
    b.type = "button";
    b.dataset.day = d;
    b.setAttribute("aria-pressed", String(d === day));
    if (d === today()) b.classList.add("is-today");
    b.append(el("span", "dt-name", dayLabel(d)));
    b.append(el("span", "dt-sum", t.flag || t.clock ? `${hrs(t.flag)} flag` : "\u2013"));
    tabs.append(b);
  }
}

function renderDay() {
  $("day-h").textContent = `Hours for ${dayLabel(day)}${day === today() ? " (today)" : ""}`;
  $("no-techs").hidden = state.techs.length > 0;
  $("day-table").hidden = !state.techs.length;
  const body = $("day-table").tBodies[0];
  // Keep the boxes if the techs haven't changed, so typing isn't interrupted.
  const want = state.techs.map((t) => t.id).join("|") + `@${day}`;
  if (body.dataset.key !== want) {
    body.dataset.key = want;
    body.textContent = "";
    for (const t of state.techs) {
      const tr = body.insertRow();
      tr.dataset.id = t.id;
      const name = el("th", "", t.name);
      name.scope = "row";
      tr.append(name);
      for (const field of ["flag", "clock"]) {
        const td = tr.insertCell();
        const input = el("input", "hours-input");
        input.type = "text";
        input.inputMode = "decimal";
        input.autocomplete = "off";
        input.dataset.field = field;
        input.setAttribute("aria-label", `${t.name}, ${field === "flag" ? "flag" : "clock"} hours`);
        input.value = entry(state, day, t.id)[field];
        td.append(input);
      }
      tr.insertCell().className = "num hours-pct";
    }
  }
  for (const tr of body.rows) {
    const e = entry(state, day, tr.dataset.id);
    const f = parseHours(e.flag), c = parseHours(e.clock);
    for (const input of tr.querySelectorAll("input")) {
      const v = input.value.trim();
      input.setAttribute("aria-invalid", String(v !== "" && parseHours(v) === null));
    }
    tr.cells[3].textContent = f !== null && c ? `${Math.round((f / c) * 1000) / 10}%` : "";
  }
  const t = totals(state, [day]);
  $("day-flag").textContent = hrs(t.flag);
  $("day-clock").textContent = hrs(t.clock);
  $("day-pct").textContent = pctText(t.productivity);
}

function renderWeek(w) {
  $("week-name").textContent = w.label;
  $("wk-h").textContent = w.days.includes(today()) ? "This week" : `Week of ${w.label}`;
  $("wk-print-label").textContent = `Tech hours, ${w.label}`;
  const body = $("week-table").tBodies[0];
  body.textContent = "";
  let payTotal = 0, anyPay = false;
  for (const r of w.rows) {
    const tr = body.insertRow();
    const th = el("th", "", r.name);
    th.scope = "row";
    tr.append(th);
    const cell = (text, cls = "num") => { const td = tr.insertCell(); td.className = cls; td.textContent = text; return td; };
    cell(String(r.worked));
    cell(hrs(r.flag));
    const ck = cell(hrs(r.clock));
    if (r.overtime) ck.append(el("small", "bad", `${hrs(r.overtime)} over`));
    cell(pctText(r.productivity));
    cell(r.pay === null ? "" : money(r.pay));
    if (r.pay !== null) { payTotal += r.pay; anyPay = true; }
  }
  $("wk-flag").textContent = hrs(w.flag);
  $("wk-clock").textContent = hrs(w.clock);
  $("wk-pct").textContent = pctText(w.productivity);
  $("wk-pay").textContent = anyPay ? money(payTotal) : "";
  const notes = $("wk-notes");
  notes.textContent = "";
  for (const r of w.rows.filter((x) => x.overtime)) {
    notes.append(el("li", "bad", `${r.name} is at ${hrs(r.clock)} clock hours, ${hrs(r.overtime)} over ${state.settings.overtimeAfter}. Check what overtime they're owed.`));
  }
}

function renderMonth() {
  const ym = day.slice(0, 7);
  const days = monthDays(ym);
  const t = totals(state, days);
  const logged = days.filter((d) => totals(state, [d]).clock || totals(state, [d]).flag).length;
  $("mo-h").textContent = `${monthLabel(ym)}${ym === today().slice(0, 7) ? " so far" : ""}`;
  $("mo-flag").textContent = hrs(t.flag) || "0";
  $("mo-clock").textContent = hrs(t.clock) || "0";
  $("mo-pct").textContent = pctText(t.productivity);
  $("mo-days").textContent = String(logged);
  $("mo-days-sub").textContent = logged === 1 ? "day with hours" : "days with hours";
}

function renderTechs() {
  const list = $("tech-list");
  list.textContent = "";
  for (const t of state.techs) {
    const li = el("li");
    li.dataset.id = t.id;
    li.append(el("span", "tech-name", t.name));
    const rate = el("label", "tech-rate");
    rate.append(el("span", "sr-only", `${t.name}'s flag rate`));
    const wrap = el("div", "unit-input");
    wrap.append(el("span", "unit", "$"));
    const input = el("input");
    input.type = "number";
    input.min = "0";
    input.step = "0.5";
    input.inputMode = "decimal";
    input.placeholder = "hourly";
    input.value = t.rate || "";
    input.dataset.act = "rate";
    wrap.append(input);
    wrap.append(el("span", "unit", "/ flag hr"));
    rate.append(wrap);
    li.append(rate);
    const rm = el("button", "btn btn-quiet btn-small", "Remove");
    rm.type = "button";
    rm.dataset.act = "remove";
    rm.setAttribute("aria-label", `Remove ${t.name}`);
    li.append(rm);
    list.append(li);
  }
  $("weekStart").value = String(state.settings.weekStart);
  $("overtimeAfter").value = String(state.settings.overtimeAfter);
}

function render() {
  const w = week(state, day);
  renderTabs(w);
  renderDay();
  renderWeek(w);
  renderMonth();
}

function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const newId = () => `tech-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function init() {
  for (const [v, label] of WEEK_STARTS) $("weekStart").append(new Option(label, String(v)));

  $("day-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-day]");
    if (b) { day = b.dataset.day; render(); }
  });
  $("prev").addEventListener("click", () => { day = addDays(day, -7); render(); });
  $("next").addEventListener("click", () => { day = addDays(day, 7); render(); });
  $("this-week").addEventListener("click", () => { day = today(); render(); });

  $("day-table").addEventListener("input", (e) => {
    const input = e.target.closest("input[data-field]");
    if (!input) return;
    state = setEntry(state, day, input.closest("tr").dataset.id, input.dataset.field, input.value);
    save();
    render();
  });
  // Enter moves down the column, like a spreadsheet.
  $("day-table").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const input = e.target.closest("input[data-field]");
    if (!input) return;
    e.preventDefault();
    const next = input.closest("tr").nextElementSibling?.querySelector(`input[data-field="${input.dataset.field}"]`);
    if (next) next.focus(); else if (input.dataset.field === "flag") $("day-table").tBodies[0].rows[0]?.querySelector('input[data-field="clock"]')?.focus();
  });

  $("tech-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("tech-name").value.trim();
    if (!name) { $("tech-error").textContent = "Type the tech's name."; return $("tech-name").focus(); }
    if (state.techs.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      $("tech-error").textContent = `${name} is already on the list.`;
      return $("tech-name").focus();
    }
    $("tech-error").textContent = "";
    state = { ...state, techs: [...state.techs, { id: newId(), name, rate: $("tech-rate").value.trim() }] };
    save();
    $("tech-form").reset();
    renderTechs();
    render();
    status(`Added ${name}.`);
    $("tech-name").focus();
  });
  $("tech-list").addEventListener("input", (e) => {
    const input = e.target.closest('input[data-act="rate"]');
    if (!input) return;
    const id = input.closest("li").dataset.id;
    state = { ...state, techs: state.techs.map((t) => (t.id === id ? { ...t, rate: input.value.trim() } : t)) };
    save();
    render();
  });
  $("tech-list").addEventListener("click", (e) => {
    const b = e.target.closest('button[data-act="remove"]');
    if (!b) return;
    const id = b.closest("li").dataset.id;
    const t = state.techs.find((x) => x.id === id);
    if (!t || !confirm(`Remove ${t.name}? Their hours come out of the totals too.`)) return;
    state = { ...state, techs: state.techs.filter((x) => x.id !== id) };
    save();
    renderTechs();
    render();
    status(`Removed ${t.name}.`);
  });
  $("weekStart").addEventListener("change", () => {
    state = { ...state, settings: { ...state.settings, weekStart: Number($("weekStart").value) } };
    save();
    render();
  });
  $("overtimeAfter").addEventListener("input", () => {
    const n = Number($("overtimeAfter").value);
    if (!Number.isFinite(n) || n < 0) return;
    state = { ...state, settings: { ...state.settings, overtimeAfter: n } };
    save();
    render();
  });

  $("print-week").addEventListener("click", () => window.print());
  $("csv-week").addEventListener("click", () => {
    const w = week(state, day);
    download(`tech-hours-week-${w.days[0]}.csv`, toCsv(state, w.days));
  });
  $("csv-month").addEventListener("click", () => {
    const ym = day.slice(0, 7);
    download(`tech-hours-${ym}.csv`, toCsv(state, monthDays(ym)));
  });

  // First visit: the techs come first, since nothing works without them.
  if (!state.techs.length) $("day-card").after($("techs-card"));
  renderTechs();
  render();
  if (state.techs.length) $("day-table").tBodies[0].rows[0]?.querySelector("input")?.focus({ preventScroll: true });
}

init();
