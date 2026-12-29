// Free Shop Tools: a small IndexedDB store for records that outgrow localStorage, such as
// saved jobs, inspections, cores and follow-ups. One database, "fst", with one object store per kind of record,
// keyed by "id". assets/backup.js includes every store listed in STORES. Adding a store means
// raising DB_VERSION.

export const DB_NAME = "fst";
export const DB_VERSION = 4;
export const STORES = ["jobs", "inspections", "cores", "followups"];

let opening = null;

export function openDb() {
  if (!("indexedDB" in globalThis)) return Promise.reject(new Error("IndexedDB is not available"));
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: "id" });
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab is opening a newer version: let it, and reopen on the next use.
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    req.onerror = () => { opening = null; reject(req.error); };
    req.onblocked = () => { opening = null; reject(new Error("The database is open in another tab with an older version. Close other tabs and reload.")); };
  });
  return opening;
}

function run(store, mode, fn) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const result = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(result?.result ?? result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export const getAll = (store) => run(store, "readonly", (s) => s.getAll());
export const put = (store, record) => run(store, "readwrite", (s) => { s.put(record); });
export const remove = (store, id) => run(store, "readwrite", (s) => { s.delete(id); });

// Replace everything in a store, used by restore.
export const replaceAll = (store, records) => run(store, "readwrite", (s) => {
  s.clear();
  for (const r of records) s.put(r);
});
