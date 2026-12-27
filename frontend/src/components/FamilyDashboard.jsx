import { BarChart3, Lock, Pencil, PieChart as PieIcon, Users, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch } from "../utils/authSession";
import { formatDisplayDate, formatINR } from "../utils/formatters";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

const PERIODS = [
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
];

const CATEGORY_COLORS = {
  "Food & Dining": "#ea580c",
  Groceries: "#16a34a",
  Transport: "#2563eb",
  "Bills & Utilities": "#dc2626",
  Shopping: "#db2777",
  Health: "#0d9488",
  Entertainment: "#9333ea",
  Travel: "#0891b2",
  Education: "#ca8a04",
  Other: "#64748b",
  Private: "#475569",
};

function getBarColorClass(pct) {
  if (pct > 90) return "bg-light-progress-coral dark:bg-dark-progress-coral";
  if (pct >= 70) return "bg-light-progress-amber dark:bg-dark-progress-amber";
  return "bg-light-india-green dark:bg-dark-india-green";
}

function getColor(name, idx) {
  const fallback = ["#ea580c", "#16a34a", "#2563eb", "#9333ea", "#0d9488", "#ca8a04", "#db2777"];
  return CATEGORY_COLORS[name] || fallback[idx % fallback.length];
}

export default function FamilyDashboard({ refreshKey = 0, settings, onSettingsUpdate }) {
  const [period, setPeriod] = useState("monthly");
  const [chartType, setChartType] = useState("bar");
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [editingMyLimits, setEditingMyLimits] = useState(false);
  const [dailyDraft, setDailyDraft] = useState("");
  const [weeklyDraft, setWeeklyDraft] = useState("");
  const [savingLimits, setSavingLimits] = useState(false);
  const [limitError, setLimitError] = useState("");
  const [limitNotice, setLimitNotice] = useState("");

  const loadDashboard = useCallback(async (selectedPeriod) => {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch(
        `${API_BASE}/api/family/dashboard?period=${encodeURIComponent(selectedPeriod)}`,
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}: Could not load dashboard.`);
      setDashboard(json);
    } catch (err) {
      setError(err.message || "Could not load family dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(period);
  }, [period, refreshKey, loadDashboard]);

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
  const canSaveLimits = dailyValid && weeklyValid && !savingLimits;

  function openMyLimitsEditor(member) {
    const d = Number(settings?.dailyLimit ?? member.dailyLimit) || 500;
    const w = Number(settings?.weeklyLimit ?? member.weeklyLimit) || d * 7;
    setDailyDraft(String(d));
    setWeeklyDraft(String(w));
    setLimitError("");
    setLimitNotice("");
    setEditingMyLimits(true);
  }

  async function handleSaveMyLimits(e) {
    e.preventDefault();
    setLimitError("");
    setLimitNotice("");
    if (!dailyValid) {
      setLimitError("Daily limit must be between ₹50 and ₹1,00,000.");
      return;
    }
    if (!weeklyValid) {
      setLimitError(`Enter ${formatINR(minWeekly)} to ${formatINR(maxWeekly)}.`);
      return;
    }

    setSavingLimits(true);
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
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}: Could not save limits.`);
      if (json.settings) onSettingsUpdate?.(json.settings);
      setEditingMyLimits(false);
      setLimitNotice("Limits saved");
      await loadDashboard(period);
    } catch (err) {
      setLimitError(err.message || "Could not save limits.");
    } finally {
      setSavingLimits(false);
    }
  }

  if (error) {
    return (
      <div className="rounded-2xl bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft px-4 py-3 text-xs font-medium">
        {error}
      </div>
    );
  }

  const totals = dashboard?.totals || {
    monthlyBudget: 0,
    monthlySpent: 0,
    monthlyRemaining: 0,
    dailyLimit: 0,
    weeklyLimit: 0,
    periodLimit: 0,
    periodSpent: 0,
    periodEverydaySpent: 0,
    periodLimitRemaining: 0,
  };
  const members = dashboard?.members || [];
  const categoryTotals = dashboard?.categoryTotals || [];
  const expenses = dashboard?.expenses || [];
  const monthlyOver = totals.monthlyRemaining < 0;
  const pctUsed =
    totals.monthlyBudget > 0
      ? Math.min(100, (totals.monthlySpent / totals.monthlyBudget) * 100)
      : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Period Switcher */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div
          className="inline-flex p-1 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline"
          role="tablist"
          aria-label="Family spending period"
        >
          {PERIODS.map((p) => {
            const active = period === p.id;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPeriod(p.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-xs"
                    : "text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {dashboard?.periodBounds?.label && (
          <span className="text-xs font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
            {dashboard.periodBounds.label} · IST
          </span>
        )}
      </div>

      {/* Totals Card */}
      <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="min-w-0">
            <h3 className="text-base font-semibold">Family Totals</h3>
            <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
              {period === "monthly"
                ? "Monthly budget is the sum of all members' monthly budgets"
                : "Budgets & remaining amounts are monthly · Includes spending since each member joined"}
            </p>
          </div>
          {loading && (
            <span className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Updating...
            </span>
          )}
        </div>

        <div
          className={`grid gap-3 ${
            period === "monthly" ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2 lg:grid-cols-4"
          }`}
        >
          {period !== "monthly" && (
            <div className="rounded-2xl bg-light-primary-soft/65 dark:bg-dark-primary-soft/55 p-3.5">
              <p className="text-[11px] font-semibold text-light-on-primary-soft dark:text-dark-on-primary-soft">
                {period === "daily" ? "Today's spent" : "This week's spent"}
              </p>
              <p className="text-lg font-bold tabular-nums mt-0.5">
                {formatINR(totals.periodSpent)}
              </p>
            </div>
          )}

          <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5">
            <p className="text-[11px] font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Monthly budget
            </p>
            <p className="text-lg font-bold tabular-nums mt-0.5">
              {formatINR(totals.monthlyBudget)}
            </p>
          </div>

          <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5">
            <p className="text-[11px] font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Monthly spent
            </p>
            <p className="text-lg font-bold tabular-nums mt-0.5">
              {formatINR(totals.monthlySpent)}
            </p>
          </div>

          <div
            className={`rounded-2xl p-3.5 border ${
              monthlyOver
                ? "bg-light-error-soft/60 dark:bg-dark-error-soft/50 border-light-progress-coral/40"
                : "bg-light-surface dark:bg-dark-surface border-light-outline dark:border-dark-outline"
            }`}
          >
            <p className="text-[11px] font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
              {monthlyOver ? "Monthly over budget" : "Monthly remaining"}
            </p>
            <p
              className={`text-lg font-bold tabular-nums mt-0.5 ${
                monthlyOver ? "text-light-error dark:text-dark-error" : ""
              }`}
            >
              {formatINR(Math.abs(totals.monthlyRemaining))}
            </p>
          </div>
        </div>

        <div className="h-2.5 w-full rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              monthlyOver
                ? "bg-light-progress-coral dark:bg-dark-progress-coral"
                : "budget-progress-gradient"
            }`}
            style={{ width: `${Math.max(0, pctUsed)}%` }}
          />
        </div>

        {/* Daily / Weekly Family Everyday Limit Bar (Monthly stays unchanged) */}
        {period !== "monthly" && totals.periodLimit > 0 && (() => {
          const limPct = (totals.periodEverydaySpent / totals.periodLimit) * 100;
          const limOver = totals.periodLimitRemaining < 0;
          return (
            <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5 flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2 flex-wrap">
                <span className="text-xs font-semibold">
                  Family {period === "daily" ? "daily" : "weekly"} everyday limit (excl. bills)
                </span>
                <span
                  className={`text-xs font-bold tabular-nums ${
                    limOver
                      ? "text-light-error dark:text-dark-error"
                      : limPct >= 70
                        ? "text-light-on-saffron-soft dark:text-dark-on-saffron-soft"
                        : "text-light-india-green dark:text-dark-india-green"
                  }`}
                >
                  {limOver
                    ? `Over by ${formatINR(Math.abs(totals.periodLimitRemaining))}`
                    : `${formatINR(totals.periodLimitRemaining)} left`}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                <span className="font-bold">
                  {formatINR(totals.periodEverydaySpent)} of {formatINR(totals.periodLimit)}
                </span>
                <span className="text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  {Math.round(limPct)}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${getBarColorClass(limPct)}`}
                  style={{ width: `${Math.min(100, Math.max(0, limPct))}%` }}
                />
              </div>
            </div>
          );
        })()}
      </section>

      {/* Member Breakdown */}
      <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-3.5">
        <h3 className="text-base font-semibold flex items-center gap-2">
          <Users className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
          <span>
            {period === "monthly"
              ? "Members (monthly budgets)"
              : `Members (${period === "daily" ? "daily" : "weekly"} limits · only you can edit yours)`}
          </span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {members.map((m) => {
            const over = m.monthlyRemaining < 0;
            const periodLimOver = (m.periodLimitRemaining ?? 0) < 0;
            const periodLimPct =
              m.periodLimit > 0 ? ((m.periodEverydaySpent || 0) / m.periodLimit) * 100 : 0;
            return (
              <article
                key={m.id}
                className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5 flex flex-col gap-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">
                      {m.name} {m.isCurrentUser ? "(you)" : ""}
                    </p>
                    <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      Sharing from {m.joinedDate}
                    </p>
                  </div>
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft shrink-0">
                    {m.role === "admin" ? "Admin" : "Member"}
                  </span>
                </div>

                {period !== "monthly" && (
                  <div className="flex flex-col gap-1.5 pt-1 border-t border-light-outline/60 dark:border-dark-outline/60">
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <p className="text-[10px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                          {period === "daily" ? "Daily limit" : "Weekly limit"}
                        </p>
                        <p className="font-semibold tabular-nums">{formatINR(m.periodLimit)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                          Spent
                        </p>
                        <p className="font-semibold tabular-nums">
                          {formatINR(m.periodEverydaySpent ?? 0)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                          {periodLimOver ? "Over" : "Left"}
                        </p>
                        <p
                          className={`font-semibold tabular-nums ${
                            periodLimOver
                              ? "text-light-error dark:text-dark-error"
                              : periodLimPct >= 70
                                ? "text-light-on-saffron-soft dark:text-dark-on-saffron-soft"
                                : "text-light-india-green dark:text-dark-india-green"
                          }`}
                        >
                          {formatINR(Math.abs(m.periodLimitRemaining ?? 0))}
                        </p>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${getBarColorClass(periodLimPct)}`}
                        style={{ width: `${Math.min(100, Math.max(0, periodLimPct))}%` }}
                      />
                    </div>

                    {m.isCurrentUser && !editingMyLimits && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        {limitNotice ? (
                          <span role="status" className="text-[11px] font-semibold text-light-india-green dark:text-dark-india-green">
                            {limitNotice}
                          </span>
                        ) : <span />}
                        <button
                          type="button"
                          onClick={() => openMyLimitsEditor(m)}
                          className="inline-flex items-center gap-1 rounded-full border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-2.5 py-1 text-[11px] font-semibold hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          <span>Edit my limits</span>
                        </button>
                      </div>
                    )}

                    {m.isCurrentUser && editingMyLimits && (
                      <form
                        onSubmit={handleSaveMyLimits}
                        noValidate
                        className="mt-1 rounded-xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-2.5 flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold">Edit my limits</span>
                          <button
                            type="button"
                            onClick={() => setEditingMyLimits(false)}
                            aria-label="Close limits editor"
                            className="w-5 h-5 rounded-full flex items-center justify-center text-light-on-surface-muted dark:text-dark-on-surface-muted cursor-pointer"
                          >
                            <X className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex flex-col gap-0.5">
                            <span className="text-[10px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                              Daily (₹)
                            </span>
                            <input
                              type="number"
                              min={50}
                              max={100000}
                              step={1}
                              value={dailyDraft}
                              onChange={(e) => setDailyDraft(e.target.value)}
                              className="rounded-lg border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-2 py-1 text-xs font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                            />
                          </label>
                          <label className="flex flex-col gap-0.5">
                            <span className="text-[10px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                              Weekly (₹)
                            </span>
                            <input
                              type="number"
                              min={minWeekly ?? 50}
                              max={maxWeekly ?? 700000}
                              step={1}
                              value={weeklyDraft}
                              onChange={(e) => setWeeklyDraft(e.target.value)}
                              className={`rounded-lg border px-2 py-1 text-xs font-bold tabular-nums bg-light-surface dark:bg-dark-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary ${
                                dailyValid && !weeklyValid
                                  ? "border-light-progress-coral dark:border-dark-progress-coral"
                                  : "border-light-outline dark:border-dark-outline"
                              }`}
                            />
                          </label>
                        </div>

                        {minWeekly !== null && maxWeekly !== null && (
                          <span
                            className={`text-[10.5px] font-medium ${
                              weeklyValid
                                ? "text-light-on-surface-muted dark:text-dark-on-surface-muted"
                                : "text-light-error dark:text-dark-error"
                            }`}
                          >
                            Enter {formatINR(minWeekly)} to {formatINR(maxWeekly)}
                          </span>
                        )}

                        {limitError && (
                          <span className="text-[10.5px] font-medium text-light-error dark:text-dark-error">
                            {limitError}
                          </span>
                        )}

                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingMyLimits(false)}
                            className="rounded-full border border-light-outline dark:border-dark-outline px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={!canSaveLimits}
                            className="rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-3 py-1 text-[10.5px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                          >
                            {savingLimits ? "Saving..." : "Save"}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 pt-1 border-t border-light-outline/60 dark:border-dark-outline/60 text-xs">
                  <div>
                    <p className="text-[10px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      Budget
                    </p>
                    <p className="font-semibold tabular-nums">{formatINR(m.monthlyBudget)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      Spent
                    </p>
                    <p className="font-semibold tabular-nums">{formatINR(m.monthlySpent)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      {over ? "Over" : "Left"}
                    </p>
                    <p
                      className={`font-semibold tabular-nums ${
                        over ? "text-light-error dark:text-dark-error" : ""
                      }`}
                    >
                      {formatINR(Math.abs(m.monthlyRemaining))}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Category Chart */}
      <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-base font-semibold">Category breakdown</h3>
          <div className="inline-flex p-0.5 rounded-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline">
            <button
              type="button"
              onClick={() => setChartType("bar")}
              aria-label="Bar chart"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                chartType === "bar"
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                  : "text-light-on-surface-muted dark:text-dark-on-surface-muted"
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Bar</span>
            </button>
            <button
              type="button"
              onClick={() => setChartType("donut")}
              aria-label="Donut chart"
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                chartType === "donut"
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                  : "text-light-on-surface-muted dark:text-dark-on-surface-muted"
              }`}
            >
              <PieIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Donut</span>
            </button>
          </div>
        </div>

        {categoryTotals.length === 0 ? (
          <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted py-6 text-center">
            No shared expenses recorded in this {period === "daily" ? "day" : period === "weekly" ? "week" : "month"} yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            <div className="w-full h-56 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                {chartType === "bar" ? (
                  <BarChart data={categoryTotals} margin={{ top: 8, right: 8, left: 0, bottom: 20 }}>
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 10, fill: "currentColor" }}
                      interval={0}
                      angle={-20}
                      textAnchor="end"
                    />
                    <YAxis tick={{ fontSize: 10, fill: "currentColor" }} width={48} />
                    <Tooltip formatter={(v) => formatINR(v)} />
                    <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                      {categoryTotals.map((entry, i) => (
                        <Cell key={entry.name} fill={getColor(entry.name, i)} />
                      ))}
                    </Bar>
                  </BarChart>
                ) : (
                  <PieChart>
                    <Pie
                      data={categoryTotals}
                      dataKey="value"
                      nameKey="name"
                      innerRadius="55%"
                      outerRadius="85%"
                      paddingAngle={2}
                    >
                      {categoryTotals.map((entry, i) => (
                        <Cell key={entry.name} fill={getColor(entry.name, i)} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => formatINR(v)} />
                  </PieChart>
                )}
              </ResponsiveContainer>
            </div>

            <ul className="flex flex-col gap-2">
              {categoryTotals.map((cat, idx) => (
                <li key={cat.name} className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: getColor(cat.name, idx) }}
                      aria-hidden="true"
                    />
                    <span className="truncate font-medium">{cat.name}</span>
                  </span>
                  <span className="font-semibold tabular-nums shrink-0">{formatINR(cat.value)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Shared Activity */}
      <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold">Shared transactions</h3>
          <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
            {expenses.length} {expenses.length === 1 ? "entry" : "entries"}
          </span>
        </div>

        {expenses.length === 0 ? (
          <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted py-4 text-center">
            No family transactions for this period.
          </p>
        ) : (
          <ul className="divide-y divide-light-outline dark:divide-dark-outline">
            {expenses.map((item) => (
              <li key={item.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold flex items-center gap-1.5 flex-wrap">
                    {item.isPrivate && (
                      <Lock className="w-3.5 h-3.5 text-light-on-surface-muted dark:text-dark-on-surface-muted shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{item.merchant}</span>
                  </p>
                  <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    {item.memberName} · {item.category} · {formatDisplayDate(item.date)}
                  </p>
                </div>
                <span className="text-sm font-bold tabular-nums shrink-0">
                  {formatINR(item.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
