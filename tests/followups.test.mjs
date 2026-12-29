import { test } from "node:test";
import assert from "node:assert/strict";
import { blankInspection, estimateHandoff as inspectionHandoff } from "../tools/inspection/inspect.js";
import {
  DEFAULT_SETTINGS, addDays, daysBetween, sameVehicle, itemFromLine, inspectionItems, estimateItems, suggestions,
  sourceKey, fromSuggestion, fromForm, formProblem, logContact, snooze, setStatus, lastContact, groupOf,
  listFollowups, counts, laterInvoice, messageText, telHref, smsHref, mailHref, estimateHandoff,
} from "../tools/follow-ups/followups.js";

const TODAY = "2026-12-29";

function inspection(over = {}) {
  const i = blankInspection(over.date || "2026-12-20");
  i.id = over.id || "i1";
  i.savedAt = `${i.date}T10:00:00.000Z`;
  i.customer = { name: "Dana Ruiz", phone: "(555) 010-0142" };
  i.vehicle = { year: "2015", make: "Ford", model: "F-150", engine: "", vin: "1FTEW1EF5FFA00001", plate: "ABC 123", mileage: "101,220" };
  i.items = { wipers: { status: "soon", note: "streaking" }, "brake-lines": { status: "now", note: "rusted at rear" }, oil: { status: "good" } };
  i.brakes = { front: "7", rear: "2" };
  return { ...i, ...over, customer: { ...i.customer, ...over.customer }, vehicle: { ...i.vehicle, ...over.vehicle } };
}
const job = (over) => ({ id: "j1", type: "estimate", number: "1004", date: "2026-12-21", customer: { name: "Sam Lee", phone: "555-010-0177", email: "" },
  vehicle: { year: "2012", make: "Toyota", model: "Camry", vin: "", plate: "" }, concern: "Noise", lines: [], settings: {}, ...over });
const labor = (desc) => ({ type: "labor", desc, partNo: "", qty: "1.0", price: "100" });
const part = (desc) => ({ type: "part", desc, partNo: "", qty: "1", price: "40" });

test("calendar days", () => {
  assert.equal(addDays("2026-12-29", 3), "2027-01-01");
  assert.equal(addDays("2027-03-01", -1), "2027-02-28");
  assert.equal(daysBetween("2026-12-20", "2027-01-19"), 30);
});

test("same vehicle: VIN first, then plate, then customer and car", () => {
  const a = { customer: { name: "Dana" }, vehicle: { vin: "1FTEW1EF5FFA00001", plate: "X1" } };
  assert.ok(sameVehicle(a, { vehicle: { vin: "1ftew1ef5ffa00001", plate: "OTHER" } }));
  assert.ok(!sameVehicle(a, { vehicle: { vin: "1FTEW1EF5FFA00002", plate: "X1" } }), "different VINs never match");
  assert.ok(sameVehicle({ vehicle: { plate: "ABC 123" } }, { vehicle: { plate: "abc-123" } }));
  const b = { customer: { name: "Sam Lee" }, vehicle: { year: "2012", make: "Toyota", model: "Camry" } };
  assert.ok(sameVehicle(b, { customer: { name: "sam lee" }, vehicle: { year: "2012", make: "toyota", model: "camry" } }));
  assert.ok(!sameVehicle(b, { customer: { name: "Pat" }, vehicle: { year: "2012", make: "Toyota", model: "Camry" } }));
  assert.ok(!sameVehicle({ vehicle: {} }, { vehicle: {} }), "two empty vehicles aren't the same car");
});

test("inspection items: Soon and Now, worst first, minus what was invoiced since", () => {
  const i = inspection();
  assert.deepEqual(inspectionItems(i).map((x) => [x.text, x.level]), [
    ["Brake lines and hoses (rusted at rear)", "now"],
    ["Rear brake pads or shoes (2 mm)", "now"],
    ["Wiper blades (streaking)", "soon"],
  ]);
  // The inspection's own estimate lines, invoiced the same day for the same truck.
  const lines = inspectionHandoff(i).lines.slice(0, 2).map((l) => ({ ...l, price: "180" }));
  const inv = { id: "v1", type: "invoice", date: "2026-12-20", vehicle: { vin: i.vehicle.vin }, lines };
  assert.deepEqual(inspectionItems(i, [inv]).map((x) => x.text), ["Wiper blades (streaking)"]);
  // An invoice before the inspection, or for another vehicle, doesn't count.
  assert.equal(inspectionItems(i, [{ ...inv, date: "2026-12-19" }]).length, 3);
  assert.equal(inspectionItems(i, [{ ...inv, vehicle: { vin: "2T1BURHE0JC000001" } }]).length, 3);
});

