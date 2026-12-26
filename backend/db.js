import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export const DEFAULT_MONTHLY_BUDGET = Number(process.env.MONTHLY_BUDGET) || 25000;
export const DEFAULT_DAILY_LIMIT = 500;

export function initDatabase(dbPath) {
  const resolved = path.resolve(dbPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });

  const db = new DatabaseSync(resolved);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      amount REAL NOT NULL,
      merchant TEXT NOT NULL,
      category TEXT NOT NULL,
      date TEXT NOT NULL,
      nudge TEXT,
      transcript TEXT,
      language_code TEXT,
      source TEXT DEFAULT 'voice',
      is_private INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_expenses_user_date ON expenses(user_id, date DESC);

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id TEXT PRIMARY KEY,
      daily_enabled INTEGER NOT NULL DEFAULT 1,
      daily_time TEXT NOT NULL DEFAULT '21:00',
      weekly_enabled INTEGER NOT NULL DEFAULT 1,
      weekly_time TEXT NOT NULL DEFAULT '20:00',
      daily_limit INTEGER NOT NULL DEFAULT 500,
      monthly_budget REAL NOT NULL DEFAULT 25000,
      preferred_language TEXT NOT NULL DEFAULT 'unknown',
      last_detected_language TEXT,
      last_checkin_date TEXT,
      streak INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      expiration_time TEXT,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS push_state (
      user_id TEXT PRIMARY KEY,
      last_daily_sent_date TEXT,
      last_weekly_sent_week TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  return db;
}

export function rowToExpense(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    amount: Number(row.amount),
    merchant: row.merchant,
    category: row.category,
    date: row.date,
    nudge: row.nudge || "",
    transcript: row.transcript || "",
    languageCode: row.language_code || "en-IN",
    source: row.source || "voice",
    isPrivate: Boolean(row.is_private),
    createdAt: row.created_at,
  };
}

export function rowToSettings(row) {
  if (!row) {
    return {
      dailyEnabled: true,
      dailyTime: "21:00",
      weeklyEnabled: true,
      weeklyTime: "20:00",
      dailyLimit: DEFAULT_DAILY_LIMIT,
      monthlyBudget: DEFAULT_MONTHLY_BUDGET,
      preferredLanguage: "unknown",
      lastDetectedLanguage: null,
      lastCheckinDate: null,
      streak: 0,
    };
  }
  return {
    dailyEnabled: Boolean(row.daily_enabled),
    dailyTime: row.daily_time,
    weeklyEnabled: Boolean(row.weekly_enabled),
    weeklyTime: row.weekly_time,
    dailyLimit: Number(row.daily_limit),
    monthlyBudget: Number(row.monthly_budget),
    preferredLanguage: row.preferred_language || "unknown",
    lastDetectedLanguage: row.last_detected_language || null,
    lastCheckinDate: row.last_checkin_date || null,
    streak: Number(row.streak) || 0,
  };
}

export function ensureUserSettings(db, userId) {
  db.prepare(
    `INSERT OR IGNORE INTO user_settings (user_id, monthly_budget) VALUES (?, ?)`,
  ).run(userId, DEFAULT_MONTHLY_BUDGET);
  return rowToSettings(
    db.prepare(`SELECT * FROM user_settings WHERE user_id = ?`).get(userId),
  );
}

export function getUserExpenses(db, userId) {
  const rows = db
    .prepare(
      `SELECT * FROM expenses WHERE user_id = ? ORDER BY created_at DESC, date DESC`,
    )
    .all(userId);
  return rows.map(rowToExpense);
}

