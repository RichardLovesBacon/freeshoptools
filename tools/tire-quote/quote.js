// Free Shop Tools: out-the-door tire quote logic. No DOM code, so it can be unit tested.
//
// A quote is a number of tires, one to three tire choices (each with the shop's cost and the
// price each), and the install lines that go with every set: mounting and balancing, TPMS kits,
// disposal and so on, each per tire or once per job, each taxed or not. Money is whole cents.
// The example is the worked example in the tire pricing guide, so the two always agree.

export const STORE_KEY = "fst.tireQuote.v1";
export const KINDS = { labor: "Labor", part: "Part", fee: "Fee" };
export const MAX_OPTIONS = 3;

export const EXAMPLE = {
  qty: "4",
  size: "225/65R17 102H",
  options: [
    { name: "Example tire", cost: "112", price: "149.99" },
  ],
  lines: [
    { name: "Mount and balance", amount: "25", per: "tire", kind: "labor", tax: false },
    { name: "TPMS service kit", amount: "7.50", per: "tire", kind: "part", tax: true },
    { name: "Tire disposal", amount: "4", per: "tire", kind: "fee", tax: false },
  ],
  taxPct: "7", taxTires: true,
  laborRate: "135", installHours: "1",
  gpTarget: "25",
};

const clean = (s) => String(s ?? "").trim();

export function toCents(value) {
  const t = clean(value).replace(/[$,\s]/g, "");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

export function money(cents) {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}$${Math.floor(abs / 100).toLocaleString("en-US")}.${String(abs % 100).padStart(2, "0")}`;
}

// Half a cent rounds up, as a register would.
const share = (cents, pct) => Math.round((cents * pct) / 100 + 1e-9);

export function load(raw) {
  let data = null;
  try { data = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { data = null; }
  if (!data || !Array.isArray(data.options) || !Array.isArray(data.lines)) return structuredClone(EXAMPLE);
  return {
    ...structuredClone(EXAMPLE),
    ...data,
    options: data.options.slice(0, MAX_OPTIONS).map((o) => ({ name: "", cost: "", price: "", ...o })),
    lines: data.lines.map((l) => ({ name: "", amount: "", per: "tire", kind: "fee", tax: false, ...l })),
  };
}

export function quantity(value) {
  const n = Number(clean(value));
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
}

// A price for a gross profit target, rounded up to the next .99: $112 at 25% is $149.99.
export function priceFor(costCents, gpPct) {
  const gp = Number(gpPct);
  if (costCents === null || !Number.isFinite(gp) || gp < 0 || gp >= 95) return null;
  const raw = costCents / (1 - gp / 100);
  return Math.ceil((raw + 1) / 100) * 100 - 1;
}

export const gpPct = (priceCents, costCents) =>
  priceCents > 0 && costCents !== null ? Math.round(((priceCents - costCents) / priceCents) * 1000) / 10 : null;

// Every line of the quote for one tire choice, the tax and the total.
export function quoteFor(state, option) {
  const qty = quantity(state.qty) ?? 0;
  const price = toCents(option.price);
  const cost = toCents(option.cost);
  const taxPct = Number(clean(state.taxPct)) || 0;
  const lines = [];
  const tireName = [clean(option.name) || "Tire", clean(state.size)].filter(Boolean).join(", ");
  lines.push({ name: tireName, kind: "tire", qty, unit: price ?? 0, total: (price ?? 0) * qty, tax: !!state.taxTires });
  for (const l of state.lines) {
    const amount = toCents(l.amount);
    if (!clean(l.name) && amount === null) continue;
    const n = l.per === "job" ? 1 : qty;
    lines.push({ name: clean(l.name) || KINDS[l.kind] || "Fee", kind: KINDS[l.kind] ? l.kind : "fee", qty: n, unit: amount ?? 0, total: (amount ?? 0) * n, tax: !!l.tax });
  }
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const taxable = lines.filter((l) => l.tax).reduce((s, l) => s + l.total, 0);
  const tax = share(taxable, taxPct);
  const total = subtotal + tax;
  const labor = lines.filter((l) => l.kind === "labor").reduce((s, l) => s + l.total, 0);
  const hours = Number(clean(state.installHours));
  const rate = toCents(state.laborRate);
  const perHour = hours > 0 ? Math.round(labor / hours) : null;
  const short = perHour !== null && rate !== null ? rate - perHour : null;
  // What the labor would have to come to, in all and per tire, to earn the labor rate.
  const laborNeeded = hours > 0 && rate !== null ? Math.round(rate * hours) : null;
  const perTireLabor = laborNeeded !== null && qty ? Math.round(laborNeeded / qty) : null;
  return {
    qty, lines, subtotal, taxable, tax, taxPct, total,
    perTire: qty ? Math.round(total / qty) : null,
    tireGp: price !== null && cost !== null ? price - cost : null,
    tireGpPct: gpPct(price, cost),
    labor, perHour, rate, short, laborNeeded, perTireLabor,
    missing: price === null,
  };
}

export function quotes(state) {
  return state.options.map((o) => ({ option: o, ...quoteFor(state, o) }));
}

// The installation lines in words, for a text: "mount and balance, TPMS service kit and tire disposal".
function list(items) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

// "Mount and balance" reads as "mount and balance" mid-sentence; "TPMS service kit" stays as it is.
const lowerFirst = (s) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

// A short quote to paste into a text message or read out on the phone.
export function quoteText(state, shop = "") {
  const qs = quotes(state).filter((q) => !q.missing && q.qty);
  if (!qs.length) return "";
  const extras = state.lines.filter((l) => clean(l.name) && toCents(l.amount)).map((l) => lowerFirst(clean(l.name)));
  const taxWords = qs[0].tax ? `${clean(state.taxPct)}% sales tax` : "";
  const includes = list([...extras, ...(taxWords ? [taxWords] : [])]);
  const size = clean(state.size);
  const head = `${shop ? `${shop}: ` : ""}quote for ${qs[0].qty} tire${qs[0].qty === 1 ? "" : "s"}${size ? `, ${size}` : ""}`;
  const rows = qs.map((q) => `${clean(q.option.name) || "Tire"}: ${money(q.total)} out the door (${money(q.perTire)} a tire)`);
  return `${head}\n${rows.join("\n")}\n${includes ? `Includes ${includes}.` : ""}`.trim();
}

// Lines for the estimate maker, in the shape its hand-off expects.
export function estimateLines(state, option) {
  const q = quoteFor(state, option);
  return q.lines.map((l) => ({
    type: l.kind === "tire" ? "part" : l.kind,
    desc: l.kind === "labor" && l.qty > 1 ? `${l.name}, ${l.qty} tires` : l.name,
    partNo: "",
    qty: String(l.qty),
    price: (l.unit / 100).toFixed(2),
  }));
}