test("estimate items: all of an unapproved estimate, or what its invoice left out", () => {
  const est = job({ lines: [labor("Replace front brake pads and rotors"), part("Pads"), labor("Rear brake pads or shoes: 3 mm (needs attention soon)")] });
  assert.deepEqual(estimateItems(est, [est]), { approved: false, items: [
    { text: "Replace front brake pads and rotors", level: "" }, { text: "Rear brake pads or shoes: 3 mm", level: "soon" }] });
  const inv = { ...est, id: "j2", type: "invoice", fromId: "j1", lines: [labor("Replace front brake pads and rotors"), part("Pads")] };
  assert.deepEqual(estimateItems(est, [est, inv]), { approved: true, items: [{ text: "Rear brake pads or shoes: 3 mm", level: "soon" }] });
  assert.deepEqual(estimateItems(est, [est, { ...inv, lines: est.lines }]).items, [], "all of it was done");
  assert.equal(estimateItems(est, [est, { ...inv, fromId: null }]).approved, true, "matched by number when it has no link");
  assert.deepEqual(itemFromLine("Horn (needs attention NOW)"), { text: "Horn", level: "now" });
});

test("suggestions from inspections", () => {
  const i = inspection();
  const [s, ...rest] = suggestions({ inspections: [i], today: TODAY });
  assert.equal(rest.length, 0);
  assert.equal(s.key, sourceKey("inspection", "i1"));
  assert.equal(s.label, "Inspection 12/20/2026");
  assert.equal(s.due, addDays("2026-12-20", DEFAULT_SETTINGS.nowDays), "a Now item is due within days");
  assert.equal(s.items.length, 3);
  assert.equal(s.vehicle.plate, "ABC 123");
  assert.equal("mileage" in s.vehicle, false);

  const soonOnly = inspection({ items: { wipers: { status: "soon" } }, brakes: {} });
  assert.equal(suggestions({ inspections: [soonOnly], today: TODAY })[0].due, addDays("2026-12-20", 90));
  const custom = suggestions({ inspections: [soonOnly], today: TODAY, settings: { soonDays: 30 } });
  assert.equal(custom[0].due, "2027-01-19");

  assert.equal(suggestions({ inspections: [i], today: TODAY, dismissed: ["insp:i1"] }).length, 0, "dismissed");
  assert.equal(suggestions({ inspections: [i], today: TODAY, followups: [{ sourceKey: "insp:i1" }] }).length, 0, "already added");
  assert.equal(suggestions({ inspections: [inspection({ customer: { phone: "" } })], today: TODAY }).length, 0, "no way to reach them");
  assert.equal(suggestions({ inspections: [inspection({ items: {}, brakes: {} })], today: TODAY }).length, 0, "nothing flagged");
  assert.equal(suggestions({ inspections: [inspection({ date: "2025-11-01" })], today: TODAY }).length, 0, "too old");
  assert.equal(suggestions({ inspections: [inspection({ date: "2027-01-02" })], today: TODAY }).length, 0, "dated in the future");

  const newer = inspection({ id: "i2", date: "2026-12-27", items: { horn: { status: "now" } }, brakes: {} });
  const both = suggestions({ inspections: [i, newer], today: TODAY });
  assert.deepEqual(both.map((x) => x.sourceId), ["i2"], "a newer inspection of the same truck replaces the old one");
  const other = inspection({ id: "i3", vehicle: { vin: "2T1BURHE0JC000001", plate: "ZZZ" } });
  assert.equal(suggestions({ inspections: [i, other], today: TODAY }).length, 2);
});

