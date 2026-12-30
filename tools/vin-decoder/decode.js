// Free Shop Tools: VIN decoder page logic. No DOM code. The VIN checks, the NHTSA vPIC decode
// and the recalls lookup live in ../repair-invoice/vin.js and are shared with the invoice maker
// and the inspection form; this file adds the full spec sheet, what each part of a VIN means,
// recall search by year, make and model, and the list of recent lookups.

import { checkDigit, titleMake, engineText } from "../repair-invoice/vin.js";

export const RECENT_KEY = "fst.vinDecoder.v1";
export const RECENT_MAX = 12;

const clean = (v) => {
  const s = String(v ?? "").trim();
  return !s || s === "Not Applicable" || s === "0" ? "" : s;
};

// "113.20" -> "113.2", "305.11872047366" -> "305".
const num = (v, places = 1) => {
  const n = Number(v);
  return clean(v) && Number.isFinite(n) && n > 0 ? String(Number(n.toFixed(places))) : "";
};

const join = (...parts) => parts.map(clean).filter(Boolean).join(", ");

// The spec sheet: groups of [label, value from a vPIC DecodeVinValues result]. Rows whose value
// is empty are left out, because vPIC only fills in what the maker reported.
const GROUPS = [
  ["Vehicle", [
    ["Year", (r) => clean(r.ModelYear)],
    ["Make", (r) => titleMake(clean(r.Make))],
    ["Model", (r) => clean(r.Model)],
    ["Trim", (r) => join(r.Trim, r.Trim2)],
    ["Series", (r) => join(r.Series, r.Series2)],
    ["Body", (r) => join(r.BodyClass, r.BodyCabType)],
    ["Doors", (r) => clean(r.Doors)],
    ["Vehicle type", (r) => {
      const t = clean(r.VehicleType);
      return t ? t.charAt(0) + t.slice(1).toLowerCase().replace(/\(mpv\)/, "(MPV)") : "";
    }],
    ["Bed length", (r) => (num(r.BedLengthIN) ? `${num(r.BedLengthIN)} in` : "")],
    ["Wheelbase", (r) => (num(r.WheelBaseShort) ? `${num(r.WheelBaseShort)} in` : "")],
    ["Weight rating (GVWR)", (r) => clean(r.GVWR).replace(/\s*\(.*\)$/, "")],
    ["Curb weight", (r) => (num(r.CurbWeightLB, 0) ? `${num(r.CurbWeightLB, 0)} lb` : "")],
  ]],
  ["Engine and drivetrain", [
    ["Engine", (r) => engineText(r)],
    ["Displacement", (r) => [num(r.DisplacementL) && `${Number(r.DisplacementL).toFixed(1)} L`, num(r.DisplacementCC, 0) && `${num(r.DisplacementCC, 0)} cc`,
      num(r.DisplacementCI, 0) && `${num(r.DisplacementCI, 0)} cu in`].filter(Boolean).join(" / ")],
    ["Cylinders", (r) => join(r.EngineCylinders, r.EngineConfiguration)],
    ["Engine code", (r) => clean(r.EngineModel)],
    ["Horsepower", (r) => (num(r.EngineHP, 0) ? `${num(r.EngineHP, 0)} hp` : "")],
    ["Valve train", (r) => clean(r.ValveTrainDesign)],
    ["Fuel", (r) => join(r.FuelTypePrimary, r.FuelTypeSecondary)],
    ["Fuel delivery", (r) => clean(r.FuelInjectionType)],
    ["Turbo", (r) => (clean(r.Turbo) === "Yes" ? "Yes" : "")],
    ["Electrification", (r) => clean(r.ElectrificationLevel)],
    ["Battery", (r) => [clean(r.BatteryType), num(r.BatteryKWh) && `${num(r.BatteryKWh)} kWh`].filter(Boolean).join(", ")],
    ["Other engine info", (r) => clean(r.OtherEngineInfo)],
    ["Engine maker", (r) => clean(r.EngineManufacturer)],
    ["Drive", (r) => clean(r.DriveType)],
    ["Transmission", (r) => join(r.TransmissionStyle, num(r.TransmissionSpeeds, 0) && `${num(r.TransmissionSpeeds, 0)}-speed`)],
  ]],
  ["Brakes, tires and safety", [
    ["Brake system", (r) => join(r.BrakeSystemType, r.BrakeSystemDesc)],
    ["ABS", (r) => clean(r.ABS)],
    ["Tire pressure monitor (TPMS)", (r) => clean(r.TPMS)],
    ["Stability control", (r) => clean(r.ESC)],
    ["Front airbags", (r) => clean(r.AirBagLocFront)],
    ["Side airbags", (r) => clean(r.AirBagLocSide)],
    ["Curtain airbags", (r) => clean(r.AirBagLocCurtain)],
    ["Knee airbags", (r) => clean(r.AirBagLocKnee)],
    ["Backup camera", (r) => clean(r.RearVisibilitySystem)],
    ["Automatic emergency braking", (r) => clean(r.CIB)],
    ["Lane keeping", (r) => clean(r.LaneKeepSystem)],
    ["Adaptive cruise", (r) => clean(r.AdaptiveCruiseControl)],
  ]],
  ["Where it was built", [
    ["Manufacturer", (r) => clean(r.Manufacturer)],
    ["Plant", (r) => [r.PlantCity, r.PlantState, r.PlantCountry].map(clean).filter(Boolean)
      .map((s) => s.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, a, c) => a + c.toUpperCase()).replace(/\(usa\)/i, "(USA)")).join(", ")],
  ]],
];

