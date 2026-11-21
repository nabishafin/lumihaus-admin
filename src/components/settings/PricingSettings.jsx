import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Calculator, RefreshCw, Save, X, AlertTriangle } from "lucide-react";
import { useGetSettingsQuery, useUpdateSettingsMutation } from "../../redux/api/cmsApi";
import { useRepriceProductsMutation } from "../../redux/api/productApi";
import { calculatePrice, parseGrams, pricingDefaults } from "../../utils/pricing";

const CARD = "rounded-xl border border-[#DCD6CB] bg-white p-5 sm:p-6 dark:border-white/10 dark:bg-[#222620]";
const INPUT =
  "w-full rounded-xl border border-[#DCD6CB] bg-white px-3 py-2.5 text-sm text-[#141f17] outline-none transition placeholder:text-[#2E4235]/40 focus:border-[#8FAF9A] dark:border-white/10 dark:bg-[#1A1D1B] dark:text-white dark:placeholder:text-[#D2DDD6]/35";
const MUTED = "text-[#2E4235]/65 dark:text-[#D2DDD6]/65";
const PRIMARY =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[#26382E] px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer";
const SECONDARY =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-[#DCD6CB] bg-white px-4 py-2.5 text-sm font-semibold text-[#141f17] transition hover:border-[#8FAF9A] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-[#1A1D1B] dark:text-white cursor-pointer";

// Each input of the formula, with the limits the server enforces.
const FIELDS = [
  { key: "euroExchangeRate", label: "EUR → BDT rate", unit: "৳ per €", hint: "The rate you actually pay today.", min: 0.01, max: 100000, step: "0.01" },
  { key: "cargoPerKg", label: "Air cargo", unit: "৳ per kg", hint: "Germany → Dhaka, charged on the shipping weight.", min: 0, max: 100000 },
  { key: "packagingGrams", label: "Packing weight", unit: "g per item", hint: "Box and padding added to every item's weight (the bottle itself is counted as +10%).", min: 0, max: 5000 },
  { key: "customsPercent", label: "Customs, VAT & clearance", unit: "%", hint: "Charged on product cost + cargo.", min: 0, max: 300, step: "0.1" },
  { key: "otherCostPerItem", label: "Other costs", unit: "৳ per item", hint: "Local delivery to you, packing material, payment fees…", min: 0, max: 100000 },
  { key: "marginPercent", label: "Your profit", unit: "%", hint: "Added on top of the landed cost.", min: 0, max: 500, step: "0.1" },
  { key: "roundTo", label: "Round prices up to", unit: "৳", hint: "10 turns ৳1,433 into ৳1,440.", min: 1, max: 1000, step: "1", integer: true },
];
const PRICING_KEYS = FIELDS.filter((f) => f.key !== "euroExchangeRate").map((f) => f.key);
const taka = (value) => `৳${Math.round(Number(value) || 0).toLocaleString("en-BD")}`;

function toForm(settings) {
  const pricing = { ...pricingDefaults, ...(settings?.pricing || {}) };
  return {
    euroExchangeRate: String(settings?.euroExchangeRate ?? ""),
    ...Object.fromEntries(PRICING_KEYS.map((key) => [key, String(pricing[key] ?? "")])),
  };
}

function validate(form) {
  const errors = {};
  for (const field of FIELDS) {
    const raw = form[field.key];
    const value = Number(raw);
    if (raw === "" || !Number.isFinite(value)) errors[field.key] = "Enter a number";
    else if (value < field.min) errors[field.key] = field.min > 0 ? `Must be more than ${field.min === 0.01 ? 0 : field.min - 1}` : "Cannot be negative";
    else if (value > field.max) errors[field.key] = `At most ${field.max.toLocaleString("en-BD")}`;
    else if (field.integer && !Number.isInteger(value)) errors[field.key] = "Use a whole number";
  }
  return errors;
}

export default function PricingSettings() {
  const { data, isLoading, refetch } = useGetSettingsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [saveSettings, { isLoading: isSaving }] = useUpdateSettingsMutation();
  const [reprice, { isLoading: isRepricing }] = useRepriceProductsMutation();

  const live = data?.data || data;
  const saved = useMemo(() => (live && typeof live === "object" ? toForm(live) : null), [live]);
  const [form, setForm] = useState(null);
  useEffect(() => {
    if (saved && !form) setForm(saved);
  }, [saved, form]);

  const [example, setExample] = useState({ euro: "5.95", size: "30 ml" });
  const [preview, setPreview] = useState(null);

  if (isLoading || !form) {
    return <div className={`${CARD} text-sm ${MUTED}`}>Loading pricing settings…</div>;
  }

  const errors = validate(form);
  const hasErrors = Object.keys(errors).length > 0;
  const dirty = saved && FIELDS.some((f) => Number(form[f.key]) !== Number(saved[f.key]));
  const pricing = Object.fromEntries(PRICING_KEYS.map((key) => [key, Number(form[key])]));
  const rate = Number(form.euroExchangeRate);
  const grams = parseGrams(example.size);
  const breakdown = hasErrors ? null : calculatePrice({ euro: example.euro, grams, rate, pricing });

  const handleSave = async (e) => {
    e.preventDefault();
    if (hasErrors) {
      toast.error("Fix the highlighted values first.");
      return;
    }
    const toastId = toast.loading("Saving pricing…");
    try {
      await saveSettings({ euroExchangeRate: rate, pricing }).unwrap();
      const fresh = await refetch().unwrap().catch(() => null);
      setForm(toForm(fresh?.data || fresh || { euroExchangeRate: rate, pricing }));
      toast.success("Pricing saved. Both calculators use it now; preview to update product prices.", { id: toastId, duration: 5000 });
    } catch (err) {
      toast.error(err?.data?.message || "Could not save pricing. Nothing was changed.", { id: toastId, duration: 6000 });
    }
  };

  const handlePreview = async () => {
    try {
      const res = await reprice({ apply: false }).unwrap();
      setPreview(res?.data || res);
    } catch (err) {
      toast.error(err?.data?.message || "Could not calculate the new prices.");
    }
  };

  const handleApply = async () => {
    const toastId = toast.loading(`Updating ${preview.changed} products…`);
    try {
      const res = await reprice({ apply: true }).unwrap();
      const result = res?.data || res;
      toast.success(`${result.updated} product prices updated.`, { id: toastId, duration: 5000 });
      setPreview(null);
    } catch (err) {
      toast.error(err?.data?.message || "Could not update the prices. Nothing was changed.", { id: toastId, duration: 6000 });
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className={CARD} noValidate>
        <div className="mb-5">
          <h2 className="text-base font-semibold text-[#141f17] dark:text-white">Price formula</h2>
          <p className={`mt-0.5 text-sm ${MUTED}`}>
            One formula for product prices, the storefront pre-order calculator and the freight calculator.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {FIELDS.map((field) => (
            <label key={field.key} className="block">
              <span className="mb-1.5 block text-sm font-medium text-[#141f17] dark:text-white">{field.label}</span>
              <div className="relative">
                <input
                  type="number"
                  inputMode="decimal"
                  min={field.min}
                  max={field.max}
                  step={field.step || "1"}
                  value={form[field.key]}
                  onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
                  aria-invalid={Boolean(errors[field.key])}
                  className={`${INPUT} pr-24 tabular-nums ${errors[field.key] ? "border-red-400! focus:border-red-500!" : ""}`}
                />
                <span className={`pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs ${MUTED}`}>{field.unit}</span>
              </div>
              <span className={`mt-1 block text-xs ${errors[field.key] ? "text-red-600 dark:text-red-400" : MUTED}`}>
                {errors[field.key] || field.hint}
              </span>
            </label>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
          {dirty && <span className={`text-xs ${MUTED}`}>Unsaved changes</span>}
          <button type="button" className={SECONDARY} disabled={!dirty || isSaving} onClick={() => setForm(saved)}>
            Reset
          </button>
          <button type="submit" className={PRIMARY} disabled={!dirty || hasErrors || isSaving}>
            <Save size={16} /> {isSaving ? "Saving…" : "Save pricing"}
          </button>
        </div>
      </form>

      {/* Worked example with the values above (saved or not) */}
      <section className={CARD}>
        <div className="mb-4 flex items-center gap-2">
          <Calculator size={18} className="text-[#8FAF9A]" />
          <h2 className="text-base font-semibold text-[#141f17] dark:text-white">Try it on a product</h2>
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_1fr]">
          <div className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-[#141f17] dark:text-white">Price in Germany (€)</span>
              <input type="number" inputMode="decimal" min="0" step="0.01" value={example.euro}
                onChange={(e) => setExample({ ...example, euro: e.target.value })} className={`${INPUT} tabular-nums`} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-[#141f17] dark:text-white">Size</span>
              <input type="text" value={example.size} placeholder="e.g. 150 ml, 50 g, 1 l"
                onChange={(e) => setExample({ ...example, size: e.target.value })} className={INPUT} />
              <span className={`mt-1 block text-xs ${MUTED}`}>{grams ? `${grams} g contents` : "Write the size with ml, g, l or kg."}</span>
            </label>
          </div>
          {breakdown ? (
            <dl className="divide-y divide-[#DCD6CB] text-sm dark:divide-white/10">
              {[
                ["Product", `€${Number(example.euro).toFixed(2)} × ${rate}`, breakdown.productCost],
                ["Air cargo", `${breakdown.shippingGrams} g × ${taka(pricing.cargoPerKg)}/kg`, breakdown.cargo],
                ["Customs & clearance", `${pricing.customsPercent}%`, breakdown.customs],
                ["Other costs", "per item", breakdown.otherCost],
              ].map(([label, detail, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-4 py-2">
                  <dt className="text-[#141f17] dark:text-white">{label} <span className={`ml-1 text-xs ${MUTED}`}>{detail}</span></dt>
                  <dd className="tabular-nums text-[#141f17] dark:text-white">{taka(value)}</dd>
                </div>
              ))}
              <div className="flex items-baseline justify-between gap-4 py-2 font-semibold">
                <dt className="text-[#141f17] dark:text-white">Your cost (landed)</dt>
                <dd className="tabular-nums text-[#141f17] dark:text-white">{taka(breakdown.landedCost)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 py-2">
                <dt className="text-[#141f17] dark:text-white">Profit <span className={`ml-1 text-xs ${MUTED}`}>{pricing.marginPercent}%, rounded up</span></dt>
                <dd className="tabular-nums text-[#1F6B35] dark:text-[#8FAF9A]">+{taka(breakdown.profit)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 pt-3 text-base font-bold">
                <dt className="text-[#141f17] dark:text-white">Selling price</dt>
                <dd className="tabular-nums text-[#141f17] dark:text-white">{taka(breakdown.price)}</dd>
              </div>
            </dl>
          ) : (
            <p className={`self-center text-sm ${MUTED}`}>
              {hasErrors ? "Fix the formula values above to see a price." : "Enter a euro price and a size to see the price."}
            </p>
          )}
        </div>
      </section>

      {/* Re-price the catalog */}
      <section className={CARD}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#141f17] dark:text-white">Update product prices</h2>
            <p className={`mt-0.5 text-sm ${MUTED}`}>
              Recalculate every product from its euro cost and size with the saved formula. You see old and new prices before anything changes.
            </p>
            {dirty && <p className="mt-1 text-xs text-[#92620A]">Save the formula first; the preview uses the saved values.</p>}
          </div>
          <button type="button" className={`${SECONDARY} shrink-0`} disabled={dirty || isRepricing} onClick={handlePreview}>
            <RefreshCw size={16} className={isRepricing && !preview ? "animate-spin" : ""} /> Preview new prices
          </button>
        </div>
      </section>

      {preview && (
        <RepricePreview preview={preview} busy={isRepricing} onApply={handleApply} onClose={() => setPreview(null)} />
      )}
    </div>
  );
}

function RepricePreview({ preview, busy, onApply, onClose }) {
  const [showAll, setShowAll] = useState(false);
  const changedRows = preview.rows.filter((row) => row.changed);
  const skippedRows = preview.rows.filter((row) => row.newPrice === null);
  const rows = showAll ? preview.rows : [...changedRows, ...skippedRows];

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New product prices"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-3 sm:p-6"
      onClick={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-[#222620]">
        <div className="flex items-start justify-between gap-4 border-b border-[#DCD6CB] p-5 dark:border-white/10">
          <div>
            <h2 className="text-lg font-semibold text-[#141f17] dark:text-white">New product prices</h2>
            <p className={`mt-0.5 text-sm ${MUTED}`}>
              {preview.changed} will change · {preview.rows.length - preview.changed - preview.skipped} already match · {preview.skipped} skipped
              {" "}(rate ৳{preview.rate}/€, profit {preview.pricing?.marginPercent}%)
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="rounded-lg p-1.5 text-[#2E4235]/70 hover:bg-[#F3EDE2] dark:text-[#D2DDD6]/70 dark:hover:bg-white/5 cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="overflow-y-auto px-5">
          <table className="w-full text-sm">
            <thead className={`sticky top-0 bg-white text-left text-xs ${MUTED} dark:bg-[#222620]`}>
              <tr>
                <th className="py-3 pr-3 font-medium">Product</th>
                <th className="py-3 pr-3 text-right font-medium">Now</th>
                <th className="py-3 pr-3 text-right font-medium">New</th>
                <th className="py-3 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCD6CB] dark:divide-white/10">
              {rows.map((row) => {
                const up = row.newPrice !== null && row.newPrice > row.currentPrice;
                const down = row.newPrice !== null && row.newPrice < row.currentPrice;
                return (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3 text-[#141f17] dark:text-white">
                      {row.name}
                      {row.salePrice !== null && row.salePrice !== undefined && <span className={`ml-2 text-xs ${MUTED}`}>sale ৳{row.salePrice} kept</span>}
                      {row.saleCleared && <span className="ml-2 text-xs text-[#92620A]">sale removed</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-[#2E4235] dark:text-[#D2DDD6]">{taka(row.currentPrice)}</td>
                    <td className={`py-2.5 pr-3 text-right tabular-nums font-semibold ${up ? "text-[#B4473A]" : down ? "text-[#1F6B35]" : "text-[#141f17] dark:text-white"}`}>
                      {row.newPrice === null ? <span className="font-normal text-[#92620A]">{row.reason}</span> : taka(row.newPrice)}
                    </td>
                    <td className={`py-2.5 text-right tabular-nums ${MUTED}`}>{row.newCost === null ? "—" : taka(row.newCost)}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr><td colSpan={4} className={`py-8 text-center ${MUTED}`}>Every product already matches the formula.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-3 border-t border-[#DCD6CB] p-5 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
          <div className="flex items-center gap-3">
            <button type="button" className={`text-xs font-medium underline ${MUTED} cursor-pointer`} onClick={() => setShowAll(!showAll)}>
              {showAll ? "Show only changes" : `Show all ${preview.rows.length}`}
            </button>
            {skippedRows.length > 0 && (
              <span className="inline-flex items-center gap-1 text-xs text-[#92620A]">
                <AlertTriangle size={13} /> Skipped products keep their price; add a euro cost and size to include them.
              </span>
            )}
          </div>
          <div className="flex gap-3">
            <button type="button" className={SECONDARY} onClick={onClose} disabled={busy}>Cancel</button>
            <button type="button" className={PRIMARY} onClick={onApply} disabled={busy || preview.changed === 0}>
              {busy ? "Updating…" : `Apply to ${preview.changed} products`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
