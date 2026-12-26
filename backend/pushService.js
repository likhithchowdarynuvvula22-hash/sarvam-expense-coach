import fs from "node:fs/promises";
import path from "node:path";
import * as webpush from "web-push";
import {
  formatDailyPushBody,
  formatTestPushBody,
  formatWeeklyPushBody,
  resolveUiLanguage,
} from "./i18n.js";

const IST_TIMEZONE = "Asia/Kolkata";
const FIXED_BILL_CATEGORIES = new Set(["Bills & Utilities"]);

const DEFAULT_SETTINGS = {
  dailyEnabled: true,
  dailyTime: "21:00",
  weeklyEnabled: true,
  weeklyTime: "20:00",
  dailyLimit: 500,
  monthlyBudget: Number(process.env.MONTHLY_BUDGET) || 25000,
  preferredLanguage: "unknown",
  lastDetectedLanguage: null,
  lastCheckinDate: null,
  streak: 0,
};

export const MAX_MONTHLY_BUDGET = 10_000_000; // ₹1 crore sensible max

const DEFAULT_STATE = {
  lastDailySentDate: null,
  lastWeeklySentWeek: null,
};

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const istDateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const istTimeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const istWeekdayFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: IST_TIMEZONE,
  weekday: "short",
});

export function getIstNowParts(date = new Date()) {
  const ymd = istDateFmt.format(date);
  const rawTime = istTimeFmt.format(date); // e.g. "21:05" (or "24:05" edge case)
  const [hh, mm] = rawTime.split(":");
  const time = `${String(Number(hh) % 24).padStart(2, "0")}:${mm}`;
  const weekday = istWeekdayFmt.format(date); // "Sun", "Mon", ...
  return { ymd, time, weekday };
}

export function getIstMondayKey(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const mondayOffset = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - mondayOffset);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function addDaysYmd(ymd, delta) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function getExpenseIstDate(expense) {
  if (typeof expense?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(expense.date.trim())) {
    return expense.date.trim();
  }
  const dt = expense?.createdAt ? new Date(expense.createdAt) : null;
  if (!dt || Number.isNaN(dt.getTime())) return getIstNowParts().ymd;
  return istDateFmt.format(dt);
}

