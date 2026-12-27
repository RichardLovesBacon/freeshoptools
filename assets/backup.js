// Free Shop Tools: backup and restore of everything the tools save in this browser.
// No DOM code, so it can be unit tested. A backup is a JSON file holding the raw saved
// strings of every "fst." key, apart from "fst.meta." keys that describe the backup itself.

export const APP = "Free Shop Tools";
export const FORMAT = 1;
export const PREFIX = "fst.";
export const META_PREFIX = "fst.meta.";
export const LAST_BACKUP_KEY = "fst.meta.lastBackup";

const isDataKey = (k) => k.startsWith(PREFIX) && !k.startsWith(META_PREFIX);

// storage is anything shaped like localStorage: length, key(i), getItem, setItem, removeItem.
export function dataKeys(storage) {
  const keys = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k !== null && isDataKey(k)) keys.push(k);
  }
  return keys.sort();
}

export function buildBackup(storage, now = new Date()) {
  const data = {};
  for (const k of dataKeys(storage)) data[k] = storage.getItem(k);
  return { app: APP, format: FORMAT, exported: now.toISOString(), data };
}

export function backupFileName(now = new Date()) {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `free-shop-tools-backup-${d}.json`;
}

// Returns { backup } or { error } with a message for the person restoring.
export function parseBackup(text) {
  let b;
  try {
    b = JSON.parse(text);
  } catch {
    return { error: "That file isn't a Free Shop Tools backup. It couldn't be read." };
  }
  if (!b || typeof b !== "object" || b.app !== APP || typeof b.data !== "object" || b.data === null) {
    return { error: "That file isn't a Free Shop Tools backup." };
  }
  if (b.format > FORMAT) {
    return { error: "That backup was made by a newer version of these tools. Reload the page and try again." };
  }
  for (const [k, v] of Object.entries(b.data)) {
    if (!isDataKey(k) || typeof v !== "string") return { error: "That backup file is damaged." };
  }
  return { backup: b };
}

// Replace this browser's saved tool data with a backup's. Returns the number of items restored.
export function applyBackup(storage, backup) {
  for (const k of dataKeys(storage)) storage.removeItem(k);
  const entries = Object.entries(backup.data);
  for (const [k, v] of entries) storage.setItem(k, v);
  return entries.length;
}

// "today", "yesterday", "3 days ago" or "never", from an ISO time.
export function sinceText(iso, now = new Date()) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "never";
  const day = (d) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  const days = day(now) - day(new Date(t));
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}
