// Free Shop Tools: shop status board. Every car is kept in this browser's localStorage, so a
// second window (the TV view) on the same computer stays in step through "storage" events.
import {
  STORE_KEY, STATUSES, BOARD, NAME_MODES, DEFAULT_SETTINGS, newCar, withStatus, load, purge,
  displayName, promise, duration, quickTimes, columns, counts, pickedUpToday, techs, carTitle, localIso, clock,
} from "./board.js";

const $ = (id) => document.getElementById(id);
const TV = new URLSearchParams(location.search).get("tv") === "1";
const FIELDS = ["vehicle", "color", "ro", "customer", "phone", "work", "tech", "status", "promised", "notes"];
let editingId = null;

const newId = () => `car-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function read() {
  return load(localStorage.getItem(STORE_KEY));
}

// Every change starts from what's saved now, so two windows don't undo each other's work.
function update(fn) {
  const state = read();
  fn(state);
  state.cars = purge(state.cars, Date.now(), state.settings.keepDays);
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    status("This browser couldn't save the board. Check that it isn't in private mode.");
  }
  render();
}

function status(text) { $("status").textContent = text; }

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined && text !== "") e.textContent = text;
  return e;
}

// A few cars so the board makes sense on the first visit. They go as soon as a real car is added.
function sampleCars(now) {
  const hour = 3600000;
  // Promised times relative to now, on the quarter hour: one already late, one due later.
  const at = (hours) => { const d = new Date(now + hours * hour); d.setSeconds(0, 0); d.setMinutes(Math.round(d.getMinutes() / 15) * 15); return localIso(d); };
  return [
    newCar({ vehicle: "2016 Honda Accord", color: "Silver", customer: "Dana Whitfield", work: "Front brakes grinding", tech: "Mike", status: "working", promised: at(1.5), sample: true }, now - 2 * hour, "sample-1"),
    newCar({ vehicle: "2012 Ford F-150", color: "White", customer: "Luis Ortega", work: "Check engine light, rough idle", tech: "Sam", status: "approval", promised: at(-0.5), notes: "Left a voicemail at 10:15", sample: true }, now - 3 * hour, "sample-2"),
    newCar({ vehicle: "2019 Toyota RAV4", color: "Blue", customer: "Priya Natarajan", work: "Oil change, rotate tires", tech: "Mike", status: "ready", sample: true }, now - hour, "sample-3"),
    newCar({ vehicle: "2014 Chevy Malibu", color: "Black", customer: "Tom Becker", work: "AC blowing warm", tech: "Sam", status: "parts", notes: "Compressor due tomorrow AM", sample: true }, now - 26 * hour, "sample-4"),
    newCar({ vehicle: "2021 Subaru Outback", color: "Green", customer: "Erin Cole", work: "Noise from rear on bumps", status: "checkin", sample: true }, now - 0.3 * hour, "sample-5"),
  ].map((c, i) => ({ ...c, statusAt: c.createdAt + [40, 25, 10, 120, 0][i] * 60000 }));
}

// ---- Rendering ----
function carCard(c, now, settings) {
  const card = el("article", "board-car");
  card.dataset.id = c.id;
  const p = promise(c, now);
  if (p?.late) card.classList.add("is-late");
  else if (p?.soon) card.classList.add("is-soon");

  card.append(el("h3", "bc-vehicle", carTitle(c)));
  const who = TV ? displayName(c.customer, settings.tvNames) : c.customer;
  const meta = [who, c.ro].filter(Boolean).join(" \u00b7 ");
  if (meta) card.append(el("p", "bc-meta", meta));
  if (c.work) card.append(el("p", "bc-work", c.work));
  if (!TV && c.notes) card.append(el("p", "bc-notes", c.notes));
  if (!TV && c.phone) {
    const a = el("a", "bc-phone", c.phone);
    a.href = `tel:${c.phone.replace(/[^\d+]/g, "")}`;
    card.append(a);
  }

  const foot = el("p", "bc-foot");
  if (c.tech) foot.append(el("span", "bc-tech", c.tech));
  if (p) foot.append(el("span", `bc-promise${p.late ? " late" : p.soon ? " soon" : ""}`, `${p.late ? "Late: was due" : c.status === "ready" ? "Promised" : "Due"} ${p.text}`));
  foot.append(el("span", "bc-age", `${duration(now - (c.statusAt ?? now))} ${c.status === "ready" ? "ready" : "in this status"}`));
  card.append(foot);

  if (!TV) {
    const act = el("div", "bc-actions");
    const sel = el("select", "core-status bc-move");
    sel.setAttribute("aria-label", `Move the ${carTitle(c)}`);
    for (const [k, s] of Object.entries(STATUSES)) {
      const o = el("option", "", k === "gone" ? "Picked up: take off the board" : s.label);
      o.value = k;
      sel.append(o);
    }
    sel.value = c.status;
    sel.dataset.act = "move";
    act.append(sel);
    const edit = el("button", "btn btn-small", "Edit");
    edit.type = "button";
    edit.dataset.act = "edit";
    act.append(edit);
    card.append(act);
  }
  return card;
}

function render() {
  const now = Date.now();
  const { cars, settings } = read();
  const filter = $("tech-filter");
  const names = techs(cars.filter((c) => c.status !== "gone"));
  const chosen = filter.value;
  filter.textContent = "";
  filter.append(new Option("All techs", ""));
  for (const t of names) filter.append(new Option(`${t}'s cars`, t));
  filter.value = names.includes(chosen) ? chosen : "";
  $("tech-list").textContent = "";
  for (const t of techs(cars)) $("tech-list").append(new Option(t));

  const n = counts(cars, now);
  $("t-in").textContent = n.inShop;
  $("t-approval").textContent = n.approval;
  $("tile-approval").classList.toggle("is-on", n.approval > 0);
  $("t-ready").textContent = n.ready;
  $("t-gone").textContent = n.goneToday ? `${n.goneToday} picked up today` : "";
  $("t-late").textContent = n.late;
  $("tile-late").classList.toggle("is-on", n.late > 0);

  const cols = columns(cars, { now, tech: filter.value });
  const board = $("board");
  board.textContent = "";
  for (const s of BOARD) {
    const col = el("section", `board-col col-${s}`);
    col.dataset.status = s;
    const head = el("h2", "board-col-h", STATUSES[s].label);
    head.append(el("span", "board-count", String(cols[s].length)));
    col.append(head);
    if (!cols[s].length) col.append(el("p", "board-empty", "None"));
    for (const c of cols[s]) col.append(carCard(c, now, settings));
    board.append(col);
  }

  const gone = pickedUpToday(cars, now);
  $("gone-card").hidden = TV || !gone.length;
  const list = $("gone");
  list.textContent = "";
  for (const c of gone) {
    const li = el("li");
    li.dataset.id = c.id;
    li.append(el("span", "", `${carTitle(c)}${c.customer ? `, ${c.customer}` : ""}, picked up at ${clock(new Date(c.goneAt))}`));
    const undo = el("button", "btn btn-small", "Put back on the board");
    undo.type = "button";
    undo.dataset.act = "undo";
    li.append(undo);
    list.append(li);
  }

  $("clear-sample").hidden = !cars.some((c) => c.sample);
  if (TV) {
    $("tv-clock").textContent = clock(new Date(now));
    $("tv-counts").textContent = [`${n.inShop} in the shop`, n.ready ? `${n.ready} ready` : "", n.late ? `${n.late} late` : ""].filter(Boolean).join(" \u00b7 ");
  }
  if (!$("settings").contains(document.activeElement)) {
    $("tvNames").value = settings.tvNames;
    $("closeAt").value = settings.closeAt;
  }
}

