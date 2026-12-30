import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { specGroups, specText, yearsFor, yearFromVin, vinParts, namesFrom, yearOptions, parseRecent, addRecent,
  handoffVehicle, YEAR_CODES, makesUrl, modelsUrl, RECENT_MAX } from "../tools/vin-decoder/decode.js";
import { parseDecode } from "../tools/repair-invoice/vin.js";

const fixture = (n) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url)));
const honda = fixture("vpic-2016-honda-accord");
const ford = fixture("vpic-2014-ford-f150");
const tesla = fixture("vpic-2019-tesla-model3");
const rows = (json) => Object.fromEntries(specGroups(json.Results[0]).flatMap((g) => g.rows));

test("the Accord's spec sheet has what a shop needs, tidied", () => {
  const groups = specGroups(honda.Results[0]);
  assert.deepEqual(groups.map((g) => g.title), ["Vehicle", "Engine and drivetrain", "Brakes, tires and safety", "Where it was built"]);
  const r = rows(honda);
  assert.equal(r.Make, "Honda");
  assert.equal(r.Model, "Accord");
  assert.equal(r.Trim, "LX");
  assert.equal(r.Body, "Sedan/Saloon");
  assert.equal(r["Vehicle type"], "Passenger car");
  assert.equal(r["Weight rating (GVWR)"], "Class 1C: 4,001 - 5,000 lb");
  assert.equal(r.Engine, "2.4L 4-cyl");
  assert.equal(r.Displacement, "2.4 L / 2356 cc / 144 cu in");
  assert.equal(r.Cylinders, "4, In-Line");
  assert.equal(r["Engine code"], "K24W1");
  assert.equal(r.Horsepower, "185 hp");
  assert.equal(r.Transmission, "Continuously Variable Transmission (CVT)");
  assert.equal(r["Tire pressure monitor (TPMS)"], "Indirect");
  assert.equal(r.Plant, "Marysville, Ohio, United States (USA)");
});

test("empty, zero and Not Applicable values are left out", () => {
  const r = rows(honda);
  for (const v of Object.values(r)) assert.ok(v && v !== "Not Applicable" && v !== "0", v);
  assert.equal(r.Turbo, undefined);
  assert.equal(r["Bed length"], undefined);
  assert.deepEqual(specGroups({}), []);
});

test("a pickup and an electric car", () => {
  const f = rows(ford);
  assert.equal(f.Body, "Pickup, Crew/Super Crew/Crew Max");
  assert.equal(f.Engine, "5.0L V8");
  assert.equal(f.Displacement, "5.0 L / 5000 cc / 305 cu in");
  assert.equal(f.Drive, "4WD/4-Wheel Drive/4x4");
  assert.equal(f["Brake system"], "Hydraulic");
  const t = rows(tesla);
  assert.equal(t.Engine, "Electric");
  assert.equal(t.Electrification, "BEV (Battery Electric Vehicle)");
  assert.equal(t.Transmission, "Automatic, 1-speed");
  assert.equal(t.Wheelbase, "113.2 in");
  assert.equal(t["Curb weight"], "4100 lb");
  assert.equal(t["Automatic emergency braking"], "Standard");
});

test("specs as text, for pasting", () => {
  const groups = specGroups(honda.Results[0]);
  const text = specText("1HGCR2F31GA123456", "2016 Honda Accord LX", groups);
  const lines = text.split("\n");
  assert.deepEqual(lines.slice(0, 4), ["2016 Honda Accord LX", "VIN 1HGCR2F31GA123456", "", "VEHICLE"]);
  assert.ok(lines.includes("Engine code: K24W1"));
  assert.ok(lines.includes("ENGINE AND DRIVETRAIN"));
});

test("model year codes repeat every 30 years and skip I, O, Q, U, Z and 0", () => {
  assert.equal(YEAR_CODES.length, 30);
  assert.ok(!/[IOQUZ0]/.test(YEAR_CODES));
  assert.deepEqual(yearsFor("A"), [1980, 2010]);
  assert.deepEqual(yearsFor("g"), [1986, 2016]);
  assert.deepEqual(yearsFor("T"), [1996, 2026]);
  assert.deepEqual(yearsFor("9"), [2009, 2039]);
  assert.deepEqual(yearsFor("U"), []);
});

