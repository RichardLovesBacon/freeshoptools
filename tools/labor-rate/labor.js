// Free Shop Tools: Labor Rate Calculator logic. No DOM code, so it can be unit tested.
//
// Monthly model of a shop:
//   labor sales L = rate x billed hours
//   parts profit  = parts sales P x parts gross profit g
//   costs         = overhead O + technician cost T
//   net profit    = L + P*g - O - T
// Setting net profit to a share n of total sales (L + P) and solving for L:
//   L = (O + T + P*(n - g)) / (1 - n)

export const WEEKS_PER_MONTH = 52 / 12;

// Sample numbers for a three-technician shop, to be replaced with the shop's own.
export const EXAMPLE = {
  techs: 3,
  techWage: 32,          // $ per paid hour
  burdenPct: 20,         // payroll taxes, workers' comp, benefits, as % of wages
  hoursPerWeek: 40,      // paid hours per technician
  billedPct: 85,         // billed hours as % of paid hours
  overhead: {
    rent: 8000,
    utilities: 1500,
    insurance: 2000,
    software: 1000,
    staff: 14000,        // service writers, office, owner's salary
    other: 3500,
  },
  partsSales: 35000,     // $ per month
  partsGpPct: 45,
  netProfitPct: 15,      // target net profit as % of total sales
  currentRate: 95,       // the rate the shop posts today, optional
};

export function sum(values) {
  return Object.values(values).reduce((a, v) => a + (Number(v) || 0), 0);
}

export function validate(inp) {
  const issues = [];
  const need = (ok, field, message) => { if (!ok) issues.push({ field, message }); };
  need(inp.techs > 0, "techs", "Enter at least one technician.");
  need(inp.hoursPerWeek > 0 && inp.hoursPerWeek <= 100, "hoursPerWeek", "Paid hours per week should be between 1 and 100.");
  need(inp.billedPct > 0 && inp.billedPct <= 200, "billedPct", "Billed hours should be between 1% and 200% of paid hours.");
  need(inp.techWage >= 0, "techWage", "Technician pay can't be negative.");
  need(inp.burdenPct >= 0, "burdenPct", "Payroll costs can't be negative.");
  need(inp.partsSales >= 0, "partsSales", "Parts sales can't be negative.");
  need(inp.partsGpPct >= 0 && inp.partsGpPct < 100, "partsGpPct", "Parts gross profit should be between 0% and 99%.");
  need(inp.netProfitPct >= 0 && inp.netProfitPct < 100, "netProfitPct", "Target net profit should be between 0% and 99%.");
  for (const [k, v] of Object.entries(inp.overhead || {})) {
    need(!(Number(v) < 0), `overhead.${k}`, "Overhead amounts can't be negative.");
  }
  return issues;
}

// Labor sales needed for a given net profit share n (0 to 1).
function laborSalesFor(n, overhead, techCost, partsSales, g) {
  return (overhead + techCost + partsSales * (n - g)) / (1 - n);
}

export function calculate(inp) {
  const paidHours = inp.techs * inp.hoursPerWeek * WEEKS_PER_MONTH;
  const billedHours = paidHours * (inp.billedPct / 100);
  const techCost = paidHours * inp.techWage * (1 + inp.burdenPct / 100);
  const overhead = sum(inp.overhead || {});
  const g = inp.partsGpPct / 100;
  const n = inp.netProfitPct / 100;
  const partsProfit = inp.partsSales * g;

  const laborSales = laborSalesFor(n, overhead, techCost, inp.partsSales, g);
  const breakEvenSales = laborSalesFor(0, overhead, techCost, inp.partsSales, g);
  const targetRate = laborSales / billedHours;
  const breakEvenRate = breakEvenSales / billedHours;
  const totalSales = laborSales + inp.partsSales;
  const netProfit = totalSales * n;

  // What each billed hour at the target rate pays for. Parts profit lowers the overhead share.
  const perHour = {
    tech: techCost / billedHours,
    overhead: (overhead - partsProfit) / billedHours,
    profit: (netProfit) / billedHours,
  };

  let current = null;
  const rate = Number(inp.currentRate);
  if (rate > 0) {
    const sales = rate * billedHours;
    const profit = sales + partsProfit - overhead - techCost;
    current = {
      rate,
      laborSales: sales,
      netProfit: profit,
      netProfitPct: (profit / (sales + inp.partsSales)) * 100,
      gapPerHour: targetRate - rate,
      gapPerMonth: (targetRate - rate) * billedHours,
    };
  }

  return {
    paidHours, billedHours, techCost, overhead, partsProfit,
    laborSales, totalSales, netProfit, targetRate, breakEvenRate, perHour, current,
    // Labor gross profit: what's left of labor sales after paying technicians.
    laborGpPct: laborSales > 0 ? ((laborSales - techCost) / laborSales) * 100 : 0,
  };
}

export function money(x, cents = false) {
  if (!Number.isFinite(x)) return "\u2014";
  const sign = x < 0 ? "-" : "";
  const v = Math.abs(x);
  return sign + "$" + v.toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
}
