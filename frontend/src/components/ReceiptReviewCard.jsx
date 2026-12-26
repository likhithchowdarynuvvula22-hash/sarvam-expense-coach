import { AlertCircle, AlertTriangle, Check, Lock, ReceiptText, X } from "lucide-react";
import { useEffect, useState } from "react";
import { formatDisplayDate, formatINR } from "../utils/formatters";

const CATEGORIES = [
  "Food & Dining",
  "Groceries",
  "Transport",
  "Bills & Utilities",
  "Shopping",
  "Health",
  "Entertainment",
  "Travel",
  "Education",
  "Other",
];

export default function ReceiptReviewCard({
  draft,
  isSaving,
  saveError,
  onSave,
  onCancel,
}) {
  const [amount, setAmount] = useState("");
  const [merchant, setMerchant] = useState("");
  const [category, setCategory] = useState("");
  const [date, setDate] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    const ext = draft?.extracted || {};
    setAmount(ext.amount !== null && ext.amount !== undefined ? String(ext.amount) : "");
    setMerchant(ext.merchant || "");
    setCategory(ext.category || "");
    setDate(ext.date || "");
    setIsPrivate(false);
    setFormError("");
  }, [draft]);

  if (!draft) return null;

  const threshold = draft.lowConfidenceThreshold ?? 0.75;
  const conf = draft.fieldConfidence || {};
  const duplicates = draft.duplicateWarnings || [];

  const isMissing = (val) => val === "" || val === null || val === undefined;
  const isLowConf = (field, val) =>
    !isMissing(val) &&
    typeof conf[field] === "number" &&
    conf[field] < threshold;

  const fieldRing = (field, val) => {
    if (isMissing(val)) {
      return "border-light-progress-coral dark:border-dark-progress-coral bg-light-error-soft/40 dark:bg-dark-error-soft/30";
    }
    if (isLowConf(field, val)) {
      return "border-light-progress-amber dark:border-dark-progress-amber bg-light-saffron-soft/45 dark:bg-dark-saffron-soft/35";
    }
    return "border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface";
  };

  const renderFieldHint = (field, val, label) => {
    if (isMissing(val)) {
      return (
        <span className="text-[11px] font-medium text-light-error dark:text-dark-error">
          Missing — please enter {label}
        </span>
      );
    }
    if (isLowConf(field, val)) {
      return (
        <span className="text-[11px] font-medium text-light-on-saffron-soft dark:text-dark-on-saffron-soft">
          Low confidence ({Math.round(conf[field] * 100)}%) — please double-check
        </span>
      );
    }
    return null;
  };

  const canSubmit =
    !isSaving &&
    Number(amount) > 0 &&
    merchant.trim().length > 0 &&
    category.trim().length > 0 &&
    date.trim().length > 0;

  function handleSubmit(e) {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setFormError("Please enter a positive final payable amount.");
      return;
    }
    if (!merchant.trim()) {
      setFormError("Please enter the merchant name.");
      return;
    }
    if (!category) {
      setFormError("Please choose a category.");
      return;
    }
    if (!date) {
      setFormError("Please choose the bill date.");
      return;
    }
    setFormError("");
    onSave({
      amount: numAmt,
      merchant: merchant.trim(),
      category,
      date,
      isPrivate,
    });
  }

  return (
    <article
      aria-label="Review scanned bill"
      className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline shadow-md overflow-hidden"
    >
      <div className="tricolor-receipt-bar h-1.5 w-full" aria-hidden="true" />

      <form onSubmit={handleSubmit} className="p-4 sm:p-5 flex flex-col gap-3.5">
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
              <ReceiptText className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card leading-tight">
                Review Scanned Bill
              </h3>
              <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Nothing is saved until you tap Save expense
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            aria-label="Cancel bill review"
            className="w-8 h-8 rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-muted dark:text-dark-on-surface-muted flex items-center justify-center hover:bg-light-error-soft dark:hover:bg-dark-error-soft hover:text-light-on-error-soft dark:hover:text-dark-on-error-soft cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {duplicates.length > 0 && (
          <div
            role="alert"
            className="rounded-2xl bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft border border-light-progress-amber/40 p-3 flex items-start gap-2.5 text-xs"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold">Possible duplicate found</span>
              {duplicates.map((dup) => (
                <span key={dup.id}>
                  {dup.merchant} · {formatINR(dup.amount)} · {formatDisplayDate(dup.date)}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Final Payable Amount */}
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Final payable amount (₹)
            </span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="e.g. 340"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={`rounded-xl border px-3 py-2 text-sm font-bold tabular-nums text-light-on-surface-card dark:text-dark-on-surface-card focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary ${fieldRing("amount", amount)}`}
            />
            {renderFieldHint("amount", amount, "the final total")}
          </label>

          {/* Date */}
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Bill date (Indian DD/MM/YYYY)
            </span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary ${fieldRing("date", date)}`}
            />
            {renderFieldHint("date", date, "the bill date")}
          </label>

          {/* Merchant */}
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Merchant
            </span>
            <input
              type="text"
              placeholder="Store or vendor name"
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary ${fieldRing("merchant", merchant)}`}
            />
            {renderFieldHint("merchant", merchant, "the merchant")}
          </label>

          {/* Category */}
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Category
            </span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary ${fieldRing("category", category)}`}
            >
              <option value="">Select category…</option>
              {CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            {renderFieldHint("category", category, "a category")}
          </label>
        </div>

        <label className="flex items-center justify-between gap-3 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-3.5 py-2.5 cursor-pointer">
          <span className="flex items-center gap-2 text-xs font-semibold text-light-on-surface-card dark:text-dark-on-surface-card">
            <Lock className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
            <span>Keep private in family view (counts in totals, details hidden)</span>
          </span>
          <input
            type="checkbox"
            checked={isPrivate}
            onChange={(e) => setIsPrivate(e.target.checked)}
            className="w-4 h-4 accent-light-primary dark:accent-dark-primary cursor-pointer"
          />
        </label>

        {(formError || saveError) && (
          <div
            role="alert"
            className="rounded-2xl bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft p-2.5 flex items-start gap-2 text-xs"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{formError || saveError}</span>
          </div>
        )}

        <footer className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="inline-flex items-center justify-center rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-card dark:text-dark-on-surface-card px-4 py-2.5 text-sm font-semibold hover:bg-light-outline dark:hover:bg-dark-outline cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2.5 text-sm font-semibold shadow-xs hover:opacity-95 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>{isSaving ? "Saving..." : "Save expense"}</span>
          </button>
        </footer>
      </form>
    </article>
  );
}
