// Free Shop Tools: tire size math. Pure functions, no DOM, so tests/tire.test.mjs can run them in Node.
// Sizes are worked out from the numbers on the sidewall. Real tires differ a little by brand and tread depth.

export const STORE_KEY = "fst.tireSize.v1";
export const EXAMPLE = { a: "225/65R17", b: "235/60R18" };
export const CLOSE_PCT = 3; // the usual rule of thumb for how far overall diameter can move
const MM = 25.4;

// Load index: maximum load per tire, in kg and lb, from the standard table.
const LOAD_KG = {
  60: 250, 61: 257, 62: 265, 63: 272, 64: 280, 65: 290, 66: 300, 67: 307, 68: 315, 69: 325,
  70: 335, 71: 345, 72: 355, 73: 365, 74: 375, 75: 387, 76: 400, 77: 412, 78: 425, 79: 437,
  80: 450, 81: 462, 82: 475, 83: 487, 84: 500, 85: 515, 86: 530, 87: 545, 88: 560, 89: 580,
  90: 600, 91: 615, 92: 630, 93: 650, 94: 670, 95: 690, 96: 710, 97: 730, 98: 750, 99: 775,
  100: 800, 101: 825, 102: 850, 103: 875, 104: 900, 105: 925, 106: 950, 107: 975, 108: 1000, 109: 1030,
  110: 1060, 111: 1090, 112: 1120, 113: 1150, 114: 1180, 115: 1215, 116: 1250, 117: 1285, 118: 1320, 119: 1360,
  120: 1400, 121: 1450, 122: 1500, 123: 1550, 124: 1600, 125: 1650, 126: 1700, 127: 1750, 128: 1800, 129: 1850,
  130: 1900,
};
const LOAD_LB = {
  60: 551, 61: 567, 62: 584, 63: 600, 64: 617, 65: 639, 66: 661, 67: 677, 68: 694, 69: 716,
  70: 739, 71: 761, 72: 783, 73: 805, 74: 827, 75: 852, 76: 882, 77: 908, 78: 937, 79: 963,
  80: 992, 81: 1019, 82: 1047, 83: 1074, 84: 1102, 85: 1135, 86: 1168, 87: 1201, 88: 1235, 89: 1279,
  90: 1323, 91: 1356, 92: 1389, 93: 1433, 94: 1477, 95: 1521, 96: 1565, 97: 1609, 98: 1653, 99: 1709,
  100: 1764, 101: 1819, 102: 1874, 103: 1929, 104: 1984, 105: 2039, 106: 2094, 107: 2149, 108: 2205, 109: 2271,
  110: 2337, 111: 2403, 112: 2469, 113: 2535, 114: 2601, 115: 2679, 116: 2756, 117: 2833, 118: 2910, 119: 2998,
  120: 3086, 121: 3197, 122: 3307, 123: 3417, 124: 3527, 125: 3638, 126: 3748, 127: 3858, 128: 3968, 129: 4079,
  130: 4189,
};

export function loadFor(index) {
  return LOAD_LB[index] ? { index, lb: LOAD_LB[index], kg: LOAD_KG[index] } : null;
}

// Speed ratings, slowest first, in the order they rank (H sits between U and V).
export const SPEEDS = [
  ["L", 75, 120], ["M", 81, 130], ["N", 87, 140], ["P", 93, 150], ["Q", 99, 160], ["R", 106, 170],
  ["S", 112, 180], ["T", 118, 190], ["U", 124, 200], ["H", 130, 210], ["V", 149, 240], ["W", 168, 270],
  ["Y", 186, 300], ["(Y)", 187, 301],
];
export function speedFor(code) {
  const i = SPEEDS.findIndex((s) => s[0] === code);
  if (i < 0) return null;
  const [, mph, kmh] = SPEEDS[i];
  return { code, rank: i, mph, kmh, over: code === "(Y)" };
}

