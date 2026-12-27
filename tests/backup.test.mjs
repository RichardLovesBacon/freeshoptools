import test from "node:test";
import assert from "node:assert/strict";
import {
  APP, FORMAT, LAST_BACKUP_KEY, dataKeys, buildBackup, backupFileName, parseBackup, applyBackup, sinceText, contentsText,
} from "../assets/backup.js";

// A small stand-in for localStorage.
function fakeStorage(items = {}) {
  const m = new Map(Object.entries(items));
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    dump: () => Object.fromEntries(m),
  };
}

const SAVED = {
  "fst.laborRate.v1": '{"techs":3}',
  "fst.repairInvoice.v1": '{"number":1001}',
  [LAST_BACKUP_KEY]: "2026-12-01T10:00:00.000Z",
  "other.site": "not ours",
};

test("only tool data goes in a backup", () => {
  const s = fakeStorage(SAVED);
  assert.deepStrictEqual(dataKeys(s), ["fst.laborRate.v1", "fst.repairInvoice.v1"]);
  const b = buildBackup(s, new Date("2026-12-27T15:00:00Z"));
  assert.strictEqual(b.app, APP);
  assert.strictEqual(b.format, FORMAT);
  assert.strictEqual(b.exported, "2026-12-27T15:00:00.000Z");
  assert.deepStrictEqual(b.data, { "fst.laborRate.v1": '{"techs":3}', "fst.repairInvoice.v1": '{"number":1001}' });
});

test("backup survives a round trip and replaces what was there", () => {
  const backup = buildBackup(fakeStorage(SAVED));
  const target = fakeStorage({ "fst.markupMatrix.v1": "old", "fst.laborRate.v1": "old", "other.site": "keep", [LAST_BACKUP_KEY]: "x" });
  const { backup: parsed, error } = parseBackup(JSON.stringify(backup));
  assert.strictEqual(error, undefined);
  assert.strictEqual(applyBackup(target, parsed), 2);
  assert.deepStrictEqual(target.dump(), {
    "fst.laborRate.v1": '{"techs":3}',
    "fst.repairInvoice.v1": '{"number":1001}',
    "other.site": "keep",
    [LAST_BACKUP_KEY]: "x",
  });
});

test("bad files are refused with a message", () => {
  assert.match(parseBackup("not json").error, /couldn't be read/);
  assert.match(parseBackup('{"app":"Something else","data":{}}').error, /isn't a Free Shop Tools backup/);
  assert.match(parseBackup(JSON.stringify({ app: APP, format: FORMAT + 1, data: {} })).error, /newer version/);
  assert.match(parseBackup(JSON.stringify({ app: APP, format: 1, data: { "evil.key": "x" } })).error, /damaged/);
  assert.match(parseBackup(JSON.stringify({ app: APP, format: 1, data: { "fst.a": 5 } })).error, /damaged/);
  assert.match(parseBackup(JSON.stringify({ app: APP, format: 1, data: { [LAST_BACKUP_KEY]: "x" } })).error, /damaged/);
});

test("file name uses the local date", () => {
  assert.strictEqual(backupFileName(new Date(2026, 0, 5, 9)), "free-shop-tools-backup-2026-01-05.json");
});

test("time since the last backup", () => {
  const now = new Date(2026, 11, 27, 15);
  assert.strictEqual(sinceText(null, now), "never");
  assert.strictEqual(sinceText("garbage", now), "never");
  assert.strictEqual(sinceText(new Date(2026, 11, 27, 8).toISOString(), now), "today");
  assert.strictEqual(sinceText(new Date(2026, 11, 26, 23).toISOString(), now), "yesterday");
  assert.strictEqual(sinceText(new Date(2026, 11, 20, 12).toISOString(), now), "7 days ago");
});

test("saved jobs travel in the backup", () => {
  const jobs = [{ id: "j1", number: "1001" }];
  const b = buildBackup(fakeStorage(SAVED), new Date(), { jobs });
  const { backup, error } = parseBackup(JSON.stringify(b));
  assert.strictEqual(error, undefined);
  assert.deepStrictEqual(backup.stores.jobs, jobs);
  assert.strictEqual(contentsText(backup), "2 items and 1 saved job");
  assert.strictEqual(contentsText({ data: {}, stores: { jobs: [], inspections: [{ id: "a" }, { id: "b" }] } }), "0 items and 2 inspections");
  assert.strictEqual(contentsText({ data: { a: "1" }, stores: { jobs: [{ id: "j" }], inspections: [{ id: "a" }] } }), "1 item, 1 saved job and 1 inspection");
  assert.strictEqual(contentsText({ data: {}, stores: { cores: [{ id: "c" }] } }), "0 items and 1 core");
  // Older backups without stores still restore.
  assert.deepStrictEqual(parseBackup(JSON.stringify({ app: APP, format: 1, data: {} })).backup.stores, {});
  assert.match(parseBackup(JSON.stringify({ ...b, stores: { jobs: [{ number: "no id" }] } })).error, /damaged/);
  assert.match(parseBackup(JSON.stringify({ ...b, stores: { secrets: [] } })).error, /damaged/);
});
