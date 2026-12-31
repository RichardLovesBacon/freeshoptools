// Downloads NHTSA's tire plant codes (the first part of a tire's DOT code) and writes them to
// tools/tire-dot-code/plants.json and retreaders.json. Run it now and then to pick up new plants:
//   docker run --rm --network host -v "$PWD":/w -w /w node:24 node scripts/tire-plants.mjs
// The data is public, from NHTSA's vPIC service: https://vpic.nhtsa.dot.gov/api/
import fs from "node:fs";

const API = "https://vpic.nhtsa.dot.gov/api/vehicles/GetEquipmentPlantCodes";
// Equipment types in vPIC: 1 is new tires, 16 is retreads.
const TYPES = { tires: 1, retreads: 16 };

const COUNTRY = {
  "USA": "United States", "UNITED STATES (USA)": "United States", "P.R. CHINA": "China",
  "KOREA": "South Korea", "KOREA (ROK)": "South Korea", "AUSTRAILIA": "Australia",
  "PEURTO RICO": "Puerto Rico", "MYANMAR (BURMA)": "Myanmar", "VN": "Vietnam",
  "GRAND DUCHY OF LUXEMBOURG": "Luxembourg", "HOLLAND": "Netherlands",
};
const SMALL = new Set(["and", "of", "the"]);

function titleCase(s) {
  return s.toLowerCase().split(/(\s+|-)/).map((w, i) => (i > 0 && SMALL.has(w) ? w : w.replace(/^\p{L}/u, (c) => c.toUpperCase()))).join("");
}

export function country(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  const up = s.toUpperCase();
  return COUNTRY[up] ?? titleCase(up);
}

const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

async function fetchType(type) {
  // "all" returns every plant code ever assigned, open or closed, whatever the year given.
  const url = `${API}?year=2024&equipmentType=${type}&reportType=all&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  const body = await res.json();
  if (!Array.isArray(body.Results) || body.Results.length < 100) throw new Error(`${url} returned too few plants`);
  return body.Results;
}

// Each plant is [code, old two-symbol code, name, city, state or province, country, closed (1) or not (0)].
function rows(results, withOld) {
  const out = results
    .filter((p) => clean(p.DOTCode))
    .map((p) => {
      const r = [clean(p.DOTCode).toUpperCase(), clean(p.OldDotCode).toUpperCase(), clean(p.Name), clean(p.City), clean(p.StateProvince), country(p.Country), p.Status === "Closed" ? 1 : 0];
      return withOld ? r : [r[0], ...r.slice(2)];
    });
  out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const fetched = new Date().toISOString().slice(0, 10);
  const source = "NHTSA vPIC, GetEquipmentPlantCodes";
  const tires = rows(await fetchType(TYPES.tires), true);
  const retreads = rows(await fetchType(TYPES.retreads), false);
  fs.writeFileSync("tools/tire-dot-code/plants.json", JSON.stringify({ source, fetched, fields: ["code", "old", "name", "city", "state", "country", "closed"], plants: tires }) + "\n");
  fs.writeFileSync("tools/tire-dot-code/retreaders.json", JSON.stringify({ source, fetched, fields: ["code", "name", "city", "state", "country", "closed"], plants: retreads }) + "\n");
  console.log(`wrote ${tires.length} tire plants and ${retreads.length} retreaders, ${fetched}`);
}
