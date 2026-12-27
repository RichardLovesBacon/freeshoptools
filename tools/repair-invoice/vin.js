// Free Shop Tools: VIN checks and the NHTSA vehicle and recall lookups. No DOM code.
// NHTSA is the US government's vehicle safety agency. Its vPIC database decodes a VIN into
// year, make, model and engine, and its recalls API lists recalls for a year, make and model.

const VALUES = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5,
  P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

export const cleanVin = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// The 9th character of a North American VIN is a check digit worked out from the others.
export function checkDigit(vin) {
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const c = vin[i];
    sum += (/\d/.test(c) ? Number(c) : VALUES[c] ?? 0) * WEIGHTS[i];
  }
  const r = sum % 11;
  return r === 10 ? "X" : String(r);
}

// A message if the VIN can't be right, otherwise null.
export function vinProblem(vin) {
  if (vin.length !== 17) return `A VIN has 17 characters. This one has ${vin.length}.`;
  if (/[IOQ]/.test(vin)) return "VINs never use the letters I, O or Q. Check for a 1 or a 0.";
  return null;
}

export const checkDigitOk = (vin) => vin.length === 17 && vin[8] === checkDigit(vin);

export const decodeUrl = (vin) =>
  `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`;

export const recallsUrl = (year, make, model) =>
  `https://api.nhtsa.gov/recalls/recallsByVehicle?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&modelYear=${encodeURIComponent(year)}`;

const SHOUTY = new Set(["BMW", "GMC", "MINI", "AMC", "MG"]);
export function titleMake(make) {
  const m = String(make || "").trim();
  if (SHOUTY.has(m.toUpperCase())) return m.toUpperCase();
  return m.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, sep, c) => sep + c.toUpperCase());
}

export function engineText(r) {
  const fuel = r.FuelTypePrimary || "";
  const disp = Number(r.DisplacementL);
  const parts = [];
  if (disp > 0) parts.push(`${Number(disp.toFixed(1))}L`);
  if (Number(r.EngineCylinders) > 0) {
    const v = /^V/i.test(r.EngineConfiguration || "") ? `V${r.EngineCylinders}` : `${r.EngineCylinders}-cyl`;
    parts.push(v);
  }
  if (/electric/i.test(fuel) && !parts.length) return "Electric";
  if (fuel && !/^gasoline$/i.test(fuel)) parts.push(fuel.split(/[,/]/)[0].trim());
  if (/hybrid/i.test(r.ElectrificationLevel || "")) parts.push("hybrid");
  return parts.join(" ");
}

// vPIC DecodeVinValues response -> { vehicle, warning } or { error }.
export function parseDecode(json) {
  const r = json?.Results?.[0];
  if (!r || !r.Make || !r.Model) {
    return { error: "The vehicle database didn't recognize that VIN. Check it against the door jamb or windshield." };
  }
  const codes = String(r.ErrorCode || "0").split(",").map((s) => s.trim());
  const warning = codes.every((c) => c === "0")
    ? null
    : "The vehicle database flagged this VIN, so double-check it: " + String(r.ErrorText || "").split(";")[0].replace(/^\d+\s*-\s*/, "");
  return {
    vehicle: {
      year: r.ModelYear || "",
      make: titleMake(r.Make),
      model: [r.Model, r.Trim].filter(Boolean).join(" "),
      engine: engineText(r),
    },
    // The plain model name, without trim, is what the recalls API expects.
    recallModel: r.Model,
    warning,
  };
}

// "29/01/2019" -> "2019-01-29", so recalls sort and display the same everywhere.
const isoDate = (dmy) => {
  const m = String(dmy || "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};

export function parseRecalls(json) {
  const list = Array.isArray(json?.results) ? json.results : [];
  return list
    .map((r) => ({
      campaign: r.NHTSACampaignNumber || "",
      date: isoDate(r.ReportReceivedDate),
      component: r.Component || "",
      summary: r.Summary || "",
      consequence: r.Consequence || "",
      remedy: r.Remedy || "",
      parkIt: r.parkIt === true || r.parkIt === "True",
      parkOutside: r.parkOutSide === true || r.parkOutSide === "True",
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
