import {
  ArrowLeft,
  Bell,
  BellOff,
  BellRing,
  Check,
  Flag,
  Flame,
  Mic,
  Moon,
  PenLine,
  Send,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Target,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../utils/authSession";
import { formatINR, getLocalTodayIso, isFixedBillCategory } from "../utils/formatters";
import { getGreeting, getUiCopy } from "../utils/i18n";
import { getIstDateKey } from "../utils/insights";

async function readErrorReason(res, fallback) {
  const text = await res.text().catch(() => "");
  if (text) {
    try {
      const parsed = JSON.parse(text);
      if (parsed?.error) return `HTTP ${res.status}: ${parsed.error}`;
    } catch {
      const cleaned = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
      if (cleaned) return `HTTP ${res.status}: ${cleaned}`;
    }
  }
  return `HTTP ${res.status}: ${fallback}`;
}
import {
  getExistingSubscription,
  getNotificationPermission,
  isPushSupported,
  subscribeToPush,
} from "../utils/pushClient";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

function formatTime12h(hhmm = "21:00") {
  const [hStr, mStr] = String(hhmm).split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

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

export default function CheckInView({
  expenses,
  settings,
  goals = [],
  onGoalsChange,
  resolvedUiLang = "en-IN",
  onSettingsUpdate,
  onAddExpenseClick,
  onAddManualClick,
}) {
  const copy = getUiCopy(resolvedUiLang);
  const greeting = getGreeting(resolvedUiLang);
  const [subView, setSubView] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const view = params.get("view");
    return view === "weekly" ? "weekly" : "daily";
  });

  const [permission, setPermission] = useState(() => getNotificationPermission());
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testingPush, setTestingPush] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });
  const [limitDraft, setLimitDraft] = useState(String(settings.dailyLimit || 500));
  const [weeklyLimitDraft, setWeeklyLimitDraft] = useState(
    String(settings.weeklyLimit || (settings.dailyLimit || 500) * 7),
  );
  const [selectedGoalId, setSelectedGoalId] = useState("");
  const [weeklySaveConfirmed, setWeeklySaveConfirmed] = useState(false);
  const [savingGoalOffer, setSavingGoalOffer] = useState(false);

  useEffect(() => {
    if (!selectedGoalId && goals.length > 0) {
      const primary = goals.find((g) => g.isPrimary) || goals[0];
      setSelectedGoalId(primary.id);
    }
  }, [goals, selectedGoalId]);

  async function handleConfirmWeeklyGoalSave() {
    if (!selectedGoalId || stats.weekDiff <= 0 || savingGoalOffer) return;
    setSavingGoalOffer(true);
    setFeedback({ type: "", text: "" });
    try {
      const amount = Number(stats.weekDiff.toFixed(2));
      const res = await apiFetch(
        `${API_BASE}/api/goals/${encodeURIComponent(selectedGoalId)}/transactions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: "add",
            amount,
            note: "Weekly under-limit savings",
          }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not record weekly savings.");
      if (Array.isArray(data.goals)) onGoalsChange?.(data.goals);
      setWeeklySaveConfirmed(true);
      setFeedback({
        type: "success",
        text: `Recorded ${formatINR(amount)} toward your goal (does not move real money or count as an expense).`,
      });
    } catch (err) {
      setFeedback({ type: "error", text: err.message || "Could not record weekly savings." });
    } finally {
      setSavingGoalOffer(false);
    }
  }

  useEffect(() => {
    setLimitDraft(String(settings.dailyLimit || 500));
    setWeeklyLimitDraft(String(settings.weeklyLimit || (settings.dailyLimit || 500) * 7));
  }, [settings.dailyLimit, settings.weeklyLimit]);

  useEffect(() => {
    setPermission(getNotificationPermission());
    getExistingSubscription()
      .then((sub) => setIsSubscribed(Boolean(sub)))
      .catch(() => setIsSubscribed(false));
  }, []);

  // Compute live IST daily & weekly everyday stats (excludes Bills & Utilities)
  const stats = useMemo(() => {
    const todayIst = getIstDateKey(new Date());
    const weekStart = getMondayKey(todayIst);
    const weekEnd = addDays(weekStart, 6);

    let todayEveryday = 0;
    let todayBills = 0;
    let weekEveryday = 0;
    const catTotals = new Map();

    for (const item of expenses || []) {
      const amount = Number(item.amount) || 0;
      const category = item.category || "Other";
      const isBill = isFixedBillCategory(category);
      const itemDate = getIstDateKey(item.date || item.createdAt);

      if (itemDate === todayIst) {
        if (isBill) todayBills += amount;
        else todayEveryday += amount;
      }

      if (itemDate >= weekStart && itemDate <= weekEnd && !isBill) {
        weekEveryday += amount;
        catTotals.set(category, (catTotals.get(category) || 0) + amount);
      }
    }

    const dailyLimit = Number(settings.dailyLimit) > 0 ? Number(settings.dailyLimit) : 500;
    const weeklyLimit =
      Number(settings.weeklyLimit) > 0 ? Number(settings.weeklyLimit) : dailyLimit * 7;
    const todaySaved = dailyLimit - todayEveryday;
    const weekDiff = weeklyLimit - weekEveryday;

    let biggestCategory = null;
    for (const [name, amount] of catTotals.entries()) {
      if (!biggestCategory || amount > biggestCategory.amount) {
        biggestCategory = { name, amount };
      }
    }

    const goalTarget = biggestCategory
      ? Math.max(100, Math.round((biggestCategory.amount * 0.85) / 50) * 50)
      : null;

    const nextWeekGoal = biggestCategory
      ? `Keep ${biggestCategory.name} under ${formatINR(goalTarget)} next week.`
      : `Stay under ${formatINR(weeklyLimit)} everyday spend next week.`;

    return {
      todayIst,
      dailyLimit,
      weeklyLimit,
      todayEveryday,
      todayBills,
      todaySaved,
      weekEveryday,
      weekDiff,
      weekPct: weeklyLimit > 0 ? Math.min(100, (weekEveryday / weeklyLimit) * 100) : 0,
      biggestCategory,
      nextWeekGoal,
    };
  }, [expenses, settings.dailyLimit, settings.weeklyLimit]);

  const checkedInToday = settings.lastCheckinDate === getLocalTodayIso() || settings.lastCheckinDate === stats.todayIst;
  const streak = settings.streak || 0;

  async function patchSettings(patch, successMessage = "") {
    setSaving(true);
    setFeedback({ type: "", text: "" });
    try {
      const res = await apiFetch(`${API_BASE}/api/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error(await readErrorReason(res, "Could not save reminder settings."));
      const data = await res.json();
      onSettingsUpdate?.(data.settings);
      if (successMessage) {
        setFeedback({ type: "success", text: successMessage });
      }
    } catch (err) {
      setFeedback({ type: "error", text: err.message || "Failed to update settings." });
    } finally {
      setSaving(false);
    }
  }

  async function handleEnableNotifications() {
    setFeedback({ type: "", text: "" });
    try {
      await subscribeToPush(API_BASE);
      setPermission(getNotificationPermission());
      setIsSubscribed(true);
      setFeedback({
        type: "success",
        text: "Reminders enabled! Scheduled pushes will arrive in IST.",
      });
    } catch (err) {
      setPermission(getNotificationPermission());
      setFeedback({ type: "error", text: err.message });
    }
  }

  async function handleSendTestReminder() {
    setTestingPush(true);
    setFeedback({ type: "", text: "" });

    try {
      if (!isPushSupported()) {
        throw new Error("This browser does not support Web Push notifications.");
      }

      if (Notification.permission === "denied") {
        setPermission("denied");
        throw new Error(
          "Notifications are blocked in your browser settings. Please allow them to receive the test reminder.",
        );
      }

      const sub = await subscribeToPush(API_BASE);
      setPermission(getNotificationPermission());
      setIsSubscribed(true);

      const res = await apiFetch(`${API_BASE}/api/push/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to send test reminder.");

      if (data.sent > 0) {
        setFeedback({
          type: "success",
          text: "Test reminder sent via Web Push! Check your notifications.",
        });
      } else {
        setFeedback({
          type: "error",
          text: "Could not deliver the test notification. Please re-enable notifications and try again.",
        });
      }
    } catch (err) {
      setPermission(getNotificationPermission());
      setFeedback({ type: "error", text: err.message || "Could not send test reminder." });
    } finally {
      setTestingPush(false);
    }
  }

  async function handleCompleteDailyCheckin() {
    setSaving(true);
    setFeedback({ type: "", text: "" });
    try {
      const res = await apiFetch(`${API_BASE}/api/checkin/complete`, {
        method: "POST",
      });
      if (!res.ok) {
        throw new Error(await readErrorReason(res, "Could not complete check-in."));
      }
      const data = await res.json();
      onSettingsUpdate?.(data.settings);
      setFeedback({
        type: "success",
        text: data.alreadyCheckedIn
          ? copy.alreadyCheckedIn
          : copy.checkedInSuccess(greeting),
      });
    } catch (err) {
      setFeedback({ type: "error", text: err.message || "Could not complete check-in." });
    } finally {
      setSaving(false);
    }
  }

  function handleWeeklyLimitBlur() {
    const parsed = Number(weeklyLimitDraft);
    const activeDaily = Number(settings.dailyLimit) > 0 ? Number(settings.dailyLimit) : 500;
    const minWeekly = activeDaily;
    const maxWeekly = activeDaily * 7;
    const currentWeekly = settings.weeklyLimit || activeDaily * 7;
    if (
      weeklyLimitDraft !== "" &&
      Number.isFinite(parsed) &&
      Math.round(parsed) >= minWeekly &&
      Math.round(parsed) <= maxWeekly
    ) {
      if (Math.round(parsed) !== currentWeekly) {
        patchSettings({ weeklyLimit: Math.round(parsed) }, "Limits saved");
      }
    } else {
      setFeedback({
        type: "error",
        text: `Enter ${formatINR(minWeekly)} to ${formatINR(maxWeekly)} for the weekly limit.`,
      });
    }
  }

  function handleDailyLimitBlur() {
    const parsed = Number(limitDraft);
    if (limitDraft !== "" && Number.isFinite(parsed) && parsed >= 50 && parsed <= 100000) {
      const roundedDaily = Math.round(parsed);
      const currentWeekly = Number(settings.weeklyLimit) || roundedDaily * 7;
      if (roundedDaily !== settings.dailyLimit) {
        if (currentWeekly < roundedDaily || currentWeekly > roundedDaily * 7) {
          setFeedback({
            type: "error",
            text: `Update weekly limit to ${formatINR(roundedDaily)}–${formatINR(roundedDaily * 7)} for a ${formatINR(roundedDaily)} daily limit.`,
          });
          return;
        }
        patchSettings({ dailyLimit: roundedDaily }, "Limits saved");
      }
    } else {
      setFeedback({ type: "error", text: "Daily limit must be between ₹50 and ₹1,00,000." });
    }
  }

  return (
    <div className="flex flex-col gap-4 w-full max-w-2xl mx-auto">
      {/* Sub-navigation */}
      {subView !== "settings" ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center p-1 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline shadow-xs">
            <button
              type="button"
              onClick={() => {
                setSubView("daily");
                setFeedback({ type: "", text: "" });
              }}
              aria-current={subView === "daily" ? "page" : undefined}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                subView === "daily"
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-xs"
                  : "text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary"
              }`}
            >
              Daily · {formatTime12h(settings.dailyTime)}
            </button>
            <button
              type="button"
              onClick={() => {
                setSubView("weekly");
                setFeedback({ type: "", text: "" });
              }}
              aria-current={subView === "weekly" ? "page" : undefined}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                subView === "weekly"
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-xs"
                  : "text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary"
              }`}
            >
              Weekly · Sun
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setSubView("settings");
              setFeedback({ type: "", text: "" });
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline px-3.5 py-1.5 text-xs font-semibold text-light-primary dark:text-dark-primary shadow-xs hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reminders</span>
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setSubView("daily");
              setFeedback({ type: "", text: "" });
            }}
            aria-label="Back to Check-in"
            className="w-10 h-10 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline text-light-primary dark:text-dark-primary flex items-center justify-center shadow-xs hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          </button>
          <div>
            <h2 className="text-[20px] leading-6 font-bold text-light-primary dark:text-dark-primary">
              Reminder Settings
            </h2>
            <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
              Check-in times (IST) &amp; daily everyday limit
            </p>
          </div>
        </div>
      )}

      {/* Blocked Notifications Warning */}
      {permission === "denied" && (
        <article
          role="alert"
          className="rounded-3xl bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft border border-light-outline dark:border-dark-outline p-4 flex items-start gap-3 shadow-xs"
        >
          <BellOff className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="flex flex-col gap-0.5">
            <h3 className="text-sm font-semibold">Notifications are blocked</h3>
            <p className="text-xs leading-relaxed">
              DhanaMitra cannot send {formatTime12h(settings.dailyTime)} or Sunday reminders until
              you allow notifications in your browser or phone settings.
            </p>
          </div>
        </article>
      )}

      {/* DAILY CHECK-IN VIEW */}
      {subView === "daily" && (
        <>
          <section
            aria-label="Daily notification preview"
            className="rounded-3xl bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft border border-light-outline dark:border-dark-outline p-4 flex items-start gap-3 shadow-xs"
          >
            <div className="w-9 h-9 rounded-full bg-light-saffron dark:bg-dark-saffron text-light-on-saffron dark:text-dark-on-saffron flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-0.5 min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">
                  DhanaMitra · {formatTime12h(settings.dailyTime)} IST
                </span>
                <span className="text-[11px] opacity-80">
                  {settings.dailyEnabled ? "Active" : "Paused"}
                </span>
              </div>
              <p className="text-xs sm:text-sm leading-snug">
                {stats.todaySaved >= 0
                  ? copy.dailyBannerUnder(
                      greeting,
                      formatINR(stats.todayEveryday),
                      formatINR(stats.todaySaved),
                    )
                  : copy.dailyBannerOver(
                      greeting,
                      formatINR(stats.todayEveryday),
                      formatINR(Math.abs(stats.todaySaved)),
                    )}
              </p>
            </div>
          </section>

          <article className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-4">
            <header className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft flex items-center justify-center shrink-0">
                  <Moon className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-light-on-surface-card dark:text-dark-on-surface-card">
                    {copy.dailyTitle}
                  </h2>
                  <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Every night at {formatTime12h(settings.dailyTime)} IST
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft px-3 py-1 text-xs font-semibold tabular-nums">
                {formatINR(stats.todayEveryday)} spent
              </span>
            </header>

            <div>
              <p className="text-[22px] leading-7 font-bold text-light-on-surface-card dark:text-dark-on-surface-card">
                {copy.dailyQuestion}
              </p>
              <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted mt-1">
                Everyday spend excludes rent &amp; bills
                {stats.todayBills > 0 ? ` (${formatINR(stats.todayBills)} excluded today)` : ""}.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3 flex flex-col gap-0.5">
                <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Today&apos;s spend
                </span>
                <span className="text-xl font-bold text-light-on-surface-card dark:text-dark-on-surface-card tabular-nums">
                  {formatINR(stats.todayEveryday)}
                </span>
                <span className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                  of {formatINR(stats.dailyLimit)} limit
                </span>
              </div>

              <div
                className={`rounded-2xl p-3 flex flex-col gap-0.5 ${
                  stats.todaySaved >= 0
                    ? "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft"
                    : "bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft"
                }`}
              >
                <span className="text-xs">
                  {stats.todaySaved >= 0 ? "Saved today" : "Over limit"}
                </span>
                <span className="text-xl font-bold tabular-nums">
                  {formatINR(Math.abs(stats.todaySaved))}
                </span>
                <span className="text-[11px] opacity-85">
                  {stats.todaySaved >= 0 ? "Under daily target" : "Above daily target"}
                </span>
              </div>
            </div>

            <footer className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={onAddExpenseClick}
                className="flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-card dark:text-dark-on-surface-card px-3.5 py-3 text-sm font-semibold hover:bg-light-outline dark:hover:bg-dark-outline transition-colors cursor-pointer"
              >
                <Mic className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{copy.addExpense}</span>
              </button>

              {onAddManualClick && (
                <button
                  type="button"
                  onClick={onAddManualClick}
                  className="flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-card dark:text-dark-on-surface-card px-3.5 py-3 text-sm font-semibold hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft transition-colors cursor-pointer"
                >
                  <PenLine className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Add manually</span>
                </button>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={handleCompleteDailyCheckin}
                className="w-full sm:w-auto sm:flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-3 text-sm font-semibold shadow-xs hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{checkedInToday ? copy.checkedInBtn : copy.thatsAll}</span>
              </button>
            </footer>
          </article>

          {/* Saving Streak Card */}
          <article className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-4 shadow-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-full bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft flex items-center justify-center shrink-0">
                <Flame className="w-4.5 h-4.5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card">
                  Check-in streak
                </h3>
                <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  {streak} {streak === 1 ? "day" : "days"} in a row
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1" aria-hidden="true">
              {Array.from({ length: 7 }).map((_, i) => (
                <span
                  key={i}
                  className={`w-3.5 h-3.5 rounded-full ${
                    i < Math.min(7, streak)
                      ? "bg-light-india-green dark:bg-dark-india-green"
                      : "bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-outline dark:border-dark-outline"
                  }`}
                />
              ))}
            </div>
          </article>
        </>
      )}

      {/* WEEKLY CHECK-IN VIEW */}
      {subView === "weekly" && (
        <>
          <section
            aria-label="Weekly notification preview"
            className="rounded-3xl bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft border border-light-outline dark:border-dark-outline p-4 flex items-start gap-3 shadow-xs"
          >
            <div className="w-9 h-9 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-0.5 min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold">
                  DhanaMitra · Sunday {formatTime12h(settings.weeklyTime)} IST
                </span>
                <span className="text-[11px] opacity-80">
                  {settings.weeklyEnabled ? "Active" : "Paused"}
                </span>
              </div>
              <p className="text-xs sm:text-sm leading-snug">
                {stats.weekDiff >= 0
                  ? copy.weeklyBannerUnder(
                      greeting,
                      formatINR(stats.weekDiff),
                      formatINR(stats.weeklyLimit),
                    )
                  : copy.weeklyBannerOver(
                      greeting,
                      formatINR(stats.weekEveryday),
                      formatINR(Math.abs(stats.weekDiff)),
                      formatINR(stats.weeklyLimit),
                    )}
              </p>
            </div>
          </section>

          <article className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-4">
            <header className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-light-on-surface-card dark:text-dark-on-surface-card">
                    Weekly Check-in
                  </h2>
                  <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Sunday, {formatTime12h(settings.weeklyTime)} IST · Mon–Sun
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold tabular-nums shrink-0 ${
                  stats.weekDiff >= 0
                    ? "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft"
                    : "bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft"
                }`}
              >
                {formatINR(Math.abs(stats.weekDiff))} {stats.weekDiff >= 0 ? "under" : "over"}
              </span>
            </header>

            <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-4 flex flex-col gap-2.5">
              <div className="flex items-baseline justify-between gap-2 flex-wrap">
                <div className="flex flex-col">
                  <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Everyday spend (Mon–Sun)
                  </span>
                  <span className="text-[28px] leading-9 font-bold text-light-primary dark:text-dark-primary tabular-nums">
                    {formatINR(stats.weekEveryday)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card tabular-nums block">
                    {formatINR(Math.abs(stats.weekDiff))}{" "}
                    {stats.weekDiff >= 0 ? "under" : "over"}
                  </span>
                  <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                    of {formatINR(stats.weeklyLimit)} weekly limit
                  </span>
                </div>
              </div>
              <div className="w-full h-2.5 rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    stats.weekDiff >= 0
                      ? "bg-light-india-green dark:bg-dark-india-green"
                      : "bg-light-progress-coral dark:bg-dark-progress-coral"
                  }`}
                  style={{ width: `${stats.weekPct}%` }}
                />
              </div>
            </div>

            <div className="rounded-2xl bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Tag className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold opacity-80 block">
                    Biggest category
                  </span>
                  <span className="text-sm font-bold truncate block">
                    {stats.biggestCategory ? stats.biggestCategory.name : "No everyday spend yet"}
                  </span>
                </div>
              </div>
              {stats.biggestCategory && (
                <span className="text-base font-bold tabular-nums shrink-0">
                  {formatINR(stats.biggestCategory.amount)}
                </span>
              )}
            </div>

            {stats.weekDiff > 0 && goals.length > 0 && !weeklySaveConfirmed && (
              <div className="rounded-2xl bg-light-primary-soft/65 dark:bg-dark-primary-soft/55 border border-light-primary/30 dark:border-dark-primary/30 p-4 flex flex-col gap-3">
                <div className="flex items-start gap-2.5">
                  <Target className="w-4 h-4 mt-0.5 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-light-on-primary-soft dark:text-dark-on-primary-soft">
                      Add {formatINR(stats.weekDiff)} saved this week to a goal?
                    </p>
                    <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted mt-0.5">
                      Only records your savings progress — does not move real money or count as an expense.
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={selectedGoalId}
                    onChange={(e) => setSelectedGoalId(e.target.value)}
                    aria-label="Choose savings goal"
                    className="flex-1 rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-3 py-2 text-xs font-semibold"
                  >
                    {goals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({formatINR(g.remaining)} left)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={savingGoalOffer}
                    onClick={handleConfirmWeeklyGoalSave}
                    className="rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 text-xs font-semibold hover:opacity-95 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {savingGoalOffer ? "Recording..." : "Confirm & record"}
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-2xl bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft p-4 flex items-start gap-2.5">
              <Flag
                className="w-4.5 h-4.5 text-light-india-green dark:text-dark-india-green shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <span className="text-[11px] font-semibold opacity-80 block">
                  One goal for next week
                </span>
                <p className="text-sm font-medium leading-snug mt-0.5">{stats.nextWeekGoal}</p>
              </div>
            </div>
          </article>
        </>
      )}

      {/* REMINDER SETTINGS VIEW */}
      {subView === "settings" && (
        <>
          {permission === "default" && (
            <button
              type="button"
              onClick={handleEnableNotifications}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-light-saffron dark:bg-dark-saffron text-light-on-saffron dark:text-dark-on-saffron px-5 py-3 text-sm font-semibold shadow-xs hover:opacity-95 transition-opacity cursor-pointer"
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              <span>Enable push notifications</span>
            </button>
          )}

          <article className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-5">
            {/* Daily Check-in Toggle + Time */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card block">
                    Daily Check-in
                  </span>
                  <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Evening spend &amp; streak prompt (IST)
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.dailyEnabled}
                  aria-label="Toggle daily check-in reminder"
                  onClick={() => patchSettings({ dailyEnabled: !settings.dailyEnabled })}
                  className={`w-12 h-7 rounded-full p-1 flex items-center transition-colors cursor-pointer shrink-0 ${
                    settings.dailyEnabled
                      ? "bg-light-primary dark:bg-dark-primary justify-end"
                      : "bg-light-outline-strong dark:bg-dark-outline-strong justify-start"
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-light-on-primary dark:bg-dark-on-primary shadow-xs" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-4 py-2.5">
                <label
                  htmlFor="daily-time-input"
                  className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted"
                >
                  Daily time (IST)
                </label>
                <input
                  id="daily-time-input"
                  type="time"
                  value={settings.dailyTime}
                  onChange={(e) => patchSettings({ dailyTime: e.target.value })}
                  className="rounded-lg border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-2.5 py-1 text-sm font-semibold text-light-primary dark:text-dark-primary tabular-nums"
                />
              </div>
            </div>

            <hr className="border-light-outline dark:border-dark-outline" />

            {/* Weekly Sunday Check-in Toggle + Time */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <span className="text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card block">
                    Weekly Summary
                  </span>
                  <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Sunday savings &amp; goal review (IST)
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.weeklyEnabled}
                  aria-label="Toggle weekly summary reminder"
                  onClick={() => patchSettings({ weeklyEnabled: !settings.weeklyEnabled })}
                  className={`w-12 h-7 rounded-full p-1 flex items-center transition-colors cursor-pointer shrink-0 ${
                    settings.weeklyEnabled
                      ? "bg-light-primary dark:bg-dark-primary justify-end"
                      : "bg-light-outline-strong dark:bg-dark-outline-strong justify-start"
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-light-on-primary dark:bg-dark-on-primary shadow-xs" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline px-4 py-2.5">
                <label
                  htmlFor="weekly-time-input"
                  className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted"
                >
                  Sunday time (IST)
                </label>
                <input
                  id="weekly-time-input"
                  type="time"
                  value={settings.weeklyTime}
                  onChange={(e) => patchSettings({ weeklyTime: e.target.value })}
                  className="rounded-lg border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-2.5 py-1 text-sm font-semibold text-light-primary dark:text-dark-primary tabular-nums"
                />
              </div>
            </div>

            <hr className="border-light-outline dark:border-dark-outline" />

            {/* Daily Limit */}
            <div className="flex items-center justify-between gap-3">
              <div>
                <label
                  htmlFor="daily-limit-input"
                  className="text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card block"
                >
                  Daily everyday limit
                </label>
                <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Excludes rent &amp; bills
                </span>
              </div>
              <div className="inline-flex items-center gap-1 rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-1.5">
                <span className="text-sm font-bold text-light-primary dark:text-dark-primary">
                  ₹
                </span>
                <input
                  id="daily-limit-input"
                  type="number"
                  min={50}
                  max={100000}
                  step={1}
                  value={limitDraft}
                  onChange={(e) => setLimitDraft(e.target.value)}
                  onBlur={handleDailyLimitBlur}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  className="w-20 border-0 bg-transparent p-0 text-right text-sm font-bold text-light-primary dark:text-dark-primary tabular-nums focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-light-outline/60 dark:border-dark-outline/60">
              <div>
                <label
                  htmlFor="weekly-limit-input"
                  className="text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card block"
                >
                  Weekly everyday limit (Mon–Sun)
                </label>
                <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Enter {formatINR(Number(settings.dailyLimit) || 500)} to{" "}
                  {formatINR((Number(settings.dailyLimit) || 500) * 7)} · Excludes rent &amp; bills
                </span>
              </div>
              <div className="inline-flex items-center gap-1 rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-1.5">
                <span className="text-sm font-bold text-light-primary dark:text-dark-primary">
                  ₹
                </span>
                <input
                  id="weekly-limit-input"
                  type="number"
                  min={Number(settings.dailyLimit) || 500}
                  max={(Number(settings.dailyLimit) || 500) * 7}
                  step={1}
                  value={weeklyLimitDraft}
                  onChange={(e) => setWeeklyLimitDraft(e.target.value)}
                  onBlur={handleWeeklyLimitBlur}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") e.currentTarget.blur();
                  }}
                  className="w-20 border-0 bg-transparent p-0 text-right text-sm font-bold text-light-primary dark:text-dark-primary tabular-nums focus:outline-none"
                />
              </div>
            </div>

            {Number(settings.weeklyLimit) > 0 &&
              Number(settings.dailyLimit) > 0 &&
              (Number(settings.weeklyLimit) < Number(settings.dailyLimit) ||
                Number(settings.weeklyLimit) > Number(settings.dailyLimit) * 7) && (
                <p
                  role="alert"
                  className="rounded-xl bg-light-error-soft/60 dark:bg-dark-error-soft/50 text-light-on-error-soft dark:text-dark-on-error-soft px-3 py-2 text-xs font-medium"
                >
                  Your saved weekly limit ({formatINR(settings.weeklyLimit)}) is outside the allowed
                  range. Please enter {formatINR(settings.dailyLimit)} to{" "}
                  {formatINR(settings.dailyLimit * 7)}.
                </p>
              )}

            <div className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted flex items-center justify-between">
              <span>
                Notification status:{" "}
                <strong className="text-light-on-surface dark:text-dark-on-surface">
                  {permission === "granted"
                    ? isSubscribed
                      ? "Active & subscribed"
                      : "Granted (ready)"
                    : permission === "denied"
                      ? "Blocked"
                      : permission === "unsupported"
                        ? "Unsupported browser"
                        : "Not enabled yet"}
                </strong>
              </span>
              <span>Asia/Kolkata</span>
            </div>
          </article>

          {/* Send Test Reminder Button */}
          <button
            type="button"
            disabled={testingPush}
            onClick={handleSendTestReminder}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-6 py-3.5 text-sm font-semibold shadow-xs hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>{testingPush ? "Sending test reminder..." : "Send test reminder"}</span>
          </button>
        </>
      )}

      {feedback.text && (
        <p
          role={feedback.type === "error" ? "alert" : "status"}
          className={`text-center text-xs font-medium px-3 py-2 rounded-2xl ${
            feedback.type === "error"
              ? "bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft"
              : "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft"
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}
