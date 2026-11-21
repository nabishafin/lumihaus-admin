import { useState, useEffect, useMemo } from "react";
import { Calculator, Send, MessageSquare, Check, X, Copy } from "lucide-react";
import { useAdminUI } from "../../context/AdminUIContext";
import { useUpdatePreOrderStatusMutation } from "../../redux/api/preOrderApi";
import toast from "react-hot-toast";
import { CARD, PRIMARY_BUTTON, MUTED } from "./ui";
import { useGetSettingsQuery } from "../../redux/api/cmsApi";
import { calculatePrice, pricingDefaults } from "../../utils/pricing";

export default function FreightCalculator({ selectedRequest, onClearSelected }) {
  const [weight, setWeight] = useState(500);
  const [euro, setEuro] = useState(12.95);
  // Starts from Settings → Pricing (same formula as the catalog and the storefront calculator);
  // rate, cargo and margin can still be adjusted for a single quote.
  const { data: settingsData } = useGetSettingsQuery();
  const live = settingsData?.data || settingsData;
  const storePricing = { ...pricingDefaults, ...(live?.pricing || {}) };
  const [rate, setRate] = useState(135);
  const [cargo, setCargo] = useState(pricingDefaults.cargoPerKg);
  const [margin, setMargin] = useState(pricingDefaults.marginPercent);
  const [loadedDefaults, setLoadedDefaults] = useState(false);
  useEffect(() => {
    if (loadedDefaults || !live || typeof live !== "object") return;
    if (Number(live.euroExchangeRate) > 0) setRate(Number(live.euroExchangeRate));
    setCargo(Number(storePricing.cargoPerKg));
    setMargin(Number(storePricing.marginPercent));
    setLoadedDefaults(true);
  }, [live, loadedDefaults, storePricing.cargoPerKg, storePricing.marginPercent]);
  const [copied, setCopied] = useState(false);

  const { notify } = useAdminUI();
  const [updateStatusApi, { isLoading: isUpdating }] = useUpdatePreOrderStatusMutation();

  // Auto-populate inputs when admin selects a customer request from the table
  useEffect(() => {
    if (selectedRequest) {
      if (Number(selectedRequest.itemPriceEur) > 0) {
        setEuro(Number(selectedRequest.itemPriceEur));
      }
      if (Number(selectedRequest.estimatedWeightKg) > 0) {
        setWeight(Math.round(Number(selectedRequest.estimatedWeightKg) * 1000));
      } else if (Number(selectedRequest.weightGrams) > 0) {
        setWeight(Number(selectedRequest.weightGrams));
      }
      if (Number(selectedRequest.euroRate) > 0) {
        setRate(Number(selectedRequest.euroRate));
      }
    }
  }, [selectedRequest]);

  const breakdown = useMemo(
    () => calculatePrice({ euro, grams: weight, rate, pricing: { ...storePricing, cargoPerKg: cargo, marginPercent: margin } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [weight, euro, rate, cargo, margin, live]
  );
  const quote = breakdown?.price ?? 0;

  const formatCustomerPhone = (phone) => {
    if (!phone) return "";
    let clean = phone.replace(/[^0-9]/g, "");
    if (clean.startsWith("0")) clean = "88" + clean;
    if (!clean.startsWith("88") && clean.length === 10) clean = "880" + clean;
    return clean;
  };

  const generateQuoteMessage = () => {
    const custName = selectedRequest?.customer?.name || "Valued Client";
    const prodName = selectedRequest?.productName || "German Import Item";
    const reqNum = selectedRequest?.requestNumber || "";

    return `*LUMIHAUS · GERMAN SOURCING QUOTATION*

Hello ${custName}! 👋

Thank you for your German import request. Here is your official doorstep landed price quote:

📦 *Product:* ${prodName} ${reqNum ? `(${reqNum})` : ""}
💶 *Source Price:* €${euro}
⚖️ *Est. Weight:* ${weight}g
🇧🇩 *Total Landed Price:* *৳${quote.toLocaleString()}*

*(Includes direct procurement in Germany, air cargo freight, customs clearance & insured doorstep delivery across Bangladesh)*

Please reply to this message if you would like to proceed with your pre-order so our Frankfurt team can secure your item.

Warm regards,
*Lumihaus Bangladesh*`;
  };

  const handleSendQuote = async () => {
    const msg = generateQuoteMessage();
    const phone = selectedRequest?.customer?.phone;
    const cleanPhone = formatCustomerPhone(phone);

    // 1. Copy to clipboard for easy pasting anywhere
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      // ignore clipboard error
    }

    // 2. Open WhatsApp if phone is available
    if (cleanPhone) {
      const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`;
      window.open(waUrl, "_blank");
    }

    // 3. Update Pre-Order status in backend
    if (selectedRequest?._id && !selectedRequest._id.startsWith("pr-")) {
      try {
        await updateStatusApi({
          id: selectedRequest._id,
          status: "Quoted",
          quotedPriceBdt: quote,
          quotedWeightGrams: weight,
          itemPriceEur: euro,
        }).unwrap();
        toast.success(`Quote of ৳${quote.toLocaleString()} saved & WhatsApp opened!`);
      } catch (err) {
        toast.error(
          `Quote was not saved: ${err?.data?.message || err?.error || "server error"}`
        );
      }
    } else {
      toast.success(
        cleanPhone
          ? `Quote opened in WhatsApp for ${selectedRequest?.customer?.name || cleanPhone}!`
          : `Quote of ৳${quote.toLocaleString()} copied to clipboard!`
      );
    }
  };

  return (
    <section className={`${CARD} calculator-card`}>
      <div className="section-head">
        <div className="flex items-center gap-3">
          <span className="section-icon shrink-0">
            <Calculator size={18} />
          </span>
          <div>
            <h2>Air freight quote</h2>
            <p>Germany → Bangladesh landed price</p>
          </div>
        </div>
      </div>

      {/* When a request from the table is selected */}
      {selectedRequest ? (
        <div className="quote-selected-badge">
          <div className="min-w-0">
            <span className={`block text-xs ${MUTED}`}>Quoting for</span>
            <b className="block text-[13px]! font-medium! text-[#141f17]! dark:text-white!">
              {selectedRequest.customer?.name || "Customer"}
            </b>
            <span className={`truncate block text-xs ${MUTED}`}>
              {selectedRequest.productName || "German Item"} · {selectedRequest.customer?.phone || "No phone"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClearSelected}
            title="Clear selection"
            aria-label="Clear selection"
            className={`p-1 rounded-md cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 ${MUTED}`}
          >
            <X size={14} />
          </button>
        </div>
      ) : (
        <p className="mb-4! text-[12.5px]! text-[#2E4235]/70! dark:text-[#D2DDD6]/70!">
          Pick “Quote” on a request to fill this in.
        </p>
      )}

      <div className="calculator-grid">
        <label>
          Product weight (g)
          <input
            type="number"
            min="0"
            step="10"
            value={weight}
            onChange={(e) => setWeight(+e.target.value)}
          />
        </label>
        <label>
          Source price (€)
          <input
            type="number"
            min="0"
            step=".01"
            value={euro}
            onChange={(e) => setEuro(+e.target.value)}
          />
        </label>
        <label>
          EUR exchange rate
          <input
            type="number"
            min="0"
            value={rate}
            onChange={(e) => setRate(+e.target.value)}
          />
        </label>
        <label>
          Air cargo (৳ per kg)
          <input
            type="number"
            min="0"
            step="10"
            value={cargo}
            onChange={(e) => setCargo(+e.target.value)}
          />
        </label>
        <label style={{ gridColumn: "span 2" }}>
          Margin (%)
          <input
            type="number"
            min="0"
            value={margin}
            onChange={(e) => setMargin(+e.target.value)}
          />
        </label>
      </div>

      <div className="quote-result">
        <span>Suggested client quote</span>
        <strong>৳{quote.toLocaleString()}</strong>
        <small>
          {breakdown
            ? `Cost ৳${breakdown.landedCost.toLocaleString()} (product, cargo${storePricing.customsPercent ? `, ${storePricing.customsPercent}% customs` : ""}${storePricing.otherCostPerItem ? `, ৳${storePricing.otherCostPerItem} other` : ""}) + ${margin}% margin`
            : "Enter the weight and euro price"}
        </small>
      </div>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          className={`button full-button ${PRIMARY_BUTTON}`}
          onClick={handleSendQuote}
          disabled={isUpdating}
        >
          <MessageSquare size={15} />
          {selectedRequest?.customer?.phone ? "Send via WhatsApp & save" : "Copy quote message"}
        </button>

        {selectedRequest && (
          <button
            type="button"
            className="button secondary full-button"
            onClick={async () => {
              const msg = generateQuoteMessage();
              await navigator.clipboard.writeText(msg);
              setCopied(true);
              toast.success("Quote text copied to clipboard!");
              setTimeout(() => setCopied(false), 2500);
            }}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Copied" : "Copy quote text"}
          </button>
        )}
      </div>
    </section>
  );
}
