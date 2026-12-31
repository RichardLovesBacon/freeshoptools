// Renders the icon PNGs and social preview images from the SVG and og.html.
// Run with scripts/make-images.sh. Add a line to IMAGES for each new tool.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PW_MODULE || "playwright");
const BASE = "http://127.0.0.1:8765";

const IMAGES = [
  { out: "assets/img/og-default.png", params: {} },
  { out: "assets/img/og-labor-rate.png", params: {
    title: "Shop Labor Rate Calculator",
    sub: "Find the hourly rate your shop needs to cover costs and hit its profit goal.",
  } },
  { out: "assets/img/og-repair-invoice.png", params: {
    title: "Repair Invoice and Estimate Maker",
    sub: "Estimates, repair orders and invoices for shops and mobile mechanics. Print or save as PDF.",
  } },
  { out: "assets/img/og-flat-rate-pay.png", params: {
    title: "Flat Rate Pay Calculator",
    sub: "What a flat rate tech really earns per hour, and how it compares with hourly pay.",
  } },
  { out: "assets/img/og-markup-margin.png", params: {
    title: "Markup vs Margin Calculator",
    sub: "Convert markup and margin, price for a target gross profit, and see what discounts cost.",
  } },
  { out: "assets/img/og-inspection.png", params: {
    title: "Multi-Point Inspection Form",
    sub: "Good, soon or now on every item, tread and brake readings, and a printout for the customer.",
  } },
  { out: "assets/img/og-follow-ups.png", params: {
    title: "Follow-Up List",
    sub: "Call or text customers about the work they put off, from your inspections and estimates.",
  } },
  { out: "assets/img/og-core-tracker.png", params: {
    title: "Core Charge Tracker",
    sub: "Log every core charge, print return lists, and catch the credits that never came back.",
  } },
  { out: "assets/img/og-shop-kpi.png", params: {
    title: "Shop KPI Calculator",
    sub: "Car count, average repair order, effective labor rate and gross profit, month by month.",
  } },
  { out: "assets/img/og-vin-decoder.png", params: {
    title: "VIN Decoder and Recall Check",
    sub: "Engine code, transmission, drive and plant from any VIN, plus the model's recalls. Scan it with your phone.",
  } },
  { out: "assets/img/og-tire-size.png", params: {
    title: "Tire Size Calculator",
    sub: "Compare sizes, see the speedometer error, find same-height plus sizes and check tire age from the DOT code.",
  } },
  { out: "assets/img/og-shop-board.png", params: {
    title: "Shop Status Board",
    sub: "Every car in the shop and where it stands, with promised times. Put it on the shop TV.",
  } },
  { out: "assets/img/og-oil-sticker.png", params: {
    title: "Oil Change Sticker Printer",
    sub: "Type the mileage and print the next-service window sticker, on a label printer or plain paper.",
  } },
  { out: "assets/img/og-tech-hours.png", params: {
    title: "Tech Hours Log",
    sub: "Flag hours and clock hours for each tech, with weekly productivity, flag pay and monthly totals.",
  } },
  { out: "assets/img/og-tire-quote.png", params: {
    title: "Tire Quote Calculator",
    sub: "Out-the-door tire quotes with install, TPMS, disposal and tax, for up to three tire choices.",
  } },
  { out: "assets/img/og-unit-converter.png", params: {
    title: "Shop Unit Converter",
    sub: "Torque, pressure, temperature, fluids and lengths, plus torque and wrench size charts.",
  } },
  { out: "assets/img/og-comeback-log.png", params: {
    title: "Comeback Tracker",
    sub: "Log each comeback with its cause, tech and cost, and see your comeback rate.",
  } },
  { out: "assets/img/og-shop-forms.png", params: {
    title: "Printable Shop Forms",
    sub: "Work orders, estimates, invoices, check-in sheets, key drops and inspection checklists, with your shop's name.",
  } },
  { out: "assets/img/og-tire-dot-code.png", params: {
    title: "Tire DOT Code Lookup",
    sub: "When the tire was made, how old it is, and the factory that made it, from NHTSA's plant codes.",
  } },
  { out: "assets/img/og-shop-software.png", params: {
    title: "Free Auto Repair Shop Software",
    sub: "Estimates, invoices, inspections, a status board, follow-ups and printable forms. No signup.",
  } },
  { out: "assets/img/og-form-work-order.png", params: {
    title: "Auto Repair Work Order Template",
    sub: "A printable repair order with your shop's name: the 3 Cs, parts, labor and totals.",
  } },
  { out: "assets/img/og-form-estimate.png", params: {
    title: "Auto Repair Estimate Template",
    sub: "A printable estimate with your shop's name: parts, labor, the total and the customer's OK.",
  } },
  { out: "assets/img/og-form-invoice.png", params: {
    title: "Auto Repair Invoice Template",
    sub: "A printable invoice with your shop's name: work performed, parts, labor, paid and balance due.",
  } },
  { out: "assets/img/og-form-authorization.png", params: {
    title: "Auto Repair Authorization Form",
    sub: "The customer's signed OK for the work, with approval limits and a phone approval log.",
  } },
  { out: "assets/img/og-form-check-in.png", params: {
    title: "Vehicle Check-In Sheet",
    sub: "Fuel level, keys, warning lights and a car diagram for marking damage at drop-off.",
  } },
  { out: "assets/img/og-form-key-drop.png", params: {
    title: "After-Hours Key Drop Envelope",
    sub: "Who they are, what's wrong and how to reach them. Letter halves or #10 envelopes.",
  } },
  { out: "assets/img/og-form-inspection.png", params: {
    title: "Vehicle Inspection Checklist",
    sub: "A printable multi-point inspection: good, soon or now, tread, pads, battery and recommended work.",
  } },
  { out: "assets/img/og-form-used-car.png", params: {
    title: "Used Car Inspection Checklist",
    sub: "For pre-purchase inspections: body, frame, engine, road test, scan codes and repairs needed.",
  } },
  { out: "assets/img/og-guides.png", params: {
    title: "Guides for independent repair shops",
    sub: "Pricing, pay and the numbers behind the shop, in plain language.",
  } },
  { out: "assets/img/og-guide-labor-rate.png", params: {
    title: "How much should a shop charge per hour?",
    sub: "Work out your labor rate from your own costs, with a worked example.",
  } },
  { out: "assets/img/og-guide-effective-labor-rate.png", params: {
    title: "Effective labor rate",
    sub: "What you really collect per billed hour, and how to raise it.",
  } },
  { out: "assets/img/og-guide-markup-vs-margin.png", params: {
    title: "Markup vs margin for auto parts",
    sub: "Why a 50% markup is only a 33% gross profit, with a chart.",
  } },
  { out: "assets/img/og-guide-diagnostic-fees.png", params: {
    title: "How to charge for diagnostic time",
    sub: "Pricing diagnosis and explaining it to customers.",
  } },
  { out: "assets/img/og-guide-shop-supplies-fee.png", params: {
    title: "Shop supplies fees",
    sub: "What they cover, how to work them out and how to show them.",
  } },
  { out: "assets/img/og-guide-flat-rate-vs-hourly.png", params: {
    title: "Flat rate vs hourly pay for mechanics",
    sub: "How each works, and what overtime law still requires.",
  } },
  { out: "assets/img/og-guide-core-charges.png", params: {
    title: "How core charges work",
    sub: "Deposits, returns and credits, and how shops lose core money.",
  } },
  { out: "assets/img/og-guide-shop-kpis.png", params: {
    title: "Auto repair shop KPIs",
    sub: "The numbers worth checking every month.",
  } },
  { out: "assets/img/og-guide-estimate.png", params: {
    title: "How to write an auto repair estimate",
    sub: "What goes on it, pricing the lines and getting a clear OK.",
  } },
  { out: "assets/img/og-guide-inspection.png", params: {
    title: "Multi-point inspections",
    sub: "Why every car should get one, and how to show the customer.",
  } },
  { out: "assets/img/og-guide-vin.png", params: {
    title: "How to find and read a VIN",
    sub: "Where it is, what the 17 characters mean, and the model year chart.",
  } },
  { out: "assets/img/og-guide-parts-matrix.png", params: {
    title: "How to build a parts markup matrix",
    sub: "Tiered parts pricing, the margin you really make, and price cliffs.",
  } },
  { out: "assets/img/og-guide-tire-pricing.png", params: {
    title: "How to price tires and tire installation",
    sub: "Tire margin, mount and balance, TPMS kits and disposal, and an out-the-door quote.",
  } },
  { out: "assets/img/og-guide-tire-age.png", params: {
    title: "How old is too old for a tire?",
    sub: "Reading the DOT date code, when to replace, and what to tell customers.",
  } },
  { out: "assets/img/og-guide-warranty.png", params: {
    title: "What warranty should a repair shop offer?",
    sub: "How long, what to cover and leave out, sample wording and handling a claim.",
  } },
  { out: "assets/img/og-guide-customer-parts.png", params: {
    title: "Customer-supplied parts",
    sub: "What they cost your shop, the risks, your options and sample policy wording.",
  } },
  { out: "assets/img/og-guide-three-cs.png", params: {
    title: "The 3 Cs: concern, cause and correction",
    sub: "How to write each one on the repair order, with good and bad examples.",
  } },
  { out: "assets/img/og-guide-starting-a-shop.png", params: {
    title: "Starting an auto repair shop",
    sub: "Registration, insurance, waste rules, equipment and first customers.",
  } },
  { out: "assets/img/og-help.png", params: {
    title: "Help and how-to guides",
    sub: "Step-by-step guides for every tool, written for the shop, not for computer people.",
  } },
  { out: "assets/img/og-markup-matrix.png", params: {
    title: "Parts Markup Matrix",
    sub: "Build your parts pricing tiers and catch price cliffs. Free for repair shops.",
  } },
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  for (const img of IMAGES) {
    await page.goto(`${BASE}/scripts/images/og.html?${new URLSearchParams(img.params)}`);
    await page.screenshot({ path: `/out/${img.out}` });
    console.log("wrote", img.out);
  }
  for (const [size, out] of [[180, "assets/img/apple-touch-icon.png"], [32, "assets/img/favicon-32.png"], [192, "assets/img/icon-192.png"], [512, "assets/img/icon-512.png"]]) {
    const p = await browser.newPage({ viewport: { width: size, height: size } });
    await p.goto(`${BASE}/assets/img/icon.svg`);
    await p.screenshot({ path: `/out/${out}`, omitBackground: true });
    await p.close();
    console.log("wrote", out);
  }
} finally {
  await browser.close();
}
