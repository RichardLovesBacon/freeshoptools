# Free Shop Tools

Free, open source tools for independent repair shop owners, served at freeshoptools.com.
Plain HTML, CSS and JavaScript with no build step and no tracking. Every tool runs in the
browser, and nothing a shop enters is sent anywhere.

## Tools

- `tools/markup-matrix/` builds a parts markup matrix: tiers by part cost, multiplier,
  markup and gross profit side by side, price cliff warnings with optional smoothing, a
  price checker, CSV export, printing and a shareable link. The pricing logic is in
  `matrix.js` and has no page code, so it can be tested on its own.
- `tools/labor-rate/` works out the labor rate a shop needs and its break-even rate.
- `tools/repair-invoice/` writes estimates, repair orders and invoices. A VIN can be scanned
  from a photo on the device (`vin-scan.js`, barcode first, then OCR; libraries in
  `assets/vendor/`, see its README). Every document is
  kept in a searchable job history in IndexedDB (`jobs.js`, `assets/db.js`), an estimate
  can be turned into its invoice, canned jobs (`canned.js`, `canned-ui.js`, kept in
  localStorage `fst.cannedJobs.v1`) add a saved set of lines in one tap, and a VIN fills in the vehicle and lists recalls from
  NHTSA's public APIs (`vin.js`). The VIN, or the year, make and model, is the only thing
  any tool sends off the device.
- `tools/vin-decoder/` decodes a VIN into a full spec sheet from NHTSA vPIC (`decode.js`),
  explains each part of the VIN, lists the model's recalls, and checks recalls by year, make
  and model without a VIN. It reuses the invoice maker's `vin.js`, `vin-ui.js` and `vin-scan.js`,
  keeps recent lookups in localStorage `fst.vinDecoder.v1`, and hands the vehicle to the
  invoice maker or the inspection form through `fst.meta.handoff`.
- `tools/tire-size/` compares two tire sizes (diameter, width, sidewall, revs per mile,
  speedometer error), lists same-height sizes on other wheel diameters, reads load index and
  speed rating, and works out tire age from the DOT date code (`tire.js`). Sizes save in
  localStorage `fst.tireSize.v1`, and `?a=` / `?b=` links open a comparison.
- `tools/tire-dot-code/` decodes a tire's DOT code (TIN): the plant code against NHTSA's lists of
  tire plants (`plants.json`) and retreaders (`retreaders.json`, fetched only when needed), the
  manufacturer's code, and the week and year (`dot.js`, rules from 49 CFR 574.5). Refresh the
  plant lists with `scripts/tire-plants.mjs`. `?dot=` opens a code; the last one saves in
  localStorage `fst.tireDot.v1`.
- `tools/shop-board/` is a status board of the cars in the shop (checked in, being worked on,
  waiting on approval or parts, ready for pickup), with promised times, time in each status
  and a `?tv=1` view for a TV. Cars are kept in localStorage `fst.shopBoard.v1`, so a second
  window on the same computer follows along through `storage` events (`board.js`).
- `tools/oil-change-sticker/` prints next-service window stickers at the label's real size,
  on a label printer (one per page, `@page` sized to the label) or a letter sheet to cut out
  (`sticker.js`). The setup is kept in localStorage `fst.oilSticker.v1`.
- `tools/tech-hours/` logs each tech's flag hours and clock hours by day, with weekly
  productivity, flag pay and overtime notes, and monthly totals for the KPI calculator
  (`hours.js`, localStorage `fst.techHours.v1`).
- `tools/tire-quote/` prices tires out the door for up to three choices: install lines per
  tire or per job, taxed or not, tire gross profit and whether the labor earns the shop's rate.
  It copies a text quote or hands the lines to the invoice maker through `fst.meta.handoff`
  (`quote.js`, localStorage `fst.tireQuote.v1`). Its example is the tire pricing guide's.
- `tools/unit-converter/` converts torque, pressure, temperature, fluids, engine size,
  lengths (with inch fractions), distance, speed, fuel economy and weight, with printable
  torque and wrench size charts (`units.js`). Nothing is saved.
- `tools/comeback-log/` logs comebacks with their cause, tech and cost to fix, and shows the
  comeback rate and totals by cause and tech (`comebacks.js`, localStorage `fst.comebacks.v1`).
- `free-auto-repair-shop-software/` describes the whole site as free shop software: what's included,
  how the tools fit together, and what it doesn't do yet. Keep it in step when tools are added.
