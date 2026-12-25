import {
  CheckCircle2,
  Info,
  Moon,
  PiggyBank,
  Sun,
  Sunset,
  TrendingUp,
  CalendarDays,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import BottomNav from "./components/BottomNav";
import CheckInView from "./components/CheckInView";
import InsightsView from "./components/InsightsView";
import ThemeToggle from "./components/ThemeToggle";
import TranscriptCoachCard from "./components/TranscriptCoachCard";
import TransactionsList from "./components/TransactionsList";
import VoiceRecorderCard from "./components/VoiceRecorderCard";
import {
  DAILY_EVERYDAY_LIMIT,
  formatINR,
  getLocalTodayIso,
  isFixedBillCategory,
  LANGUAGE_OPTIONS,
} from "./utils/formatters";
import { getGreeting, getIstDayPart, resolveUiLanguage } from "./utils/i18n";
import { registerServiceWorker } from "./utils/pushClient";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export default function App() {
  const [activeTab, setActiveTab] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    return tab === "insights" || tab === "checkin" ? tab : "home";
  });
  const [expenses, setExpenses] = useState([]);
  const [settings, setSettings] = useState({
    dailyEnabled: true,
    dailyTime: "21:00",
    weeklyEnabled: true,
    weeklyTime: "20:00",
    dailyLimit: DAILY_EVERYDAY_LIMIT,
    preferredLanguage: "unknown",
    lastDetectedLanguage: null,
    lastCheckinDate: null,
    streak: 0,
  });
  const [budget, setBudget] = useState({
    totalSpent: 0,
    monthlyBudget: 25000,
    remainingBudget: 25000,
    percentUsed: 0,
  });

  const [selectedLanguage, setSelectedLanguage] = useState("unknown");
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusLabel, setStatusLabel] = useState("");
  const [latestResult, setLatestResult] = useState(null);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  const fetchExpenses = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch(`${API_BASE}/api/expenses`);
      if (!res.ok) {
        throw new Error(`Failed to fetch expenses (${res.status})`);
      }
      const data = await res.json();
      setExpenses(data.expenses || []);
      setBudget({
        totalSpent: data.totalSpent || 0,
        monthlyBudget: data.monthlyBudget || 25000,
        remainingBudget: data.remainingBudget ?? 25000,
        percentUsed: data.percentUsed || 0,
      });
    } catch (err) {
      setError(
        err.message ||
          "Could not connect to backend API. Ensure server is running on port 5000.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/settings`);
      if (!res.ok) return;
      const data = await res.json();
      if (data.settings) {
        setSettings(data.settings);
        if (data.settings.preferredLanguage) {
          setSelectedLanguage(data.settings.preferredLanguage);
        }
      }
    } catch {
      // keep defaults if settings endpoint is unavailable
    }
  }, []);

  async function handleSelectLanguage(code) {
    setSelectedLanguage(code);
    setSettings((prev) => ({ ...prev, preferredLanguage: code }));
    try {
      const res = await fetch(`${API_BASE}/api/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferredLanguage: code }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.settings) setSettings(data.settings);
      }
    } catch {
      // UI language still switches immediately even if settings sync fails
    }
  }

  useEffect(() => {
    fetchExpenses();
    fetchSettings();
    registerServiceWorker();
  }, [fetchExpenses, fetchSettings]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event) => {
      if (event.data?.type === "OPEN_CHECKIN") {
        setActiveTab("checkin");
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    document.documentElement.lang =
      selectedLanguage === "unknown" ? "en" : selectedLanguage.split("-")[0];
  }, [selectedLanguage]);

  async function handleAudioReady(audioBlob, filename) {
    setIsProcessing(true);
    setError("");
    setStatusLabel("Transcribing & coaching...");

    try {
      const formData = new FormData();
      formData.append("audio", audioBlob, filename);
      formData.append("languageCode", selectedLanguage);

      const res = await fetch(`${API_BASE}/api/expense/voice`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Voice processing failed (${res.status})`);
      }

      setLatestResult(data);

      if (data.languageCode && data.languageCode !== "unknown") {
        setSettings((prev) => ({ ...prev, lastDetectedLanguage: data.languageCode }));
      }
      if (data.expense) {
        setExpenses((prev) => [data.expense, ...prev]);
      }
      if (data.budgetSummary) {
        setBudget({
          totalSpent: data.budgetSummary.totalSpent || 0,
          monthlyBudget: data.budgetSummary.monthlyBudget || 25000,
          remainingBudget: data.budgetSummary.remainingBudget ?? 0,
          percentUsed: data.budgetSummary.percentUsed || 0,
        });
      }
    } catch (err) {
      setError(err.message || "Failed to process voice expense.");
    } finally {
      setIsProcessing(false);
      setStatusLabel("");
    }
  }

  async function handleDeleteExpense(id) {
    setDeletingId(id);
    try {
      const res = await fetch(`${API_BASE}/api/expenses/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not delete expense");
      }
      const data = await res.json();
      setExpenses(data.expenses || []);
      if (data.budgetSummary) {
        setBudget({
          totalSpent: data.budgetSummary.totalSpent || 0,
          monthlyBudget: data.budgetSummary.monthlyBudget || 25000,
          remainingBudget: data.budgetSummary.remainingBudget ?? 0,
          percentUsed: data.budgetSummary.percentUsed || 0,
        });
      }
    } catch (err) {
      setError(err.message || "Delete failed");
    } finally {
      setDeletingId(null);
    }
  }

  const activeDailyLimit = Number(settings.dailyLimit) > 0 ? Number(settings.dailyLimit) : DAILY_EVERYDAY_LIMIT;

  const todayStats = useMemo(() => {
    const today = getLocalTodayIso();
    let everydaySpend = 0;
    let billsToday = 0;

    for (const item of expenses) {
      if (item.date !== today) continue;
      const amt = Number(item.amount) || 0;
      if (isFixedBillCategory(item.category)) {
        billsToday += amt;
      } else {
        everydaySpend += amt;
      }
    }

    const savedToday = activeDailyLimit - everydaySpend;
    return { everydaySpend, billsToday, savedToday };
  }, [expenses, activeDailyLimit]);

  const overBudget = budget.remainingBudget < 0;
  const currentMonthName = new Date().toLocaleDateString("en-IN", { month: "long" });
  const roundedPercent = Math.round(budget.percentUsed);
  const resolvedUiLang = resolveUiLanguage(selectedLanguage, settings.lastDetectedLanguage);
  const dayPart = getIstDayPart();
  const headerGreeting = getGreeting(resolvedUiLang, undefined, dayPart);
  const GreetingIcon = dayPart === "evening" ? Sunset : dayPart === "night" ? Moon : Sun;

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface festive-canvas-bg">
      <div className="min-h-screen w-full max-w-7xl mx-auto relative flex flex-col pb-24">
        {/* 1. Header with faint rangoli dot pattern behind it only */}
        <header className="relative px-4 sm:px-6 lg:px-8 pt-5 pb-4 overflow-visible">
          <div className="rangoli-header-bg absolute inset-0 pointer-events-none" aria-hidden="true" />

          <div className="relative z-20 flex flex-col gap-3">
            <div className="flex items-start sm:items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shadow-sm shrink-0">
                  <PiggyBank className="w-4.5 h-4.5 sm:w-5 sm:h-5" strokeWidth={2.2} aria-hidden="true" />
                </div>
                <div className="flex flex-col min-w-0 flex-1">
                  <div className="flex items-baseline gap-x-2 flex-wrap">
                    <h1 className="text-[19px] sm:text-[22px] leading-6 sm:leading-7 font-bold tracking-[-0.2px] text-light-primary dark:text-dark-primary truncate">
                      DhanaMitra
                    </h1>
                    <span className="text-sm sm:text-base font-semibold text-light-on-saffron-soft dark:text-dark-on-saffron-soft">
                      ధనమిత్ర
                    </span>
                  </div>
                  <span className="text-[11px] sm:text-xs font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted truncate">
                    Your Voice Savings Friend
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 pt-0.5 sm:pt-0">
                <span className="inline-flex items-center gap-1 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline px-2 sm:px-3 py-1 text-[10.5px] sm:text-xs font-semibold text-light-primary dark:text-dark-primary shadow-xs whitespace-nowrap">
                  <GreetingIcon
                    className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-light-india-green dark:text-dark-india-green shrink-0"
                    aria-hidden="true"
                  />
                  <span>{headerGreeting}</span>
                </span>
                <ThemeToggle />
              </div>
            </div>

            {/* Language Pills — Auto is default; wraps cleanly on larger screens, scrolls on narrow phones */}
            <div
              className="flex items-center gap-2 overflow-x-auto md:flex-wrap md:overflow-visible no-scrollbar py-0.5"
              role="group"
              aria-label="Choose voice language"
            >
              {LANGUAGE_OPTIONS.map((lang) => {
                const active = selectedLanguage === lang.code;
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => handleSelectLanguage(lang.code)}
                    aria-pressed={active}
                    className={`inline-flex items-center justify-center rounded-full px-3 py-1 text-xs font-semibold shrink-0 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
                      active
                        ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-xs"
                        : "bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-subtle dark:text-dark-on-surface-subtle border border-light-outline dark:border-dark-outline hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft hover:text-light-on-primary-soft dark:hover:text-dark-on-primary-soft"
                    }`}
                  >
                    <span>{lang.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* Main Content — fluid 1-col phone -> 2-col tablet/desktop */}
        <main className="px-4 sm:px-6 lg:px-8 flex flex-col gap-5 w-full">
          {activeTab === "home" && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5 lg:gap-6 items-start w-full">
              {/* Left column: Budget + Hero Mic + Transcript/Coach Reply */}
              <div className="flex flex-col gap-5 lg:col-span-5 min-w-0">
                {/* 2. Monthly Budget Card */}
                <article className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-card dark:text-dark-on-surface-card border border-light-outline dark:border-dark-outline p-4 sm:p-5 shadow-xs flex flex-col gap-3">
                  <header className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-light-on-surface-card dark:text-dark-on-surface-card leading-snug">
                        Monthly Budget
                      </h2>
                      <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        {currentMonthName} · Everyday + Essentials
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft px-2.5 py-1 text-xs font-semibold shrink-0 tabular-nums">
                      <CheckCircle2
                        className="w-3.5 h-3.5 text-light-india-green dark:text-dark-india-green"
                        aria-hidden="true"
                      />
                      <span>{roundedPercent}% used</span>
                    </span>
                  </header>

                  <div className="flex items-baseline justify-between gap-2 flex-wrap">
                    <div className="flex flex-col">
                      <span
                        className={`text-[28px] sm:text-[32px] leading-9 font-bold tracking-[-0.4px] tabular-nums ${
                          overBudget
                            ? "text-light-error dark:text-dark-error"
                            : "text-light-primary dark:text-dark-primary"
                        }`}
                      >
                        {formatINR(Math.abs(budget.remainingBudget))}
                      </span>
                      <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        {overBudget ? "over budget" : "left this month"}
                      </span>
                    </div>
                    <div className="text-right flex flex-col items-end">
                      <span className="text-base font-semibold text-light-on-surface-card dark:text-dark-on-surface-card tabular-nums">
                        {formatINR(budget.totalSpent)} spent
                      </span>
                      <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                        of {formatINR(budget.monthlyBudget)}
                      </span>
                    </div>
                  </div>

                  {/* Progress Bar: green -> amber -> coral near the limit */}
                  <div className="flex flex-col gap-1.5">
                    <div
                      className="relative w-full h-3 rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle overflow-hidden"
                      role="progressbar"
                      aria-valuenow={budget.totalSpent}
                      aria-valuemin={0}
                      aria-valuemax={budget.monthlyBudget}
                      aria-label="Monthly budget spent"
                    >
                      <div
                        className="h-full rounded-full budget-progress-gradient transition-all duration-300"
                        style={{ width: `${Math.min(100, budget.percentUsed)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full bg-light-india-green dark:bg-dark-india-green inline-block"
                          aria-hidden="true"
                        />
                        Safe
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full bg-light-progress-amber dark:bg-dark-progress-amber inline-block"
                          aria-hidden="true"
                        />
                        Watch
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full bg-light-progress-coral dark:bg-dark-progress-coral inline-block"
                          aria-hidden="true"
                        />
                        Near limit
                      </span>
                    </div>
                  </div>
                </article>

                {/* 3. Hero: Large round microphone button with saffron-white-green ring */}
                <div className="w-full md:rounded-3xl md:bg-light-surface-card md:dark:bg-dark-surface-card md:border md:border-light-outline md:dark:border-dark-outline md:p-5 md:shadow-xs">
                  <VoiceRecorderCard
                    isProcessing={isProcessing}
                    statusLabel={statusLabel}
                    selectedLanguage={selectedLanguage}
                    onAudioReady={handleAudioReady}
                    onError={setError}
                  />
                </div>

                {/* Live Transcript & Bulbul Auto-Playing Reply */}
                <TranscriptCoachCard
                  result={latestResult}
                  isProcessing={isProcessing}
                  error={error}
                />
              </div>

              {/* Right column: Today card + Recent Transactions */}
              <div className="flex flex-col gap-5 lg:col-span-7 min-w-0">
                {/* 4. Today Card */}
                <article className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-card dark:text-dark-on-surface-card border border-light-outline dark:border-dark-outline p-4 sm:p-5 shadow-xs flex flex-col gap-3">
                  <header className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="w-8 h-8 rounded-xl bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft flex items-center justify-center shrink-0">
                        <CalendarDays className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <h2 className="text-base font-semibold text-light-on-surface-card dark:text-dark-on-surface-card">
                        Today
                      </h2>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
                        todayStats.savedToday >= 0
                          ? "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft"
                          : "bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft"
                      }`}
                    >
                      <TrendingUp
                        className={`w-3.5 h-3.5 ${
                          todayStats.savedToday >= 0
                            ? "text-light-india-green dark:text-dark-india-green"
                            : "text-light-error dark:text-dark-error"
                        }`}
                        aria-hidden="true"
                      />
                      <span>
                        {todayStats.savedToday >= 0
                          ? `${formatINR(todayStats.savedToday)} saved`
                          : `${formatINR(Math.abs(todayStats.savedToday))} over`}
                      </span>
                    </span>
                  </header>

                  <div className="grid grid-cols-2 gap-3 items-stretch">
                    <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3 sm:p-4 flex flex-col gap-0.5 min-w-0">
                      <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        Everyday spend
                      </span>
                      <span className="text-[20px] sm:text-[24px] leading-7 font-bold text-light-on-surface-card dark:text-dark-on-surface-card tabular-nums">
                        {formatINR(todayStats.everydaySpend)}
                      </span>
                      <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                        of {formatINR(activeDailyLimit)} limit
                      </span>
                    </div>

                    <div
                      className={`rounded-2xl p-3 sm:p-4 flex flex-col gap-0.5 min-w-0 ${
                        todayStats.savedToday >= 0
                          ? "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft"
                          : "bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft"
                      }`}
                    >
                      <span className="text-xs">
                        {todayStats.savedToday >= 0 ? "Saved today" : "Over limit"}
                      </span>
                      <span
                        className={`text-[20px] sm:text-[24px] leading-7 font-bold tabular-nums ${
                          todayStats.savedToday >= 0
                            ? "text-light-primary dark:text-dark-primary"
                            : "text-light-error dark:text-dark-error"
                        }`}
                      >
                        {formatINR(Math.abs(todayStats.savedToday))}
                      </span>
                      <span className="text-xs opacity-90">
                        {todayStats.savedToday === 0
                          ? "Right at daily limit"
                          : todayStats.savedToday > 0
                            ? todayStats.everydaySpend === 0
                              ? "No everyday spend yet"
                              : "Under daily limit"
                            : "Above daily target"}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Rent and bills are counted separately
                      {todayStats.billsToday > 0
                        ? ` (${formatINR(todayStats.billsToday)} today).`
                        : "."}
                    </span>
                  </p>
                </article>

                {/* 5. Recent Transactions */}
                {isLoading ? (
                  <div className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 space-y-3 animate-pulse">
                    <div className="h-4 w-1/3 rounded bg-light-surface-subtle dark:bg-dark-surface-subtle" />
                    <div className="h-10 w-full rounded-xl bg-light-surface-subtle dark:bg-dark-surface-subtle" />
                    <div className="h-10 w-full rounded-xl bg-light-surface-subtle dark:bg-dark-surface-subtle" />
                  </div>
                ) : (
                  <TransactionsList
                    expenses={expenses}
                    onDelete={handleDeleteExpense}
                    deletingId={deletingId}
                  />
                )}
              </div>
            </div>
          )}

          {activeTab === "insights" && (
            <InsightsView
              expenses={expenses}
              onRecordClick={() => setActiveTab("home")}
            />
          )}

          {activeTab === "checkin" && (
            <CheckInView
              expenses={expenses}
              settings={settings}
              resolvedUiLang={resolvedUiLang}
              onSettingsUpdate={setSettings}
              onAddExpenseClick={() => setActiveTab("home")}
            />
          )}
        </main>

        {/* Bottom Navigation: Home, Insights, Check-in */}
        <BottomNav activeTab={activeTab} onChange={setActiveTab} />
      </div>
    </div>
  );
}