const LOAD_RANGES = { B: 4, C: 6, D: 8, E: 10, F: 12, G: 14 };
const PREFIX_NAMES = { P: "P-metric (passenger)", LT: "LT (light truck)", ST: "ST (special trailer)", T: "T (temporary spare)", "": "Metric (passenger)" };

// Read a tire size the way people type it: 225/45R17, P225/45ZR17 94W, 225 45 17, 2254517,
// LT265/70R17 121/118S E, 33x12.50R15 108Q. Returns the size, or { error } saying what's wrong.
export function parseSize(text) {
  const raw = String(text ?? "").toUpperCase().replace(/[×*]/g, "X").replace(/,/g, ".").replace(/\s+/g, " ").trim();
  if (!raw) return { error: "" };
  const t = { kind: "", prefix: "", zr: false, construction: "R", load: null, dualLoad: null, speed: null, loadRange: "", xl: false, ltSuffix: false };
  let rest;
  let m = raw.match(/^(P|LT|ST|T)? ?(\d{3}) ?[/ -]? ?(\d{2}) ?(ZR|R|D|B|-|\/| )? ?(\d{2}(?:\.5)?)(?! ?X)(.*)$/);
  if (m) {
    t.kind = "metric";
    t.prefix = m[1] || "";
    t.width = Number(m[2]);
    t.aspect = Number(m[3]);
    t.rim = Number(m[5]);
    t.zr = m[4] === "ZR";
    t.construction = m[4] === "D" || m[4] === "B" ? m[4] : "R";
    rest = m[6];
    if (t.width < 105 || t.width > 455) return { error: `${t.width} mm is not a tire width. The first number is the width in millimeters, such as 225.` };
    if (t.aspect < 20 || t.aspect > 95 || t.aspect % 5) return { error: `${t.aspect} is not an aspect ratio. The number after the slash goes up in fives, such as 45 or 65.` };
  } else if ((m = raw.match(/^(\d{2}(?:\.\d)?) ?X ?(\d{1,2}(?:\.\d{1,2})?) ?(R|-| )? ?(\d{2}(?:\.5)?) ?(LT)?(.*)$/))) {
    t.kind = "flotation";
    t.diameterIn = Number(m[1]);
    t.widthIn = Number(m[2]);
    t.rim = Number(m[4]);
    t.construction = m[3] === "-" ? "B" : "R";
    t.ltSuffix = !!m[5];
    rest = m[6];
    if (t.diameterIn < 20 || t.diameterIn > 54) return { error: `${t.diameterIn} inches is not a tire height. Flotation sizes start with the height, such as 33x12.50R15.` };
    if (t.widthIn < 6 || t.widthIn > 21) return { error: `${t.widthIn} inches is not a tire width. In 33x12.50R15 the width is 12.50.` };
    if (t.diameterIn <= t.rim + 4) return { error: "That tire is no taller than its wheel. Check the numbers." };
  } else {
    return { error: "That doesn't look like a tire size. Type it like 225/45R17, 225 45 17 or 33x12.50R15." };
  }
  if (t.rim < 10 || t.rim > 30) return { error: `${t.rim} inches is not a wheel size. The last number is the wheel diameter, such as 17.` };

  // What follows the size: load index (one or two for LT duals), speed rating, XL or a load range.
  rest = rest.trim();
  const svc = rest.match(/^(\d{2,3})(?:\/(\d{2,3}))? ?(\(Y\)|[A-Z])?(?![A-Z0-9])/);
  if (svc) {
    const li = Number(svc[1]);
    if (!loadFor(li)) return { error: `${li} is not a load index this tool knows. Passenger and light truck tires run from about 70 to 130.` };
    t.load = li;
    if (svc[2]) t.dualLoad = Number(svc[2]);
    if (svc[3]) {
      if (!speedFor(svc[3])) return { error: `${svc[3]} is not a speed rating. Common ones are S, T, H, V, W and Y.` };
      t.speed = svc[3];
    }
    rest = rest.slice(svc[0].length).trim();
  }
  for (const word of rest.split(/[ /]+/).filter(Boolean)) {
    if (word === "XL" || word === "RF" || word === "EXTRA") t.xl = true;
    else if (LOAD_RANGES[word] && (t.prefix === "LT" || t.prefix === "ST" || t.ltSuffix)) t.loadRange = word;
    else if (word === "LT" && t.kind === "flotation") t.ltSuffix = true;
    else if (!["SL", "M+S", "MS", "M", "S", "LOAD", "TL", "RFT", "ROF", "SSR"].includes(word)) {
      return { error: `Not sure what "${word}" means after the size. The size alone is enough, such as 225/45R17.` };
    }
  }
  return t;
}

