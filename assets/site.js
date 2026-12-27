// Free Shop Tools: shared page code. Makes the site work offline and adds backup and
// restore to the footer of every page.
import { buildBackup, backupFileName, parseBackup, applyBackup, dataKeys, sinceText, LAST_BACKUP_KEY } from "./backup.js";

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("/sw.js").catch(() => { /* offline use is a bonus */ });
}

function storage() {
  try {
    localStorage.getItem("fst.meta.probe");
    return localStorage;
  } catch {
    return null; // storage blocked, e.g. some private modes
  }
}

function addBackupBar() {
  const footer = document.querySelector(".site-footer .wrap");
  const store = storage();
  if (!footer || !store) return;

  const bar = document.createElement("div");
  bar.className = "backup-bar";
  bar.innerHTML = `
    <p><b>Your data stays in this browser.</b> Clearing your browsing data deletes it, so keep a backup.
      <span class="backup-last"></span></p>
    <div class="actions">
      <button class="btn btn-small" type="button" data-backup="download">Download a backup</button>
      <button class="btn btn-small btn-quiet" type="button" data-backup="restore">Restore a backup</button>
      <input type="file" accept=".json,application/json" hidden>
    </div>
    <p class="backup-msg" role="status"></p>`;
  footer.prepend(bar);

  const last = bar.querySelector(".backup-last");
  const msg = bar.querySelector(".backup-msg");
  const file = bar.querySelector("input[type=file]");
  const showLast = () => { last.textContent = `Last backup: ${sinceText(store.getItem(LAST_BACKUP_KEY))}.`; };
  showLast();

  bar.querySelector('[data-backup="download"]').addEventListener("click", () => {
    const backup = buildBackup(store);
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = backupFileName();
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    store.setItem(LAST_BACKUP_KEY, backup.exported);
    showLast();
    const n = Object.keys(backup.data).length;
    msg.textContent = n ? `Saved ${n} item${n === 1 ? "" : "s"} from every tool. Keep the file somewhere safe.` : "Nothing is saved yet, so the backup is empty.";
    // Ask the browser not to clear this site's storage on its own. Some browsers decide silently.
    navigator.storage?.persist?.().catch(() => {});
  });

  bar.querySelector('[data-backup="restore"]').addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files[0];
    file.value = "";
    if (!f) return;
    const { backup, error } = parseBackup(await f.text());
    if (error) {
      msg.textContent = error;
      return;
    }
    const when = new Date(backup.exported).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
    const replacing = dataKeys(store).length;
    const question = `Restore the backup from ${when}?` +
      (replacing ? " It replaces what every tool has saved in this browser now." : "");
    if (!confirm(question)) return;
    applyBackup(store, backup);
    location.reload();
  });
}

addBackupBar();
