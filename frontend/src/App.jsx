import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Database,
  Info,
  LogOut,
  Moon,
  Pencil,
  Sun,
  Sunset,
  Target,
  TrendingUp,
  CalendarDays,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AffordCheckCard from "./components/AffordCheckCard";
import AuthScreen from "./components/AuthScreen";
import BottomNav from "./components/BottomNav";
import CheckInView from "./components/CheckInView";
import FamilyView from "./components/FamilyView";
import FixedBillsCard from "./components/FixedBillsCard";
import GoalsView from "./components/GoalsView";
import InsightsView from "./components/InsightsView";
import ManualExpenseCard from "./components/ManualExpenseCard";
import ReceiptReviewCard from "./components/ReceiptReviewCard";
import ThemeToggle from "./components/ThemeToggle";
import TranscriptCoachCard from "./components/TranscriptCoachCard";
import TransactionsList from "./components/TransactionsList";
import VoiceRecorderCard from "./components/VoiceRecorderCard";
import {
  apiFetch,
  broadcastAuthEvent,
  setExpectedUserId,
  setSessionChangedHandler,
  subscribeAuthEvents,
} from "./utils/authSession";
import {
  DAILY_EVERYDAY_LIMIT,
  formatINR,
  getLocalTodayIso,
  isFixedBillCategory,
  LANGUAGE_OPTIONS,
} from "./utils/formatters";
import {
  getBrandScriptName,
  getGreeting,
  getIstDayPart,
  resolveUiLanguage,
} from "./utils/i18n";
import { registerServiceWorker } from "./utils/pushClient";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export default function App() {
  const [activeTab, setActiveTab] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get("tab");
    return tab === "insights" || tab === "checkin" || tab === "family" || tab === "goals"
      ? tab
      : "home";
  });
  const [expenses, setExpenses] = useState([]);
  const [goals, setGoals] = useState([]);
  const [fixedBillsData, setFixedBillsData] = useState({
    monthKey: "",
    bills: [],
    mismatches: [],
    totalBills: 0,
    paidBillsTotal: 0,
    unpaidBillsTotal: 0,
    paidCount: 0,
    unpaidCount: 0,
  });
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
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState(null);
  const currentUserIdRef = useRef(null);
  currentUserIdRef.current = user?.id || null;
  const [legacyStatus, setLegacyStatus] = useState({
    hasLegacyData: false,
    legacyClaimed: false,
    legacyClaimConfigured: false,
  });
  const [claimCode, setClaimCode] = useState("");
  const [claimingLegacy, setClaimingLegacy] = useState(false);
  const [claimFeedback, setClaimFeedback] = useState({ type: "", text: "" });
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusLabel, setStatusLabel] = useState("");
  const [latestResult, setLatestResult] = useState(null);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);
  const [togglingPrivacyId, setTogglingPrivacyId] = useState(null);
  const [isVoicePrivate, setIsVoicePrivate] = useState(false);
  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState("25000");
  const [budgetError, setBudgetError] = useState("");
  const [savingBudget, setSavingBudget] = useState(false);
  const [isScanningReceipt, setIsScanningReceipt] = useState(false);
  const [receiptDraft, setReceiptDraft] = useState(null);
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [receiptSaveError, setReceiptSaveError] = useState("");
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [savingManual, setSavingManual] = useState(false);

  const fetchExpenses = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await apiFetch(`${API_BASE}/api/expenses`);
      if (res.status === 401) {
        setUser(null);
        return;
      }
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

  const fetchFixedBills = useCallback(async () => {
    try {
      const res = await apiFetch(`${API_BASE}/api/fixed-bills`);
      if (!res.ok) return;
      const data = await res.json();
      setFixedBillsData({
        monthKey: data.monthKey || "",
        bills: Array.isArray(data.bills) ? data.bills : [],
        mismatches: Array.isArray(data.mismatches) ? data.mismatches : [],
        totalBills: Number(data.totalBills) || 0,
        paidBillsTotal: Number(data.paidBillsTotal) || 0,
        unpaidBillsTotal: Number(data.unpaidBillsTotal) || 0,
        paidCount: Number(data.paidCount) || 0,
        unpaidCount: Number(data.unpaidCount) || 0,
      });
    } catch {
      // ignore transient fixed bill load errors
    }
  }, []);

  const fetchGoals = useCallback(async () => {
    try {
      const res = await apiFetch(`${API_BASE}/api/goals`);
      if (!res.ok) return;
      const data = await res.json();
      setGoals(Array.isArray(data.goals) ? data.goals : []);
    } catch {
      // ignore transient goal load failures
    }
  }, []);

  const fetchSettings = useCallback(async () => {
    try {
      const res = await apiFetch(`${API_BASE}/api/settings`);
      if (res.status === 401) {
        setUser(null);
        return;
      }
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
      const res = await apiFetch(`${API_BASE}/api/settings`, {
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

  const recheckSession = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/api/auth/me`, {
        credentials: "include",
      });
      if (!res.ok) {
        if (currentUserIdRef.current !== null) {
          setExpectedUserId(null);
          setExpenses([]);
          setGoals([]);
          setFixedBillsData({
            monthKey: "", bills: [], totalBills: 0, paidBillsTotal: 0, unpaidBillsTotal: 0, paidCount: 0, unpaidCount: 0,
          });
          setLatestResult(null);
          setReceiptDraft(null);
          setClaimFeedback({ type: "", text: "" });
          setUser(null);
        }
        return;
      }
      const data = await res.json();
      const nextUser = data.user || null;
      const prevId = currentUserIdRef.current;
      const nextId = nextUser?.id || null;

      setExpectedUserId(nextId);
      setLegacyStatus({
        hasLegacyData: Boolean(data.hasLegacyData),
        legacyClaimed: Boolean(data.legacyClaimed),
        legacyClaimConfigured: Boolean(data.legacyClaimConfigured),
      });

      if (prevId !== nextId) {
        setError("");
        setExpenses([]);
        setGoals([]);
        setLatestResult(null);
        setReceiptDraft(null);
        setClaimFeedback({ type: "", text: "" });
        setUser(nextUser);
      }
    } catch {
      // ignore transient network errors during background recheck
    } finally {
      setAuthLoading(false);
    }
  }, []);

  // Keep X-Expected-User-Id synced with the account displayed in this tab
  useEffect(() => {
    setExpectedUserId(user?.id || null);
  }, [user?.id]);

  // Initial auth check + cross-tab sync (login/logout) + focus/visibility recheck
  useEffect(() => {
    setSessionChangedHandler(() => {
      recheckSession();
    });
    recheckSession();
    registerServiceWorker();

    const unsubscribeAuth = subscribeAuthEvents(() => {
      recheckSession();
    });
    const onFocus = () => {
      recheckSession();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        recheckSession();
      }
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      setSessionChangedHandler(null);
      unsubscribeAuth();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [recheckSession]);

  useEffect(() => {
    if (!user?.id) return;
    fetchExpenses();
    fetchSettings();
    fetchGoals();
    fetchFixedBills();
  }, [user?.id, fetchExpenses, fetchSettings, fetchGoals, fetchFixedBills]);

  function handleAuthenticated(data) {
    setError("");
    setExpenses([]);
    setLatestResult(null);
    setReceiptDraft(null);
    setClaimFeedback({ type: "", text: "" });
    setExpectedUserId(data.user?.id || null);
    setUser(data.user || null);
    setLegacyStatus({
      hasLegacyData: Boolean(data.hasLegacyData),
      legacyClaimed: Boolean(data.legacyClaimed),
      legacyClaimConfigured: Boolean(data.legacyClaimConfigured),
    });
    broadcastAuthEvent("login", data.user?.id || null);
  }

  async function handleLogout() {
    try {
      await fetch(`${API_BASE}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
      });
    } catch {
      // ignore network error on logout
    }
    setExpectedUserId(null);
    setUser(null);
    setExpenses([]);
    setGoals([]);
    setLatestResult(null);
    setReceiptDraft(null);
    setClaimCode("");
    setClaimFeedback({ type: "", text: "" });
    broadcastAuthEvent("logout", null);
  }

  async function handleClaimLegacy(e) {
    e?.preventDefault?.();
    if (!claimCode.trim()) {
      setClaimFeedback({ type: "error", text: "Enter the setup code from backend/.env." });
      return;
    }
    setClaimingLegacy(true);
    setClaimFeedback({ type: "", text: "" });
    try {
      const res = await apiFetch(`${API_BASE}/api/auth/claim-legacy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setupCode: claimCode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}: Could not import existing data.`);
      }
      setClaimCode("");
      setLegacyStatus({
        hasLegacyData: Boolean(data.hasLegacyData),
        legacyClaimed: Boolean(data.legacyClaimed),
        legacyClaimConfigured: Boolean(data.legacyClaimConfigured),
      });
      if (data.settings) setSettings(data.settings);
      if (data.budgetSummary) {
        setBudget({
          totalSpent: data.budgetSummary.totalSpent || 0,
          monthlyBudget: data.budgetSummary.monthlyBudget,
          remainingBudget: data.budgetSummary.remainingBudget,
          percentUsed: data.budgetSummary.percentUsed,
        });
      }
      await fetchExpenses();
      const r = data.report;
      setClaimFeedback({
        type: "success",
        text: r
          ? `Imported ${r.inserted} entries (total ${formatINR(r.afterTotal)}). Original JSON files were left untouched.`
          : "Existing expenses imported safely.",
      });
    } catch (err) {
      setClaimFeedback({ type: "error", text: err.message || "Import failed." });
    } finally {
      setClaimingLegacy(false);
    }
  }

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
      formData.append("isPrivate", String(Boolean(isVoicePrivate)));

      const res = await apiFetch(`${API_BASE}/api/expense/voice`, {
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
      if (data.fixedBills) {
        handleFixedBillsUpdate(data.fixedBills);
      }
    } catch (err) {
      setError(err.message || "Failed to process voice expense.");
    } finally {
      setIsProcessing(false);
      setStatusLabel("");
    }
  }

  async function handleReceiptReady(file) {
    setIsScanningReceipt(true);
    setError("");
    setReceiptSaveError("");
    setReceiptDraft(null);
    setStatusLabel("Scanning bill...");

    try {
      const formData = new FormData();
      formData.append("receipt", file, file.name);
      if (selectedLanguage && selectedLanguage !== "unknown") {
        formData.append("languageCode", selectedLanguage);
      }

      const res = await apiFetch(`${API_BASE}/api/expense/receipt`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}: Could not scan this bill.`);
      }
      setReceiptDraft(data);
    } catch (err) {
      setError(err.message || "Failed to scan bill.");
    } finally {
      setIsScanningReceipt(false);
      setStatusLabel("");
    }
  }

  async function handleSaveScannedExpense(entry) {
    setSavingReceipt(true);
    setReceiptSaveError("");
    try {
      const res = await apiFetch(`${API_BASE}/api/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...entry,
          languageCode: resolvedUiLang,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}: Could not save expense.`);
      }
      if (data.expense) {
        setExpenses((prev) => [data.expense, ...prev]);
      }
      if (data.budgetSummary) {
        setBudget({
          totalSpent: data.budgetSummary.totalSpent || 0,
          monthlyBudget: data.budgetSummary.monthlyBudget,
          remainingBudget: data.budgetSummary.remainingBudget,
          percentUsed: data.budgetSummary.percentUsed,
        });
      }
      setReceiptDraft(null);
    } catch (err) {
      setReceiptSaveError(err.message || "Could not save scanned expense.");
    } finally {
      setSavingReceipt(false);
    }
  }

  async function handleSaveManualBatch(items) {
    setSavingManual(true);
    setError("");
    try {
      const res = await apiFetch(`${API_BASE}/api/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map((item) => ({
            ...item,
            languageCode: resolvedUiLang,
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          error: data.error || `HTTP ${res.status}: Could not save expenses.`,
          rowErrors: data.rowErrors || [],
        };
      }
      if (Array.isArray(data.allExpenses)) {
        setExpenses(data.allExpenses);
      } else if (Array.isArray(data.expenses) && data.expenses.length > 0) {
        setExpenses((prev) => [...data.expenses, ...prev]);
      }
      if (data.budgetSummary) {
        setBudget({
          totalSpent: data.budgetSummary.totalSpent || 0,
          monthlyBudget: data.budgetSummary.monthlyBudget,
          remainingBudget: data.budgetSummary.remainingBudget,
          percentUsed: data.budgetSummary.percentUsed,
        });
      }
      setShowManualEntry(false);
      return { ok: true };
    } catch (err) {
      return { error: err.message || "Could not save expenses." };
    } finally {
      setSavingManual(false);
    }
  }

  async function handleToggleExpensePrivacy(id, nextIsPrivate) {
    setTogglingPrivacyId(id);
    try {
      const res = await apiFetch(`${API_BASE}/api/expenses/${encodeURIComponent(id)}/privacy`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPrivate: Boolean(nextIsPrivate) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not update privacy setting");
      }
      if (data.expense) {
        setExpenses((prev) =>
          prev.map((item) => (item.id === id ? data.expense : item)),
        );
      }
    } catch (err) {
      setError(err.message || "Could not update privacy setting");
    } finally {
      setTogglingPrivacyId(null);
    }
  }

  async function handleDeleteExpense(id) {
    setDeletingId(id);
    try {
      const res = await apiFetch(`${API_BASE}/api/expenses/${encodeURIComponent(id)}`, {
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
      if (data.fixedBills) {
        handleFixedBillsUpdate(data.fixedBills);
      }
    } catch (err) {
      setError(err.message || "Delete failed");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSaveBudget(e) {
    e?.preventDefault?.();
    const parsed = Number(budgetDraft);
    if (
      budgetDraft === "" ||
      !Number.isFinite(parsed) ||
      parsed <= 0
    ) {
      setBudgetError("Enter a positive amount greater than ₹0.");
      return;
    }
    if (parsed > 10_000_000) {
      setBudgetError("Budget cannot exceed ₹1,00,00,000.");
      return;
    }

    setSavingBudget(true);
    setBudgetError("");
    try {
      const res = await apiFetch(`${API_BASE}/api/budget`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monthlyBudget: parsed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}: Could not update budget.`);
      }
      if (data.budgetSummary) {
        setBudget({
          totalSpent: data.budgetSummary.totalSpent || 0,
          monthlyBudget: data.budgetSummary.monthlyBudget,
          remainingBudget: data.budgetSummary.remainingBudget,
          percentUsed: data.budgetSummary.percentUsed,
        });
      }
      setEditingBudget(false);
    } catch (err) {
      setBudgetError(err.message || "Could not update monthly budget.");
    } finally {
      setSavingBudget(false);
    }
  }

  function handleOpenBudgetEdit() {
    setBudgetDraft(String(budget.monthlyBudget || 25000));
    setBudgetError("");
    setEditingBudget(true);
  }

  function handleCancelBudgetEdit() {
    setEditingBudget(false);
    setBudgetError("");
  }

  function handleFixedBillsUpdate(data) {
    setFixedBillsData({
      monthKey: data.monthKey || "",
      bills: Array.isArray(data.bills) ? data.bills : [],
      mismatches: Array.isArray(data.mismatches) ? data.mismatches : [],
      totalBills: Number(data.totalBills) || 0,
      paidBillsTotal: Number(data.paidBillsTotal) || 0,
      unpaidBillsTotal: Number(data.unpaidBillsTotal) || 0,
      paidCount: Number(data.paidCount) || 0,
      unpaidCount: Number(data.unpaidCount) || 0,
    });
    if (Array.isArray(data.allExpenses)) {
      setExpenses(data.allExpenses);
    }
    if (data.budgetSummary) {
      setBudget({
        totalSpent: data.budgetSummary.totalSpent || 0,
        monthlyBudget: data.budgetSummary.monthlyBudget,
        remainingBudget: data.budgetSummary.remainingBudget,
        percentUsed: data.budgetSummary.percentUsed,
      });
    }
  }

  const safeToSpend = Number(
    (budget.monthlyBudget - budget.totalSpent - (Number(fixedBillsData.unpaidBillsTotal) || 0)).toFixed(2),
  );

  const mainGoal = useMemo(
    () => goals.find((g) => g.isPrimary) || goals[0] || null,
    [goals],
  );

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
  const brandScriptName = getBrandScriptName(resolvedUiLang);
  const dayPart = getIstDayPart();
  const headerGreeting = getGreeting(resolvedUiLang, undefined, dayPart);
  const GreetingIcon = dayPart === "evening" ? Sunset : dayPart === "night" ? Moon : Sun;

  if (authLoading) {
    return (
      <div className="min-h-screen w-full bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface festive-canvas-bg flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <img
            src="/dhanamitra-logo-round.png"
            alt="DhanaMitra logo"
            className="w-16 h-16 rounded-full object-cover bg-white ring-2 ring-light-outline/80 dark:ring-dark-outline shadow-sm"
          />
          <p className="text-sm font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
            Loading DhanaMitra...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface festive-canvas-bg">
      <div className="min-h-screen w-full max-w-7xl mx-auto relative flex flex-col pb-24">
        {/* 1. Header with faint rangoli dot pattern behind it only */}
        <header className="relative w-full px-4 sm:px-6 lg:px-8 pt-5 pb-4 overflow-visible">
          <div className="rangoli-header-bg absolute inset-0 pointer-events-none" aria-hidden="true" />

          <div className="relative z-20 flex flex-col gap-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 min-w-0 w-full">
              <div className="flex items-center gap-3 min-w-0 flex-1 pl-0.5">
                <img
                  src="/dhanamitra-logo-round.png"
                  alt="DhanaMitra logo"
                  className="w-16 h-16 md:w-20 md:h-20 rounded-full object-cover shrink-0 bg-white border-2 border-light-outline/80 dark:border-dark-outline shadow-sm"
                />
                <div className="flex flex-col min-w-0 flex-1 gap-0.5">
                  <div className="flex items-baseline gap-x-2 flex-wrap min-w-0">
                    <h1 className="text-[19px] sm:text-[22px] md:text-[24px] leading-6 sm:leading-7 font-bold tracking-[-0.2px] text-light-primary dark:text-dark-primary">
                      DhanaMitra
                    </h1>
                    {brandScriptName && (
                      <span className="text-sm sm:text-base font-semibold text-light-on-saffron-soft dark:text-dark-on-saffron-soft">
                        {brandScriptName}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] sm:text-xs font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted leading-snug">
                    Your Voice Savings Friend
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 max-w-full min-w-0 pr-0.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-semibold text-light-primary dark:text-dark-primary shadow-xs whitespace-nowrap max-w-full">
                  <GreetingIcon
                    className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-light-india-green dark:text-dark-india-green shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate max-w-[140px] sm:max-w-[200px]">{headerGreeting}</span>
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  title={`Sign out (${user.name})`}
                  aria-label={`Sign out (${user.name})`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-light-on-surface-subtle dark:text-dark-on-surface-subtle hover:text-light-primary dark:hover:text-dark-primary hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft transition-colors cursor-pointer min-w-0 max-w-[160px] sm:max-w-[200px]"
                >
                  <span className="truncate min-w-0">{user.name}</span>
                  <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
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
          {((legacyStatus.hasLegacyData && !legacyStatus.legacyClaimed) || claimFeedback.text) && (
            <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-4 shadow-xs flex flex-col gap-2.5">
              {legacyStatus.hasLegacyData && !legacyStatus.legacyClaimed && (
                <>
                  <div className="flex items-start gap-2.5">
                    <Database
                      className="w-4 h-4 mt-0.5 text-light-primary dark:text-dark-primary shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <h2 className="text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card">
                        Import existing local expenses?
                      </h2>
                      <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted leading-relaxed">
                        {legacyStatus.legacyClaimConfigured
                          ? "One-time import from expenses.json into your account. Enter LEGACY_CLAIM_CODE from backend/.env. Original JSON files remain untouched."
                          : "Existing expenses.json found. Set LEGACY_CLAIM_CODE in backend/.env and restart the server to claim them securely."}
                      </p>
                    </div>
                  </div>
                  {legacyStatus.legacyClaimConfigured && (
                    <form
                      onSubmit={handleClaimLegacy}
                      className="flex flex-col sm:flex-row gap-2"
                    >
                      <input
                        type="password"
                        value={claimCode}
                        onChange={(e) => setClaimCode(e.target.value)}
                        placeholder="Enter setup code"
                        className="flex-1 rounded-2xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                      />
                      <button
                        type="submit"
                        disabled={claimingLegacy}
                        className="rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 text-xs font-semibold hover:opacity-95 disabled:opacity-60 cursor-pointer shrink-0"
                      >
                        {claimingLegacy ? "Importing..." : "Import expenses"}
                      </button>
                    </form>
                  )}
                </>
              )}
              {claimFeedback.text && (
                <p
                  className={`text-xs font-medium ${
                    claimFeedback.type === "error"
                      ? "text-light-on-error-soft dark:text-dark-on-error-soft"
                      : "text-light-india-green dark:text-dark-india-green"
                  }`}
                >
                  {claimFeedback.text}
                </p>
              )}
            </section>
          )}
          {activeTab === "home" && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-5 lg:gap-6 items-start w-full">
              {/* Left column: Budget + Hero Mic + Transcript/Coach Reply */}
              <div className="flex flex-col gap-5 lg:col-span-5 min-w-0">
                {/* 2. Monthly Budget Card */}
                <article className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-card dark:text-dark-on-surface-card border border-light-outline dark:border-dark-outline p-4 sm:p-5 shadow-xs flex flex-col gap-3">
                  <header className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h2 className="text-base font-semibold text-light-on-surface-card dark:text-dark-on-surface-card leading-snug">
                          Monthly Budget
                        </h2>
                        {!editingBudget && (
                          <button
                            type="button"
                            onClick={handleOpenBudgetEdit}
                            aria-label="Edit monthly budget"
                            title="Edit monthly budget"
                            className="inline-flex items-center justify-center w-6 h-6 rounded-full text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        {currentMonthName} · Everyday + Essentials
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold shrink-0 tabular-nums ${
                        overBudget
                          ? "bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft"
                          : "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft"
                      }`}
                    >
                      {overBudget ? (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <CheckCircle2
                          className="w-3.5 h-3.5 text-light-india-green dark:text-dark-india-green shrink-0"
                          aria-hidden="true"
                        />
                      )}
                      <span>{overBudget ? `Over · ${roundedPercent}%` : `${roundedPercent}% used`}</span>
                    </span>
                  </header>

                  {editingBudget && (
                    <form
                      onSubmit={handleSaveBudget}
                      className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3 flex flex-col gap-2.5"
                    >
                      <label
                        htmlFor="monthly-budget-input"
                        className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted"
                      >
                        Set monthly budget (₹1 – ₹1,00,00,000)
                      </label>
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="flex-1 min-w-[120px] inline-flex items-center gap-1 rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-3 py-1.5">
                          <span className="text-sm font-bold text-light-primary dark:text-dark-primary">
                            ₹
                          </span>
                          <input
                            id="monthly-budget-input"
                            type="number"
                            min={1}
                            max={10000000}
                            step="any"
                            autoFocus
                            value={budgetDraft}
                            onChange={(e) => {
                              setBudgetDraft(e.target.value);
                              setBudgetError("");
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") handleCancelBudgetEdit();
                            }}
                            className="w-full border-0 bg-transparent p-0 text-sm font-bold text-light-on-surface-card dark:text-dark-on-surface-card tabular-nums focus:outline-none"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={savingBudget}
                          className="inline-flex items-center gap-1 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-3.5 py-1.5 text-xs font-semibold shadow-xs hover:opacity-95 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{savingBudget ? "Saving..." : "Save"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelBudgetEdit}
                          disabled={savingBudget}
                          className="inline-flex items-center gap-1 rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-card dark:text-dark-on-surface-card px-3 py-1.5 text-xs font-semibold hover:bg-light-outline dark:hover:bg-dark-outline cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Cancel</span>
                        </button>
                      </div>
                      {budgetError && (
                        <p
                          role="alert"
                          className="text-xs font-medium text-light-error dark:text-dark-error"
                        >
                          {budgetError}
                        </p>
                      )}
                    </form>
                  )}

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
                      <span
                        className={`text-xs ${
                          overBudget
                            ? "font-semibold text-light-error dark:text-dark-error"
                            : "text-light-on-surface-muted dark:text-dark-on-surface-muted"
                        }`}
                      >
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

                  {/* Progress Bar: green -> amber -> coral near the limit, solid coral when over budget */}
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
                        className={`h-full rounded-full transition-all duration-300 ${
                          overBudget
                            ? "bg-light-progress-coral dark:bg-dark-progress-coral"
                            : "budget-progress-gradient"
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, budget.percentUsed))}%` }}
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

                  {/* Safe to spend = budget - spent - unpaid bills this month */}
                  <div
                    className={`rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                      safeToSpend < 0
                        ? "bg-light-error-soft/50 dark:bg-dark-error-soft/40 border-light-progress-coral/40"
                        : "bg-light-primary-soft/55 dark:bg-dark-primary-soft/45 border-light-primary/25 dark:border-dark-primary/25"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-light-on-surface-card dark:text-dark-on-surface-card">
                        Safe to spend
                      </p>
                      <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        Budget − spent − {formatINR(fixedBillsData.unpaidBillsTotal)} unpaid bills
                      </p>
                    </div>
                    <span
                      className={`text-base font-bold tabular-nums shrink-0 ${
                        safeToSpend < 0
                          ? "text-light-error dark:text-dark-error"
                          : "text-light-primary dark:text-dark-primary"
                      }`}
                    >
                      {formatINR(safeToSpend)}
                    </span>
                  </div>
                </article>

                {/* 3. Hero: Large round microphone button with saffron-white-green ring */}
                <div className="w-full md:rounded-3xl md:bg-light-surface-card md:dark:bg-dark-surface-card md:border md:border-light-outline md:dark:border-dark-outline md:p-5 md:shadow-xs">
                  <VoiceRecorderCard
                    isProcessing={isProcessing}
                    isScanningReceipt={isScanningReceipt}
                    statusLabel={statusLabel}
                    selectedLanguage={selectedLanguage}
                    isPrivate={isVoicePrivate}
                    onTogglePrivate={setIsVoicePrivate}
                    onOpenManualEntry={() => {
                      setReceiptDraft(null);
                      setShowManualEntry(true);
                    }}
                    onAudioReady={handleAudioReady}
                    onReceiptReady={handleReceiptReady}
                    onError={setError}
                  />
                </div>

                {/* Manual Multi-Item Expense Entry (zero Sarvam calls) */}
                {showManualEntry && (
                  <ManualExpenseCard
                    isSaving={savingManual}
                    onSaveBatch={handleSaveManualBatch}
                    onCancel={() => setShowManualEntry(false)}
                  />
                )}

                {/* Editable Review Card for Scanned Bills (saves only on confirm) */}
                {receiptDraft && (
                  <ReceiptReviewCard
                    draft={receiptDraft}
                    isSaving={savingReceipt}
                    saveError={receiptSaveError}
                    onSave={handleSaveScannedExpense}
                    onCancel={() => {
                      setReceiptDraft(null);
                      setReceiptSaveError("");
                    }}
                  />
                )}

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

                {/* 4.5 Fixed Bills (private, zero AI calls) */}
                <FixedBillsCard
                  fixedBillsData={fixedBillsData}
                  onUpdate={handleFixedBillsUpdate}
                />

                {/* 4.55 Can I afford this? (typed = zero AI credits, never saved as expense) */}
                <AffordCheckCard selectedLanguage={selectedLanguage} />

                {/* 4.6 Main Savings Goal Card (private, not counted as expense) */}
                <article className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-4 sm:p-5 shadow-xs flex flex-col gap-3">
                  <header className="flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold flex items-center gap-2">
                      <Target className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                      <span>{mainGoal ? mainGoal.name : "Savings Goal"}</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab("goals")}
                      className="text-xs font-semibold text-light-primary dark:text-dark-primary hover:underline cursor-pointer shrink-0"
                    >
                      {mainGoal ? "Manage" : "Create goal"}
                    </button>
                  </header>

                  {mainGoal ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-baseline justify-between gap-2 flex-wrap">
                        <span className="text-lg font-bold tabular-nums text-light-primary dark:text-dark-primary">
                          {formatINR(mainGoal.savedAmount)}
                          <span className="text-xs font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
                            {" "}of {formatINR(mainGoal.targetAmount)}
                          </span>
                        </span>
                        <span className="text-xs font-semibold tabular-nums">
                          {mainGoal.remaining <= 0
                            ? "Goal reached!"
                            : `${formatINR(mainGoal.remaining)} left`}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle overflow-hidden">
                        <div
                          className="h-full rounded-full budget-progress-gradient transition-all duration-300"
                          style={{ width: `${Math.max(0, mainGoal.percentComplete)}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        {mainGoal.targetDate && mainGoal.remaining > 0 && mainGoal.weeklyTarget !== null
                          ? `Save ${formatINR(mainGoal.weeklyTarget)}/week to reach by ${mainGoal.targetDate}. `
                          : ""}
                        Tracks savings only (not an expense).
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      Set a private savings target to track your progress alongside your budget.
                    </p>
                  )}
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
                    onTogglePrivacy={handleToggleExpensePrivacy}
                    deletingId={deletingId}
                    togglingPrivacyId={togglingPrivacyId}
                  />
                )}
              </div>
            </div>
          )}

          {activeTab === "insights" && (
            <InsightsView
              key={user.id}
              expenses={expenses}
              onRecordClick={() => setActiveTab("home")}
            />
          )}

          {activeTab === "goals" && (
            <GoalsView key={user.id} goals={goals} onGoalsChange={setGoals} />
          )}

          {activeTab === "family" && <FamilyView key={user.id} currentUser={user} />}

          {activeTab === "checkin" && (
            <CheckInView
              key={user.id}
              expenses={expenses}
              settings={settings}
              goals={goals}
              onGoalsChange={setGoals}
              resolvedUiLang={resolvedUiLang}
              onSettingsUpdate={setSettings}
              onAddExpenseClick={() => setActiveTab("home")}
              onAddManualClick={() => {
                setReceiptDraft(null);
                setShowManualEntry(true);
                setActiveTab("home");
              }}
            />
          )}
        </main>

        {/* Bottom Navigation: Home, Insights, Check-in */}
        <BottomNav activeTab={activeTab} onChange={setActiveTab} />
      </div>
    </div>
  );
}