test("suggestions from estimates", () => {
  const est = job({ lines: [labor("Replace water pump")] });
  const [s] = suggestions({ jobs: [est], today: TODAY });
  assert.equal(s.label, "Estimate not approved 1004");
  assert.equal(s.due, addDays("2026-12-21", DEFAULT_SETTINGS.estimateDays));
  assert.equal(suggestions({ jobs: [{ ...est, date: TODAY }], today: TODAY }).length, 0, "today's estimate may still be approved");

  const partly = job({ lines: [labor("Replace water pump"), labor("Replace serpentine belt")] });
  const inv = { ...partly, id: "j2", type: "invoice", fromId: "j1", lines: [labor("Replace water pump")] };
  const [d] = suggestions({ jobs: [partly, inv], today: TODAY });
  assert.equal(d.label, "Declined on estimate 1004");
  assert.deepEqual(d.items.map((x) => x.text), ["Replace serpentine belt"]);
  assert.equal(suggestions({ jobs: [partly, { ...inv, lines: partly.lines }], today: TODAY }).length, 0, "all approved");
  assert.equal(suggestions({ jobs: [job({ lines: [part("Wiper blades")] })], today: TODAY }).length, 0, "only labor lines count");

  // An estimate made from an inspection is covered by the inspection.
  const i = inspection();
  const fromInsp = job({ id: "j3", date: "2026-12-20", customer: i.customer, vehicle: i.vehicle, ...inspectionHandoff(i) });
  const all = suggestions({ inspections: [i], jobs: [fromInsp], today: TODAY });
  assert.deepEqual(all.map((x) => x.kind), ["inspection"]);
  assert.equal(suggestions({ jobs: [fromInsp], today: TODAY }).length, 1, "without the inspection, the estimate is suggested");
});

test("follow-up records, contact log and status", () => {
  const [s] = suggestions({ inspections: [inspection()], today: TODAY });
  const f = fromSuggestion(s, "f1", "2026-12-29T09:00:00.000Z");
  assert.equal(f.status, "open");
  assert.equal(f.sourceKey, "insp:i1");
  assert.equal(f.source, "Inspection 12/20/2026");
  assert.equal(f.sourceDate, "2026-12-20");
  assert.equal(f.due, s.due, "without today, the suggested date stands");
  assert.equal(fromSuggestion(s, "f9", "now", TODAY).due, TODAY, "added after its date, it's due today, not overdue");
  assert.equal(fromSuggestion({ ...s, due: "2027-03-01" }, "f9", "now", TODAY).due, "2027-03-01");
  f.items[0].text = "changed";
  assert.notEqual(s.items[0].text, "changed", "a copy, not the suggestion itself");

  const texted = logContact(f, "text", TODAY);
  assert.deepEqual(lastContact(texted), { date: TODAY, how: "text" });
  assert.equal(lastContact(f), null);
  const later = snooze(texted, 7, TODAY);
  assert.equal(later.due, "2027-01-05");
  const booked = setStatus(later, "booked", "2026-12-30");
  assert.equal(booked.status, "booked");
  assert.deepEqual(lastContact(booked), { date: TODAY, how: "text" }, "a status change isn't a contact");
  assert.equal(snooze(booked, 3, TODAY).status, "open", "a reminder puts it back on the call list");
});

test("adding one by hand", () => {
  assert.match(formProblem({ items: "x" }), /name or phone/);
  assert.match(formProblem({ name: "Pat", items: "x" }), /phone number or email/);
  assert.match(formProblem({ name: "Pat", phone: "555", items: " " }), /what to follow up/);
  assert.equal(formProblem({ name: "Pat", email: "pat@example.com", items: "Tires" }), null);
  const f = fromForm({ name: " Pat ", phone: "555-0101", make: "Honda", items: "Front tires\n\n Alignment ", due: "2027-02-01", notes: "Wants a quote" }, "f2", "now", TODAY);
  assert.equal(f.customer.name, "Pat");
  assert.deepEqual(f.items, [{ text: "Front tires", level: "" }, { text: "Alignment", level: "" }]);
  assert.equal(f.due, "2027-02-01");
  assert.equal(f.sourceDate, TODAY);
  assert.equal(fromForm({ name: "Pat", items: "x", due: "" }, "f3", "now", TODAY).due, TODAY);
});

