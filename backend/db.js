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

    CREATE TABLE IF NOT EXISTS families (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS family_members (
      family_id TEXT NOT NULL,
      user_id TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK(role IN ('admin', 'member')),
      joined_at TEXT NOT NULL,
      PRIMARY KEY (family_id, user_id),
      FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS family_invites (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS family_join_requests (
      id TEXT PRIMARY KEY,
      family_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'rejected')),
      created_at TEXT NOT NULL,
      resolved_at TEXT,
      resolved_by TEXT,
      FOREIGN KEY (family_id) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_family_invites_code ON family_invites(code);
    CREATE INDEX IF NOT EXISTS idx_family_join_req_family ON family_join_requests(family_id, status);

    CREATE TABLE IF NOT EXISTS savings_goals (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      target_amount REAL NOT NULL,
      saved_amount REAL NOT NULL DEFAULT 0,
      target_date TEXT,
      is_primary INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_savings_goals_user ON savings_goals(user_id);

    CREATE TABLE IF NOT EXISTS savings_goal_entries (
      id TEXT PRIMARY KEY,
      goal_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('create', 'edit', 'add', 'withdraw')),
      amount REAL NOT NULL DEFAULT 0,
      note TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (goal_id) REFERENCES savings_goals(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_goal_entries_goal ON savings_goal_entries(goal_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS fixed_bills (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      amount REAL NOT NULL,
      due_day INTEGER NOT NULL CHECK(due_day >= 1 AND due_day <= 31),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_fixed_bills_user ON fixed_bills(user_id, due_day ASC);

    CREATE TABLE IF NOT EXISTS fixed_bill_payments (
      id TEXT PRIMARY KEY,
      bill_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      month_key TEXT NOT NULL,
      expense_id TEXT,
      amount REAL NOT NULL,
      paid_at TEXT NOT NULL,
      UNIQUE(bill_id, month_key),
      FOREIGN KEY (bill_id) REFERENCES fixed_bills(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_fixed_bill_payments_user_month ON fixed_bill_payments(user_id, month_key);

    CREATE TABLE IF NOT EXISTS sarvam_usage (
      date_key TEXT NOT NULL,
      scope TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (date_key, scope)
    );
  `);

  // Safe migration: add weekly_limit column to user_settings if missing
  const settingsCols = db.prepare(`PRAGMA table_info(user_settings)`).all();
  if (!settingsCols.some((c) => c.name === "weekly_limit")) {
    db.exec(`ALTER TABLE user_settings ADD COLUMN weekly_limit INTEGER;`);
  }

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
      weeklyLimit: DEFAULT_DAILY_LIMIT * 7,
      monthlyBudget: DEFAULT_MONTHLY_BUDGET,
      preferredLanguage: "unknown",
      lastDetectedLanguage: null,
      lastCheckinDate: null,
      streak: 0,
    };
  }
  const dailyLimit = Number(row.daily_limit) > 0 ? Number(row.daily_limit) : DEFAULT_DAILY_LIMIT;
  const rawWeekly = row.weekly_limit !== null && row.weekly_limit !== undefined ? Number(row.weekly_limit) : NaN;
  const weeklyLimit = Number.isFinite(rawWeekly) && rawWeekly > 0 ? rawWeekly : dailyLimit * 7;
  return {
    dailyEnabled: Boolean(row.daily_enabled),
    dailyTime: row.daily_time,
    weeklyEnabled: Boolean(row.weekly_enabled),
    weeklyTime: row.weekly_time,
    dailyLimit,
    weeklyLimit,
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
  let deleted = false;
  let unlinkedBillCount = 0;
  db.exec("BEGIN;");
  try {
    const payDel = db
      .prepare(`DELETE FROM fixed_bill_payments WHERE expense_id = ? AND user_id = ?`)
      .run(expenseId, userId);
    unlinkedBillCount = payDel.changes;

    const result = db
      .prepare(`DELETE FROM expenses WHERE id = ? AND user_id = ?`)
      .run(expenseId, userId);
    deleted = result.changes > 0;
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
  return { deleted, unlinkedBillCount };
}

export function updateExpensePrivacy(db, userId, expenseId, isPrivate) {
  const result = db
    .prepare(`UPDATE expenses SET is_private = ? WHERE id = ? AND user_id = ?`)
    .run(isPrivate ? 1 : 0, expenseId, userId);
  if (result.changes === 0) return null;
  return rowToExpense(
    db.prepare(`SELECT * FROM expenses WHERE id = ? AND user_id = ?`).get(expenseId, userId),
  );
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
  if (patch.weeklyLimit !== undefined) {
    const num = Number(patch.weeklyLimit);
    if (Number.isFinite(num) && num >= 50 && num <= 1000000) {
      next.weeklyLimit = Math.round(num);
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
      weekly_limit = ?,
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
    next.weeklyLimit,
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

// ---- Family Connect Phase 2 Helpers ----

export const INVITE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export const FAMILY_SHARING_SUMMARY = [
  "Only expenses dated on or after the day you joined are shared with the family",
  "Your monthly budget, daily & weekly everyday limits, total spent, and remaining amount",
  "Only you can change your own monthly budget and daily/weekly spending limits",
  "Your non-private expenses (amount, merchant, category, date)",
  "Expenses you mark Private still count in totals, shown to others only as \"Private\" (merchant, transcript, coach tip, and real category are removed on the server)",
  "Other members cannot edit or delete your expenses",
  "Leaving or being removed removes your data from the family view immediately and never deletes your personal expenses",
];

function httpError(message, statusCode) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function getUserFamilyMembership(db, userId) {
  const row = db
    .prepare(
      `SELECT fm.family_id, fm.role, fm.joined_at, f.name AS family_name, f.created_by, f.created_at AS family_created_at
       FROM family_members fm
       JOIN families f ON f.id = fm.family_id
       WHERE fm.user_id = ?`,
    )
    .get(userId);
  if (!row) return null;
  return {
    family: {
      id: row.family_id,
      name: row.family_name,
      createdBy: row.created_by,
      createdAt: row.family_created_at,
    },
    role: row.role,
    joinedAt: row.joined_at,
  };
}

export function getActiveInvite(db, familyId) {
  const nowIso = new Date().toISOString();
  const row = db
    .prepare(
      `SELECT id, family_id, code, created_at, expires_at
       FROM family_invites
       WHERE family_id = ? AND revoked_at IS NULL AND expires_at > ?
       ORDER BY created_at DESC
       LIMIT 1`,
    )
    .get(familyId, nowIso);
  if (!row) return null;
  return {
    id: row.id,
    familyId: row.family_id,
    code: row.code,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

export function findValidInviteByCode(db, code) {
  const cleaned = typeof code === "string" ? code.trim() : "";
  if (!cleaned) return null;
  const nowIso = new Date().toISOString();
  const row = db
    .prepare(
      `SELECT fi.id, fi.family_id, fi.code, fi.expires_at, fi.revoked_at, f.name AS family_name
       FROM family_invites fi
       JOIN families f ON f.id = fi.family_id
       WHERE fi.code = ?`,
    )
    .get(cleaned);
  if (!row) return null;
  if (row.revoked_at) return null;
  if (row.expires_at <= nowIso) return null;
  return {
    id: row.id,
    familyId: row.family_id,
    familyName: row.family_name,
    expiresAt: row.expires_at,
  };
}

export function getFamilyMembers(db, familyId) {
  return db
    .prepare(
      `SELECT fm.user_id AS id, u.name, u.email, fm.role, fm.joined_at AS joinedAt
       FROM family_members fm
       JOIN users u ON u.id = fm.user_id
       WHERE fm.family_id = ?
       ORDER BY CASE fm.role WHEN 'admin' THEN 0 ELSE 1 END, fm.joined_at ASC`,
    )
    .all(familyId);
}

export function getPendingJoinRequests(db, familyId) {
  return db
    .prepare(
      `SELECT r.id, r.user_id AS userId, u.name, u.email, r.status, r.created_at AS createdAt
       FROM family_join_requests r
       JOIN users u ON u.id = r.user_id
       WHERE r.family_id = ? AND r.status = 'pending'
       ORDER BY r.created_at ASC`,
    )
    .all(familyId);
}

export function getUserPendingRequest(db, userId) {
  const row = db
    .prepare(
      `SELECT r.id, r.family_id AS familyId, f.name AS familyName, r.status, r.created_at AS createdAt
       FROM family_join_requests r
       JOIN families f ON f.id = r.family_id
       WHERE r.user_id = ? AND r.status = 'pending'
       ORDER BY r.created_at DESC
       LIMIT 1`,
    )
    .get(userId);
  return row || null;
}

export function createFamily(db, userId, rawName) {
  const name = typeof rawName === "string" ? rawName.trim().slice(0, 60) : "";
  if (!name) throw httpError("Please enter a family name.", 400);

  if (getUserFamilyMembership(db, userId)) {
    throw httpError("You already belong to a family. Leave or close it first.", 409);
  }

  const familyId = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  db.exec("BEGIN;");
  try {
    db.prepare(
      `INSERT INTO families (id, name, created_by, created_at) VALUES (?, ?, ?, ?)`,
    ).run(familyId, name, userId, nowIso);
    db.prepare(
      `INSERT INTO family_members (family_id, user_id, role, joined_at) VALUES (?, ?, 'admin', ?)`,
    ).run(familyId, userId, nowIso);
    // Cancel any old pending join requests from this user
    db.prepare(
      `UPDATE family_join_requests SET status = 'rejected', resolved_at = ?
       WHERE user_id = ? AND status = 'pending'`,
    ).run(nowIso, userId);
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return getUserFamilyMembership(db, userId);
}

export function regenerateFamilyInvite(db, userId) {
  const membership = getUserFamilyMembership(db, userId);
  if (!membership || membership.role !== "admin") {
    throw httpError("Only the family admin can manage invite codes.", 403);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + INVITE_TTL_MS).toISOString();
  const inviteId = crypto.randomUUID();
  // 128-bit random URL-safe code (22 chars)
  const code = crypto.randomBytes(16).toString("base64url");

  db.exec("BEGIN;");
  try {
    db.prepare(
      `UPDATE family_invites SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL`,
    ).run(nowIso, membership.family.id);
    db.prepare(
      `INSERT INTO family_invites (id, family_id, code, created_by, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(inviteId, membership.family.id, code, userId, nowIso, expiresAt);
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return {
    id: inviteId,
    familyId: membership.family.id,
    code,
    createdAt: nowIso,
    expiresAt,
  };
}

export function revokeFamilyInvite(db, userId) {
  const membership = getUserFamilyMembership(db, userId);
  if (!membership || membership.role !== "admin") {
    throw httpError("Only the family admin can cancel invite codes.", 403);
  }
  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE family_invites SET revoked_at = ? WHERE family_id = ? AND revoked_at IS NULL`,
  ).run(nowIso, membership.family.id);
  return { ok: true };
}

export function createJoinRequest(db, userId, invite) {
  if (getUserFamilyMembership(db, userId)) {
    throw httpError("You already belong to a family. Leave it before joining another.", 409);
  }
  const existing = db
    .prepare(
      `SELECT id FROM family_join_requests WHERE family_id = ? AND user_id = ? AND status = 'pending'`,
    )
    .get(invite.familyId, userId);
  if (existing) {
    throw httpError("You already have a pending join request for this family.", 409);
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO family_join_requests (id, family_id, user_id, status, created_at)
     VALUES (?, ?, ?, 'pending', ?)`,
  ).run(id, invite.familyId, userId, nowIso);

  return {
    id,
    familyId: invite.familyId,
    familyName: invite.familyName,
    status: "pending",
    createdAt: nowIso,
  };
}

export function cancelUserJoinRequest(db, userId) {
  const nowIso = new Date().toISOString();
  const result = db
    .prepare(
      `UPDATE family_join_requests SET status = 'rejected', resolved_at = ?
       WHERE user_id = ? AND status = 'pending'`,
    )
    .run(nowIso, userId);
  return { cancelled: result.changes > 0 };
}

export function approveJoinRequest(db, adminUserId, requestId) {
  const membership = getUserFamilyMembership(db, adminUserId);
  if (!membership || membership.role !== "admin") {
    throw httpError("Only the family admin can approve join requests.", 403);
  }

  const reqRow = db
    .prepare(`SELECT * FROM family_join_requests WHERE id = ? AND family_id = ?`)
    .get(requestId, membership.family.id);
  if (!reqRow || reqRow.status !== "pending") {
    throw httpError("Pending join request not found.", 404);
  }

  if (getUserFamilyMembership(db, reqRow.user_id)) {
    throw httpError("This user has already joined another family.", 409);
  }

  const nowIso = new Date().toISOString();
  db.exec("BEGIN;");
  try {
    db.prepare(
      `INSERT INTO family_members (family_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)`,
    ).run(membership.family.id, reqRow.user_id, nowIso);
    db.prepare(
      `UPDATE family_join_requests SET status = 'approved', resolved_at = ?, resolved_by = ?
       WHERE id = ?`,
    ).run(nowIso, adminUserId, requestId);
    // Reject any other pending requests from this user
    db.prepare(
      `UPDATE family_join_requests SET status = 'rejected', resolved_at = ?
       WHERE user_id = ? AND status = 'pending' AND id != ?`,
    ).run(nowIso, reqRow.user_id, requestId);
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return { ok: true };
}

export function rejectJoinRequest(db, adminUserId, requestId) {
  const membership = getUserFamilyMembership(db, adminUserId);
  if (!membership || membership.role !== "admin") {
    throw httpError("Only the family admin can reject join requests.", 403);
  }

  const nowIso = new Date().toISOString();
  const result = db
    .prepare(
      `UPDATE family_join_requests SET status = 'rejected', resolved_at = ?, resolved_by = ?
       WHERE id = ? AND family_id = ? AND status = 'pending'`,
    )
    .run(nowIso, adminUserId, requestId, membership.family.id);
  if (result.changes === 0) {
    throw httpError("Pending join request not found.", 404);
  }
  return { ok: true };
}

export function leaveFamily(db, userId) {
  const membership = getUserFamilyMembership(db, userId);
  if (!membership) {
    throw httpError("You are not in a family.", 404);
  }
  if (membership.role === "admin") {
    throw httpError(
      "Admins must transfer the admin role to another member or close the family before leaving.",
      400,
    );
  }
  db.prepare(`DELETE FROM family_members WHERE family_id = ? AND user_id = ?`).run(
    membership.family.id,
    userId,
  );
  return { ok: true };
}

export function removeFamilyMember(db, adminUserId, targetUserId) {
  const membership = getUserFamilyMembership(db, adminUserId);
  if (!membership || membership.role !== "admin") {
    throw httpError("Only the family admin can remove members.", 403);
  }
  if (targetUserId === adminUserId) {
    throw httpError(
      "Transfer the admin role or close the family instead of removing yourself.",
      400,
    );
  }
  const result = db
    .prepare(`DELETE FROM family_members WHERE family_id = ? AND user_id = ?`)
    .run(membership.family.id, targetUserId);
  if (result.changes === 0) {
    throw httpError("Member not found in your family.", 404);
  }
  return { ok: true };
}

export function transferFamilyAdmin(db, adminUserId, targetUserId) {
  const membership = getUserFamilyMembership(db, adminUserId);
  if (!membership || membership.role !== "admin") {
    throw httpError("Only the family admin can transfer the admin role.", 403);
  }
  if (targetUserId === adminUserId) {
    throw httpError("You are already the family admin.", 400);
  }

  const target = db
    .prepare(`SELECT user_id FROM family_members WHERE family_id = ? AND user_id = ?`)
    .get(membership.family.id, targetUserId);
  if (!target) {
    throw httpError("Target user is not a member of your family.", 404);
  }

  db.exec("BEGIN;");
  try {
    db.prepare(
      `UPDATE family_members SET role = 'member' WHERE family_id = ? AND user_id = ?`,
    ).run(membership.family.id, adminUserId);
    db.prepare(
      `UPDATE family_members SET role = 'admin' WHERE family_id = ? AND user_id = ?`,
    ).run(membership.family.id, targetUserId);
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return { ok: true };
}

export function closeFamily(db, adminUserId) {
  const membership = getUserFamilyMembership(db, adminUserId);
  if (!membership || membership.role !== "admin") {
    throw httpError("Only the family admin can close the family.", 403);
  }
  // ON DELETE CASCADE cleans up family_members, family_invites, family_join_requests.
  // Personal expenses in `expenses` table are NEVER touched.
  db.prepare(`DELETE FROM families WHERE id = ?`).run(membership.family.id);
  return { ok: true };
}

// ---- Family Connect Phase 3: Dashboard & Strict Privacy Redaction ----

const istDateOnlyFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function toIstYmd(value) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const dt = value ? new Date(value) : new Date();
  if (Number.isNaN(dt.getTime())) return istDateOnlyFmt.format(new Date());
  return istDateOnlyFmt.format(dt);
}

function addDaysIst(ymd, delta) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function getMondayIst(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const offset = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - offset);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function getMonthRangeIst(ymd) {
  const [y, m] = ymd.split("-").map(Number);
  const start = `${y}-${String(m).padStart(2, "0")}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const end = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { start, end };
}

function sanitizeExpenseForViewer(expense, memberName, viewerUserId) {
  const isOwner = expense.userId === viewerUserId;
  if (expense.isPrivate && !isOwner) {
    // Strictly omit real merchant, transcript, coach tip (nudge), and real category.
    return {
      id: expense.id,
      userId: expense.userId,
      memberName,
      amount: Number(expense.amount),
      merchant: "Private",
      category: "Private",
      date: expense.date,
      nudge: "",
      transcript: "",
      isPrivate: true,
      isOwner: false,
      createdAt: expense.createdAt,
    };
  }
  return {
    id: expense.id,
    userId: expense.userId,
    memberName,
    amount: Number(expense.amount),
    merchant: expense.merchant,
    category: expense.category,
    date: expense.date,
    nudge: expense.nudge || "",
    transcript: expense.transcript || "",
    isPrivate: Boolean(expense.isPrivate),
    isOwner,
    createdAt: expense.createdAt,
  };
}

export function getFamilyDashboard(db, viewerUserId, rawPeriod = "monthly", now = new Date()) {
  const membership = getUserFamilyMembership(db, viewerUserId);
  if (!membership) {
    throw httpError("You must belong to a family to view the family dashboard.", 403);
  }

  const period =
    rawPeriod === "daily" || rawPeriod === "weekly" || rawPeriod === "monthly"
      ? rawPeriod
      : "monthly";

  const todayIst = toIstYmd(now);
  const monthRange = getMonthRangeIst(todayIst);
  let start = monthRange.start;
  let end = monthRange.end;
  let label = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    month: "long",
    year: "numeric",
  }).format(now);

  if (period === "daily") {
    start = todayIst;
    end = todayIst;
    label = `Today (${todayIst})`;
  } else if (period === "weekly") {
    start = getMondayIst(todayIst);
    end = addDaysIst(start, 6);
    label = `${start} to ${end} (Mon–Sun)`;
  }

  const members = getFamilyMembers(db, membership.family.id);
  const categoryMap = new Map();
  const memberSummaries = [];
  const sharedExpenses = [];

  let totalMonthlyBudget = 0;
  let totalMonthlySpent = 0;
  let totalDailyLimit = 0;
  let totalWeeklyLimit = 0;
  let totalPeriodSpent = 0;
  let totalPeriodEverydaySpent = 0;

  for (const member of members) {
    const joinedIst = toIstYmd(member.joinedAt);
    const settings = ensureUserSettings(db, member.id);
    const monthlyBudget = Number(settings.monthlyBudget) || DEFAULT_MONTHLY_BUDGET;
    const dailyLimit = Number(settings.dailyLimit) > 0 ? Number(settings.dailyLimit) : DEFAULT_DAILY_LIMIT;
    const weeklyLimit = Number(settings.weeklyLimit) > 0 ? Number(settings.weeklyLimit) : dailyLimit * 7;
    const allMemberExpenses = getUserExpenses(db, member.id);

    // Share ONLY expenses dated on or after the IST date the member joined
    const eligibleExpenses = allMemberExpenses.filter(
      (exp) => toIstYmd(exp.date || exp.createdAt) >= joinedIst,
    );

    let memberMonthlySpent = 0;
    let memberPeriodSpent = 0;
    let memberPeriodEverydaySpent = 0;

    for (const exp of eligibleExpenses) {
      const expDate = toIstYmd(exp.date || exp.createdAt);
      const amt = Number(exp.amount) || 0;
      const isBill = exp.category === "Bills & Utilities";

      if (expDate >= monthRange.start && expDate <= monthRange.end) {
        memberMonthlySpent += amt;
      }

      if (expDate >= start && expDate <= end) {
        memberPeriodSpent += amt;
        if (!isBill) {
          memberPeriodEverydaySpent += amt;
        }
        const safe = sanitizeExpenseForViewer(exp, member.name, viewerUserId);
        sharedExpenses.push(safe);
        const chartCategory = safe.category || "Other";
        categoryMap.set(chartCategory, (categoryMap.get(chartCategory) || 0) + amt);
      }
    }

    memberMonthlySpent = Number(memberMonthlySpent.toFixed(2));
    memberPeriodSpent = Number(memberPeriodSpent.toFixed(2));
    memberPeriodEverydaySpent = Number(memberPeriodEverydaySpent.toFixed(2));
    const memberMonthlyRemaining = Number((monthlyBudget - memberMonthlySpent).toFixed(2));
    const memberPeriodLimit = period === "daily" ? dailyLimit : period === "weekly" ? weeklyLimit : monthlyBudget;
    const memberPeriodLimitRemaining = Number(
      (memberPeriodLimit - (period === "monthly" ? memberMonthlySpent : memberPeriodEverydaySpent)).toFixed(2),
    );

    totalMonthlyBudget += monthlyBudget;
    totalMonthlySpent += memberMonthlySpent;
    totalDailyLimit += dailyLimit;
    totalWeeklyLimit += weeklyLimit;
    totalPeriodSpent += memberPeriodSpent;
    totalPeriodEverydaySpent += memberPeriodEverydaySpent;

    memberSummaries.push({
      id: member.id,
      name: member.name,
      role: member.role,
      joinedDate: joinedIst,
      monthlyBudget: Number(monthlyBudget.toFixed(2)),
      monthlySpent: memberMonthlySpent,
      monthlyRemaining: memberMonthlyRemaining,
      dailyLimit: Number(dailyLimit.toFixed(2)),
      weeklyLimit: Number(weeklyLimit.toFixed(2)),
      periodLimit: Number(memberPeriodLimit.toFixed(2)),
      periodSpent: memberPeriodSpent,
      periodEverydaySpent: memberPeriodEverydaySpent,
      periodLimitRemaining: memberPeriodLimitRemaining,
      isCurrentUser: member.id === viewerUserId,
    });
  }

  sharedExpenses.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return (b.createdAt || "").localeCompare(a.createdAt || "");
  });

  const categoryTotals = Array.from(categoryMap.entries())
    .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
    .sort((a, b) => b.value - a.value);

  totalMonthlyBudget = Number(totalMonthlyBudget.toFixed(2));
  totalMonthlySpent = Number(totalMonthlySpent.toFixed(2));
  totalDailyLimit = Number(totalDailyLimit.toFixed(2));
  totalWeeklyLimit = Number(totalWeeklyLimit.toFixed(2));
  totalPeriodSpent = Number(totalPeriodSpent.toFixed(2));
  totalPeriodEverydaySpent = Number(totalPeriodEverydaySpent.toFixed(2));
  const totalPeriodLimit =
    period === "daily" ? totalDailyLimit : period === "weekly" ? totalWeeklyLimit : totalMonthlyBudget;
  const totalPeriodLimitRemaining = Number(
    (totalPeriodLimit - (period === "monthly" ? totalMonthlySpent : totalPeriodEverydaySpent)).toFixed(2),
  );

  return {
    family: membership.family,
    period,
    periodBounds: { start, end, label, todayIst },
    totals: {
      monthlyBudget: totalMonthlyBudget,
      monthlySpent: totalMonthlySpent,
      monthlyRemaining: Number((totalMonthlyBudget - totalMonthlySpent).toFixed(2)),
      dailyLimit: totalDailyLimit,
      weeklyLimit: totalWeeklyLimit,
      periodLimit: totalPeriodLimit,
      periodSpent: totalPeriodSpent,
      periodEverydaySpent: totalPeriodEverydaySpent,
      periodLimitRemaining: totalPeriodLimitRemaining,
    },
    members: memberSummaries,
    categoryTotals,
    expenses: sharedExpenses,
  };
}

// ---- Savings Goals Helpers (private per user, never counted as expenses) ----

function computeWeeklyTarget(remaining, targetDate, now = new Date()) {
  if (!targetDate || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) return null;
  if (remaining <= 0) return 0;

  const todayYmd = toIstYmd(now);
  const [ty, tm, td] = todayYmd.split("-").map(Number);
  const [gy, gm, gd] = targetDate.split("-").map(Number);
  const diffDays = Math.ceil(
    (Date.UTC(gy, gm - 1, gd) - Date.UTC(ty, tm - 1, td)) / (24 * 60 * 60 * 1000),
  );
  if (diffDays <= 0) return Number(remaining.toFixed(2));
  const weeks = Math.max(1, diffDays / 7);
  return Number((remaining / weeks).toFixed(2));
}

function hydrateGoal(db, row) {
  const targetAmount = Number(row.target_amount);
  const savedAmount = Number(row.saved_amount);
  const remaining = Number(Math.max(0, targetAmount - savedAmount).toFixed(2));
  const percentComplete =
    targetAmount > 0 ? Number(Math.min(100, (savedAmount / targetAmount) * 100).toFixed(1)) : 0;
  const entries = db
    .prepare(
      `SELECT id, type, amount, note, created_at AS createdAt
       FROM savings_goal_entries
       WHERE goal_id = ? AND user_id = ?
       ORDER BY created_at DESC, rowid DESC
       LIMIT 50`,
    )
    .all(row.id, row.user_id)
    .map((e) => ({ ...e, amount: Number(e.amount) }));

  return {
    id: row.id,
    name: row.name,
    targetAmount,
    savedAmount,
    remaining,
    percentComplete,
    targetDate: row.target_date || null,
    weeklyTarget: computeWeeklyTarget(remaining, row.target_date),
    isPrimary: Boolean(row.is_primary),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    entries,
  };
}

export function getUserGoals(db, userId) {
  const rows = db
    .prepare(
      `SELECT * FROM savings_goals
       WHERE user_id = ?
       ORDER BY is_primary DESC, created_at ASC`,
    )
    .all(userId);
  return rows.map((row) => hydrateGoal(db, row));
}

export function createUserGoal(db, userId, input) {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";
  if (!name) throw httpError("Please enter a goal name.", 400);

  const targetAmount = Number(input.targetAmount);
  if (!Number.isFinite(targetAmount) || targetAmount <= 0 || targetAmount > 100_000_000) {
    throw httpError("Target amount must be a positive number.", 400);
  }

  const initialSaved =
    input.savedAmount !== undefined && input.savedAmount !== ""
      ? Number(input.savedAmount)
      : 0;
  if (!Number.isFinite(initialSaved) || initialSaved < 0) {
    throw httpError("Starting saved amount cannot be negative.", 400);
  }

  const targetDate =
    typeof input.targetDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.targetDate.trim())
      ? input.targetDate.trim()
      : null;

  const existingCount = db
    .prepare(`SELECT COUNT(*) AS cnt FROM savings_goals WHERE user_id = ?`)
    .get(userId).cnt;
  const makePrimary = existingCount === 0 || Boolean(input.isPrimary);

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  db.exec("BEGIN;");
  try {
    if (makePrimary) {
      db.prepare(`UPDATE savings_goals SET is_primary = 0 WHERE user_id = ?`).run(userId);
    }
    db.prepare(
      `INSERT INTO savings_goals (
        id, user_id, name, target_amount, saved_amount, target_date, is_primary, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      userId,
      name,
      Number(targetAmount.toFixed(2)),
      Number(initialSaved.toFixed(2)),
      targetDate,
      makePrimary ? 1 : 0,
      nowIso,
      nowIso,
    );
    db.prepare(
      `INSERT INTO savings_goal_entries (id, goal_id, user_id, type, amount, note, created_at)
       VALUES (?, ?, ?, 'create', ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      id,
      userId,
      Number(initialSaved.toFixed(2)),
      initialSaved > 0 ? "Starting balance recorded" : "Goal created",
      nowIso,
    );
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return hydrateGoal(db, db.prepare(`SELECT * FROM savings_goals WHERE id = ?`).get(id));
}

export function updateUserGoal(db, userId, goalId, input) {
  const existing = db
    .prepare(`SELECT * FROM savings_goals WHERE id = ? AND user_id = ?`)
    .get(goalId, userId);
  if (!existing) throw httpError("Savings goal not found.", 404);

  const name =
    input.name !== undefined
      ? typeof input.name === "string"
        ? input.name.trim().slice(0, 80)
        : ""
      : existing.name;
  if (!name) throw httpError("Please enter a goal name.", 400);

  const targetAmount =
    input.targetAmount !== undefined ? Number(input.targetAmount) : Number(existing.target_amount);
  if (!Number.isFinite(targetAmount) || targetAmount <= 0 || targetAmount > 100_000_000) {
    throw httpError("Target amount must be a positive number.", 400);
  }

  let targetDate = existing.target_date;
  if (input.targetDate !== undefined) {
    if (input.targetDate === null || input.targetDate === "") {
      targetDate = null;
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(String(input.targetDate).trim())) {
      targetDate = String(input.targetDate).trim();
    } else {
      throw httpError("Target date must be in YYYY-MM-DD format.", 400);
    }
  }

  const makePrimary = input.isPrimary === true;
  const nowIso = new Date().toISOString();

  db.exec("BEGIN;");
  try {
    if (makePrimary) {
      db.prepare(`UPDATE savings_goals SET is_primary = 0 WHERE user_id = ?`).run(userId);
    }
    db.prepare(
      `UPDATE savings_goals
       SET name = ?, target_amount = ?, target_date = ?, is_primary = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).run(
      name,
      Number(targetAmount.toFixed(2)),
      targetDate,
      makePrimary ? 1 : existing.is_primary,
      nowIso,
      goalId,
      userId,
    );
    db.prepare(
      `INSERT INTO savings_goal_entries (id, goal_id, user_id, type, amount, note, created_at)
       VALUES (?, ?, ?, 'edit', 0, ?, ?)`,
    ).run(crypto.randomUUID(), goalId, userId, `Updated goal "${name}"`, nowIso);
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return hydrateGoal(db, db.prepare(`SELECT * FROM savings_goals WHERE id = ?`).get(goalId));
}

export function deleteUserGoal(db, userId, goalId) {
  const existing = db
    .prepare(`SELECT * FROM savings_goals WHERE id = ? AND user_id = ?`)
    .get(goalId, userId);
  if (!existing) throw httpError("Savings goal not found.", 404);

  db.exec("BEGIN;");
  try {
    db.prepare(`DELETE FROM savings_goals WHERE id = ? AND user_id = ?`).run(goalId, userId);
    if (existing.is_primary) {
      const next = db
        .prepare(`SELECT id FROM savings_goals WHERE user_id = ? ORDER BY created_at ASC LIMIT 1`)
        .get(userId);
      if (next) {
        db.prepare(`UPDATE savings_goals SET is_primary = 1 WHERE id = ?`).run(next.id);
      }
    }
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
  return { ok: true };
}

export function recordGoalTransaction(db, userId, goalId, input) {
  const type = input.type === "withdraw" ? "withdraw" : input.type === "add" ? "add" : null;
  if (!type) throw httpError("Transaction type must be 'add' or 'withdraw'.", 400);

  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100_000_000) {
    throw httpError("Amount must be a positive number.", 400);
  }
  const roundedAmount = Number(amount.toFixed(2));
  const note =
    typeof input.note === "string" ? input.note.trim().slice(0, 120) : "";

  const existing = db
    .prepare(`SELECT * FROM savings_goals WHERE id = ? AND user_id = ?`)
    .get(goalId, userId);
  if (!existing) throw httpError("Savings goal not found.", 404);

  const currentSaved = Number(existing.saved_amount);
  if (type === "withdraw" && roundedAmount > currentSaved) {
    throw httpError("Cannot withdraw more than the amount saved in this goal.", 400);
  }

  const nextSaved = Number(
    (type === "add" ? currentSaved + roundedAmount : currentSaved - roundedAmount).toFixed(2),
  );
  const nowIso = new Date().toISOString();

  db.exec("BEGIN;");
  try {
    db.prepare(
      `UPDATE savings_goals SET saved_amount = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    ).run(nextSaved, nowIso, goalId, userId);
    db.prepare(
      `INSERT INTO savings_goal_entries (id, goal_id, user_id, type, amount, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      crypto.randomUUID(),
      goalId,
      userId,
      type,
      roundedAmount,
      note || (type === "add" ? "Added to goal" : "Withdrew from goal"),
      nowIso,
    );
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return hydrateGoal(db, db.prepare(`SELECT * FROM savings_goals WHERE id = ?`).get(goalId));
}

// ---- Fixed Bills Helpers (private per user, zero AI calls) ----

export function getCurrentIstMonthKey(now = new Date()) {
  return toIstYmd(now).slice(0, 7); // "YYYY-MM"
}

export function getUserFixedBills(db, userId, now = new Date()) {
  const monthKey = getCurrentIstMonthKey(now);
  const rows = db
    .prepare(
      `SELECT b.*,
              p.id AS payment_id,
              p.expense_id AS payment_expense_id,
              p.paid_at AS payment_paid_at,
              p.amount AS payment_amount,
              e.amount AS expense_amount
       FROM fixed_bills b
       LEFT JOIN fixed_bill_payments p
         ON p.bill_id = b.id AND p.month_key = ? AND p.user_id = ?
       LEFT JOIN expenses e
         ON e.id = p.expense_id AND e.user_id = ?
       WHERE b.user_id = ?
       ORDER BY b.due_day ASC, b.created_at ASC`,
    )
    .all(monthKey, userId, userId, userId);

  const mismatches = [];
  const bills = rows.map((row) => {
    const billAmount = Number(row.amount);
    const isPaid = Boolean(row.payment_id);
    const paymentAmount =
      row.payment_amount !== null && row.payment_amount !== undefined
        ? Number(row.payment_amount)
        : null;
    const expenseAmount =
      row.expense_amount !== null && row.expense_amount !== undefined
        ? Number(row.expense_amount)
        : null;
    const hasMismatch =
      isPaid &&
      ((paymentAmount !== null && Math.abs(paymentAmount - billAmount) > 0.001) ||
        (expenseAmount !== null && Math.abs(expenseAmount - billAmount) > 0.001));

    if (hasMismatch) {
      mismatches.push({
        billId: row.id,
        billName: row.name,
        monthKey,
        billAmount,
        paymentAmount,
        expenseAmount,
      });
    }

    return {
      id: row.id,
      name: row.name,
      amount: billAmount,
      dueDay: Number(row.due_day),
      isPaidThisMonth: isPaid,
      paidAt: row.payment_paid_at || null,
      paidExpenseId: row.payment_expense_id || null,
      paidAmount: paymentAmount,
      linkedExpenseAmount: expenseAmount,
      hasMismatch,
      monthKey,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });

  const totalBills = Number(bills.reduce((s, b) => s + b.amount, 0).toFixed(2));
  const paidBillsTotal = Number(
    bills.filter((b) => b.isPaidThisMonth).reduce((s, b) => s + b.amount, 0).toFixed(2),
  );
  const unpaidBillsTotal = Number(
    bills.filter((b) => !b.isPaidThisMonth).reduce((s, b) => s + b.amount, 0).toFixed(2),
  );

  return {
    monthKey,
    bills,
    mismatches,
    totalBills,
    paidBillsTotal,
    unpaidBillsTotal,
    paidCount: bills.filter((b) => b.isPaidThisMonth).length,
    unpaidCount: bills.filter((b) => !b.isPaidThisMonth).length,
  };
}

export function createUserFixedBill(db, userId, input) {
  const name = typeof input.name === "string" ? input.name.trim().slice(0, 80) : "";
  if (!name) throw httpError("Please enter a bill name.", 400);

  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    throw httpError("Bill amount must be a positive number.", 400);
  }

  const dueDay = Number(input.dueDay);
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    throw httpError("Due day must be a whole number between 1 and 31.", 400);
  }

  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO fixed_bills (id, user_id, name, amount, due_day, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, userId, name, Number(amount.toFixed(2)), dueDay, nowIso, nowIso);

  return { id, name, amount: Number(amount.toFixed(2)), dueDay };
}

export function updateUserFixedBill(db, userId, billId, input, now = new Date()) {
  const existing = db
    .prepare(`SELECT * FROM fixed_bills WHERE id = ? AND user_id = ?`)
    .get(billId, userId);
  if (!existing) throw httpError("Fixed bill not found.", 404);

  const name =
    input.name !== undefined
      ? typeof input.name === "string"
        ? input.name.trim().slice(0, 80)
        : ""
      : existing.name;
  if (!name) throw httpError("Please enter a bill name.", 400);

  const amount = input.amount !== undefined ? Number(input.amount) : Number(existing.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    throw httpError("Bill amount must be a positive number.", 400);
  }
  const roundedAmount = Number(amount.toFixed(2));

  const dueDay = input.dueDay !== undefined ? Number(input.dueDay) : Number(existing.due_day);
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    throw httpError("Due day must be a whole number between 1 and 31.", 400);
  }

  const nowIso = now.toISOString();
  const monthKey = getCurrentIstMonthKey(now);
  let updatedLinkedExpense = false;

  // Update bill AND this month's linked payment & expense in ONE transaction.
  // Never creates a second expense and never touches earlier months.
  db.exec("BEGIN;");
  try {
    db.prepare(
      `UPDATE fixed_bills SET name = ?, amount = ?, due_day = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`,
    ).run(name, roundedAmount, dueDay, nowIso, billId, userId);

    const thisMonthPayment = db
      .prepare(
        `SELECT * FROM fixed_bill_payments WHERE bill_id = ? AND month_key = ? AND user_id = ?`,
      )
      .get(billId, monthKey, userId);

    if (thisMonthPayment) {
      db.prepare(
        `UPDATE fixed_bill_payments SET amount = ? WHERE id = ? AND user_id = ?`,
      ).run(roundedAmount, thisMonthPayment.id, userId);

      if (thisMonthPayment.expense_id) {
        const expUpd = db
          .prepare(
            `UPDATE expenses SET amount = ?, merchant = ? WHERE id = ? AND user_id = ?`,
          )
          .run(roundedAmount, name, thisMonthPayment.expense_id, userId);
        updatedLinkedExpense = expUpd.changes > 0;
      }
    }
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return { id: billId, name, amount: roundedAmount, dueDay, updatedLinkedExpense };
}

export function undoFixedBillPayment(db, userId, billId, now = new Date()) {
  const bill = db
    .prepare(`SELECT * FROM fixed_bills WHERE id = ? AND user_id = ?`)
    .get(billId, userId);
  if (!bill) throw httpError("Fixed bill not found.", 404);

  const monthKey = getCurrentIstMonthKey(now);
  let undone = false;
  let removedExpenseId = null;

  db.exec("BEGIN;");
  try {
    const payment = db
      .prepare(
        `SELECT * FROM fixed_bill_payments WHERE bill_id = ? AND month_key = ? AND user_id = ?`,
      )
      .get(billId, monthKey, userId);

    if (payment) {
      removedExpenseId = payment.expense_id || null;
      db.prepare(`DELETE FROM fixed_bill_payments WHERE id = ? AND user_id = ?`).run(
        payment.id,
        userId,
      );
      if (removedExpenseId) {
        db.prepare(`DELETE FROM expenses WHERE id = ? AND user_id = ?`).run(
          removedExpenseId,
          userId,
        );
      }
      undone = true;
    }
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return { undone, removedExpenseId, monthKey };
}

export function syncFixedBillMismatch(db, userId, billId, now = new Date()) {
  const bill = db
    .prepare(`SELECT * FROM fixed_bills WHERE id = ? AND user_id = ?`)
    .get(billId, userId);
  if (!bill) throw httpError("Fixed bill not found.", 404);

  const monthKey = getCurrentIstMonthKey(now);
  const billAmount = Number(bill.amount);
  let synced = false;

  db.exec("BEGIN;");
  try {
    const payment = db
      .prepare(
        `SELECT * FROM fixed_bill_payments WHERE bill_id = ? AND month_key = ? AND user_id = ?`,
      )
      .get(billId, monthKey, userId);
    if (payment) {
      db.prepare(`UPDATE fixed_bill_payments SET amount = ? WHERE id = ? AND user_id = ?`).run(
        billAmount,
        payment.id,
        userId,
      );
      if (payment.expense_id) {
        db.prepare(`UPDATE expenses SET amount = ?, merchant = ? WHERE id = ? AND user_id = ?`).run(
          billAmount,
          bill.name,
          payment.expense_id,
          userId,
        );
      }
      synced = true;
    }
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return { synced, monthKey, billAmount };
}

export function deleteUserFixedBill(db, userId, billId) {
  const result = db
    .prepare(`DELETE FROM fixed_bills WHERE id = ? AND user_id = ?`)
    .run(billId, userId);
  if (result.changes === 0) throw httpError("Fixed bill not found.", 404);
  return { ok: true };
}

export function markFixedBillPaid(db, userId, billId, now = new Date()) {
  const bill = db
    .prepare(`SELECT * FROM fixed_bills WHERE id = ? AND user_id = ?`)
    .get(billId, userId);
  if (!bill) throw httpError("Fixed bill not found.", 404);

  const todayIst = toIstYmd(now);
  const monthKey = todayIst.slice(0, 7);
  const nowIso = now.toISOString();
  const paymentId = crypto.randomUUID();
  const expenseId = crypto.randomUUID();
  const amount = Number(bill.amount);

  let alreadyPaid = false;
  let createdExpense = null;

  db.exec("BEGIN;");
  try {
    // Check/insert payment atomically with UNIQUE(bill_id, month_key) to prevent duplicates
    const existingPay = db
      .prepare(`SELECT id FROM fixed_bill_payments WHERE bill_id = ? AND month_key = ?`)
      .get(billId, monthKey);
    if (existingPay) {
      alreadyPaid = true;
    } else {
      db.prepare(
        `INSERT INTO expenses (
          id, user_id, amount, merchant, category, date,
          nudge, transcript, language_code, source, is_private, created_at
        ) VALUES (?, ?, ?, ?, 'Bills & Utilities', ?, ?, '', 'en-IN', 'fixed_bill', 0, ?)`,
      ).run(
        expenseId,
        userId,
        amount,
        bill.name,
        todayIst,
        `Fixed bill marked paid for ${monthKey}.`,
        nowIso,
      );

      db.prepare(
        `INSERT INTO fixed_bill_payments (id, bill_id, user_id, month_key, expense_id, amount, paid_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(paymentId, billId, userId, monthKey, expenseId, amount, nowIso);

      createdExpense = rowToExpense(
        db.prepare(`SELECT * FROM expenses WHERE id = ?`).get(expenseId),
      );
    }
    db.exec("COMMIT;");
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }

  return { alreadyPaid, expense: createdExpense, monthKey };
}

// ---- Persistent Daily Sarvam AI Quota (survives restarts on Render) ----

const GLOBAL_QUOTA_SCOPE = "__global__";

export function consumeSarvamQuota(
  db,
  userId,
  userLimit = 25,
  globalLimit = 200,
  now = new Date(),
) {
  const dateKey = toIstYmd(now);
  const safeUserLimit = Math.max(0, Math.floor(Number(userLimit)));
  const safeGlobalLimit = Math.max(0, Math.floor(Number(globalLimit)));

  db.exec("BEGIN;");
  try {
    const userRow = db
      .prepare(`SELECT count FROM sarvam_usage WHERE date_key = ? AND scope = ?`)
      .get(dateKey, userId);
    const userUsed = userRow ? Number(userRow.count) : 0;

    if (userUsed >= safeUserLimit) {
      db.exec("COMMIT;");
      return {
        allowed: false,
        reason: `Daily AI limit reached (${safeUserLimit} requests per user today). Use manual entry, CSV import, or try again tomorrow.`,
        scope: "user",
        userUsed,
        userLimit: safeUserLimit,
      };
    }

    const globalRow = db
      .prepare(`SELECT count FROM sarvam_usage WHERE date_key = ? AND scope = ?`)
      .get(dateKey, GLOBAL_QUOTA_SCOPE);
    const globalUsed = globalRow ? Number(globalRow.count) : 0;

    if (globalUsed >= safeGlobalLimit) {
      db.exec("COMMIT;");
      return {
        allowed: false,
        reason: "The app's daily AI quota has been reached. Manual entry, CSV import, Fixed Bills, Goals, and typed checks still work!",
        scope: "global",
        globalUsed,
        globalLimit: safeGlobalLimit,
      };
    }

    db.prepare(
      `INSERT INTO sarvam_usage (date_key, scope, count) VALUES (?, ?, 1)
       ON CONFLICT(date_key, scope) DO UPDATE SET count = count + 1`,
    ).run(dateKey, userId);
    db.prepare(
      `INSERT INTO sarvam_usage (date_key, scope, count) VALUES (?, ?, 1)
       ON CONFLICT(date_key, scope) DO UPDATE SET count = count + 1`,
    ).run(dateKey, GLOBAL_QUOTA_SCOPE);

    db.exec("COMMIT;");
    return {
      allowed: true,
      userUsed: userUsed + 1,
      userLimit: safeUserLimit,
      globalUsed: globalUsed + 1,
      globalLimit: safeGlobalLimit,
    };
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
}