function formatINR(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

export function computeCheckinSummary(expenses, dailyLimit = 500, now = new Date()) {
  const { ymd: todayIst } = getIstNowParts(now);
  const weekStart = getIstMondayKey(todayIst);
  const weekEnd = addDaysYmd(weekStart, 6);

  let todayEveryday = 0;
  let todayBills = 0;
  let weekEveryday = 0;
  const weekCategories = new Map();

  for (const item of expenses || []) {
    const amount = Number(item.amount) || 0;
    const category = item.category || "Other";
    const isBill = FIXED_BILL_CATEGORIES.has(category);
    const itemDate = getExpenseIstDate(item);

    if (itemDate === todayIst) {
      if (isBill) todayBills += amount;
      else todayEveryday += amount;
    }

    if (itemDate >= weekStart && itemDate <= weekEnd && !isBill) {
      weekEveryday += amount;
      weekCategories.set(category, (weekCategories.get(category) || 0) + amount);
    }
  }

  todayEveryday = Number(todayEveryday.toFixed(2));
  todayBills = Number(todayBills.toFixed(2));
  weekEveryday = Number(weekEveryday.toFixed(2));

  const limit = Number(dailyLimit) > 0 ? Number(dailyLimit) : 500;
  const weeklyLimit = Number((limit * 7).toFixed(2));
  const todaySaved = Number((limit - todayEveryday).toFixed(2));
  const weekDiff = Number((weeklyLimit - weekEveryday).toFixed(2));

  let biggestCategory = null;
  for (const [name, amount] of weekCategories.entries()) {
    if (!biggestCategory || amount > biggestCategory.amount) {
      biggestCategory = { name, amount: Number(amount.toFixed(2)) };
    }
  }

  const nextWeekGoal = biggestCategory
    ? `Keep ${biggestCategory.name} under ${formatINR(Math.max(100, Math.round((biggestCategory.amount * 0.85) / 50) * 50))} next week.`
    : `Stay under ${formatINR(weeklyLimit)} everyday spend next week.`;

  return {
    todayIst,
    weekStart,
    weekEnd,
    dailyLimit: limit,
    weeklyLimit,
    todayEveryday,
    todayBills,
    todaySaved,
    weekEveryday,
    weekDiff,
    biggestCategory,
    nextWeekGoal,
  };
}

async function readJsonFile(filePath, fallback) {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function writeJsonFile(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
}

export function createPushService({ dataDir, readExpenses }) {
  const settingsFile = path.join(dataDir, "settings.json");
  const subsFile = path.join(dataDir, "push-subscriptions.json");
  const stateFile = path.join(dataDir, "push-state.json");
  const vapidFile = path.join(dataDir, "vapid-keys.json");

  let publicKey = null;
  let schedulerTimer = null;

  async function initVapid() {
    const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
    const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
    const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:hello@dhanamitra.app";

    let keys = null;
    if (envPub && envPriv) {
      keys = { publicKey: envPub, privateKey: envPriv };
    } else {
      const existing = await readJsonFile(vapidFile, null);
      if (existing?.publicKey && existing?.privateKey) {
        keys = existing;
      } else {
        keys = webpush.generateVAPIDKeys();
        await writeJsonFile(vapidFile, keys);
      }
    }

    webpush.setVapidDetails(subject, keys.publicKey, keys.privateKey);
    publicKey = keys.publicKey;
  }

  function getPublicKey() {
    return publicKey;
  }

  async function getSettings() {
    const stored = await readJsonFile(settingsFile, {});
    return { ...DEFAULT_SETTINGS, ...stored };
  }

  async function updateSettings(patch) {
    const current = await getSettings();
    const next = { ...current };

    if (typeof patch.dailyEnabled === "boolean") next.dailyEnabled = patch.dailyEnabled;
    if (typeof patch.weeklyEnabled === "boolean") next.weeklyEnabled = patch.weeklyEnabled;
    if (typeof patch.dailyTime === "string" && TIME_RE.test(patch.dailyTime.trim())) {
      next.dailyTime = patch.dailyTime.trim();
    }
    if (typeof patch.weeklyTime === "string" && TIME_RE.test(patch.weeklyTime.trim())) {
      next.weeklyTime = patch.weeklyTime.trim();
    }
    if (patch.dailyLimit !== undefined) {
      const num = Number(patch.dailyLimit);
      if (Number.isFinite(num) && num >= 50 && num <= 100000) {
        next.dailyLimit = Math.round(num);
      }
    }
    if (patch.monthlyBudget !== undefined) {
      const num = Number(patch.monthlyBudget);
      if (Number.isFinite(num) && num > 0 && num <= MAX_MONTHLY_BUDGET) {
        next.monthlyBudget = Number(num.toFixed(2));
      }
    }
    if (typeof patch.preferredLanguage === "string" && patch.preferredLanguage.trim()) {
      next.preferredLanguage = patch.preferredLanguage.trim();
    }
    if (typeof patch.lastDetectedLanguage === "string" && patch.lastDetectedLanguage.trim()) {
      next.lastDetectedLanguage = patch.lastDetectedLanguage.trim();
    }

    await writeJsonFile(settingsFile, next);
    return next;
  }

  async function setLastDetectedLanguage(lang) {
    if (!lang || lang === "unknown") return getSettings();
    const current = await getSettings();
    if (current.lastDetectedLanguage === lang) return current;
    const next = { ...current, lastDetectedLanguage: lang };
    await writeJsonFile(settingsFile, next);
    return next;
  }

  async function markDailyCheckinDone() {
    const current = await getSettings();
    const { ymd: todayIst } = getIstNowParts();
    if (current.lastCheckinDate === todayIst) {
      return { settings: current, alreadyCheckedIn: true };
    }

    const yesterdayIst = addDaysYmd(todayIst, -1);
    const nextStreak = current.lastCheckinDate === yesterdayIst ? (current.streak || 0) + 1 : 1;
    const next = {
      ...current,
      lastCheckinDate: todayIst,
      streak: nextStreak,
    };
    await writeJsonFile(settingsFile, next);
    return { settings: next, alreadyCheckedIn: false };
  }

  async function getSubscriptions() {
    const list = await readJsonFile(subsFile, []);
    return Array.isArray(list) ? list : [];
  }

  async function saveSubscription(sub) {
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      const err = new Error("Invalid push subscription object.");
      err.statusCode = 400;
      throw err;
    }

    const list = await getSubscriptions();
    const deduped = list.filter((item) => item.endpoint !== sub.endpoint);
    deduped.push({
      endpoint: sub.endpoint,
      expirationTime: sub.expirationTime ?? null,
      keys: sub.keys,
      updatedAt: new Date().toISOString(),
    });
    await writeJsonFile(subsFile, deduped);
    return { count: deduped.length };
  }

  async function removeSubscription(endpoint) {
    if (!endpoint) return { count: (await getSubscriptions()).length };
    const list = await getSubscriptions();
    const filtered = list.filter((item) => item.endpoint !== endpoint);
    await writeJsonFile(subsFile, filtered);
    return { count: filtered.length };
  }

  async function sendPayloadToAll(payload) {
    const list = await getSubscriptions();
    if (list.length === 0) {
      return { sent: 0, failed: 0, removed: 0 };
    }

    const jsonPayload = JSON.stringify(payload);
    const active = [];
    let sent = 0;
    let failed = 0;
    let removed = 0;

    for (const sub of list) {
      try {
        await webpush.sendNotification(sub, jsonPayload);
        sent += 1;
        active.push(sub);
      } catch (err) {
        const status = err?.statusCode;
        if (status === 404 || status === 410) {
          removed += 1;
        } else {
          failed += 1;
          active.push(sub);
          console.warn("Web Push delivery failed:", status || err?.message);
        }
      }
    }

    if (removed > 0) {
      await writeJsonFile(subsFile, active);
    }

    return { sent, failed, removed };
  }

  async function sendTestReminder(targetEndpoint = null) {
    const [settings, expenses] = await Promise.all([getSettings(), readExpenses()]);
    const now = new Date();
    const summary = computeCheckinSummary(expenses, settings.dailyLimit, now);
    const lang = resolveUiLanguage(settings.preferredLanguage, settings.lastDetectedLanguage);
    const body = formatTestPushBody(lang, summary, now);

    const payload = {
      title: "DhanaMitra · Test Reminder",
      body,
      lang,
      tag: `dhanamitra-test-${Date.now()}`,
      renotify: true,
      url: "/?tab=checkin",
      type: "test",
    };

    if (targetEndpoint) {
      const list = await getSubscriptions();
      const target = list.find((s) => s.endpoint === targetEndpoint);
      if (target) {
        try {
          await webpush.sendNotification(target, JSON.stringify(payload));
          return { sent: 1, failed: 0, removed: 0, preview: payload };
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await removeSubscription(targetEndpoint);
            return { sent: 0, failed: 0, removed: 1, preview: payload };
          }
          throw err;
        }
      }
    }

    const stats = await sendPayloadToAll(payload);
    return { ...stats, preview: payload };
  }

  async function runSchedulerTick(now = new Date()) {
    const [settings, state] = await Promise.all([
      getSettings(),
      readJsonFile(stateFile, DEFAULT_STATE),
    ]);
    const { ymd, time, weekday } = getIstNowParts(now);

    let stateDirty = false;

    const lang = resolveUiLanguage(settings.preferredLanguage, settings.lastDetectedLanguage);

    // Daily check-in (IST) — fires once per calendar day at dailyTime
    if (
      settings.dailyEnabled &&
      time === settings.dailyTime &&
      state.lastDailySentDate !== ymd
    ) {
      const expenses = await readExpenses();
      const summary = computeCheckinSummary(expenses, settings.dailyLimit, now);
      const body = formatDailyPushBody(lang, summary, now);

      const result = await sendPayloadToAll({
        title: `DhanaMitra · Daily Check-in`,
        body,
        lang,
        tag: `dhanamitra-daily-${ymd}`,
        url: "/?tab=checkin&view=daily",
        type: "daily",
      });

      state.lastDailySentDate = ymd;
      stateDirty = true;
      console.log(`[Push Scheduler] Daily check-in ${ymd} ${time} IST (${lang}):`, result);
    }

    // Weekly Sunday check-in (IST) — fires once per Mon-Sun week on Sunday at weeklyTime
    const weekKey = getIstMondayKey(ymd);
    if (
      settings.weeklyEnabled &&
      weekday === "Sun" &&
      time === settings.weeklyTime &&
      state.lastWeeklySentWeek !== weekKey
    ) {
      const expenses = await readExpenses();
      const summary = computeCheckinSummary(expenses, settings.dailyLimit, now);
      const body = formatWeeklyPushBody(lang, summary, now);

      const result = await sendPayloadToAll({
        title: `DhanaMitra · Weekly Summary`,
        body,
        lang,
        tag: `dhanamitra-weekly-${weekKey}`,
        url: "/?tab=checkin&view=weekly",
        type: "weekly",
      });

      state.lastWeeklySentWeek = weekKey;
      stateDirty = true;
      console.log(`[Push Scheduler] Weekly check-in ${weekKey} ${time} IST (${lang}):`, result);
    }

    if (stateDirty) {
      await writeJsonFile(stateFile, state);
    }
  }

  function startScheduler() {
    if (schedulerTimer) return;
    // Check every 30 seconds in Asia/Kolkata time; persisted push-state prevents duplicates.
    schedulerTimer = setInterval(() => {
      runSchedulerTick().catch((err) => {
        console.warn("[Push Scheduler] tick error:", err?.message || err);
      });
    }, 30_000);
    schedulerTimer.unref?.();
  }

  function stopScheduler() {
    if (schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
  }

  async function getState() {
    return readJsonFile(stateFile, DEFAULT_STATE);
  }

  return {
    initVapid,
    getPublicKey,
    getSettings,
    updateSettings,
    setLastDetectedLanguage,
    markDailyCheckinDone,
    getSubscriptions,
    saveSubscription,
    removeSubscription,
    sendTestReminder,
    runSchedulerTick,
    startScheduler,
    stopScheduler,
    getState,
  };
}
