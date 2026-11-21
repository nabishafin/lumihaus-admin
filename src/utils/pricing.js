// Copy of the backend price formula (lumihauns-backend-/src/utils/pricing.js). Keep the copies in
// sync: the storefront calculator, this console and the server must give the same price.
// One pricing formula for the whole store (catalog prices, the storefront pre-order calculator and
// the admin freight calculator use the same steps; keep the copies in the two apps in sync).
//
//   product cost   = euro price × EUR→BDT rate
//   shipping weight = contents in g × 1.1 (bottle/tube) + packaging grams
//   cargo          = shipping weight in kg × cargo cost per kg
//   landed cost    = (product cost + cargo) × (1 + customs %) + other cost per item
//   selling price  = landed cost × (1 + margin %), rounded UP to the nearest `roundTo` taka
//
// The defaults reproduce the prices the catalog was first imported with
// (((EUR × 132) + (shipping g × 1.35)) × 1.25, rounded up to 10) once the rate is 132.

export const pricingDefaults = Object.freeze({
  cargoPerKg: 1350,
  packagingGrams: 40,
  customsPercent: 0,
  otherCostPerItem: 0,
  marginPercent: 25,
  roundTo: 10
});

export const CONTAINER_FACTOR = 1.1;

// Float noise (e.g. 1439.9999999) must not push a price over a rounding step.
const clean = (value) => Math.round(value * 1e6) / 1e6;

/** Grams from a size label like "150 ml", "1,5 l", "50g", "0.2 kg" or "2 x 15 ml"; null when unknown. */
export function parseGrams(label) {
  const text = String(label ?? '').replace(/(\d),(\d)/g, '$1.$2');
  const match = text.match(/(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*(ml|g|kg|l)\b/i);
  if (!match) return null;
  const count = match[1] ? Number(match[1]) : 1; // multipacks like "2 x 15 ml"
  const value = Number(match[2]);
  if (!Number.isFinite(value) || value <= 0 || !(count > 0)) return null;
  const unit = match[3].toLowerCase();
  return count * (unit === 'l' || unit === 'kg' ? value * 1000 : value);
}

/** The store's pricing settings with every missing or invalid value filled from the defaults. */
export function resolvePricing(pricing = {}) {
  const resolved = { ...pricingDefaults };
  for (const key of Object.keys(pricingDefaults)) {
    const value = Number(pricing?.[key]);
    if (pricing?.[key] !== undefined && pricing?.[key] !== null && pricing?.[key] !== '' && Number.isFinite(value) && value >= 0) {
      resolved[key] = value;
    }
  }
  if (resolved.roundTo < 1) resolved.roundTo = 1;
  return resolved;
}

/**
 * Breaks a price down step by step. Returns null when the euro price, weight or rate is missing.
 * All money values are in taka; `landedCost` is what the item costs you, `price` what you sell it for.
 */
export function calculatePrice({ euro, grams, rate, pricing }) {
  const eur = Number(euro);
  const g = Number(grams);
  const r = Number(rate);
  if (!(eur > 0) || !(g > 0) || !(r > 0)) return null;
  const p = resolvePricing(pricing);

  const productCost = eur * r;
  const shippingGrams = g * CONTAINER_FACTOR + p.packagingGrams;
  const cargo = (shippingGrams / 1000) * p.cargoPerKg;
  const customs = (productCost + cargo) * (p.customsPercent / 100);
  const landedCost = clean(productCost + cargo + customs + p.otherCostPerItem);
  const price = Math.ceil(clean((landedCost * (1 + p.marginPercent / 100)) / p.roundTo)) * p.roundTo;

  return {
    productCost: Math.round(productCost),
    shippingGrams: Math.round(shippingGrams),
    cargo: Math.round(cargo),
    customs: Math.round(customs),
    otherCost: Math.round(p.otherCostPerItem),
    landedCost: Math.round(landedCost),
    price,
    profit: Math.round(price - landedCost)
  };
}
