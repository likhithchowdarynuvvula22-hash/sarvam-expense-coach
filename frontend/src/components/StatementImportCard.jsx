import {
  AlertTriangle,
  Check,
  FileSpreadsheet,
  Lock,
  LockOpen,
  Upload,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { apiFetch } from "../utils/authSession";
import { formatDisplayDate, formatINR } from "../utils/formatters";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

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

function makeClientId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `stmt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function StatementImportCard({ onSaveBatch, onCancel, isSaving = false }) {
  const [step, setStep] = useState("upload"); // "upload" | "map" | "review"
  const [file, setFile] = useState(null);
  const [headers, setHeaders] = useState([]);
  const [sampleRows, setSampleRows] = useState([]);
  const [totalDataRows, setTotalDataRows] = useState(0);

  const [dateCol, setDateCol] = useState(0);
  const [descriptionCol, setDescriptionCol] = useState(1);
  const [debitCol, setDebitCol] = useState(2);

  const [items, setItems] = useState([]);
  const [stats, setStats] = useState({ skippedCreditsOrEmpty: 0, skippedInvalidDates: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const fileInputRef = useRef(null);
  const savingRef = useRef(false);

  const selectedItems = useMemo(() => items.filter((it) => it.selected), [items]);
  const selectedTotal = useMemo(
    () => selectedItems.reduce((sum, it) => sum + (Number(it.amount) || 0), 0),
    [selectedItems],
  );

  async function handleFileSelect(e) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    setError("");
    setFile(picked);
    setBusy(true);

    try {
      const formData = new FormData();
      formData.append("statement", picked, picked.name);

      const res = await apiFetch(`${API_BASE}/api/expense/statement/preview`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not read CSV file.");

      setHeaders(json.headers || []);
      setSampleRows(json.sampleRows || []);
      setTotalDataRows(json.totalDataRows || 0);
      setDateCol(json.suggestedMapping?.date ?? 0);
      setDescriptionCol(json.suggestedMapping?.description ?? 1);
      setDebitCol(json.suggestedMapping?.debit ?? 2);
      setStep("map");
    } catch (err) {
      setError(err.message || "Could not read CSV file.");
      setFile(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleParse() {
    if (!file) return;
    setError("");
    setBusy(true);
    try {
      const formData = new FormData();
      formData.append("statement", file, file.name);
      formData.append("dateCol", String(dateCol));
      formData.append("descriptionCol", String(descriptionCol));
      formData.append("debitCol", String(debitCol));

      const res = await apiFetch(`${API_BASE}/api/expense/statement/parse`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not parse statement rows.");

      const hydrated = (json.items || []).map((item) => ({
        ...item,
        clientId: makeClientId(),
      }));
      setItems(hydrated);
      setStats({
        skippedCreditsOrEmpty: json.skippedCreditsOrEmpty || 0,
        skippedInvalidDates: json.skippedInvalidDates || 0,
      });
      setStep("review");
    } catch (err) {
      setError(err.message || "Could not parse statement.");
    } finally {
      setBusy(false);
    }
  }

  function updateItem(clientId, patch) {
    setItems((prev) => prev.map((it) => (it.clientId === clientId ? { ...it, ...patch } : it)));
  }

  async function handleConfirmSave() {
    if (isSaving || savingRef.current || selectedItems.length === 0) return;
    savingRef.current = true;
    setError("");
    try {
      const payload = selectedItems.map((it) => ({
        clientId: it.clientId,
        amount: it.amount,
        merchant: it.merchant,
        category: it.category,
        date: it.date,
        isPrivate: Boolean(it.isPrivate),
        source: "statement",
        nudge: "Imported from bank statement (CSV).",
      }));
      const res = await onSaveBatch(payload);
      if (res?.error) {
        setError(res.error);
      }
    } finally {
      savingRef.current = false;
    }
  }

  return (
    <article
      aria-label="Import bank statement CSV"
      className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline shadow-md overflow-hidden"
    >
      <div className="tricolor-receipt-bar h-1.5 w-full" aria-hidden="true" />

      <div className="p-4 sm:p-5 flex flex-col gap-3.5">
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold leading-tight">Import bank statement (CSV)</h3>
              <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                No AI calls · File is never stored · Account &amp; UPI IDs stripped
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving || busy}
            aria-label="Close statement import"
            className="w-8 h-8 rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-muted dark:text-dark-on-surface-muted flex items-center justify-center hover:bg-light-error-soft dark:hover:bg-dark-error-soft hover:text-light-on-error-soft dark:hover:text-dark-on-error-soft cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-2xl bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft px-3.5 py-2.5 text-xs font-medium"
          >
            {error}
          </div>
        )}

        {/* Step 1: Choose CSV */}
        {step === "upload" && (
          <div className="flex flex-col gap-3 items-center text-center rounded-2xl border border-dashed border-light-outline-strong dark:border-dark-outline-strong bg-light-surface dark:bg-dark-surface p-6">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={handleFileSelect}
            />
            <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted max-w-sm leading-relaxed">
              Upload a bank statement <strong>.csv</strong> (max 2 MB). Only debit rows with Indian{" "}
              <strong>DD/MM/YYYY</strong> dates are imported, and nothing is saved until you confirm.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-5 py-2.5 text-xs font-semibold hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{busy ? "Reading CSV..." : "Choose CSV file"}</span>
            </button>
          </div>
        )}

        {/* Step 2: Column mapping */}
        {step === "map" && (
          <div className="flex flex-col gap-3">
            <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Found <strong>{totalDataRows}</strong> rows in <strong>{file?.name}</strong>. Match the
              columns below:
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { label: "Date (DD/MM/YYYY)", val: dateCol, set: setDateCol },
                { label: "Description", val: descriptionCol, set: setDescriptionCol },
                { label: "Debit amount", val: debitCol, set: setDebitCol },
              ].map(({ label, val, set }) => (
                <label key={label} className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    {label}
                  </span>
                  <select
                    value={val}
                    onChange={(e) => set(Number(e.target.value))}
                    className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-2.5 py-2 text-xs font-semibold"
                  >
                    {headers.map((h, i) => (
                      <option key={`${h}-${i}`} value={i}>
                        {h || `Column ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>

            {sampleRows.length > 0 && (
              <div className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface p-2.5 overflow-x-auto">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr className="text-light-on-surface-muted dark:text-dark-on-surface-muted border-b border-light-outline/60 dark:border-dark-outline/60">
                      <th className="py-1 pr-2">Date</th>
                      <th className="py-1 pr-2">Description</th>
                      <th className="py-1 text-right">Debit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sampleRows.slice(0, 3).map((r, idx) => (
                      <tr key={idx} className="border-b last:border-0 border-light-outline/40 dark:border-dark-outline/40">
                        <td className="py-1 pr-2 whitespace-nowrap">{r[dateCol] || "—"}</td>
                        <td className="py-1 pr-2 max-w-[180px] truncate">{r[descriptionCol] || "—"}</td>
                        <td className="py-1 text-right whitespace-nowrap tabular-nums">{r[debitCol] || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setStep("upload");
                  setFile(null);
                }}
                className="rounded-full border border-light-outline dark:border-dark-outline px-3.5 py-2 text-xs font-semibold cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleParse}
                className="rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {busy ? "Scanning debits..." : "Preview debits"}
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Review & confirm */}
        {step === "review" && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
              <span>
                {items.length} debit{items.length === 1 ? "" : "s"} found
                {stats.skippedCreditsOrEmpty > 0 && ` · ${stats.skippedCreditsOrEmpty} credit/blank skipped`}
                {stats.skippedInvalidDates > 0 && ` · ${stats.skippedInvalidDates} invalid/future date skipped`}
              </span>
              <span className="font-semibold text-light-primary dark:text-dark-primary tabular-nums">
                Selected: {selectedItems.length} ({formatINR(selectedTotal)})
              </span>
            </div>

            {items.length === 0 ? (
              <p className="text-xs text-center py-4 text-light-on-surface-muted dark:text-dark-on-surface-muted">
                No valid debit transactions found with the selected columns.
              </p>
            ) : (
              <ul className="max-h-80 overflow-y-auto divide-y divide-light-outline dark:divide-dark-outline rounded-2xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface">
                {items.map((it) => (
                  <li
                    key={it.clientId}
                    className={`p-3 flex flex-col gap-2 ${
                      it.isDuplicate ? "bg-light-saffron-soft/35 dark:bg-dark-saffron-soft/25" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-start gap-2 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={it.selected}
                          onChange={(e) => updateItem(it.clientId, { selected: e.target.checked })}
                          className="mt-0.5 w-4 h-4 accent-light-primary dark:accent-dark-primary cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{it.merchant}</p>
                          <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                            {formatDisplayDate(it.date)}
                          </p>
                        </div>
                      </label>
                      <span className="text-xs font-bold tabular-nums shrink-0">
                        {formatINR(it.amount)}
                      </span>
                    </div>

                    {it.isDuplicate && (
                      <p className="text-[10.5px] font-medium text-light-on-saffron-soft dark:text-dark-on-saffron-soft flex items-center gap-1 ml-6">
                        <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Possible duplicate — {it.duplicateReason}</span>
                      </p>
                    )}

                    <div className="flex items-center gap-2 flex-wrap ml-6">
                      <select
                        value={it.category}
                        onChange={(e) => updateItem(it.clientId, { category: e.target.value })}
                        aria-label={`Category for ${it.merchant}`}
                        className="rounded-lg border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-2 py-1 text-[11px] font-semibold"
                      >
                        {CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => updateItem(it.clientId, { isPrivate: !it.isPrivate })}
                        aria-pressed={it.isPrivate}
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${
                          it.isPrivate
                            ? "bg-light-primary-soft dark:bg-dark-primary-soft border-light-primary/40 text-light-primary dark:text-dark-primary"
                            : "border-light-outline dark:border-dark-outline text-light-on-surface-muted dark:text-dark-on-surface-muted"
                        }`}
                      >
                        {it.isPrivate ? <Lock className="w-3 h-3" /> : <LockOpen className="w-3 h-3" />}
                        <span>{it.isPrivate ? "Private" : "Shared"}</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <p className="text-[10.5px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Older imports do not change your check-in streak and respect family join-date rules.
            </p>

            <footer className="flex items-center justify-between gap-2 flex-wrap pt-1">
              <button
                type="button"
                onClick={() => setStep("map")}
                className="rounded-full border border-light-outline dark:border-dark-outline px-3.5 py-2 text-xs font-semibold cursor-pointer"
              >
                Remap columns
              </button>
              <button
                type="button"
                disabled={isSaving || selectedItems.length === 0}
                onClick={handleConfirmSave}
                className="inline-flex items-center gap-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-5 py-2 text-xs font-semibold hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {isSaving
                    ? "Importing..."
                    : `Import ${selectedItems.length} debit${selectedItems.length === 1 ? "" : "s"}`}
                </span>
              </button>
            </footer>
          </div>
        )}
      </div>
    </article>
  );
}
