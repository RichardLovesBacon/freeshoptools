// Free Shop Tools: shop unit converter logic. No DOM code, so it can be unit tested.
//
// Each group converts through one base unit with an exact factor (the factors are the
// international definitions: 1 in = 25.4 mm, 1 lb = 0.45359237 kg, 1 US gal = 231 cubic inches,
// 1 lbf = 4.4482216152605 N). Temperature and fuel economy aren't simple factors, so they
// have their own functions.

const LBF = 4.4482216152605;   // newtons in a pound-force
const FT = 0.3048, IN = 0.0254; // meters
const GAL = 3.785411784;        // liters in a US gallon
const KGF = 9.80665;            // newtons in a kilogram-force

export const GROUPS = {
  torque: {
    label: "Torque",
    units: {
      nm: { label: "N\u00b7m", name: "newton meters", f: 1, dp: 1 },
      ftlb: { label: "ft-lb", name: "foot-pounds", f: LBF * FT, dp: 1 },
      inlb: { label: "in-lb", name: "inch-pounds", f: LBF * IN, dp: 0 },
      kgfm: { label: "kgf\u00b7m", name: "kilogram-force meters", f: KGF, dp: 2 },
    },
  },
  pressure: {
    label: "Pressure",
    units: {
      psi: { label: "psi", name: "pounds per square inch", f: LBF / (IN * IN) / 1000, dp: 1 },
      kpa: { label: "kPa", name: "kilopascals", f: 1, dp: 0 },
      bar: { label: "bar", name: "bar", f: 100, dp: 2 },
      kgfcm2: { label: "kgf/cm\u00b2", name: "kilogram-force per square centimeter", f: KGF * 10, dp: 2 },
      inhg: { label: "inHg", name: "inches of mercury", f: 3.386389, dp: 1 },
    },
  },
  length: {
    label: "Length",
    units: {
      mm: { label: "mm", name: "millimeters", f: 1, dp: 2 },
      in: { label: "in", name: "inches", f: 25.4, dp: 3 },
      cm: { label: "cm", name: "centimeters", f: 10, dp: 2 },
      ft: { label: "ft", name: "feet", f: 304.8, dp: 3 },
    },
  },
  liquid: {
    label: "Fluids",
    units: {
      l: { label: "L", name: "liters", f: 1, dp: 2 },
      qt: { label: "US qt", name: "US quarts", f: GAL / 4, dp: 2 },
      gal: { label: "US gal", name: "US gallons", f: GAL, dp: 2 },
      ml: { label: "mL", name: "milliliters", f: 0.001, dp: 0 },
      floz: { label: "US fl oz", name: "US fluid ounces", f: GAL / 128, dp: 1 },
    },
  },
  engine: {
    label: "Engine size",
    units: {
      l: { label: "L", name: "liters", f: 1000, dp: 1 },
      cc: { label: "cc", name: "cubic centimeters", f: 1, dp: 0 },
      ci: { label: "cu in", name: "cubic inches", f: 16.387064, dp: 0 },
    },
  },
  distance: {
    label: "Distance",
    units: {
      km: { label: "km", name: "kilometers", f: 1, dp: 1 },
      mi: { label: "mi", name: "miles", f: 1.609344, dp: 1 },
    },
  },
  speed: {
    label: "Speed",
    units: {
      kmh: { label: "km/h", name: "kilometers an hour", f: 1, dp: 1 },
      mph: { label: "mph", name: "miles an hour", f: 1.609344, dp: 1 },
    },
  },
  weight: {
    label: "Weight",
    units: {
      kg: { label: "kg", name: "kilograms", f: 1, dp: 2 },
      lb: { label: "lb", name: "pounds", f: 0.45359237, dp: 2 },
      oz: { label: "oz", name: "ounces", f: 0.45359237 / 16, dp: 1 },
    },
  },
  temp: {
    label: "Temperature",
    units: {
      f: { label: "\u00b0F", name: "degrees Fahrenheit", dp: 1 },
      c: { label: "\u00b0C", name: "degrees Celsius", dp: 1 },
    },
  },
  economy: {
    label: "Fuel economy",
    units: {
      mpg: { label: "mpg (US)", name: "miles per US gallon", dp: 1 },
      l100: { label: "L/100 km", name: "liters per 100 kilometers", dp: 1 },
      kml: { label: "km/L", name: "kilometers per liter", dp: 2 },
    },
  },
};

