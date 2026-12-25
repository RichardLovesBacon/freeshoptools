// Free Shop Tools: Markup vs Margin Calculator logic. No DOM code, so it can be unit tested.
//
//   markup     = (price - cost) / cost        a share of what you paid
//   margin     = (price - cost) / price       a share of what you charge (gross profit %)
//   multiplier = price / cost
// So markup m and margin g (as fractions) convert as g = m / (1 + m) and m = g / (1 - g).

export const MARKUP_STEPS = [10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 150, 200, 300];
export const MARGIN_STEPS = [10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75];

export const EXAMPLE = {
  cost: 100,
  markupPct: 50,
  discount: { marginPct: 40, discountPct: 10 },
};

export const markupToMargin = (m) => (m / (100 + m)) * 100;
export const marginToMarkup = (g) => (g < 100 ? (g / (100 - g)) * 100 : Infinity);

// Everything about one sale from its cost and price.
export function fromCostPrice(cost, price) {
  const profit = price - cost;
  return {
    cost, price, profit,
    markupPct: cost > 0 ? (profit / cost) * 100 : NaN,
    marginPct: price > 0 ? (profit / price) * 100 : NaN,
    multiplier: cost > 0 ? price / cost : NaN,
  };
}

// Price from cost and one known figure. kind is "price", "markup", "margin" or "multiplier".
export function priceFrom(cost, kind, value) {
  switch (kind) {
    case "price": return value;
    case "markup": return cost * (1 + value / 100);
    case "margin": return value < 100 ? cost / (1 - value / 100) : NaN;
    case "multiplier": return cost * value;
    default: throw new Error(`unknown kind ${kind}`);
  }
}

export function solve(cost, kind, value) {
  return fromCostPrice(cost, priceFrom(cost, kind, value));
}

export function validate(cost, kind, value) {
  if (!(cost > 0)) return { field: "cost", message: "Enter what the part or job costs you." };
  if (!Number.isFinite(value)) return { field: kind, message: "Enter a number." };
  if (kind === "margin" && value >= 100) return { field: kind, message: "Margin has to be below 100%. At 100% the part would have cost nothing." };
  if (kind === "price" && value <= 0) return { field: kind, message: "Enter a price above zero." };
  if (kind === "multiplier" && value <= 0) return { field: kind, message: "Enter a multiplier above zero." };
  if (kind === "markup" && value <= -100) return { field: kind, message: "Markup can't be -100% or less." };
  return null;
}

// What a discount off the selling price does to gross profit.
//   g = margin before, d = discount, both as fractions of the original price.
//   new margin             = (g - d) / (1 - d)
//   profit per sale falls  from g to g - d (per dollar of original price)
//   sales needed to make up the profit = g / (g - d) - 1
export function discountImpact(marginPct, discountPct) {
  const g = marginPct / 100, d = discountPct / 100;
  const per100Before = g * 100;
  const per100After = (g - d) * 100;
  const losing = d >= g;
  return {
    newMarginPct: d < 1 ? ((g - d) / (1 - d)) * 100 : NaN,
    per100Before,
    per100After,
    profitDropPct: g > 0 ? (d / g) * 100 : NaN,
    extraSalesPct: losing ? null : (g / (g - d) - 1) * 100,
    losing,
  };
}

export function validateDiscount(marginPct, discountPct) {
  const issues = [];
  if (!(marginPct > 0 && marginPct < 100)) issues.push({ field: "d-margin", message: "Margin should be between 0% and 100%." });
  if (!(discountPct >= 0 && discountPct < 100)) issues.push({ field: "d-discount", message: "Discount should be between 0% and 100%." });
  return issues;
}

// Short number text for inputs and tables: up to `places` decimals, trailing zeros dropped.
export function trim(x, places = 1) {
  if (!Number.isFinite(x)) return "";
  return String(Number(x.toFixed(places)));
}

export function money(x) {
  if (!Number.isFinite(x)) return "\u2014";
  const sign = x < 0 ? "-" : "";
  return sign + "$" + Math.abs(x).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