// [{ title, rows: [[label, value]] }], leaving out empty rows and groups.
export function specGroups(r = {}) {
  return GROUPS
    .map(([title, rows]) => ({ title, rows: rows.map(([label, fn]) => [label, fn(r)]).filter(([, v]) => v) }))
    .filter((g) => g.rows.length);
}

// The specs as plain text, for pasting into a parts order or notes.
export function specText(vin, name, groups) {
  const lines = [name, `VIN ${vin}`];
  for (const g of groups) {
    lines.push("", g.title.toUpperCase());
    for (const [label, value] of g.rows) lines.push(`${label}: ${value}`);
  }
  return lines.join("\n");
}

// The 10th character gives the model year, repeating every 30 years: A was 1980 and 2010.
// I, O, Q, U, Z and 0 are never used.
export const YEAR_CODES = "ABCDEFGHJKLMNPRSTVWXY123456789";

export function yearsFor(code) {
  const i = YEAR_CODES.indexOf(String(code || "").toUpperCase());
  return i < 0 ? [] : [1980 + i, 2010 + i];
}

// The likely model year from the VIN alone, or null. For cars, pickups, vans and SUVs a
// letter in position 7 means 2010 or later, a digit means 2009 or earlier. Other vehicles
// (big trucks, trailers, motorcycles) don't follow that rule, so both years are given.
export function yearFromVin(vin) {
  const years = yearsFor(vin[9]);
  if (vin.length !== 17 || !years.length) return null;
  const late = /[A-Z]/.test(vin[6]);
  return { code: vin[9], years, likely: late ? years[1] : years[0] };
}

// What each part of a 17-character VIN is, for the breakdown under the decode.
export function vinParts(vin) {
  const y = yearFromVin(vin);
  const check = checkDigit(vin);
  return [
    { from: 1, to: 3, name: "Manufacturer", note: "World manufacturer identifier (WMI): the country, the maker and often the kind of vehicle." },
    { from: 4, to: 8, name: "Vehicle description", note: "Model, body, engine and restraints, coded by the maker." },
    { from: 9, to: 9, name: "Check digit", note: vin[8] === check
      ? "Works out from the other 16 characters, so the VIN is very likely typed right."
      : `Should be ${check} if the rest is right, so a character is probably mistyped. Some imports don't use a check digit.` },
    { from: 10, to: 10, name: "Model year", note: y ? `${y.code} is ${y.years[0]} or ${y.years[1]}; most likely ${y.likely}.` : "Not a model year character." },
    { from: 11, to: 11, name: "Plant", note: "The factory that built it, coded by the maker." },
    { from: 12, to: 17, name: "Serial number", note: "The vehicle's production number." },
  ].map((p) => ({ ...p, chars: vin.slice(p.from - 1, p.to), ok: p.from === 9 ? vin[8] === check : true }));
}

// ---- Recall search by year, make and model ----
export const makesUrl = (year) =>
  `https://api.nhtsa.gov/products/vehicle/makes?modelYear=${encodeURIComponent(year)}&issueType=r`;
export const modelsUrl = (year, make) =>
  `https://api.nhtsa.gov/products/vehicle/models?modelYear=${encodeURIComponent(year)}&make=${encodeURIComponent(make)}&issueType=r`;

// Unique names from a products response, sorted. key is "make" or "model".
export function namesFrom(json, key) {
  const list = Array.isArray(json?.results) ? json.results : [];
  return [...new Set(list.map((r) => String(r?.[key] ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

// Model years to offer, newest first: next year down to 1981, the first year of 17-character VINs.
export function yearOptions(now = new Date()) {
  const out = [];
  for (let y = now.getFullYear() + 1; y >= 1981; y--) out.push(String(y));
  return out;
}

// ---- Recent lookups on this device ----
export function parseRecent(text) {
  try {
    const s = JSON.parse(text || "null");
    if (s && Array.isArray(s.recent)) return s.recent.filter((r) => r && typeof r.vin === "string" && r.vin.length === 17);
  } catch { /* corrupt */ }
  return [];
}

// Newest first, one entry per VIN.
export function addRecent(list, entry, max = RECENT_MAX) {
  return [entry, ...list.filter((r) => r.vin !== entry.vin)].slice(0, max);
}

// The vehicle the invoice maker or inspection form fills in when started from a decode.
export function handoffVehicle(vin, v) {
  return { vin, year: v.year || "", make: v.make || "", model: v.model || "", engine: v.engine || "" };
}
