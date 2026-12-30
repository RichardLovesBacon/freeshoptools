// Free Shop Tools: the VIN Scan, Look up and Recalls buttons, shared by the invoice maker and
// the inspection form. The page supplies elements with these ids: vehicle.vin, vin-scan,
// vin-scan-input, vin-lookup, recall-check, vin-panel, vin-msg, recalls and vin-close.
import { cleanVin, vinProblem, checkDigitOk, decodeUrl, recallsUrl, parseDecode, parseRecalls } from "./vin.js";

const $ = (id) => document.getElementById(id);
export const OFFLINE = "Couldn't reach NHTSA's vehicle database. Check your internet connection and try again.";

export async function getJson(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error(String(res.status));
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

// The recall list: a note that these are the model's recalls, then one fold-out per recall,
// the serious ones (don't drive, park outside) marked first. Shared with the VIN decoder page.
export function recallNodes(list) {
  const box = document.createDocumentFragment();
  const tip = document.createElement("p");
  tip.className = "note";
  tip.append("These are recalls for the model. To see whether this vehicle's have been done, enter its VIN at ");
  const a = document.createElement("a");
  a.href = "https://www.nhtsa.gov/recalls";
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = "nhtsa.gov/recalls";
  tip.append(a, ".");
  box.append(tip);
  for (const r of list) {
    const d = document.createElement("details");
    d.className = "recall";
    const s = document.createElement("summary");
    if (r.parkIt || r.parkOutside) {
      const w = document.createElement("b");
      w.className = "bad";
      w.textContent = r.parkIt ? "Don't drive: " : "Park outside: ";
      s.append(w);
    }
    s.append(`${r.component.toLowerCase().split(":").map((x) => x.trim()).join(" \u203a ")} (${r.campaign}, ${r.date})`);
    d.append(s);
    for (const [label, text] of [["", r.summary], ["Risk: ", r.consequence], ["Fix: ", r.remedy]]) {
      if (!text) continue;
      const p = document.createElement("p");
      if (label) { const b = document.createElement("b"); b.textContent = label; p.append(b); }
      p.append(text);
      d.append(p);
    }
    box.append(d);
  }
  return box;
}

// vehicle(): the open document's vehicle, with year, make and model.
// fill(fields): put fields such as { vin, year, make, model, engine } into the document and its inputs.
// Returns hide(), to close the panel when another document is opened.
export function wireVin({ vehicle, fill }) {
  const panel = $("vin-panel");
  const hide = () => { panel.hidden = true; };

  function message(text, isBad = false) {
    panel.hidden = false;
    $("vin-msg").textContent = text;
    $("vin-msg").className = isBad ? "bad" : "";
    $("recalls").textContent = "";
  }

  // extra: notes to show first, such as where a scanned VIN came from.
  async function lookUp(extra = []) {
    const vin = cleanVin($("vehicle.vin").value);
    fill({ vin });
    const problem = vinProblem(vin);
    if (problem) return message([...extra, problem].join(" "), true);
    message([...extra, "Looking up the VIN\u2026"].join(" "));
    let decoded;
    try {
      decoded = parseDecode(await getJson(decodeUrl(vin)));
    } catch {
      return message([...extra, OFFLINE].join(" "), true);
    }
    if (decoded.error) return message([...extra, decoded.error].join(" "), true);
    fill(Object.fromEntries(Object.entries(decoded.vehicle).filter(([, v]) => v)));
    const notes = [...extra];
    if (decoded.warning) notes.push(decoded.warning);
    else if (!checkDigitOk(vin) && !extra.some((n) => /check digit/.test(n))) notes.push("The VIN's check digit doesn't add up, so it may be mistyped.");
    await showRecalls(decoded.vehicle.year, decoded.vehicle.make, decoded.recallModel, notes);
  }

  // Read the VIN from a photo, then look it up as if it had been typed.
  async function scanPhoto() {
    const input = $("vin-scan-input");
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    message("Reading the photo\u2026");
    let scanVin;
    try {
      ({ scanVin } = await import("./vin-scan.js"));
    } catch {
      return message("The scanner couldn't load. It needs an internet connection the first time you use it.", true);
    }
    let found;
    try {
      found = await scanVin(file, (text) => message(text));
    } catch {
      return message("The scanner couldn't load or couldn't read that photo. The first scan needs an internet connection. You can also type the VIN in.", true);
    }
    if (!found) {
      return message("No VIN found in that photo. Get close so the VIN or its barcode fills most of the picture, avoid glare and shadows, and hold steady. Or type the VIN in.", true);
    }
    $("vehicle.vin").value = found.vin;
    const notes = [found.source === "barcode"
      ? `Read ${found.vin} from the barcode.`
      : `Read ${found.vin} from the photo. Check it against the car before you rely on it.`];
    if (found.how === "corrected") notes.push("One unclear character was worked out from the VIN's check digit.");
    if (found.how === "unchecked") notes.push("Its check digit doesn't add up. That's normal for some imports, but it can also mean a misread.");
    await lookUp(notes);
  }

  async function checkRecalls() {
    const v = vehicle();
    if (!v.year || !v.make || !v.model) return message("Fill in the year, make and model first, or look up the VIN.", true);
    await showRecalls(v.year, v.make, v.model, []);
  }

  async function showRecalls(year, make, model, notes) {
    message([...notes, "Checking recalls\u2026"].join(" "));
    let list;
    let used = String(model);
    try {
      list = parseRecalls(await getJson(recallsUrl(year, make, model)));
      // A model typed with its trim ("Accord EX-L") may need the plain name.
      const plain = used.split(" ")[0];
      if (!list.length && plain !== used) {
        list = parseRecalls(await getJson(recallsUrl(year, make, plain)));
        if (list.length) used = plain;
      }
    } catch {
      return message([...notes, OFFLINE].join(" "), true);
    }
    const name = `${year} ${make} ${used}`;
    message([...notes, list.length
      ? `NHTSA lists ${list.length} recall${list.length === 1 ? "" : "s"} for the ${name}.`
      : `NHTSA lists no recalls for the ${name}.`].join(" "), notes.some((n) => /flagged|doesn't add up|mistyped/.test(n)));
    if (!list.length) return;
    $("recalls").append(recallNodes(list));
  }

  $("vin-lookup").addEventListener("click", () => lookUp());
  $("vin-scan").addEventListener("click", () => $("vin-scan-input").click());
  $("vin-scan-input").addEventListener("change", scanPhoto);
  $("recall-check").addEventListener("click", checkRecalls);
  $("vin-close").addEventListener("click", hide);
  $("vehicle.vin").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); lookUp(); } });
  return { hide };
}
