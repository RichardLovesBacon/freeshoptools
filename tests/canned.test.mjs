import test from "node:test";
import assert from "node:assert/strict";
import { isEmptyLine, cleanLines, cannedTotal, summaryText, parseStore, suggestName, saveProblem, saveCanned,
  removeCanned, markUsed, withCanned, listCanned, addStarters, STARTERS, findByName } from "../tools/repair-invoice/canned.js";
import { blankLine } from "../tools/repair-invoice/doc.js";

const brakes = [
  { type: "labor", desc: "Replace front brake pads and rotors", partNo: "", qty: "1.8", price: "135.00" },
  { type: "part", desc: "Front brake pads, ceramic", partNo: "D1234", qty: "1", price: "74.99" },
  { type: "part", desc: "Front brake rotor", partNo: "", qty: "2", price: "89.50" },
];
const ids = () => { let n = 0; return () => `id${++n}`; };

test("blank lines are left out, and only line fields are kept", () => {
  assert.ok(isEmptyLine(blankLine("labor")));
  assert.ok(isEmptyLine({ type: "part", desc: "  ", qty: "1", price: "" }));
  assert.ok(!isEmptyLine({ type: "part", desc: "", partNo: "X1", qty: "1", price: "" }));
  const kept = cleanLines([blankLine("labor"), { ...brakes[1], desc: " Pads ", extra: 1 }, blankLine("part"), { type: "odd", desc: "Thing" }]);
  assert.deepEqual(kept, [
    { type: "part", desc: "Pads", partNo: "D1234", qty: "1", price: "74.99" },
    { type: "part", desc: "Thing", partNo: "", qty: "", price: "" },
  ]);
});

test("summary shows the line count and the total before tax", () => {
  assert.equal(cannedTotal({ lines: brakes }), 24300 + 7499 + 17900);
  assert.equal(summaryText({ lines: brakes }), "3 lines, $496.99");
  assert.equal(summaryText({ lines: [brakes[0]] }), "1 line, $243.00");
  assert.equal(summaryText(STARTERS[0]), "3 lines, prices not set");
});

test("a damaged store reads as empty, and bad entries are skipped", () => {
  assert.deepEqual(parseStore(null), { jobs: [] });
  assert.deepEqual(parseStore("{nope"), { jobs: [] });
  assert.deepEqual(parseStore('{"jobs":"x"}'), { jobs: [] });
  const good = { id: "a", name: "Oil", lines: [] };
  assert.deepEqual(parseStore(JSON.stringify({ jobs: [good, { id: 1, name: "x", lines: [] }, null] })), { jobs: [good] });
});

test("the suggested name is the first labor line", () => {
  assert.equal(suggestName([blankLine("labor"), brakes[1], brakes[0]]), "Replace front brake pads and rotors");
  assert.equal(suggestName([brakes[1]]), "Front brake pads, ceramic");
  assert.equal(suggestName([blankLine("part")]), "");
  assert.equal(suggestName([{ type: "labor", desc: "x".repeat(200), price: "1" }]).length, 80);
});

test("save problems: a name, a line, and no clash when changing one", () => {
  assert.match(saveProblem([], { name: " ", lines: brakes }), /name/);
  assert.match(saveProblem([], { name: "Brakes", lines: [blankLine("labor")] }), /at least one line/);
  assert.equal(saveProblem([], { name: "Brakes", lines: brakes }), "");
  const list = [{ id: "a", name: "Front brakes", lines: brakes }, { id: "b", name: "Oil change", lines: [] }];
  // A new one with a taken name is allowed: the page asks before replacing it.
  assert.equal(saveProblem(list, { name: "front BRAKES", lines: brakes }), "");
  assert.match(saveProblem(list, { name: "Front brakes", lines: brakes }, "b"), /already a canned job called “Front brakes”/);
  assert.equal(saveProblem(list, { name: "Front brakes", lines: brakes }, "a"), "");
});

test("saving adds, replaces by name or id, and keeps the use count", () => {
  let { list, job, replaced } = saveCanned([], { name: " Front brakes ", lines: [blankLine("labor"), ...brakes] }, "id1", "T1");
  assert.equal(replaced, false);
  assert.deepEqual(job, { id: "id1", name: "Front brakes", lines: brakes, uses: 0, usedAt: "", savedAt: "T1" });
  list = markUsed(list, "id1", "T2");
  ({ list, job, replaced } = saveCanned(list, { name: "front brakes", lines: [brakes[0]] }, "id2", "T3"));
  assert.equal(replaced, true);
  assert.equal(list.length, 1);
  assert.deepEqual([job.id, job.name, job.lines.length, job.uses, job.usedAt], ["id1", "front brakes", 1, 1, "T2"]);
  ({ list, job } = saveCanned(list, { name: "Front brakes, pads and rotors", lines: brakes }, "id3", "T4", "id1"));
  assert.deepEqual(list.map((j) => [j.id, j.name]), [["id1", "Front brakes, pads and rotors"]], "renamed in place");
  assert.deepEqual(removeCanned(list, "id1"), []);
});

test("adding a canned job drops blank lines and copies the job's lines", () => {
  const job = { lines: brakes };
  const fresh = withCanned([blankLine("labor"), blankLine("part")], job);
  assert.deepEqual(fresh, brakes);
  assert.notEqual(fresh[0], brakes[0], "copies, so editing the estimate doesn't change the canned job");
  const oil = { type: "labor", desc: "Oil change", partNo: "", qty: "0.5", price: "135" };
  assert.deepEqual(withCanned([oil, blankLine("part")], job), [oil, ...brakes]);
});

test("the list puts the most used first and searches names and lines", () => {
  const list = [
    { id: "a", name: "Oil change", lines: [{ desc: "Oil filter", partNo: "PH7317" }], uses: 2 },
    { id: "b", name: "Battery", lines: [{ desc: "Battery", partNo: "" }], uses: 9 },
    { id: "c", name: "Alignment", lines: [], uses: 2 },
  ];
  assert.deepEqual(listCanned(list).map((j) => j.id), ["b", "c", "a"]);
  assert.deepEqual(listCanned(list, "ph7317").map((j) => j.id), ["a"]);
  assert.deepEqual(listCanned(list, "oil FILTER").map((j) => j.id), ["a"]);
  assert.deepEqual(listCanned(list, "brakes"), []);
});

test("starters fill in common jobs once, without hours or prices", () => {
  const next = ids();
  const own = saveCanned([], { name: "Oil and filter change", lines: brakes }, "mine").list;
  const { list, added } = addStarters(own, next, "T");
  assert.equal(added, STARTERS.length - 1, "the shop's own oil change is kept");
  assert.deepEqual(findByName(list, "oil and filter change").lines, brakes);
  assert.equal(addStarters(list, next).added, 0);
  for (const s of STARTERS) {
    assert.ok(s.lines.length && s.name.length <= 80, s.name);
    assert.ok(s.lines.every((l) => l.desc && l.price === ""), s.name);
    assert.ok(s.lines.filter((l) => l.type === "labor").every((l) => l.qty === ""), s.name);
  }
});