// ---- The form ----
function renderQuickTimes() {
  const box = $("quick-times");
  box.textContent = "";
  for (const q of quickTimes(Date.now(), read().settings.closeAt)) {
    const b = el("button", "btn btn-small", q.label);
    b.type = "button";
    b.dataset.value = q.value;
    box.append(b);
  }
}

function openForm(car) {
  editingId = car?.id ?? null;
  $("entry").hidden = false;
  $("entry-h").textContent = car ? `Edit: ${carTitle(car)}` : "Add a car";
  $("f-save").textContent = car ? "Save changes" : "Add to the board";
  $("f-delete").hidden = !car;
  $("f-error").textContent = "";
  for (const f of FIELDS) $(`f-${f}`).value = car ? car[f] ?? "" : f === "status" ? "checkin" : "";
  renderQuickTimes();
  $("entry").scrollIntoView({ block: "nearest" });
  $("f-vehicle").focus();
}

function closeForm() {
  editingId = null;
  $("entry").hidden = true;
  $("car-form").reset();
}

function save(e) {
  e.preventDefault();
  const fields = Object.fromEntries(FIELDS.map((f) => [f, $(`f-${f}`).value.trim()]));
  if (!fields.vehicle && !fields.customer) {
    $("f-error").textContent = "Type the vehicle or the customer's name, so you can tell which car it is.";
    return $("f-vehicle").focus();
  }
  const now = Date.now();
  const id = editingId;
  update((state) => {
    if (id) {
      const i = state.cars.findIndex((c) => c.id === id);
      if (i < 0) return;
      const moved = withStatus(state.cars[i], fields.status, now);
      state.cars[i] = { ...moved, ...fields, sample: false };
    } else {
      state.cars = state.cars.filter((c) => !c.sample);
      state.cars.push(newCar(fields, now, newId()));
    }
  });
  status(id ? `Saved the ${fields.vehicle || fields.customer}.` : `Added the ${fields.vehicle || fields.customer} to the board.`);
  closeForm();
}