test("the 7th character picks between the two years", () => {
  assert.deepEqual(yearFromVin("1HGCR2F31GA123456"), { code: "G", years: [1986, 2016], likely: 2016 });
  assert.equal(yearFromVin("1FTFW1EF5EKE12345").likely, 2014);
  assert.equal(yearFromVin("1G1JC5244T7123456").likely, 1996, "a digit in position 7 is 2009 or earlier");
  assert.equal(yearFromVin("1HGCR2F31UA123456"), null);
  assert.equal(yearFromVin("1HGCR2F31G"), null);
});

test("each decode's model year matches what the VIN says", () => {
  for (const f of [honda, ford, tesla]) {
    const r = f.Results[0];
    assert.equal(String(yearFromVin(r.VIN).likely), parseDecode(f).vehicle.year, r.VIN);
  }
});

test("the VIN broken into its parts, with the check digit marked", () => {
  const parts = vinParts("1HGCR2F31GA123456");
  assert.deepEqual(parts.map((p) => p.chars), ["1HG", "CR2F3", "1", "G", "A", "123456"]);
  assert.equal(parts.map((p) => p.chars).join(""), "1HGCR2F31GA123456");
  assert.ok(parts.every((p) => p.ok));
  assert.match(parts[3].note, /^G is 1986 or 2016; most likely 2016\.$/);
  const bad = vinParts("1FTFW1EF5EKE12345");
  assert.equal(bad[2].ok, false);
  assert.match(bad[2].note, /^Should be [0-9X] if the rest is right/);
});

test("recall search: urls, and makes and models without repeats", () => {
  assert.equal(makesUrl(2016), "https://api.nhtsa.gov/products/vehicle/makes?modelYear=2016&issueType=r");
  assert.equal(modelsUrl("2016", "LAND ROVER"), "https://api.nhtsa.gov/products/vehicle/models?modelYear=2016&make=LAND%20ROVER&issueType=r");
  const json = { results: [{ model: "ACCORD" }, { model: "ACCORD" }, { model: "ACCORD HYBRID" }, { model: "CB300F" }, { model: "" }, null] };
  assert.deepEqual(namesFrom(json, "model"), ["ACCORD", "ACCORD HYBRID", "CB300F"]);
  assert.deepEqual(namesFrom({}, "make"), []);
  const years = yearOptions(new Date(2026, 11, 30));
  assert.equal(years[0], "2027");
  assert.equal(years.at(-1), "1981");
});

test("recent lookups: newest first, one per VIN, capped", () => {
  assert.deepEqual(parseRecent("nope"), []);
  assert.deepEqual(parseRecent('{"recent":[{"vin":"SHORT"},{"vin":"1HGCR2F31GA123456","name":"x"}]}'), [{ vin: "1HGCR2F31GA123456", name: "x" }]);
  let list = [];
  for (let i = 0; i < 15; i++) list = addRecent(list, { vin: `1HGCR2F31GA1234${String(i).padStart(2, "0")}` });
  assert.equal(list.length, RECENT_MAX);
  assert.equal(list[0].vin, "1HGCR2F31GA123414");
  list = addRecent(list, { vin: "1HGCR2F31GA123410", name: "again" });
  assert.equal(list.length, RECENT_MAX);
  assert.deepEqual([list[0].vin, list[0].name], ["1HGCR2F31GA123410", "again"]);
  assert.equal(list.filter((r) => r.vin === "1HGCR2F31GA123410").length, 1);
});

test("the vehicle handed to the estimate or inspection", () => {
  assert.deepEqual(handoffVehicle("1HGCR2F31GA123456", parseDecode(honda).vehicle),
    { vin: "1HGCR2F31GA123456", year: "2016", make: "Honda", model: "Accord LX", engine: "2.4L 4-cyl" });
});