- `tools/shop-forms/` prints blank forms with the shop's name, one page per form: a work order,
  an estimate, an invoice, a repair authorization, a vehicle check-in sheet with a damage
  drawing, an after-hours key drop envelope, a multi-point inspection checklist (it uses the
  inspection tool's saved checklist and limits) and a used car inspection checklist
  (`forms.js`, localStorage `fst.shopForms.v1`).
  Each form page sets its form with `main[data-form]`.
- `tools/inspection/` is a multi-point inspection form: Good, Soon or Now on each item,
  tread, brake pad and battery readings that mark themselves against the shop's limits, a
  one-page printout, saved inspections in IndexedDB and an editable checklist. "Make an
  estimate from this" leaves the flagged items in `fst.meta.handoff` and opens the invoice
  maker, which turns them into a new estimate. The logic is in `inspect.js`; the VIN
  buttons are shared with the invoice maker through `tools/repair-invoice/vin-ui.js`.
- `tools/follow-ups/` is a call list for work customers put off. It reads the saved
  inspections and jobs (never changing them) and suggests a follow-up for each inspection's
  Soon and Now items that no later invoice shows were done, and for each estimate that was
  not approved or only partly approved. Each follow-up has call, text and email links
  (`tel:`, `sms:` and `mailto:`, with a message from a template the shop can edit), a
  contact log, Booked / Done / Not interested, snoozing, and "Start an estimate", which
  hands it to the invoice maker through `fst.meta.handoff`. Follow-ups are kept in IndexedDB;
  the logic is in `followups.js`.
- `tools/core-tracker/` tracks core charges from purchase to credit: statuses, overdue
  flags against a return window the shop sets, totals for money waiting and money lost,
  printable return lists by supplier and CSV export. Cores are kept in IndexedDB; the logic
  is in `cores.js`.
- `tools/flat-rate-pay/` works out a flat rate technician's pay, with overtime, guarantees
  and comebacks, against an hourly wage.
- `tools/markup-margin/` converts markup, margin and multiplier and shows what a discount
  costs.
- `tools/shop-kpi/` is a monthly scorecard: car count, average repair order, effective
  labor rate, labor, parts and total gross profit, tech productivity and net profit, checked
  against targets the shop sets and against the month before. Each month is kept in
  localStorage (`fst.shopKpi.v1`) and can be exported as CSV. The logic is in `kpi.js`.

## Guides

`guides/` holds plain-language articles for shop owners (writing estimates, inspections,
reading a VIN, labor rate, effective labor rate, markup vs margin, building a parts matrix,
diagnostic and shop supplies fees, flat rate pay, core charges, KPIs, starting a shop). Each
has a short answer at the top, a worked example whose numbers match the tool it links to,
and related guides. Tool pages link to their guides at the end of their explanations, and
the home page lists them all.

## Run locally

ES modules need a web server, so opening the file directly won't work:

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

## Tests

```bash
./scripts/test.sh    # unit tests, run in the Playwright Docker image, which ships Node
```

## Images

Icons and social preview images are generated from `assets/img/icon.svg` and
`scripts/images/og.html`. Add a line to `scripts/images/render.mjs` for each new tool, then:

```bash
./scripts/make-images.sh
```

## Layout

The tools a shop uses all day (the invoice maker, the inspection form, the follow-up list
and the core tracker)
come first on the home page, full width, each with a status line from `assets/home.js`.
They are also in the bar under every page's header, so staff can switch between them in one
tap, and they are the installed app's shortcuts in `manifest.webmanifest`. The monthly KPI
calculator and the calculators that get set up once sit in a grid below. Every page has the
same header; copy it from an existing page and mark the current tool with
`aria-current="page"`.

## Adding a tool

Put it in `tools/<name>/index.html`, add its URL to `sitemap.xml`, and give it a title,
description, canonical link, social image and structured data. Include the manifest link
and `/assets/site.js` like the other pages, and list the page and its scripts in `PRECACHE`
in `sw.js` so the tool works offline. `tests/site.test.mjs` fails until all of those are in
place.

## Help pages

`help/` has a how-to guide for each tool plus a general page on saving, backups, installing
and printing, written for people in the shop rather than for developers: short numbered
steps, plain words, real screenshots. When a tool's buttons or labels change, update its
guide and rerun `scripts/make-images.sh`, which retakes the screenshots in
`assets/img/help/` (see `scripts/images/help-shots.mjs`). The browser tests check that
every help image loads and every link and section jump on the help pages works.

## Offline use and backups

`sw.js` caches every page so the tools open without a connection, and the site can be
installed from the browser. `assets/site.js` adds a backup bar to every footer: it downloads
everything the tools have saved in this browser as one JSON file and restores it later.
Tools keep their data in localStorage under keys starting with `fst.`, which is what the
backup picks up, apart from `fst.meta.` keys. Saved jobs, inspections, cores and follow-ups live in IndexedDB
(`assets/db.js`); every store listed there goes into the backup too. Adding a store means
raising `DB_VERSION`.

## Deploy

The site is served by GitHub Pages from the main branch at https://freeshoptools.com.
Pushing to main deploys it, so run the tests first. Any static host works too.

## Contributing

Ideas, bug reports and fixes are welcome: open an issue or a pull request at
https://github.com/RichardLovesBacon/freeshoptools.

## Support

The tools are free and always will be. If they help your shop, you can [chip in on Ko-fi](https://ko-fi.com/richardlovesbacon) or [sponsor it on GitHub](https://github.com/sponsors/RichardLovesBacon).

## License

MIT. See LICENSE.