export function sizeLabel(t) {
  const base = t.kind === "flotation"
    ? `${trim(t.diameterIn, 1)}x${t.widthIn.toFixed(2)}${t.construction === "B" ? "-" : "R"}${t.rim}${t.ltSuffix ? "LT" : ""}`
    : `${t.prefix}${t.width}/${t.aspect}${t.zr ? "ZR" : t.construction}${t.rim}`;
  const svc = t.load ? ` ${t.load}${t.dualLoad ? `/${t.dualLoad}` : ""}${t.speed || ""}` : "";
  return base + svc + (t.xl ? " XL" : "") + (t.loadRange ? ` ${t.loadRange}` : "");
}

export function isLightTruck(t) {
  return t.prefix === "LT" || t.ltSuffix;
}

// One line saying how the size was read, so a typo shows up before the numbers do.
export function describe(t) {
  if (t.kind === "flotation") {
    return `${trim(t.diameterIn, 1)} in tall, ${trim(t.widthIn, 2)} in wide, on a ${trim(t.rim, 1)} in wheel${t.ltSuffix ? ", light truck" : ""}`;
  }
  const type = PREFIX_NAMES[t.prefix];
  return `${type}, ${t.width} mm wide, ${t.aspect} series, on a ${trim(t.rim, 1)} in wheel${t.construction === "D" || t.construction === "B" ? ", bias ply" : ""}`;
}

export function dims(t) {
  let sidewallIn, widthIn;
  if (t.kind === "flotation") {
    widthIn = t.widthIn;
    sidewallIn = (t.diameterIn - t.rim) / 2;
  } else {
    widthIn = t.width / MM;
    sidewallIn = (t.width * t.aspect) / 100 / MM;
  }
  const diameterIn = t.kind === "flotation" ? t.diameterIn : t.rim + 2 * sidewallIn;
  const circumferenceIn = Math.PI * diameterIn;
  return {
    diameterIn, widthIn, sidewallIn, circumferenceIn,
    diameterMm: diameterIn * MM, widthMm: widthIn * MM, sidewallMm: sidewallIn * MM,
    revsPerMile: 63360 / circumferenceIn,
  };
}

export const SPEEDO_STEPS = [25, 35, 45, 55, 65, 75];