test("lists, groups and counts", () => {
  const f = (id, due, status = "open", name = "Pat") => ({ id, due, status, created: id, customer: { name, phone: "(555) 010-0101" }, vehicle: {}, items: [{ text: "Tires" }] });
  const list = [f("a", "2026-12-20"), f("b", TODAY), f("c", "2027-01-03"), f("d", "2027-03-01"), f("e", "2026-12-01", "booked"), f("g", "2026-12-01", "done", "Lee"), f("h", "2026-12-01", "dropped")];
  assert.deepEqual(list.map((x) => groupOf(x, TODAY)).slice(0, 4), ["overdue", "today", "week", "later"]);
  assert.deepEqual(listFollowups(list).map((x) => x.id), ["a", "b", "c", "d"]);
  assert.deepEqual(listFollowups(list, { view: "booked" }).map((x) => x.id), ["e"]);
  assert.deepEqual(listFollowups(list, { view: "closed" }).map((x) => x.id).sort(), ["g", "h"]);
  assert.equal(listFollowups(list, { view: "all" }).length, 7);
  assert.deepEqual(listFollowups(list, { view: "all", query: "lee" }).map((x) => x.id), ["g"]);
  assert.equal(listFollowups(list, { query: "5550100101" }).length, 4, "phone digits match without punctuation");
  assert.deepEqual(counts(list, TODAY), { overdue: 1, today: 1, week: 1, later: 1, booked: 1 });
});

test("a later invoice for the vehicle", () => {
  const fu = { sourceDate: "2026-12-20", customer: {}, vehicle: { vin: "1FTEW1EF5FFA00001" } };
  const inv = (id, date, vin = "1FTEW1EF5FFA00001") => ({ id, type: "invoice", date, vehicle: { vin }, lines: [] });
  assert.equal(laterInvoice(fu, [inv("a", "2026-12-20"), inv("b", "2026-12-26", "OTHER")]), null, "same day or another car");
  assert.equal(laterInvoice(fu, [inv("a", "2026-12-24"), inv("b", "2027-01-02")]).id, "b");
});

test("the text message", () => {
  const fu = { customer: { name: "Dana Ruiz" }, vehicle: { year: "2015", make: "Ford", model: "F-150" }, sourceDate: "2026-12-20",
    items: [{ text: "Rear brake pads or shoes (3 mm)" }, { text: "CV axles and boots" }, { text: "Wiper blades" }] };
  assert.equal(messageText(fu, { name: "Main Street Auto" }),
    "Hi Dana, it's Main Street Auto. When your 2015 Ford F-150 was in on 12/20, we noted rear brake pads or shoes (3 mm), CV axles and boots and wiper blades. Would you like to get that booked in? Reply to this text or give us a call.");
  assert.match(messageText({ ...fu, customer: {}, vehicle: {}, items: [{ text: "Tires" }] }, { name: "Your Shop Name" }),
    /^Hi there, it's the shop\. When your vehicle was in on 12\/20, we noted tires\./);
  assert.equal(messageText(fu, { phone: "555-0100" }, "{name}: {items}. Call {phone}. {unknown}"),
    "Dana: rear brake pads or shoes (3 mm), CV axles and boots and wiper blades. Call 555-0100. {unknown}");
});

test("call, text and email links", () => {
  assert.equal(telHref("(555) 010-0142"), "tel:5550100142");
  assert.equal(telHref("+1 555 010 0142"), "tel:+15550100142");
  assert.equal(smsHref("555.010.0142", "Hi Dana & co?"), "sms:5550100142?&body=Hi%20Dana%20%26%20co%3F");
  assert.equal(mailHref("dana@example.com", "Your truck", "Hi"), "mailto:dana%40example.com?subject=Your%20truck&body=Hi");
});

test("starting an estimate from a follow-up", () => {
  const h = estimateHandoff({ customer: { name: "Dana", phone: "555" }, vehicle: { year: "2015", make: "Ford", model: "F-150", vin: "X" }, sourceDate: "2026-12-20", items: [{ text: "Wiper blades" }] });
  assert.equal(h.kind, "estimate");
  assert.equal(h.concern, "Follow-up on work noted 12/20/2026.");
  assert.deepEqual(h.lines, [{ type: "labor", desc: "Wiper blades", partNo: "", qty: "1.0", price: "" }]);
  assert.equal(h.customer.email, "");
});
