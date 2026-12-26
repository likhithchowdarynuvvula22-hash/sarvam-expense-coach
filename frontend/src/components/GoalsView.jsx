import {
  ChevronDown,
  ChevronUp,
  History,
  Lock,
  MinusCircle,
  Pencil,
  Plus,
  PlusCircle,
  Star,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { apiFetch } from "../utils/authSession";
import { formatDisplayDate, formatINR } from "../utils/formatters";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

function formatTimestamp(iso) {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function GoalsView({ goals = [], onGoalsChange }) {
  const [showCreate, setShowCreate] = useState(goals.length === 0);
  const [editingGoalId, setEditingGoalId] = useState(null);
  const [txState, setTxState] = useState(null); // { goalId, type: "add" | "withdraw" }
  const [expandedHistory, setExpandedHistory] = useState({});
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [savedAmount, setSavedAmount] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [isPrimary, setIsPrimary] = useState(false);

  const [txAmount, setTxAmount] = useState("");
  const [txNote, setTxNote] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function resetForm() {
    setName("");
    setTargetAmount("");
    setSavedAmount("");
    setTargetDate("");
    setIsPrimary(false);
    setEditingGoalId(null);
    setShowCreate(false);
  }

  function startEdit(goal) {
    setError("");
    setNotice("");
    setShowCreate(true);
    setEditingGoalId(goal.id);
    setName(goal.name);
    setTargetAmount(String(goal.targetAmount));
    setSavedAmount(String(goal.savedAmount));
    setTargetDate(goal.targetDate || "");
    setIsPrimary(goal.isPrimary);
  }

  async function handleSaveGoal(e) {
    e.preventDefault();
    setError("");
    setNotice("");

    const numTarget = Number(targetAmount);
    if (!name.trim()) {
      setError("Please enter a goal name.");
      return;
    }
    if (!Number.isFinite(numTarget) || numTarget <= 0) {
      setError("Target amount must be a positive number.");
      return;
    }
    const numSaved = savedAmount === "" ? 0 : Number(savedAmount);
    if (!editingGoalId && (!Number.isFinite(numSaved) || numSaved < 0)) {
      setError("Starting saved amount cannot be negative.");
      return;
    }

    setBusy(true);
    try {
      const url = editingGoalId
        ? `${API_BASE}/api/goals/${encodeURIComponent(editingGoalId)}`
        : `${API_BASE}/api/goals`;
      const method = editingGoalId ? "PUT" : "POST";
      const body = editingGoalId
        ? {
            name: name.trim(),
            targetAmount: numTarget,
            targetDate: targetDate || null,
            isPrimary,
          }
        : {
            name: name.trim(),
            targetAmount: numTarget,
            savedAmount: numSaved,
            targetDate: targetDate || null,
            isPrimary,
          };

      const res = await apiFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}: Could not save goal.`);
      if (Array.isArray(json.goals)) onGoalsChange?.(json.goals);
      setNotice(editingGoalId ? "Goal updated." : "Savings goal created!");
      resetForm();
    } catch (err) {
      setError(err.message || "Could not save goal.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSetPrimary(goalId) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await apiFetch(`${API_BASE}/api/goals/${encodeURIComponent(goalId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPrimary: true }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not update main goal.");
      if (Array.isArray(json.goals)) onGoalsChange?.(json.goals);
      setNotice("Main goal updated for your Home screen.");
    } catch (err) {
      setError(err.message || "Could not update main goal.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(goalId) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await apiFetch(`${API_BASE}/api/goals/${encodeURIComponent(goalId)}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not delete goal.");
      if (Array.isArray(json.goals)) onGoalsChange?.(json.goals);
      setConfirmDeleteId(null);
      setNotice("Goal deleted.");
    } catch (err) {
      setError(err.message || "Could not delete goal.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRecordTx(e) {
    e.preventDefault();
    if (!txState) return;
    setError("");
    setNotice("");

    const amt = Number(txAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError("Enter a positive amount.");
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch(
        `${API_BASE}/api/goals/${encodeURIComponent(txState.goalId)}/transactions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: txState.type,
            amount: amt,
            note: txNote.trim(),
          }),
        },
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not record savings update.");
      if (Array.isArray(json.goals)) onGoalsChange?.(json.goals);
      setNotice(
        txState.type === "add"
          ? `Recorded +${formatINR(amt)} toward your goal (not counted as an expense).`
          : `Recorded -${formatINR(amt)} withdrawal.`,
      );
      setTxState(null);
      setTxAmount("");
      setTxNote("");
    } catch (err) {
      setError(err.message || "Could not record update.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5 w-full max-w-4xl mx-auto">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Target className="w-5 h-5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <span>Savings Goals</span>
          </h2>
          <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted mt-0.5 flex items-center gap-1.5 flex-wrap">
            <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span>
              Private to you · Records savings progress only (does not move real money or count as an expense)
            </span>
          </p>
        </div>

        {!showCreate && (
          <button
            type="button"
            onClick={() => {
              setEditingGoalId(null);
              setName("");
              setTargetAmount("");
              setSavedAmount("");
              setTargetDate("");
              setIsPrimary(goals.length === 0);
              setShowCreate(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 text-xs font-semibold shadow-xs hover:opacity-95 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New goal</span>
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft px-4 py-3 text-xs font-medium"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-2xl bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft px-4 py-3 text-xs font-medium"
        >
          {notice}
        </div>
      )}

      {/* Create / Edit Form */}
      {showCreate && (
        <form
          onSubmit={handleSaveGoal}
          className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-3.5"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">
              {editingGoalId ? "Edit savings goal" : "Create a savings goal"}
            </h3>
            <button
              type="button"
              onClick={resetForm}
              aria-label="Close goal form"
              className="w-7 h-7 rounded-full flex items-center justify-center text-light-on-surface-muted dark:text-dark-on-surface-muted hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Goal name *
              </span>
              <input
                type="text"
                maxLength={80}
                placeholder="e.g. Emergency Fund, New Phone, Family Trip"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Target amount (₹) *
              </span>
              <input
                type="number"
                step="0.01"
                min="1"
                placeholder="e.g. 20000"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
            </label>

            {!editingGoalId && (
              <label className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Already saved (₹, optional)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0"
                  value={savedAmount}
                  onChange={(e) => setSavedAmount(e.target.value)}
                  className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                />
              </label>
            )}

            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Target date (optional)
              </span>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
            </label>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={isPrimary}
              onChange={(e) => setIsPrimary(e.target.checked)}
              className="w-4 h-4 accent-light-primary dark:accent-dark-primary cursor-pointer"
            />
            <span>Show as my main goal on Home</span>
          </label>

          <div className="flex items-center gap-2 justify-end pt-1">
            <button
              type="button"
              onClick={resetForm}
              className="rounded-full border border-light-outline dark:border-dark-outline px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-5 py-2 text-xs font-semibold hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Saving..." : editingGoalId ? "Save changes" : "Create goal"}
            </button>
          </div>
        </form>
      )}

      {/* Goals List */}
      {goals.length === 0 ? (
        <div className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-6 text-center text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
          No savings goals yet. Create your first goal above to track your progress!
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {goals.map((goal) => {
            const done = goal.remaining <= 0;
            const historyOpen = Boolean(expandedHistory[goal.id]);
            const activeTx = txState?.goalId === goal.id ? txState : null;

            return (
              <article
                key={goal.id}
                className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-3.5"
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold">{goal.name}</h3>
                      {goal.isPrimary && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft px-2 py-0.5 text-[10.5px] font-semibold">
                          <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                          <span>Main goal</span>
                        </span>
                      )}
                      {done && (
                        <span className="rounded-full bg-light-primary-soft dark:bg-dark-primary-soft text-light-india-green dark:text-dark-india-green px-2 py-0.5 text-[10.5px] font-semibold">
                          Goal reached!
                        </span>
                      )}
                    </div>
                    {goal.targetDate && (
                      <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted mt-0.5">
                        Target date: {formatDisplayDate(goal.targetDate)}
                        {!done && goal.weeklyTarget !== null && (
                          <> · Save <strong>{formatINR(goal.weeklyTarget)}/week</strong></>
                        )}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!goal.isPrimary && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSetPrimary(goal.id)}
                        title="Set as main goal"
                        className="inline-flex items-center gap-1 rounded-full border border-light-outline dark:border-dark-outline px-2.5 py-1 text-[11px] font-semibold hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft cursor-pointer"
                      >
                        <Star className="w-3 h-3" aria-hidden="true" />
                        <span>Set main</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startEdit(goal)}
                      aria-label={`Edit ${goal.name}`}
                      className="w-8 h-8 rounded-full flex items-center justify-center bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(goal.id)}
                      aria-label={`Delete ${goal.name}`}
                      className="w-8 h-8 rounded-full flex items-center justify-center bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-muted dark:text-dark-on-surface-muted hover:bg-light-error-soft dark:hover:bg-dark-error-soft hover:text-light-on-error-soft dark:hover:text-dark-on-error-soft cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {confirmDeleteId === goal.id && (
                  <div className="rounded-2xl bg-light-error-soft/50 dark:bg-dark-error-soft/40 p-3 flex items-center justify-between gap-2 flex-wrap text-xs">
                    <span className="font-semibold">Delete &ldquo;{goal.name}&rdquo; and its history?</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(goal.id)}
                        className="rounded-full bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft px-3 py-1 font-semibold cursor-pointer"
                      >
                        Yes, delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-full border border-light-outline dark:border-dark-outline px-3 py-1 font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Progress Bar + Stats */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <span className="text-lg font-bold tabular-nums text-light-primary dark:text-dark-primary">
                      {formatINR(goal.savedAmount)}
                      <span className="text-xs font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        {" "}of {formatINR(goal.targetAmount)}
                      </span>
                    </span>
                    <span className="text-xs font-semibold tabular-nums">
                      {done ? "Completed" : `${formatINR(goal.remaining)} left`} · {goal.percentComplete}%
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle overflow-hidden">
                    <div
                      className="h-full rounded-full budget-progress-gradient transition-all duration-300"
                      style={{ width: `${Math.max(0, goal.percentComplete)}%` }}
                    />
                  </div>
                </div>

                {/* Add / Withdraw Buttons */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTxState({ goalId: goal.id, type: "add" });
                      setTxAmount("");
                      setTxNote("");
                      setError("");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add money</span>
                  </button>

                  <button
                    type="button"
                    disabled={goal.savedAmount <= 0}
                    onClick={() => {
                      setTxState({ goalId: goal.id, type: "withdraw" });
                      setTxAmount("");
                      setTxNote("");
                      setError("");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline px-3.5 py-1.5 text-xs font-semibold hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle disabled:opacity-45 cursor-pointer"
                  >
                    <MinusCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Withdraw</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setExpandedHistory((prev) => ({ ...prev, [goal.id]: !prev[goal.id] }))
                    }
                    className="ml-auto inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>History ({goal.entries?.length || 0})</span>
                    {historyOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {/* Inline Add / Withdraw Form */}
                {activeTx && (
                  <form
                    onSubmit={handleRecordTx}
                    className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5 flex flex-col gap-2.5"
                  >
                    <p className="text-xs font-semibold">
                      {activeTx.type === "add"
                        ? "Record savings added (does not move real money)"
                        : "Record withdrawal (does not move real money)"}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="number"
                        step="0.01"
                        min="1"
                        max={activeTx.type === "withdraw" ? goal.savedAmount : undefined}
                        placeholder="Amount (₹)"
                        value={txAmount}
                        onChange={(e) => setTxAmount(e.target.value)}
                        className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-3 py-2 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                      />
                      <input
                        type="text"
                        maxLength={120}
                        placeholder="Note (optional)"
                        value={txNote}
                        onChange={(e) => setTxNote(e.target.value)}
                        className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                      />
                    </div>
                    <div className="flex gap-2 justify-end">
                      <button
                        type="button"
                        onClick={() => setTxState(null)}
                        className="rounded-full border border-light-outline dark:border-dark-outline px-3 py-1.5 text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {busy
                          ? "Saving..."
                          : activeTx.type === "add"
                            ? "Confirm & add"
                            : "Confirm withdraw"}
                      </button>
                    </div>
                  </form>
                )}

                {/* History */}
                {historyOpen && (
                  <ul className="divide-y divide-light-outline/60 dark:divide-dark-outline/60 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-3.5 py-1 text-xs">
                    {(goal.entries || []).map((entry) => (
                      <li key={entry.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium truncate">{entry.note || entry.type}</p>
                          <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                            {formatTimestamp(entry.createdAt)}
                          </p>
                        </div>
                        {entry.amount > 0 && (
                          <span
                            className={`font-bold tabular-nums shrink-0 ${
                              entry.type === "withdraw"
                                ? "text-light-error dark:text-dark-error"
                                : "text-light-india-green dark:text-dark-india-green"
                            }`}
                          >
                            {entry.type === "withdraw" ? "-" : "+"}
                            {formatINR(entry.amount)}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