// Compare the size on the vehicle (a) with the one being considered (b).
export function compare(a, b) {
  const da = dims(a), db = dims(b);
  const ratio = db.diameterIn / da.diameterIn;
  const pct = (ratio - 1) * 100;
  const diff = {};
  for (const k of ["diameterIn", "widthIn", "sidewallIn", "circumferenceIn", "revsPerMile", "diameterMm", "widthMm", "sidewallMm"]) diff[k] = db[k] - da[k];
  const notes = [];
  const abs = Math.abs(pct);
  const same = abs < 0.05;
  const taller = pct > 0;
  let verdict;
  if (same) {
    verdict = { level: "ok", text: "Same overall height. The speedometer reads the same." };
  } else if (abs <= CLOSE_PCT) {
    verdict = { level: "ok", text: `${trim(abs, 1)}% ${taller ? "taller" : "shorter"}: within ${CLOSE_PCT}%, which is usually fine.` };
  } else {
    verdict = {
      level: "warn",
      text: `${trim(abs, 1)}% ${taller ? "taller" : "shorter"}: more than the usual ${CLOSE_PCT}%. The speedometer will be off, and ABS, stability control and shift points can be affected. Check the vehicle maker's approved sizes.`,
    };
  }
  if (!same) {
    const at60 = 60 * ratio;
    notes.push(`At 60 on the speedometer you're really doing ${trim(at60, 1)} mph${Math.abs(at60 - 60) >= 0.95 ? ` (${at60 > 60 ? "faster" : "slower"} than it shows)` : ""}.`);
    notes.push(`Ground clearance changes by ${signed(diff.diameterIn / 2, 2)} in.`);
    notes.push("On all-wheel drive, all four tires need to be the same size.");
  }
  if (diff.widthMm >= 15) notes.push(`${Math.round(diff.widthMm)} mm wider. Check clearance at full lock, on the strut or spring and in the wheel well.`);
  if (a.rim !== b.rim) notes.push(`Different wheel size: the new wheels must fit the hub, clear the brakes and have the right offset.`);
  if (a.load && b.load && b.load < a.load) {
    notes.push({ bad: true, text: `Lower load index than the tire on it now (${b.load} against ${a.load}): ${(loadFor(a.load).lb - loadFor(b.load).lb).toLocaleString("en-US")} lb less per tire. Never go below the load on the door placard.` });
  }
  if (a.speed && b.speed && speedFor(b.speed).rank < speedFor(a.speed).rank) {
    notes.push({ bad: true, text: `Lower speed rating than the tire on it now (${b.speed} against ${a.speed}). Many shops won't fit a lower rating than the original.` });
  }
  if (isLightTruck(a) !== isLightTruck(b) && a.kind === "metric" && b.kind === "metric") {
    notes.push({ bad: true, text: "One is a light truck (LT) tire and one is a passenger tire. They carry load at different pressures: don't mix them on one vehicle, and set pressures for the tire actually fitted." });
  }
  const speedo = SPEEDO_STEPS.map((shown) => ({ shown, actual: shown * ratio }));
  return { a: da, b: db, ratio, pct, diff, verdict, notes: notes.map((n) => (typeof n === "string" ? { bad: false, text: n } : n)), speedo };
}

// Sizes that come out close to the same overall height, on wheels from two smaller to three bigger.
// Calculated, not a catalog: not every size is made in every load and speed rating.
const WIDTHS = [];
for (let w = 145; w <= 355; w += 10) WIDTHS.push(w);
export function sameHeight(t, { maxPct = 2, perRim = 3 } = {}) {
  const base = dims(t);
  const baseWidth = t.kind === "flotation" ? t.widthIn * MM : t.width;
  const out = [];
  const rimLo = Math.max(13, Math.floor(t.rim) - 2), rimHi = Math.min(24, Math.floor(t.rim) + 3);
  for (let rim = rimLo; rim <= rimHi; rim++) {
    const found = [];
    for (const width of WIDTHS) {
      if (width < baseWidth - 20 || width > baseWidth + 40) continue;
      for (let aspect = 25; aspect <= 85; aspect += 5) {
        const size = { kind: "metric", prefix: "", width, aspect, rim, construction: "R" };
        const d = dims(size).diameterIn;
        const pct = (d / base.diameterIn - 1) * 100;
        if (Math.abs(pct) > maxPct) continue;
        if (t.kind === "metric" && width === t.width && aspect === t.aspect && rim === t.rim) continue;
        found.push({ size: `${width}/${aspect}R${rim}`, rim, width, aspect, diameterIn: d, pct });
      }
    }
    // Closest height first, and closest to the original width when two are about as close.
    found.sort((x, y) => Math.abs(x.pct) - Math.abs(y.pct) + (Math.abs(x.width - baseWidth) - Math.abs(y.width - baseWidth)) / 400);
    if (found.length) out.push({ rim, sizes: found.slice(0, perRim) });
  }
  return out;
}