export function insertExpense(db, userId, expense) {
  const id = expense.id || crypto.randomUUID();
  const createdAt = expense.createdAt || new Date().toISOString();
  db.prepare(
    `INSERT INTO expenses (
      id, user_id, amount, merchant, category, date,
      nudge, transcript, language_code, source, is_private, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    userId,
    Number(expense.amount),
    expense.merchant,
    expense.category,
    expense.date,
    expense.nudge ?? "",
    expense.transcript ?? "",
    expense.languageCode ?? "en-IN",
    expense.source ?? "voice",
    expense.isPrivate ? 1 : 0,
    createdAt,
  );
  return rowToExpense(db.prepare(`SELECT * FROM expenses WHERE id = ?`).get(id));
}

export function deleteUserExpense(db, userId, expenseId) {
  const result = db
    .prepare(`DELETE FROM expenses WHERE id = ? AND user_id = ?`)
    .run(expenseId, userId);
  return result.changes > 0;
}

export function updateUserSettingsRow(db, userId, patch) {
  const current = ensureUserSettings(db, userId);
  const next = { ...current };

  if (typeof patch.dailyEnabled === "boolean") next.dailyEnabled = patch.dailyEnabled;
  if (typeof patch.weeklyEnabled === "boolean") next.weeklyEnabled = patch.weeklyEnabled;
  if (
    typeof patch.dailyTime === "string" &&
    /^([01]\d|2[0-3]):([0-5]\d)$/.test(patch.dailyTime.trim())
  ) {
    next.dailyTime = patch.dailyTime.trim();
  }
  if (
    typeof patch.weeklyTime === "string" &&
    /^([01]\d|2[0-3]):([0-5]\d)$/.test(patch.weeklyTime.trim())
  ) {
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
    if (Number.isFinite(num) && num > 0 && num <= 10_000_000) {
      next.monthlyBudget = Number(num.toFixed(2));
    }
  }
  if (typeof patch.preferredLanguage === "string" && patch.preferredLanguage.trim()) {
    next.preferredLanguage = patch.preferredLanguage.trim();
  }
  if (typeof patch.lastDetectedLanguage === "string" && patch.lastDetectedLanguage.trim()) {
    next.lastDetectedLanguage = patch.lastDetectedLanguage.trim();
  }
  if (patch.lastCheckinDate !== undefined) {
    next.lastCheckinDate = patch.lastCheckinDate;
  }
  if (patch.streak !== undefined) {
    next.streak = Number(patch.streak) || 0;
  }

  db.prepare(
    `UPDATE user_settings SET
      daily_enabled = ?,
      daily_time = ?,
      weekly_enabled = ?,
      weekly_time = ?,
      daily_limit = ?,
      monthly_budget = ?,
      preferred_language = ?,
      last_detected_language = ?,
      last_checkin_date = ?,
      streak = ?
    WHERE user_id = ?`,
  ).run(
    next.dailyEnabled ? 1 : 0,
    next.dailyTime,
    next.weeklyEnabled ? 1 : 0,
    next.weeklyTime,
    next.dailyLimit,
    next.monthlyBudget,
    next.preferredLanguage,
    next.lastDetectedLanguage,
    next.lastCheckinDate,
    next.streak,
    userId,
  );

  return next;
}

export function getMeta(db, key) {
  const row = db.prepare(`SELECT value FROM meta WHERE key = ?`).get(key);
  return row ? row.value : null;
}

export function setMeta(db, key, value) {
  db.prepare(
    `INSERT INTO meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, String(value));
}

export function hasLegacyJsonFiles(dataDir) {
  const expPath = path.join(dataDir, "expenses.json");
  return fs.existsSync(expPath);
}

/**
 * Safely and idempotently migrates legacy expenses.json & settings.json into the given userId.
 * Original JSON files are NEVER modified or deleted.
 * Returns { beforeCount, beforeTotal, afterCount, afterTotal, inserted, alreadyClaimed }.
 */
export async function claimLegacyDataForUser(db, dataDir, userId) {
  const claimedBy = getMeta(db, "legacy_data_claimed_by");
  if (claimedBy && claimedBy !== userId) {
    const err = new Error("Existing local data has already been claimed by another account.");
    err.statusCode = 409;
    throw err;
  }

  const expPath = path.join(dataDir, "expenses.json");
  const setPath = path.join(dataDir, "settings.json");

  let legacyExpenses = [];
  if (fs.existsSync(expPath)) {
    const raw = await fsp.readFile(expPath, "utf8");
    const parsed = raw.trim() ? JSON.parse(raw) : [];
    legacyExpenses = Array.isArray(parsed) ? parsed : [];
  }

  let legacySettings = null;
  if (fs.existsSync(setPath)) {
    try {
      const raw = await fsp.readFile(setPath, "utf8");
      legacySettings = raw.trim() ? JSON.parse(raw) : null;
    } catch {
      legacySettings = null;
    }
  }

  const sourceCount = legacyExpenses.length;
  const sourceTotal = Number(
    legacyExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0).toFixed(2),
  );

  const beforeRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS total FROM expenses WHERE user_id = ?`,
    )
    .get(userId);
  const beforeCount = Number(beforeRow.cnt) || 0;
  const beforeTotal = Number(Number(beforeRow.total).toFixed(2));

  let inserted = 0;

  db.exec("BEGIN;");
  try {
    const stmt = db.prepare(
      `INSERT OR IGNORE INTO expenses (
        id, user_id, amount, merchant, category, date,
        nudge, transcript, language_code, source, is_private, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const item of legacyExpenses) {
      const id = item.id || crypto.randomUUID();
      const result = stmt.run(
        id,
        userId,
        Number(item.amount) || 0,
        item.merchant || "General Merchant",
        item.category || "Other",
        item.date || new Date().toISOString().slice(0, 10),
        item.nudge || "",
        item.transcript || "",
        item.languageCode || "en-IN",
        item.source || "legacy",
        item.isPrivate ? 1 : 0,
        item.createdAt || new Date().toISOString(),
      );
      inserted += result.changes;
    }

    ensureUserSettings(db, userId);
    if (legacySettings && !claimedBy) {
      updateUserSettingsRow(db, userId, legacySettings);
    }
    setMeta(db, "legacy_data_claimed_by", userId);
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  const afterRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS total FROM expenses WHERE user_id = ?`,
    )
    .get(userId);
  const afterCount = Number(afterRow.cnt) || 0;
  const afterTotal = Number(Number(afterRow.total).toFixed(2));

  return {
    alreadyClaimed: Boolean(claimedBy === userId),
    sourceCount,
    sourceTotal,
    beforeCount,
    beforeTotal,
    afterCount,
    afterTotal,
    inserted,
  };
}
