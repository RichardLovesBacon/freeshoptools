// Free Shop Tools: Flat Rate Pay Calculator logic. No DOM code, so it can be unit tested.
//
// A flat rate technician is paid for flagged (book) hours, not hours at work.
// One week:
//   paid flag hours = max(flagged - charged back, guaranteed hours)
//   base pay        = paid flag hours x rate, with an optional higher rate above a step
//   minimum wage    = if base / clock hours is below minimum wage, the shop tops it up
//   overtime        = federal rule for flat rate and piece rate pay:
//                     regular rate = straight pay / hours worked,
//                     premium      = half the regular rate for each hour over 40

export const OT_THRESHOLD = 40;
export const EFFICIENCY_STEPS = [70, 80, 90, 100, 110, 120, 130, 150];

// Sample numbers, to be replaced with your own.
export const EXAMPLE = {
  flatRate: 28,          // $ per flagged hour
  guaranteeHours: 40,    // flag hours paid even in a slow week, 0 if none
  stepHours: 0,          // flag hours per week after which stepRate applies, 0 if none
  stepRate: 0,           // $ per flagged hour above stepHours
  flagHours: 48,         // hours flagged this week
  clockHours: 42,        // hours at work this week
  chargebackHours: 1,    // flag hours taken back for comebacks
  weeksPerYear: 50,
  overtime: true,        // pay the federal overtime premium
  minWage: 7.25,         // federal minimum; many states are higher
  hourlyOffer: 30,       // an hourly wage to compare with, optional
  shopRate: 130,         // the shop's labor rate, optional, for the owner's view
};

export function validate(inp) {
  const issues = [];
  const need = (ok, field, message) => { if (!ok) issues.push({ field, message }); };
  need(inp.flatRate > 0, "flatRate", "Enter the flat rate paid per flag hour.");
  need(inp.clockHours > 0 && inp.clockHours <= 100, "clockHours", "Hours at work should be between 1 and 100 a week.");
  need(inp.flagHours >= 0 && inp.flagHours <= 200, "flagHours", "Flag hours should be between 0 and 200 a week.");
  need(inp.chargebackHours >= 0, "chargebackHours", "Comeback hours can't be negative.");
  need(inp.guaranteeHours >= 0 && inp.guaranteeHours <= 100, "guaranteeHours", "Guaranteed hours should be between 0 and 100 a week.");
  need(inp.stepHours >= 0, "stepHours", "The step can't be negative.");
  need(inp.stepRate >= 0, "stepRate", "The higher rate can't be negative.");
  need(!(inp.stepRate > 0) || inp.stepHours > 0, "stepHours", "Enter the flag hours a week after which the higher rate starts.");
  need(inp.weeksPerYear >= 1 && inp.weeksPerYear <= 52, "weeksPerYear", "Weeks worked should be between 1 and 52.");
  need(inp.minWage >= 0, "minWage", "Minimum wage can't be negative.");
  need(inp.hourlyOffer >= 0, "hourlyOffer", "The hourly wage can't be negative.");
  need(inp.shopRate >= 0, "shopRate", "The labor rate can't be negative.");
  return issues;
}

// Straight-time pay for a number of paid flag hours, before minimum wage and overtime.
export function flagPay(hours, inp) {
  const stepped = inp.stepRate > 0 && inp.stepHours > 0 && hours > inp.stepHours;
  if (!stepped) return hours * inp.flatRate;
  return inp.stepHours * inp.flatRate + (hours - inp.stepHours) * inp.stepRate;
}

// One week of flat rate pay.
export function week(inp, flagHours = inp.flagHours) {
  const clock = inp.clockHours;
  const earnedHours = Math.max(0, flagHours - (inp.chargebackHours || 0));
  const guarantee = inp.guaranteeHours || 0;
  const usedGuarantee = guarantee > earnedHours;
  const paidHours = Math.max(earnedHours, guarantee);
  const flatPay = flagPay(paidHours, inp);
  const minWageTopUp = Math.max(0, (inp.minWage || 0) * clock - flatPay);
  const straightPay = flatPay + minWageTopUp;
  const regularRate = straightPay / clock;
  const otHours = inp.overtime ? Math.max(0, clock - OT_THRESHOLD) : 0;
  const otPremium = 0.5 * regularRate * otHours;
  const total = straightPay + otPremium;
  return {
    flagHours, earnedHours, paidHours, usedGuarantee,
    flatPay, minWageTopUp, straightPay, regularRate, otHours, otPremium, total,
    effectiveHourly: total / clock,
    efficiencyPct: (flagHours / clock) * 100,
  };
}

// Pay for the same hours at an hourly wage. Overtime at time and a half when the toggle is on.
export function hourlyWeek(inp) {
  const clock = inp.clockHours;
  const otHours = inp.overtime ? Math.max(0, clock - OT_THRESHOLD) : 0;
  return inp.hourlyOffer * (clock - otHours) + inp.hourlyOffer * 1.5 * otHours;
}

// Flag hours a week needed for flat rate pay to match a target. Pay only rises with flag
// hours, so a bisection finds it. Null if even 200 flag hours falls short; 0 if the
// guarantee or minimum wage already covers it.
export function flagHoursFor(target, inp) {
  let lo = 0, hi = 200;
  if (week(inp, hi + (inp.chargebackHours || 0)).total < target) return null;
  if (week(inp, 0).total >= target) return 0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (week(inp, mid).total >= target) hi = mid; else lo = mid;
  }
  return hi;
}

export function calculate(inp) {
  const w = week(inp);
  const out = {
    week: w,
    yearly: w.total * inp.weeksPerYear,
    byEfficiency: EFFICIENCY_STEPS.map((pct) => {
      const x = week(inp, (inp.clockHours * pct) / 100);
      return { pct, flagHours: x.flagHours, total: x.total, effectiveHourly: x.effectiveHourly, usedGuarantee: x.usedGuarantee };
    }),
    compare: null,
    shop: null,
  };

  if (inp.hourlyOffer > 0) {
    const hourly = hourlyWeek(inp);
    const breakEvenFlag = flagHoursFor(hourly, inp);
    out.compare = {
      hourlyRate: inp.hourlyOffer,
      hourlyTotal: hourly,
      difference: w.total - hourly,
      yearlyDifference: (w.total - hourly) * inp.weeksPerYear,
      breakEvenFlag,
      breakEvenPct: breakEvenFlag === null ? null : (breakEvenFlag / inp.clockHours) * 100,
    };
  }

  if (inp.shopRate > 0 && w.flagHours > 0) {
    const sales = w.flagHours * inp.shopRate;
    out.shop = {
      laborSales: sales,
      payPerFlagHour: w.total / w.flagHours,
      laborGpPct: ((sales - w.total) / sales) * 100,
    };
  }
  return out;
}

export function money(x, cents = true) {
  if (!Number.isFinite(x)) return "\u2014";
  const sign = x < 0 ? "-" : "";
  const v = Math.abs(x);
  return sign + "$" + v.toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
}

export function hours(x) {
  return (Math.round(x * 10) / 10).toLocaleString("en-US");
}
