// Free Shop Tools service worker: keeps the tools working without a connection.
// Pages and files come from the network when it answers quickly, and from the cache
// otherwise. Every successful fetch refreshes the cache, so updates arrive on the next visit.
// tests/site.test.mjs checks that every page and script is listed in PRECACHE.

const CACHE = "fst-v26";
const NETWORK_TIMEOUT_MS = 3000;

const PRECACHE = [
  "/",
  "/404.html",
  "/assets/site.css",
  "/assets/site.js",
  "/assets/backup.js",
  "/assets/db.js",
  "/assets/home.js",
  "/assets/img/icon.svg",
  "/assets/img/favicon-32.png",
  "/assets/img/apple-touch-icon.png",
  "/assets/img/icon-192.png",
  "/assets/img/icon-512.png",
  "/manifest.webmanifest",
  "/guides/",
  "/free-auto-repair-shop-software/",
  "/guides/auto-repair-labor-rate/",
  "/guides/effective-labor-rate/",
  "/guides/markup-vs-margin/",
  "/guides/diagnostic-fees/",
  "/guides/shop-supplies-fee/",
  "/guides/flat-rate-vs-hourly/",
  "/guides/core-charges/",
  "/guides/shop-kpis/",
  "/guides/auto-repair-estimate/",
  "/guides/multi-point-inspection/",
  "/guides/how-to-read-a-vin/",
  "/guides/parts-markup-matrix/",
  "/guides/starting-an-auto-repair-shop/",
  "/guides/three-cs-concern-cause-correction/",
  "/guides/how-to-price-tires/",
  "/guides/tire-age/",
  "/guides/auto-repair-warranty/",
  "/guides/customer-supplied-parts/",
  "/help/",
  "/help/core-tracker/",
  "/help/follow-ups/",
  "/help/flat-rate-pay/",
  "/help/inspection/",
  "/help/labor-rate/",
  "/help/markup-margin/",
  "/help/markup-matrix/",
  "/help/repair-invoice/",
  "/help/shop-kpi/",
  "/help/shop-board/",
  "/help/oil-change-sticker/",
  "/help/tech-hours/",
  "/help/tire-quote/",
  "/help/unit-converter/",
  "/help/comeback-log/",
  "/help/shop-forms/",
  "/assets/img/help/backup-bar.png",
  "/assets/img/help/board-columns.png",
  "/assets/img/help/board-add.png",
  "/assets/img/help/board-tv.png",
  "/assets/img/help/sticker-print.png",
  "/assets/img/help/sticker-setup.png",
  "/assets/img/help/hours-day.png",
  "/assets/img/help/hours-week.png",
  "/assets/img/help/quote-tires.png",
  "/assets/img/help/quote-install.png",
  "/assets/img/help/quote-result.png",
  "/assets/img/help/units-torque.png",
  "/assets/img/help/comebacks-totals.png",
  "/assets/img/help/comebacks-form.png",
  "/assets/img/help/forms-authorization.png",
  "/assets/img/help/forms-checkin.png",
  "/assets/img/help/forms-keydrop.png",
  "/assets/img/help/forms-inspection.png",
  "/assets/img/help/forms-workorder.png",
  "/assets/img/help/cores-list.png",
  "/assets/img/help/cores-add.png",
  "/assets/img/help/cores-return.png",
  "/assets/img/help/cores-tiles.png",
  "/assets/img/help/flat-rate-results.png",
  "/assets/img/help/inspection-estimate.png",
  "/assets/img/help/inspection-items.png",
  "/assets/img/help/inspection-print.png",
  "/assets/img/help/inspection-readings.png",
  "/assets/img/help/inspection-summary.png",
  "/assets/img/help/invoice-jobs.png",
  "/assets/img/help/invoice-toolbar.png",
  "/assets/img/help/invoice-vin.png",
  "/assets/img/help/labor-results.png",
  "/assets/img/help/margin-convert.png",
  "/assets/img/help/margin-discount.png",
  "/assets/img/help/matrix-check.png",
  "/assets/img/help/matrix-tiers.png",
  "/tools/follow-ups/",
  "/tools/follow-ups/app.js",
  "/tools/follow-ups/followups.js",
  "/tools/core-tracker/",
  "/tools/core-tracker/app.js",
  "/tools/core-tracker/cores.js",
  "/tools/flat-rate-pay/",
  "/tools/flat-rate-pay/app.js",
  "/tools/flat-rate-pay/pay.js",
  "/tools/inspection/",
  "/tools/inspection/app.js",
  "/tools/inspection/inspect.js",
  "/tools/labor-rate/",
  "/tools/labor-rate/app.js",
  "/tools/labor-rate/labor.js",
  "/tools/shop-kpi/",
  "/tools/shop-kpi/app.js",
  "/tools/shop-kpi/kpi.js",
  "/tools/vin-decoder/",
  "/tools/vin-decoder/app.js",
  "/tools/vin-decoder/decode.js",
  "/tools/tire-size/",
  "/tools/tire-size/app.js",
  "/tools/tire-size/tire.js",
  "/tools/tire-dot-code/",
  "/tools/tire-dot-code/app.js",
  "/tools/tire-dot-code/dot.js",
  "/tools/tire-dot-code/plants.json",
  "/tools/shop-board/",
  "/tools/shop-board/app.js",
  "/tools/shop-board/board.js",
  "/tools/oil-change-sticker/",
  "/tools/oil-change-sticker/app.js",
  "/tools/oil-change-sticker/sticker.js",
  "/tools/tech-hours/",
  "/tools/tech-hours/app.js",
  "/tools/tech-hours/hours.js",
  "/tools/tire-quote/",
  "/tools/tire-quote/app.js",
  "/tools/tire-quote/quote.js",
  "/tools/unit-converter/",
  "/tools/unit-converter/app.js",
  "/tools/unit-converter/units.js",
  "/tools/comeback-log/",
  "/tools/comeback-log/app.js",
  "/tools/comeback-log/comebacks.js",
  "/tools/shop-forms/",
  "/tools/shop-forms/work-order-template/",
  "/tools/shop-forms/auto-repair-estimate-template/",
  "/tools/shop-forms/auto-repair-invoice-template/",
  "/tools/shop-forms/repair-authorization-form/",
  "/tools/shop-forms/vehicle-check-in-sheet/",
  "/tools/shop-forms/key-drop-envelope/",
  "/tools/shop-forms/vehicle-inspection-checklist/",
  "/tools/shop-forms/used-car-inspection-checklist/",
  "/tools/shop-forms/app.js",
  "/tools/shop-forms/forms.js",
  "/tools/markup-margin/",
  "/tools/markup-margin/app.js",
  "/tools/markup-margin/margin.js",
  "/tools/markup-matrix/",
  "/tools/markup-matrix/app.js",
  "/tools/markup-matrix/matrix.js",
  "/tools/repair-invoice/",
  "/tools/repair-invoice/app.js",
  "/tools/repair-invoice/canned.js",
  "/tools/repair-invoice/canned-ui.js",
  "/tools/repair-invoice/doc.js",
  "/tools/repair-invoice/jobs.js",
  "/tools/repair-invoice/vin.js",
  "/tools/repair-invoice/vin-scan.js",
  "/tools/repair-invoice/vin-ui.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Only this site's own files. Lookups to other sites (such as the vehicle database) go straight out.
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  const fromNetwork = fetch(req).then((res) => {
    if (res.ok && res.type === "basic") cache.put(req, res.clone());
    return res;
  });
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS));
  try {
    const res = await Promise.race([fromNetwork, timeout]);
    if (res) return res;
  } catch { /* offline: fall through to the cache */ }
  const cached = await cache.match(req, { ignoreSearch: true });
  if (cached) return cached;
  try {
    return await fromNetwork;
  } catch {
    if (req.mode === "navigate") return (await cache.match("/404.html")) || Response.error();
    return Response.error();
  }
}