// A side view and a tread view of each tire, drawn to scale and standing on one ground line, so a
// taller or wider tire shows at a glance. Units are drawing units: `scale` of them to the inch.
export function drawing(list, { scale = 6, gap = 14, pad = 8, textH = 58 } = {}) {
  const maxD = Math.max(...list.map((t) => dims(t).diameterIn));
  const ground = pad + maxD * scale;
  let x = pad;
  const tires = list.map((t) => {
    const d = dims(t);
    const r = (d.diameterIn * scale) / 2;
    const side = { cx: x + r, cy: ground - r, r, wheelR: (t.rim * scale) / 2 };
    const front = { x: x + 2 * r + gap, y: ground - d.diameterIn * scale, w: d.widthIn * scale, h: d.diameterIn * scale };
    const blockW = 2 * r + gap + front.w;
    const out = { side, front, top: front.y, textX: x + blockW / 2, diameterIn: d.diameterIn, widthIn: d.widthIn };
    x += blockW + gap * 3;
    return out;
  });
  return { width: x - gap * 3 + pad, height: ground + textH, ground, tires };
}

// The first day of a DOT date code's week. Under 49 CFR 574.5, week 01 is the first full calendar
// week of the year, Sunday to Saturday, so 0109 is January 4 to 10, 2009. Null if the year has no
// such week (the last week may run up to six days into the next year, but must start in this one).
export function weekStart(week, year) {
  const jan1 = new Date(year, 0, 1);
  const firstSunday = 1 + ((7 - jan1.getDay()) % 7);
  const start = new Date(year, 0, firstSunday + (week - 1) * 7);
  return week >= 1 && start.getFullYear() === year ? start : null;
}

// The DOT date code: the last four digits of the DOT number are the week and year it was made.
export function dotDate(text, now = new Date()) {
  const digits = String(text ?? "").replace(/\D/g, "");
  const s = String(text ?? "").trim();
  if (!s) return { error: "" };
  const code = digits.length >= 4 ? digits.slice(-4) : digits;
  if (code.length === 3) {
    return { error: "Three digits means it was made before 2000. That tire is far too old to use, whatever the tread looks like." };
  }
  if (code.length !== 4) return { error: "Type the last four digits of the DOT code, such as 2319 for week 23 of 2019." };
  const week = Number(code.slice(0, 2)), year = 2000 + Number(code.slice(2));
  if (week < 1 || week > 53) return { error: `Week ${week} doesn't exist. The first two digits are the week (01 to 53), the last two the year.` };
  const made = weekStart(week, year);
  if (!made) return { error: `${year} has no week ${week}. The first two digits are the week, the last two the year.` };
  const end = new Date(made.getFullYear(), made.getMonth(), made.getDate() + 6);
  if (made > now) return { error: `Week ${week} of ${year} hasn't happened yet. Check the digits.` };
  const months = (now.getFullYear() - made.getFullYear()) * 12 + (now.getMonth() - made.getMonth()) - (now.getDate() < made.getDate() ? 1 : 0);
  const years = Math.floor(months / 12), rem = months % 12;
  const age = years === 0 ? `${rem} month${rem === 1 ? "" : "s"}` : `${years} year${years === 1 ? "" : "s"}${rem ? `, ${rem} month${rem === 1 ? "" : "s"}` : ""}`;
  let level, advice;
  if (years >= 10) {
    level = "bad";
    advice = "Over 10 years old. Tire makers say to replace it even if the tread looks fine, and that goes for the spare too.";
  } else if (years >= 6) {
    level = "warn";
    advice = "Six years or older. Many vehicle makers say to replace tires at six years, whatever the tread. Look hard for cracks in the sidewall and between the treads.";
  } else {
    level = "ok";
    advice = "Under six years. Check the tread depth, pressure and sidewalls as usual.";
  }
  return { code, week, year, months, age, level, advice, monthName: made.toLocaleString("en-US", { month: "long" }), from: made, to: end };
}

export function trim(n, places) {
  return Number(n.toFixed(places)).toString();
}
export function signed(n, places) {
  const v = Number(n.toFixed(places));
  if (v === 0) return "0";
  return (v > 0 ? "+" : "\u2212") + Math.abs(v).toFixed(places);
}
