import { AlertTriangle, CalendarDays, Info, Pencil, X } from "lucide-react";
import { useMemo, useState } from "react";
import { apiFetch } from "../utils/authSession";
import { formatINR, isFixedBillCategory } from "../utils/formatters";
import { getIstDateKey } from "../utils/insights";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

function getMondayKey(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function addDays(ymd, delta) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function getBarColorClass(pct) {
  if (pct > 90) return "bg-light-progress-coral dark:bg-dark-progress-coral";
  if (pct >= 70) return "bg-light-progress-amber dark:bg-dark-progress-amber";
  return "bg-light-india-green dark:bg-dark-india-green";
}

function LimitMeter({ label, sublabel, spent, limit }) {
  const safeLimit = Number(limit) > 0 ? Number(limit) : 500;
  const pct = (spent / safeLimit) * 100;
  const diff = Number((safeLimit - spent).toFixed(2));
  const isOver = diff < 0;
  const barWidth = Math.min(100, Math.max(0, pct));

  return (
    <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5 flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-light-on-surface-card dark:text-dark-on-surface-card">
            {label}
          </p>
          {sublabel && (
            <p className="text-[10.5px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
              {sublabel}
            </p>
          )}
        </div>
        <span
          className={`text-xs font-bold tabular-nums shrink-0 ${
            isOver
              ? "text-light-error dark:text-dark-error"
              : pct >= 70
                ? "text-light-on-saffron-soft dark:text-dark-on-saffron-soft"
                : "text-light-india-green dark:text-dark-india-green"
          }`}
        >
          {isOver ? `Over by ${formatINR(Math.abs(diff))}` : `${formatINR(diff)} left`}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-2 tabular-nums">
        <span className="text-lg font-bold text-light-on-surface-card dark:text-dark-on-surface-card">
          {formatINR(spent)}
          <span className="text-xs font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
            {" "}of {formatINR(safeLimit)}
          </span>
        </span>
        <span className="text-[11px] font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
          {Math.round(pct)}%
        </span>
      </div>

      <div className="h-2.5 w-full rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${getBarColorClass(pct)}`}
          style={{ width: `${barWidth}%` }}
        />
      </div>
    </div>
  );
}

export default function EverydayLimitsCard({ expenses = [], settings, onSettingsUpdate }) {
  const dailyLimit = Number(settings?.dailyLimit) > 0 ? Number(settings.dailyLimit) : 500;
  const weeklyLimit =
    Number(settings?.weeklyLimit) > 0 ? Number(settings.weeklyLimit) : dailyLimit * 7;

  const [editing, setEditing] = useState(false);
  const [dailyDraft, setDailyDraft] = useState(String(dailyLimit));
  const [weeklyDraft, setWeeklyDraft] = useState(String(weeklyLimit));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const stats = useMemo(() => {
    const todayIst = getIstDateKey(new Date());
    const weekStart = getMondayKey(todayIst);
    const weekEnd = addDays(weekStart, 6);

    let todayEveryday = 0;
    let todayBills = 0;
    let weekEveryday = 0;

    for (const item of expenses || []) {
      const amt = Number(item.amount) || 0;
      const itemDate = getIstDateKey(item.date || item.createdAt);
      const isBill = isFixedBillCategory(item.category);

      if (itemDate === todayIst) {
        if (isBill) todayBills += amt;
        else todayEveryday += amt;
      }
      if (itemDate >= weekStart && itemDate <= weekEnd && !isBill) {
        weekEveryday += amt;
      }
    }

    return {
      todayEveryday: Number(todayEveryday.toFixed(2)),
      todayBills: Number(todayBills.toFixed(2)),
      weekEveryday: Number(weekEveryday.toFixed(2)),
      weekStart,
      weekEnd,
    };
  }, [expenses]);

  const draftDailyNum = Number(dailyDraft);
  const draftWeeklyNum = Number(weeklyDraft);
  const dailyValid =
    dailyDraft !== "" &&
    Number.isFinite(draftDailyNum) &&
    draftDailyNum >= 50 &&
    draftDailyNum <= 100000;
  const roundedDraftDaily = dailyValid ? Math.round(draftDailyNum) : null;
  const minWeekly = roundedDraftDaily !== null ? roundedDraftDaily : null;
  const maxWeekly = roundedDraftDaily !== null ? roundedDraftDaily * 7 : null;
  const weeklyValid =
    weeklyDraft !== "" &&
    Number.isFinite(draftWeeklyNum) &&
    minWeekly !== null &&
    Math.round(draftWeeklyNum) >= minWeekly &&
    Math.round(draftWeeklyNum) <= maxWeekly;
  const canSave = dailyValid && weeklyValid && !saving;

  const savedOutOfRange = weeklyLimit < dailyLimit || weeklyLimit > dailyLimit * 7;

  function openEdit() {
    setDailyDraft(String(dailyLimit));
    setWeeklyDraft(String(weeklyLimit));
    setError("");
    setNotice("");
    setEditing(true);
  }

  async function handleSave(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    if (!dailyValid) {
      setError("Daily limit must be between ₹50 and ₹1,00,000.");
      return;
    }
    if (!weeklyValid) {
      setError(`Enter ${formatINR(minWeekly)} to ${formatINR(maxWeekly)}.`);
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch(`${API_BASE}/api/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dailyLimit: roundedDraftDaily,
          weeklyLimit: Math.round(draftWeeklyNum),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}: Could not save spending limits.`);
      if (json.settings) onSettingsUpdate?.(json.settings);
      setEditing(false);
      setNotice("Limits saved");
    } catch (err) {
      setError(err.message || "Could not save spending limits.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <article
      aria-label="Daily and weekly everyday limits"
      className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-card dark:text-dark-on-surface-card border border-light-outline dark:border-dark-outline p-4 sm:p-5 shadow-xs flex flex-col gap-3"
    >
      <header className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft flex items-center justify-center shrink-0">
            <CalendarDays className="w-4 h-4" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-semibold leading-tight">Today &amp; This Week</h2>
            <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Everyday limits (IST, Mon–Sun)
            </p>
          </div>
        </div>

        {!editing && (
          <button
            type="button"
            onClick={openEdit}
            className="inline-flex items-center gap-1 rounded-full border border-light-outline dark:border-dark-outline px-3 py-1 text-xs font-semibold hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft cursor-pointer"
          >
            <Pencil className="w-3 h-3" aria-hidden="true" />
            <span>Edit limits</span>
          </button>
        )}
      </header>

      {editing && (
        <form
          onSubmit={handleSave}
          noValidate
          className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5 flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Edit everyday limits</span>
            <button
              type="button"
              onClick={() => setEditing(false)}
              aria-label="Close limits editor"
              className="w-6 h-6 rounded-full flex items-center justify-center text-light-on-surface-muted dark:text-dark-on-surface-muted cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Daily limit (₹)
              </span>
              <input
                type="number"
                min={50}
                max={100000}
                step={1}
                value={dailyDraft}
                onChange={(e) => setDailyDraft(e.target.value)}
                className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-3 py-2 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
                Weekly limit (₹, Mon–Sun)
              </span>
              <input
                type="number"
                min={minWeekly ?? 50}
                max={maxWeekly ?? 700000}
                step={1}
                value={weeklyDraft}
                onChange={(e) => setWeeklyDraft(e.target.value)}
                className={`rounded-xl border px-3 py-2 text-sm font-bold tabular-nums bg-light-surface-card dark:bg-dark-surface-card focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary ${
                  dailyValid && !weeklyValid
                    ? "border-light-progress-coral dark:border-dark-progress-coral"
                    : "border-light-outline dark:border-dark-outline"
                }`}
              />
              {minWeekly !== null && maxWeekly !== null && (
                <span
                  className={`text-[11px] font-medium ${
                    weeklyValid
                      ? "text-light-on-surface-muted dark:text-dark-on-surface-muted"
                      : "text-light-error dark:text-dark-error"
                  }`}
                >
                  Enter {formatINR(minWeekly)} to {formatINR(maxWeekly)}
                </span>
              )}
            </label>
          </div>

          {error && (
            <p className="text-[11px] font-medium text-light-error dark:text-dark-error">{error}</p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-full border border-light-outline dark:border-dark-outline px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSave}
              className="rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-1.5 text-xs font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              {saving ? "Saving..." : "Save limits"}
            </button>
          </div>
        </form>
      )}

      {!editing && notice && (
        <p
          role="status"
          className="rounded-xl bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft px-3 py-2 text-xs font-semibold"
        >
          {notice}
        </p>
      )}

      {!editing && savedOutOfRange && (
        <p
          role="alert"
          className="rounded-xl bg-light-error-soft/60 dark:bg-dark-error-soft/50 text-light-on-error-soft dark:text-dark-on-error-soft px-3 py-2 text-[11px] font-medium flex items-center gap-1.5"
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            Your saved weekly limit ({formatINR(weeklyLimit)}) is outside the allowed range for a{" "}
            {formatINR(dailyLimit)} daily limit. Please edit it to between {formatINR(dailyLimit)} and{" "}
            {formatINR(dailyLimit * 7)}.
          </span>
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <LimitMeter label="Today" spent={stats.todayEveryday} limit={dailyLimit} />
        <LimitMeter
          label="This week"
          sublabel={`${stats.weekStart} to ${stats.weekEnd}`}
          spent={stats.weekEveryday}
          limit={weeklyLimit}
        />
      </div>

      <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted flex items-center gap-1.5">
        <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>
          Excludes Bills &amp; Utilities
          {stats.todayBills > 0 ? ` (${formatINR(stats.todayBills)} today).` : "."}
        </span>
      </p>
    </article>
  );
}
