// Free Shop Tools: reads a tire's DOT code (its tire identification number, or TIN). No DOM
// code, so it can be unit tested. The rules are in 49 CFR 574.5:
//   new tires since 2015: plant code (3) + manufacturer's code (6) + date code (4) = 13 symbols
//   retreads: plant code (3) + date code (4)
//   older tires: plant code (2) + size code (up to 2) + optional code (up to 4) + date code (4)
// Two-symbol plant codes could be used until April 13, 2025. Tires made before 2000 have a
// three-digit date code.
import { dotDate } from "../tire-size/tire.js";

// The only symbols a TIN may use (574.5(f)): no G, I, O, Q, S or Z.
export const SYMBOLS = "ABCDEFHJKLMNPRTUVWXY0123456789";
export const OLD_PLANT_END = new Date(2025, 3, 13);
export const EXAMPLE = "DOT 14M 4HJ 7KA 2319";

// Splits what was typed into the plant code, the middle codes and the date code.
export function readTin(text) {
  let s = String(text ?? "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  s = s.replace(/^DOT\s*/, "");
  const groups = s.split(" ").filter(Boolean);
  if (!groups.length) return { empty: true };
  const joined = groups.join("");
  const bad = [...new Set([...joined].filter((c) => !SYMBOLS.includes(c)))];

  // The date code is the last group of digits: four digits, or three before 2000.
  let dateCode = "";
  let rest = groups;
  const last = groups[groups.length - 1];
  if (groups.length > 1 && /^\d{3,4}$/.test(last)) {
    dateCode = last;
    rest = groups.slice(0, -1);
  } else {
    const tail = joined.match(/\d+$/)?.[0] ?? "";
    if (groups.length === 1 && tail === joined && (joined.length === 3 || joined.length === 4)) {
      dateCode = joined;
      rest = [];
    } else if (tail.length >= 4 && joined.length > 4) {
      dateCode = tail.slice(-4);
      rest = [joined.slice(0, -4)];
    } else if (tail.length === 3 && joined.length > 5) {
      dateCode = tail;
      rest = [joined.slice(0, -3)];
    }
  }

  // The plant code is the first group when the code was typed with spaces. Typed as one run,
  // a 13-symbol code (or a 7-symbol retread code) has a three-symbol plant code, and anything
  // shorter is most likely the older layout with two.
  let plants = [];
  let middle = "";
  if ((rest.length > 1 || groups.length > 1) && (rest[0]?.length === 2 || rest[0]?.length === 3)) {
    plants = [rest[0]];
    middle = rest.slice(1).join(" ");
  } else if (rest.length) {
    const r = rest.join("");
    if (r.length === 9 || r.length === 3) plants = [r.slice(0, 3), r.slice(0, 2)];
    else if (r.length >= 2) plants = [r.slice(0, 2), r.slice(0, 3)].filter((p, i) => i === 0 || r.length > 2);
    middle = r.slice((plants[0] || "").length);
  }
  return { groups, joined, bad, dateCode, plants, middle };
}

// Finds a plant code in NHTSA's lists. data.plants rows are
// [code, old, name, city, state, country, closed]; retreaders rows have no old code.
export function findPlant(code, tires, retreaders = null) {
  const c = String(code ?? "").toUpperCase();
  const row = (r, kind) => kind === "tire"
    ? { code: r[0], old: r[1], name: r[2], city: r[3], state: r[4], country: r[5], closed: r[6] === 1, kind }
    : { code: r[0], old: "", name: r[1], city: r[2], state: r[3], country: r[4], closed: r[5] === 1, kind };
  if (c.length === 2) return (tires?.plants ?? []).filter((r) => r[1] === c).map((r) => row(r, "tire"));
  if (c.length !== 3) return [];
  const t = (tires?.plants ?? []).filter((r) => r[0] === c).map((r) => row(r, "tire"));
  if (t.length) return t;
  return (retreaders?.plants ?? []).filter((r) => r[0] === c).map((r) => row(r, "retread"));
}

// O and I aren't used in DOT codes, so a code that isn't found may have a zero or a one misread.
export function misreadFix(code) {
  const fixed = String(code).replace(/O/g, "0").replace(/I/g, "1");
  return fixed !== code ? fixed : "";
}

// Looks up the plant: each guess at the plant code as typed, and only then with O and I read as
// 0 and 1, so a real code with an O in it (some old ones have one) wins over a guess.
export function lookup(tin, tires, retreaders = null) {
  for (const fix of [false, true]) {
    for (const p of tin.plants ?? []) {
      const code = fix ? misreadFix(p) : p;
      if (!code) continue;
      const found = findPlant(code, tires, retreaders);
      if (found.length) return { code, typed: p, found, misread: fix };
    }
  }
  return { code: tin.plants?.[0] ?? "", typed: tin.plants?.[0] ?? "", found: [], misread: false };
}

const DAY = { month: "long", day: "numeric" };

// "June 9 to 15, 2019", or across months and years as needed.
export function weekText(from, to) {
  if (from.getFullYear() !== to.getFullYear()) {
    return `${from.toLocaleDateString("en-US", { ...DAY, year: "numeric" })} to ${to.toLocaleDateString("en-US", { ...DAY, year: "numeric" })}`;
  }
  const end = from.getMonth() === to.getMonth() ? String(to.getDate()) : to.toLocaleDateString("en-US", DAY);
  return `${from.toLocaleDateString("en-US", DAY)} to ${end}, ${to.getFullYear()}`;
}

// Everything to show for a code: the plant, what the middle codes are, the date and its age.
export function decode(text, tires, retreaders = null, now = new Date()) {
  const tin = readTin(text);
  if (tin.empty) return { empty: true };
  const notes = [];
  const date = tin.dateCode ? dotDate(tin.dateCode, now) : null;
  const plant = tin.plants.length ? lookup(tin, tires, retreaders) : null;
  const plantCode = plant?.found.length ? plant.code : tin.plants[0] ?? "";
  const layout = plantCode.length === 3 ? "new" : plantCode.length === 2 ? "old" : "";
  const middle = plant?.found.length ? tin.joined.slice(plant.typed.length, tin.joined.length - tin.dateCode.length) : tin.middle;

  if (tin.bad.length) {
    notes.push(`DOT codes don't use the letter${tin.bad.length > 1 ? "s" : ""} ${tin.bad.join(", ")}. ${tin.bad.some((c) => c === "O" || c === "I") ? "An O is usually a zero and an I a one. " : ""}Check ${tin.bad.length > 1 ? "those characters" : "that character"} on the tire.`);
  }
  if (plant?.misread) notes.push(`Found the plant by reading the O as a zero or the I as a one: ${plant.code}.`);
  if (layout === "old" && date?.from && date.from >= OLD_PLANT_END) {
    notes.push("Two-symbol plant codes were phased out on April 13, 2025, so a tire made after that should have three. Check the first symbols again.");
  }
  if (!tin.dateCode) notes.push("No date code found. It's the last four digits, sometimes in a separate oval, and it can be on the other side of the tire.");
  if (!tin.plants.length && tin.dateCode) notes.push("Only the date was typed. Add the symbols just after DOT to look up the factory.");
  return { tin, date, plant, plantCode, layout, middle, notes };
}
