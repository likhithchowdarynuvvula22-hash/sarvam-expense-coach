import { AlertTriangle, CalendarClock, CheckCircle2, Pencil, Plus, Trash2, Undo2, X } from "lucide-react";
import { useRef, useState } from "react";
import { apiFetch } from "../utils/authSession";
import { formatINR } from "../utils/formatters";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

export default function FixedBillsCard({ fixedBillsData, onUpdate }) {
  const bills = fixedBillsData?.bills || [];
  const mismatches = fixedBillsData?.mismatches || [];
  const unpaidTotal = Number(fixedBillsData?.unpaidBillsTotal) || 0;
  const monthKey = fixedBillsData?.monthKey || "";

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [confirmUndoId, setConfirmUndoId] = useState(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDay, setDueDay] = useState("1");
  const [busy, setBusy] = useState(false);
  const [markingId, setMarkingId] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const payingRef = useRef(false);

  const editingBill = editingId ? bills.find((b) => b.id === editingId) : null;
  const parsedDraftAmount = Number(amount);
  const paidBeforeAmount =
    editingBill?.isPaidThisMonth
      ? (editingBill.linkedExpenseAmount ?? editingBill.paidAmount ?? editingBill.amount)
      : null;
  const willUpdatePaidAmount =
    Boolean(editingBill?.isPaidThisMonth) &&
    Number.isFinite(parsedDraftAmount) &&
    parsedDraftAmount > 0 &&
    Math.abs(parsedDraftAmount - paidBeforeAmount) > 0.001;

  function resetForm() {
    setName("");
    setAmount("");
    setDueDay("1");
    setEditingId(null);
    setShowForm(false);
  }

  function startEdit(bill) {
    setError("");
    setNotice("");
    setEditingId(bill.id);
    setName(bill.name);
    setAmount(String(bill.amount));
    setDueDay(String(bill.dueDay));
    setShowForm(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    const numAmt = Number(amount);
    const numDay = Number(dueDay);
    if (!name.trim()) {
      setError("Enter a bill name.");
      return;
    }
    if (!Number.isFinite(numAmt) || numAmt <= 0) {
      setError("Amount must be greater than ₹0.");
      return;
    }
    if (!Number.isInteger(numDay) || numDay < 1 || numDay > 31) {
      setError("Due day must be a whole number from 1 to 31.");
      return;
    }

    setBusy(true);
    try {
      const url = editingId
        ? `${API_BASE}/api/fixed-bills/${encodeURIComponent(editingId)}`
        : `${API_BASE}/api/fixed-bills`;
      const res = await apiFetch(url, {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), amount: numAmt, dueDay: numDay }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not save fixed bill.");
      onUpdate?.(json);
      setNotice(
        editingId
          ? json.bill?.updatedLinkedExpense
            ? "Bill and this month's paid expense updated."
            : "Bill updated."
          : "Fixed bill added.",
      );
      resetForm();
    } catch (err) {
      setError(err.message || "Could not save fixed bill.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUndoPayment(bill) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await apiFetch(
        `${API_BASE}/api/fixed-bills/${encodeURIComponent(bill.id)}/undo-payment`,
        { method: "POST" },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not undo payment.");
      onUpdate?.(json);
      setConfirmUndoId(null);
      setNotice(`Undid ${bill.name} payment for ${monthKey}. Bill is unpaid again.`);
    } catch (err) {
      setError(err.message || "Could not undo payment.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncMismatch(billId, billName, billAmount) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await apiFetch(
        `${API_BASE}/api/fixed-bills/${encodeURIComponent(billId)}/sync-mismatch`,
        { method: "POST" },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not sync mismatch.");
      onUpdate?.(json);
      setNotice(`Updated ${billName}'s payment for ${monthKey} to ${formatINR(billAmount)}.`);
    } catch (err) {
      setError(err.message || "Could not sync mismatch.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(billId) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await apiFetch(`${API_BASE}/api/fixed-bills/${encodeURIComponent(billId)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not delete bill.");
      onUpdate?.(json);
      setNotice("Fixed bill removed.");
    } catch (err) {
      setError(err.message || "Could not delete bill.");
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkPaid(bill) {
    if (bill.isPaidThisMonth || payingRef.current) return;
    payingRef.current = true;
    setMarkingId(bill.id);
    setError("");
    setNotice("");
    try {
      const res = await apiFetch(
        `${API_BASE}/api/fixed-bills/${encodeURIComponent(bill.id)}/mark-paid`,
        { method: "POST" },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not mark bill as paid.");
      onUpdate?.(json);
      setNotice(
        json.alreadyPaid
          ? `${bill.name} is already marked paid for ${monthKey}.`
          : `Marked ${bill.name} (${formatINR(bill.amount)}) paid and logged under Bills & Utilities.`,
      );
    } catch (err) {
      setError(err.message || "Could not mark bill as paid.");
    } finally {
      setMarkingId(null);
      payingRef.current = false;
    }
  }

  return (
    <article
      aria-label="Fixed monthly bills"
      className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-4 sm:p-5 shadow-xs flex flex-col gap-3"
    >
      <header className="flex items-center justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <CalendarClock
              className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0"
              aria-hidden="true"
            />
            <span>Fixed Bills</span>
          </h2>
          <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
            {bills.length === 0
              ? "Rent, Wi-Fi, EMI — reserved from Safe to spend"
              : `${formatINR(unpaidTotal)} unpaid reserved for ${monthKey}`}
          </p>
        </div>

        {!showForm && (
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setName("");
              setAmount("");
              setDueDay("1");
              setShowForm(true);
            }}
            className="inline-flex items-center gap-1 rounded-full border border-light-outline dark:border-dark-outline px-3 py-1.5 text-xs font-semibold hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add bill</span>
          </button>
        )}
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft px-3 py-2 text-xs font-medium"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-2xl bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft px-3 py-2 text-xs font-medium"
        >
          {notice}
        </div>
      )}

      {mismatches.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft border border-light-progress-amber/40 p-3 flex flex-col gap-2 text-xs"
        >
          <p className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Payment mismatch found for {monthKey}</span>
          </p>
          {mismatches.map((m) => (
            <div key={m.billId} className="flex items-center justify-between gap-2 flex-wrap">
              <span>
                <strong>{m.billName}</strong>: bill is {formatINR(m.billAmount)}, paid expense is{" "}
                {formatINR(m.expenseAmount ?? m.paymentAmount ?? 0)}.
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSyncMismatch(m.billId, m.billName, m.billAmount)}
                className="rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-3 py-1 text-[11px] font-semibold cursor-pointer"
              >
                Update payment to {formatINR(m.billAmount)}
              </button>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5 flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">
              {editingId ? "Edit fixed bill" : "New fixed bill"}
            </span>
            <button
              type="button"
              onClick={resetForm}
              aria-label="Close bill form"
              className="w-6 h-6 rounded-full flex items-center justify-center text-light-on-surface-muted dark:text-dark-on-surface-muted cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <input
            type="text"
            maxLength={80}
            placeholder="Bill name (e.g. Rent, Wi-Fi)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
          />

          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              step="0.01"
              min="1"
              placeholder="Amount (₹)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-3 py-2 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
            />
            <input
              type="number"
              min="1"
              max="31"
              placeholder="Due day (1–31)"
              value={dueDay}
              onChange={(e) => setDueDay(e.target.value)}
              className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-3 py-2 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
            />
          </div>

          {willUpdatePaidAmount && (
            <div
              role="note"
              className="rounded-xl bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft px-3 py-2 text-xs font-medium flex items-start gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
              <span>
                This will also update this month&apos;s payment from {formatINR(paidBeforeAmount)} to{" "}
                {formatINR(parsedDraftAmount)}.
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-0.5">
            <button
              type="button"
              onClick={resetForm}
              className="rounded-full border border-light-outline dark:border-dark-outline px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Saving..." : editingId ? "Save" : "Add bill"}
            </button>
          </div>
        </form>
      )}

      {bills.length > 0 && (
        <ul className="divide-y divide-light-outline/60 dark:divide-dark-outline/60">
          {bills.map((bill) => (
            <li
              key={bill.id}
              className="py-2.5 flex items-center justify-between gap-2.5 flex-wrap"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">{bill.name}</p>
                <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                  {formatINR(bill.amount)} · Due {ordinal(bill.dueDay)}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                {bill.isPaidThisMonth ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full bg-light-primary-soft dark:bg-dark-primary-soft text-light-india-green dark:text-dark-india-green px-2.5 py-1 text-[11px] font-semibold">
                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                      <span>Paid</span>
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmUndoId(bill.id)}
                      className="inline-flex items-center gap-1 rounded-full border border-light-outline dark:border-dark-outline px-2.5 py-1 text-[11px] font-semibold hover:bg-light-error-soft dark:hover:bg-dark-error-soft hover:text-light-on-error-soft dark:hover:text-dark-on-error-soft cursor-pointer"
                    >
                      <Undo2 className="w-3 h-3" aria-hidden="true" />
                      <span>Undo</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={markingId === bill.id || busy}
                    onClick={() => handleMarkPaid(bill)}
                    className="rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-3 py-1 text-[11px] font-semibold hover:opacity-95 disabled:opacity-50 cursor-pointer"
                  >
                    {markingId === bill.id ? "Marking..." : "Mark as paid"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => startEdit(bill)}
                  aria-label={`Edit ${bill.name}`}
                  className="w-7 h-7 rounded-full flex items-center justify-center bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
                >
                  <Pencil className="w-3 h-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDelete(bill.id)}
                  aria-label={`Delete ${bill.name}`}
                  className="w-7 h-7 rounded-full flex items-center justify-center bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-muted dark:text-dark-on-surface-muted hover:bg-light-error-soft dark:hover:bg-dark-error-soft hover:text-light-on-error-soft dark:hover:text-dark-on-error-soft cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>

              {confirmUndoId === bill.id && (
                <div className="w-full rounded-xl bg-light-error-soft/45 dark:bg-dark-error-soft/35 p-2.5 flex items-center justify-between gap-2 flex-wrap text-xs mt-1">
                  <span className="font-medium">
                    Undo payment? This removes this month&apos;s expense ({formatINR(bill.linkedExpenseAmount ?? bill.paidAmount ?? bill.amount)}) and marks {bill.name} unpaid.
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleUndoPayment(bill)}
                      className="rounded-full bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft px-3 py-1 font-semibold cursor-pointer"
                    >
                      Yes, undo
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmUndoId(null)}
                      className="rounded-full border border-light-outline dark:border-dark-outline px-3 py-1 font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
