import {
  Bus,
  Check,
  Film,
  GraduationCap,
  HeartPulse,
  Lock,
  LockOpen,
  MoreHorizontal,
  PenLine,
  Plane,
  Plus,
  ShoppingBag,
  ShoppingBasket,
  Trash2,
  Utensils,
  X,
  Zap,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { formatINR } from "../utils/formatters";

const CATEGORY_CHIPS = [
  { name: "Food & Dining", short: "Food", Icon: Utensils },
  { name: "Groceries", short: "Groceries", Icon: ShoppingBasket },
  { name: "Transport", short: "Transport", Icon: Bus },
  { name: "Bills & Utilities", short: "Bills", Icon: Zap },
  { name: "Shopping", short: "Shopping", Icon: ShoppingBag },
  { name: "Health", short: "Health", Icon: HeartPulse },
  { name: "Entertainment", short: "Fun", Icon: Film },
  { name: "Travel", short: "Travel", Icon: Plane },
  { name: "Education", short: "Education", Icon: GraduationCap },
  { name: "Other", short: "Other", Icon: MoreHorizontal },
];

function getTodayIst() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function makeClientId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `man-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createEmptyRow(defaultDate) {
  return {
    clientId: makeClientId(),
    amount: "",
    category: "",
    merchant: "",
    date: defaultDate,
    isPrivate: false,
  };
}

export default function ManualExpenseCard({ onSaveBatch, onCancel, isSaving = false }) {
  const todayIst = useMemo(() => getTodayIst(), []);
  const [rows, setRows] = useState(() => [createEmptyRow(todayIst)]);
  const [rowErrors, setRowErrors] = useState({});
  const [formError, setFormError] = useState("");
  const savingRef = useRef(false);

  const runningTotal = useMemo(
    () =>
      rows.reduce((sum, row) => {
        const val = Number(row.amount);
        return Number.isFinite(val) && val > 0 ? sum + val : sum;
      }, 0),
    [rows],
  );

  function updateRow(clientId, patch) {
    setRows((prev) =>
      prev.map((r) => (r.clientId === clientId ? { ...r, ...patch } : r)),
    );
    setRowErrors((prev) => {
      if (!prev[clientId]) return prev;
      const next = { ...prev };
      delete next[clientId];
      return next;
    });
    setFormError("");
  }

  function addRow() {
    setRows((prev) => [...prev, createEmptyRow(todayIst)]);
  }

  function removeRow(clientId) {
    setRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.clientId !== clientId)));
    setRowErrors((prev) => {
      if (!prev[clientId]) return prev;
      const next = { ...prev };
      delete next[clientId];
      return next;
    });
  }

  function validateAll() {
    const nextErrors = {};
    for (const row of rows) {
      const errs = {};
      const amt = Number(row.amount);
      if (row.amount === "" || !Number.isFinite(amt) || amt <= 0) {
        errs.amount = "Enter a positive amount.";
      }
      if (!row.category) {
        errs.category = "Select a category.";
      }
      if (!row.date) {
        errs.date = "Select a date.";
      } else if (row.date > todayIst) {
        errs.date = "Future dates are not allowed.";
      }
      if (Object.keys(errs).length > 0) {
        nextErrors[row.clientId] = errs;
      }
    }
    return nextErrors;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSaving || savingRef.current) return;

    const clientErrors = validateAll();
    if (Object.keys(clientErrors).length > 0) {
      setRowErrors(clientErrors);
      setFormError(
        `Please fix ${Object.keys(clientErrors).length} highlighted item${
          Object.keys(clientErrors).length === 1 ? "" : "s"
        } before saving. Nothing was saved.`,
      );
      return;
    }

    savingRef.current = true;
    setFormError("");
    try {
      const payload = rows.map((row) => ({
        clientId: row.clientId,
        amount: Number(row.amount),
        category: row.category,
        merchant: row.merchant.trim(),
        date: row.date,
        isPrivate: Boolean(row.isPrivate),
        source: "manual",
      }));

      const result = await onSaveBatch(payload);
      if (result?.rowErrors?.length) {
        const mapped = {};
        for (const entry of result.rowErrors) {
          const targetRow = rows[entry.index];
          if (targetRow) mapped[targetRow.clientId] = entry.errors;
        }
        setRowErrors(mapped);
        setFormError(result.error || "Please fix highlighted items. Nothing was saved.");
      } else if (result?.error) {
        setFormError(result.error);
      }
    } finally {
      savingRef.current = false;
    }
  }

  return (
    <article
      aria-label="Add expenses manually"
      className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline shadow-md overflow-hidden"
    >
      <div className="tricolor-receipt-bar h-1.5 w-full" aria-hidden="true" />

      <form onSubmit={handleSubmit} className="p-4 sm:p-5 flex flex-col gap-4">
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
              <PenLine className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold leading-tight">Add Manually</h3>
              <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Instant save · No Sarvam AI calls used
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            aria-label="Close manual entry"
            className="w-8 h-8 rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-muted dark:text-dark-on-surface-muted flex items-center justify-center hover:bg-light-error-soft dark:hover:bg-dark-error-soft hover:text-light-on-error-soft dark:hover:text-dark-on-error-soft cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        <div className="flex flex-col gap-3">
          {rows.map((row, idx) => {
            const errs = rowErrors[row.clientId] || {};
            const hasRowErr = Object.keys(errs).length > 0;
            return (
              <section
                key={row.clientId}
                className={`rounded-2xl border p-3.5 flex flex-col gap-3 transition-colors ${
                  hasRowErr
                    ? "border-light-progress-coral dark:border-dark-progress-coral bg-light-error-soft/35 dark:bg-dark-error-soft/25"
                    : "border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Item {idx + 1}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateRow(row.clientId, { isPrivate: !row.isPrivate })}
                      aria-pressed={row.isPrivate}
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                        row.isPrivate
                          ? "bg-light-primary-soft dark:bg-dark-primary-soft border-light-primary/40 text-light-primary dark:text-dark-primary"
                          : "border-light-outline dark:border-dark-outline text-light-on-surface-muted dark:text-dark-on-surface-muted"
                      }`}
                    >
                      {row.isPrivate ? (
                        <Lock className="w-3 h-3" aria-hidden="true" />
                      ) : (
                        <LockOpen className="w-3 h-3" aria-hidden="true" />
                      )}
                      <span>{row.isPrivate ? "Private" : "Shared"}</span>
                    </button>
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(row.clientId)}
                        aria-label={`Remove item ${idx + 1}`}
                        className="w-7 h-7 rounded-full flex items-center justify-center text-light-on-surface-muted dark:text-dark-on-surface-muted hover:bg-light-error-soft dark:hover:bg-dark-error-soft hover:text-light-on-error-soft dark:hover:text-dark-on-error-soft cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Amount + Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      Amount (₹) *
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="e.g. 120"
                      value={row.amount}
                      onChange={(e) => updateRow(row.clientId, { amount: e.target.value })}
                      className={`rounded-xl border px-3 py-2 text-sm font-bold tabular-nums bg-light-surface-card dark:bg-dark-surface-card focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary ${
                        errs.amount
                          ? "border-light-progress-coral dark:border-dark-progress-coral"
                          : "border-light-outline dark:border-dark-outline"
                      }`}
                    />
                    {errs.amount && (
                      <span className="text-[11px] font-medium text-light-error dark:text-dark-error">
                        {errs.amount}
                      </span>
                    )}
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      Date (IST, no future) *
                    </span>
                    <input
                      type="date"
                      max={todayIst}
                      value={row.date}
                      onChange={(e) => updateRow(row.clientId, { date: e.target.value })}
                      className={`rounded-xl border px-3 py-2 text-sm font-medium bg-light-surface-card dark:bg-dark-surface-card focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary ${
                        errs.date
                          ? "border-light-progress-coral dark:border-dark-progress-coral"
                          : "border-light-outline dark:border-dark-outline"
                      }`}
                    />
                    {errs.date && (
                      <span className="text-[11px] font-medium text-light-error dark:text-dark-error">
                        {errs.date}
                      </span>
                    )}
                  </label>
                </div>

                {/* Category Icon Chips */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Category *
                  </span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Category for item ${idx + 1}`}>
                    {CATEGORY_CHIPS.map(({ name, short, Icon }) => {
                      const active = row.category === name;
                      return (
                        <button
                          key={name}
                          type="button"
                          onClick={() => updateRow(row.clientId, { category: name })}
                          aria-pressed={active}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                            active
                              ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-transparent shadow-xs"
                              : errs.category
                                ? "border-light-progress-coral/70 bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-subtle dark:text-dark-on-surface-subtle"
                                : "border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-subtle dark:text-dark-on-surface-subtle hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft"
                          }`}
                        >
                          <Icon className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{short}</span>
                        </button>
                      );
                    })}
                  </div>
                  {errs.category && (
                    <span className="text-[11px] font-medium text-light-error dark:text-dark-error">
                      {errs.category}
                    </span>
                  )}
                </div>

                {/* Merchant / Item (optional) */}
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Merchant or item (optional)
                  </span>
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="e.g. Tea shop, Auto, Vegetables"
                    value={row.merchant}
                    onChange={(e) => updateRow(row.clientId, { merchant: e.target.value })}
                    className="rounded-xl border border-light-outline dark:border-dark-outline px-3 py-2 text-sm bg-light-surface-card dark:bg-dark-surface-card focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                  />
                </label>
              </section>
            );
          })}
        </div>

        {/* Add another + Running total */}
        <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
          <button
            type="button"
            onClick={addRow}
            disabled={isSaving || rows.length >= 50}
            className="inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3.5 py-2 text-xs font-semibold hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add another</span>
          </button>

          <div className="text-right">
            <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Running total ({rows.length} {rows.length === 1 ? "item" : "items"})
            </p>
            <p className="text-base font-bold tabular-nums text-light-primary dark:text-dark-primary">
              {formatINR(runningTotal)}
            </p>
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-2xl bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft px-3.5 py-2.5 text-xs font-medium"
          >
            {formError}
          </div>
        )}

        <footer className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="inline-flex items-center justify-center rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle px-4 py-2.5 text-sm font-semibold hover:bg-light-outline dark:hover:bg-dark-outline cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2.5 text-sm font-semibold shadow-xs hover:opacity-95 cursor-pointer disabled:opacity-50"
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            <span>
              {isSaving
                ? "Saving..."
                : `Save ${rows.length === 1 ? "expense" : `all ${rows.length}`}`}
            </span>
          </button>
        </footer>
      </form>
    </article>
  );
}