// "1-1/4", "1 1/4", "5/16", "3/8in", "0.3125", "1,5" as a number, or null.
export function parseNumber(text) {
  const t = String(text ?? "").trim().toLowerCase().replace(/(in(ch(es)?)?|")$/, "").trim();
  if (!t) return null;
  let m = t.match(/^(-?\d+)[\s-]+(\d+)\/(\d+)$/);
  if (m && Number(m[3])) return Number(m[1]) + Math.sign(Number(m[1]) || 1) * (Number(m[2]) / Number(m[3]));
  m = t.match(/^(-?\d+)\/(\d+)$/);
  if (m && Number(m[2])) return Number(m[1]) / Number(m[2]);
  // "1,5" is a decimal comma; "1,250" is a thousands comma.
  const n = Number(t.replace(/,(\d{1,2})$/, ".$1").replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

function special(group, from, v) {
  if (group === "temp") {
    const c = from === "f" ? ((v - 32) * 5) / 9 : v;
    return { c, f: (c * 9) / 5 + 32 };
  }
  // Fuel economy: L/100 km is upside down from the other two, and zero has no answer.
  const kml = from === "mpg" ? (v * 1.609344) / GAL : from === "l100" ? (v > 0 ? 100 / v : null) : v;
  if (kml === null || !(kml > 0)) return null;
  return { kml, mpg: (kml * GAL) / 1.609344, l100: 100 / kml };
}

// Every unit in the group for a value typed in one of them.
export function convert(group, from, value) {
  const g = GROUPS[group];
  if (!g?.units[from] || value === null || !Number.isFinite(value)) return null;
  if (group === "temp" || group === "economy") return special(group, from, value);
  const base = value * g.units[from].f;
  return Object.fromEntries(Object.entries(g.units).map(([k, u]) => [k, base / u.f]));
}

// Rounded to the unit's decimals, with commas and no trailing zeros.
export function format(n, dp = 2) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  const r = Number(n.toFixed(dp));
  return (Object.is(r, -0) ? 0 : r).toLocaleString("en-US", { maximumFractionDigits: dp });
}

// The nearest fraction of an inch, down to 1/64: 0.3125 is "5/16", 1.25 is "1-1/4".
export function fraction(inches, denom = 64) {
  if (!Number.isFinite(inches)) return "";
  const neg = inches < 0;
  let n = Math.round(Math.abs(inches) * denom), d = denom;
  while (n % 2 === 0 && d > 1) { n /= 2; d /= 2; }
  const whole = Math.floor(n / d), rest = n % d;
  const text = rest === 0 ? String(whole) : whole ? `${whole}-${rest}/${d}` : `${rest}/${d}`;
  return `${neg && text !== "0" ? "-" : ""}${text}`;
}

// SAE wrench and socket sizes next to the nearest metric size.
export const SAE_SIZES = ["1/4", "5/16", "11/32", "3/8", "7/16", "1/2", "9/16", "5/8", "11/16", "3/4", "13/16", "7/8", "15/16", "1", "1-1/16", "1-1/8", "1-3/16", "1-1/4", "1-5/16", "1-3/8", "1-7/16", "1-1/2"];
export const METRIC_SIZES = [5, 5.5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 32, 34, 36, 38];

export function wrenchRows() {
  return SAE_SIZES.map((s) => {
    const mm = parseNumber(s) * 25.4;
    const near = METRIC_SIZES.reduce((a, b) => (Math.abs(b - mm) < Math.abs(a - mm) ? b : a));
    return { sae: s, mm, near, diff: near - mm };
  });
}

export function metricRows() {
  return METRIC_SIZES.map((mm) => {
    const near = SAE_SIZES.reduce((a, b) => (Math.abs(parseNumber(b) * 25.4 - mm) < Math.abs(parseNumber(a) * 25.4 - mm) ? b : a));
    return { mm, inches: mm / 25.4, near, diff: parseNumber(near) * 25.4 - mm };
  });
}

// A torque chart: N·m to ft-lb and back, in the steps a torque wrench is set in.
export function torqueChart() {
  const rows = [];
  for (let v = 5; v <= 300; v += v < 50 ? 5 : v < 150 ? 10 : 25) {
    rows.push({ value: v, ftlb: convert("torque", "nm", v).ftlb, nm: convert("torque", "ftlb", v).nm });
  }
  return rows;
}