function onBoardClick(e) {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const id = btn.closest("[data-id]")?.dataset.id;
  const car = read().cars.find((c) => c.id === id);
  if (!car) return;
  if (btn.dataset.act === "edit") openForm(car);
  if (btn.dataset.act === "undo") {
    update((state) => { state.cars = state.cars.map((c) => (c.id === id ? withStatus(c, "ready", Date.now()) : c)); });
    status(`Put the ${carTitle(car)} back on the board, as ready for pickup.`);
  }
}

function onMove(e) {
  const sel = e.target.closest('select[data-act="move"]');
  if (!sel) return;
  const id = sel.closest("[data-id]").dataset.id;
  const to = sel.value;
  let title = "";
  update((state) => {
    state.cars = state.cars.map((c) => {
      if (c.id !== id) return c;
      title = carTitle(c);
      return withStatus(c, to, Date.now());
    });
  });
  status(to === "gone" ? `The ${title} is picked up and off the board.` : `Moved the ${title} to ${STATUSES[to].label.toLowerCase()}.`);
}

function init() {
  for (const [k, s] of Object.entries(STATUSES)) $("f-status").append(new Option(s.label, k));
  for (const [k, label] of Object.entries(NAME_MODES)) $("tvNames").append(new Option(label, k));

  if (localStorage.getItem(STORE_KEY) === null) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ cars: sampleCars(Date.now()), settings: DEFAULT_SETTINGS })); } catch { /* private mode */ }
  }

  if (TV) {
    document.body.classList.add("board-tv");
    $("tv-bar").hidden = false;
    document.title = "Shop board (TV view) | Free Shop Tools";
  }

  $("add").addEventListener("click", () => openForm(null));
  // Its own window, so it can be dragged onto the TV and made full screen.
  $("tv-open").addEventListener("click", (e) => {
    const w = window.open("?tv=1", "fst-board-tv", "popup,width=1280,height=720");
    if (w) { e.preventDefault(); w.focus(); }
  });
  $("f-cancel").addEventListener("click", closeForm);
  $("f-delete").addEventListener("click", () => {
    const car = read().cars.find((c) => c.id === editingId);
    if (!car || !confirm(`Delete the ${carTitle(car)} from the board? This can't be undone.`)) return;
    update((state) => { state.cars = state.cars.filter((c) => c.id !== car.id); });
    status(`Deleted the ${carTitle(car)}.`);
    closeForm();
  });
  $("car-form").addEventListener("submit", save);
  $("quick-times").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-value]");
    if (b) $("f-promised").value = b.dataset.value;
  });
  $("board").addEventListener("click", onBoardClick);
  $("board").addEventListener("change", onMove);
  $("gone").addEventListener("click", onBoardClick);
  $("tech-filter").addEventListener("change", render);
  $("tvNames").addEventListener("change", () => update((s) => { s.settings.tvNames = $("tvNames").value; }));
  $("closeAt").addEventListener("change", () => {
    if (/^\d{2}:\d{2}$/.test($("closeAt").value)) update((s) => { s.settings.closeAt = $("closeAt").value; });
    renderQuickTimes();
  });
  $("clear-sample").addEventListener("click", () => {
    update((s) => { s.cars = s.cars.filter((c) => !c.sample); });
    status("Cleared the sample cars. Add your first car with Add a car.");
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("entry").hidden) closeForm(); });

  // The other window changed the board.
  window.addEventListener("storage", (e) => { if (e.key === STORE_KEY || e.key === null) render(); });
  // Times in status and promised times move on by themselves.
  // Not while a status menu is open, which redrawing would close.
  setInterval(() => { if (!document.activeElement?.matches?.("#board select")) render(); }, TV ? 15000 : 30000);
  render();
}

init();
