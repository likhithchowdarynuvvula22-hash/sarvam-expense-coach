import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import * as webpush from "web-push";
import {
  ensureUserSettings,
  getUserExpenses,
  updateUserSettingsRow,
} from "./db.js";
import {
  formatDailyPushBody,
  formatTestPushBody,
  formatWeeklyPushBody,
  resolveUiLanguage,
} from "./i18n.js";

const IST_TIMEZONE = "Asia/Kolkata";
const FIXED_BILL_CATEGORIES = new Set(["Bills & Utilities"]);

export const MAX_MONTHLY_BUDGET = 10_000_000; // ₹1 crore sensible max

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

export function computeCheckinSummary(
  expenses,
  dailyLimit = 500,
  now = new Date(),
  weeklyLimitOverride = null,
) {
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
  const parsedWeekly = Number(weeklyLimitOverride);
  const weeklyLimit =
    Number.isFinite(parsedWeekly) && parsedWeekly > 0
      ? Number(parsedWeekly.toFixed(2))
      : Number((limit * 7).toFixed(2));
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

function rowToSubscription(row) {
  return {
    endpoint: row.endpoint,
    expirationTime: row.expiration_time ?? null,
    keys: {
      p256dh: row.p256dh,
      auth: row.auth,
    },
    updatedAt: row.updated_at,
  };
}

export function createPushService({ dataDir, db }) {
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
      if (process.env.NODE_ENV === "production") {
        console.warn(
          "Warning: VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not set in environment variables. Generating/using local file keys — push subscriptions will break if ephemeral storage resets.",
        );
      }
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

  function getSettings(userId) {
    return ensureUserSettings(db, userId);
  }

  function updateSettings(userId, patch) {
    return updateUserSettingsRow(db, userId, patch);
  }

  function setLastDetectedLanguage(userId, lang) {
    if (!lang || lang === "unknown") return getSettings(userId);
    const current = getSettings(userId);
    if (current.lastDetectedLanguage === lang) return current;
    return updateUserSettingsRow(db, userId, { lastDetectedLanguage: lang });
  }

  function markDailyCheckinDone(userId) {
    const current = getSettings(userId);
    const { ymd: todayIst } = getIstNowParts();
    if (current.lastCheckinDate === todayIst) {
      return { settings: current, alreadyCheckedIn: true };
    }

    const yesterdayIst = addDaysYmd(todayIst, -1);
    const nextStreak = current.lastCheckinDate === yesterdayIst ? (current.streak || 0) + 1 : 1;
    const next = updateUserSettingsRow(db, userId, {
      lastCheckinDate: todayIst,
      streak: nextStreak,
    });
    return { settings: next, alreadyCheckedIn: false };
  }

  function getSubscriptions(userId) {
    const rows = db
      .prepare(`SELECT * FROM push_subscriptions WHERE user_id = ?`)
      .all(userId);
    return rows.map(rowToSubscription);
  }

  function saveSubscription(userId, sub) {
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      const err = new Error("Invalid push subscription object.");
      err.statusCode = 400;
      throw err;
    }

    const id = crypto.randomUUID();
    const updatedAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, expiration_time, p256dh, auth, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET
         user_id = excluded.user_id,
         expiration_time = excluded.expiration_time,
         p256dh = excluded.p256dh,
         auth = excluded.auth,
         updated_at = excluded.updated_at`,
    ).run(
      id,
      userId,
      sub.endpoint,
      sub.expirationTime ?? null,
      sub.keys.p256dh,
      sub.keys.auth,
      updatedAt,
    );

    return { count: getSubscriptions(userId).length };
  }

  function removeSubscription(userId, endpoint) {
    if (endpoint) {
      db.prepare(`DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?`).run(
        userId,
        endpoint,
      );
    }
    return { count: getSubscriptions(userId).length };
  }

  function getUserPushState(userId) {
    const row = db
      .prepare(`SELECT * FROM push_state WHERE user_id = ?`)
      .get(userId);
    return {
      lastDailySentDate: row?.last_daily_sent_date || null,
      lastWeeklySentWeek: row?.last_weekly_sent_week || null,
    };
  }

  function saveUserPushState(userId, state) {
    db.prepare(
      `INSERT INTO push_state (user_id, last_daily_sent_date, last_weekly_sent_week)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         last_daily_sent_date = excluded.last_daily_sent_date,
         last_weekly_sent_week = excluded.last_weekly_sent_week`,
    ).run(
      userId,
      state.lastDailySentDate ?? null,
      state.lastWeeklySentWeek ?? null,
    );
  }

  async function sendPayloadToUser(userId, payload) {
    const list = getSubscriptions(userId);
    if (list.length === 0) {
      return { sent: 0, failed: 0, removed: 0 };
    }

    const jsonPayload = JSON.stringify(payload);
    let sent = 0;
    let failed = 0;
    let removed = 0;

    for (const sub of list) {
      try {
        await webpush.sendNotification(sub, jsonPayload);
        sent += 1;
      } catch (err) {
        const status = err?.statusCode;
        if (status === 404 || status === 410) {
          removed += 1;
          removeSubscription(userId, sub.endpoint);
        } else {
          failed += 1;
          console.warn("Web Push delivery failed:", status || err?.message);
        }
      }
    }

    return { sent, failed, removed };
  }

  async function sendTestReminder(userId, targetEndpoint = null) {
    const settings = getSettings(userId);
    const expenses = getUserExpenses(db, userId);
    const now = new Date();
    const summary = computeCheckinSummary(expenses, settings.dailyLimit, now, settings.weeklyLimit);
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
      const list = getSubscriptions(userId);
      const target = list.find((s) => s.endpoint === targetEndpoint);
      if (target) {
        try {
          await webpush.sendNotification(target, JSON.stringify(payload));
          return { sent: 1, failed: 0, removed: 0, preview: payload };
        } catch (err) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            removeSubscription(userId, targetEndpoint);
            return { sent: 0, failed: 0, removed: 1, preview: payload };
          }
          throw err;
        }
      }
    }

    const stats = await sendPayloadToUser(userId, payload);
    return { ...stats, preview: payload };
  }

  async function runSchedulerTick(now = new Date()) {
    const { ymd, time, weekday } = getIstNowParts(now);
    const weekKey = getIstMondayKey(ymd);

    const userRows = db
      .prepare(`SELECT DISTINCT user_id FROM push_subscriptions`)
      .all();

    for (const { user_id: userId } of userRows) {
      const settings = getSettings(userId);
      const state = getUserPushState(userId);
      const lang = resolveUiLanguage(settings.preferredLanguage, settings.lastDetectedLanguage);
      let stateDirty = false;

      if (
        settings.dailyEnabled &&
        time === settings.dailyTime &&
        state.lastDailySentDate !== ymd
      ) {
        const expenses = getUserExpenses(db, userId);
        const summary = computeCheckinSummary(expenses, settings.dailyLimit, now, settings.weeklyLimit);
        const body = formatDailyPushBody(lang, summary, now);

        const result = await sendPayloadToUser(userId, {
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

      if (
        settings.weeklyEnabled &&
        weekday === "Sun" &&
        time === settings.weeklyTime &&
        state.lastWeeklySentWeek !== weekKey
      ) {
        const expenses = getUserExpenses(db, userId);
        const summary = computeCheckinSummary(expenses, settings.dailyLimit, now, settings.weeklyLimit);
        const body = formatWeeklyPushBody(lang, summary, now);

        const result = await sendPayloadToUser(userId, {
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
        saveUserPushState(userId, state);
      }
    }
  }

  function startScheduler() {
    if (schedulerTimer) return;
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
  };
}
