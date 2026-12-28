import "dotenv/config";
import crypto from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import multer from "multer";
import { SarvamAIClient } from "sarvamai";
import {
  approveJoinRequest,
  cancelUserJoinRequest,
  claimLegacyDataForUser,
  closeFamily,
  consumeSarvamQuota,
  createFamily,
  createJoinRequest,
  createUserFixedBill,
  createUserGoal,
  deleteUserExpense,
  deleteUserFixedBill,
  deleteUserGoal,
  ensureUserSettings,
  FAMILY_SHARING_SUMMARY,
  findValidInviteByCode,
  getActiveInvite,
  getFamilyMembers,
  getFamilyDashboard,
  getMeta,
  getPendingJoinRequests,
  getUserExpenses,
  getUserFamilyMembership,
  getUserFixedBills,
  getUserGoals,
  getUserPendingRequest,
  hasLegacyJsonFiles,
  initDatabase,
  insertExpense,
  leaveFamily,
  markFixedBillPaid,
  recordGoalTransaction,
  regenerateFamilyInvite,
  rejectJoinRequest,
  removeFamilyMember,
  revokeFamilyInvite,
  syncFixedBillMismatch,
  transferFamilyAdmin,
  undoFixedBillPayment,
  updateExpensePrivacy,
  updateUserFixedBill,
  updateUserGoal,
  updateUserSettingsRow,
} from "./db.js";
import {
  clearSessionCookie,
  createAuthAttemptLimiter,
  createSession,
  getUserFromSessionToken,
  hashPassword,
  parseCookies,
  revokeSession,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  timingSafeEqualString,
  verifyPassword,
} from "./auth.js";
import {
  buildSpokenAffordReply,
  computeAffordability,
  parseAffordQuestionWithLlm,
} from "./affordService.js";
import {
  parseCsvRows,
  parseStatementDebits,
  suggestColumnMapping,
} from "./csvStatementService.js";
import {
  computeCheckinSummary,
  createPushService,
  MAX_MONTHLY_BUDGET,
} from "./pushService.js";
import {
  ALLOWED_RECEIPT_EXT,
  ALLOWED_RECEIPT_MIME,
  countPdfPages,
  createRateLimiter,
  findPossibleDuplicates,
  LOW_CONFIDENCE_THRESHOLD,
  MAX_PDF_PAGES,
  MAX_RECEIPT_BYTES,
  normalizeExtractedReceipt,
  parseIndianBillDate,
  runDocAiReceiptExtract,
} from "./receiptService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 5000;
const MONTHLY_BUDGET = Number(process.env.MONTHLY_BUDGET) || 25000;
const DATA_DIR = path.join(__dirname, "data");
const DATABASE_PATH = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.join(DATA_DIR, "dhanamitra.db");

const db = initDatabase(DATABASE_PATH);
const authLimiter = createAuthAttemptLimiter({ maxAttempts: 5, windowMs: 15 * 60_000 });
const inviteCodeLimiter = createAuthAttemptLimiter({ maxAttempts: 5, windowMs: 15 * 60_000 });

const SARVAM_USER_DAILY_LIMIT = Number(process.env.SARVAM_USER_DAILY_LIMIT) || 25;
const SARVAM_GLOBAL_DAILY_LIMIT = Number(process.env.SARVAM_GLOBAL_DAILY_LIMIT) || 200;

function enforceSarvamQuota(req, res, next) {
  const result = consumeSarvamQuota(
    db,
    req.user.id,
    SARVAM_USER_DAILY_LIMIT,
    SARVAM_GLOBAL_DAILY_LIMIT,
  );
  if (!result.allowed) {
    return res.status(429).json({
      error: result.reason,
      code: "SARVAM_DAILY_QUOTA_EXCEEDED",
      scope: result.scope,
    });
  }
  next();
}

function isLegacyClaimConfigured() {
  const code = process.env.LEGACY_CLAIM_CODE?.trim();
  return Boolean(code && code !== "set_a_strong_random_setup_code_here");
}

function getLegacyStatus() {
  const hasLegacyData = hasLegacyJsonFiles(DATA_DIR);
  const claimedBy = getMeta(db, "legacy_data_claimed_by");
  return {
    hasLegacyData,
    legacyClaimed: Boolean(claimedBy),
    legacyClaimConfigured: isLegacyClaimConfigured(),
  };
}

function requireAuth(req, res, next) {
  const cookies = parseCookies(req.headers.cookie || "");
  const token = cookies[SESSION_COOKIE_NAME];
  const user = getUserFromSessionToken(db, token);
  if (!user) {
    return res.status(401).json({ error: "Please sign in to continue." });
  }

  // Guard against stale tabs writing to a different account after another tab switches sessions
  const isWrite = ["POST", "PUT", "PATCH", "DELETE"].includes(req.method);
  const expectedUserId = req.get("x-expected-user-id")?.trim();
  if (isWrite && expectedUserId && expectedUserId !== user.id) {
    return res.status(409).json({
      error: "Your account changed in another tab. Reloading the active account — please try again.",
      code: "SESSION_USER_MISMATCH",
      currentUser: user,
    });
  }

  req.user = user;
  req.sessionToken = token;
  next();
}

const ALLOWED_CATEGORIES = [
  "Food & Dining",
  "Groceries",
  "Transport",
  "Bills & Utilities",
  "Shopping",
  "Health",
  "Entertainment",
  "Travel",
  "Education",
  "Other",
];

// Language display names for all 23 languages supported by Sarvam saaras:v4 STT
const LANGUAGE_NAMES = {
  "hi-IN": "Hindi",
  "bn-IN": "Bengali",
  "kn-IN": "Kannada",
  "ml-IN": "Malayalam",
  "mr-IN": "Marathi",
  "od-IN": "Odia",
  "pa-IN": "Punjabi",
  "ta-IN": "Tamil",
  "te-IN": "Telugu",
  "en-IN": "English (India)",
  "gu-IN": "Gujarati",
  "as-IN": "Assamese",
  "ur-IN": "Urdu",
  "ne-IN": "Nepali",
  "kok-IN": "Konkani",
  "ks-IN": "Kashmiri",
  "sd-IN": "Sindhi",
  "sa-IN": "Sanskrit",
  "sat-IN": "Santali",
  "mni-IN": "Manipuri",
  "brx-IN": "Bodo",
  "mai-IN": "Maithili",
  "doi-IN": "Dogri",
};

// Verified Bulbul v4 Flash native persona IDs from the installed sarvamai v1.1.25 SDK.
// Languages listed in TextToSpeechLanguage without a dedicated v4 persona (ml-IN, od-IN)
// are omitted here so we never silently assign a wrong-language voice.
const TTS_SPEAKER_BY_LANG = {
  "te-IN": "kavitha_te_conversation",
  "hi-IN": "simran_hi_conversation",
  "kn-IN": "chaitra_kn_conversation",
  "ta-IN": "gokul_ta_narration",
  "bn-IN": "arnab_bn_conversation",
  "gu-IN": "pooja_gu_conversational",
  "mr-IN": "ishita_mr_conversational",
  "pa-IN": "anand_pa_conversation",
  "en-IN": "simran_en_conversation",
};

const SUPPORTED_TTS_LANGS = new Set(Object.keys(TTS_SPEAKER_BY_LANG));

function getLanguageName(code) {
  return LANGUAGE_NAMES[code] || code || "English (India)";
}

const app = express();

// Trust Render's reverse proxy so req.secure (Secure cookies) and req.ip (rate limits) are accurate
app.set("trust proxy", 1);

const allowedOrigins = process.env.FRONTEND_ORIGIN
  ? process.env.FRONTEND_ORIGIN.split(",").map((origin) => origin.trim())
  : true;

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);
app.use(express.json());

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max audio clip
  },
});

const UPLOADS_DIR = path.join(__dirname, "uploads");
const receiptUpload = multer({
  dest: UPLOADS_DIR,
  limits: {
    fileSize: MAX_RECEIPT_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const mimeOk = ALLOWED_RECEIPT_MIME.has((file.mimetype || "").toLowerCase());
    const extOk = !ext || ALLOWED_RECEIPT_EXT.has(ext);
    if (!mimeOk || !extOk) {
      const err = new Error("Unsupported file type. Please upload a JPG, PNG, or PDF bill.");
      err.statusCode = 400;
      return cb(err, false);
    }
    cb(null, true);
  },
});

const receiptRateLimit = createRateLimiter({ maxRequests: 6, windowMs: 60_000 });

// In-memory CSV upload ONLY — never written to disk!
const statementUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024, // 2 MB max CSV
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const mime = (file.mimetype || "").toLowerCase();
    const ok = ext === ".csv" || mime === "text/csv" || mime === "application/vnd.ms-excel";
    if (!ok) {
      const err = new Error("Unsupported file type. Please upload a .csv bank statement.");
      err.statusCode = 400;
      return cb(err, false);
    }
    cb(null, true);
  },
});

async function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch {
    // ignore if already removed
  }
}

let sarvamClient = null;

function getSarvamClient() {
  const apiKey = process.env.SARVAM_API_KEY?.trim();
  if (!apiKey || apiKey === "your_sarvam_api_key_here") {
    const err = new Error(
      "SARVAM_API_KEY is missing or still set to a placeholder in backend/.env",
    );
    err.statusCode = 500;
    throw err;
  }
  if (!sarvamClient) {
    sarvamClient = new SarvamAIClient({
      apiSubscriptionKey: apiKey,
    });
  }
  return sarvamClient;
}

const pushService = createPushService({
  dataDir: DATA_DIR,
  db,
});

function getTodayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function computeBudgetSummary(expenses, monthlyBudget = MONTHLY_BUDGET) {
  const safeBudget =
    Number.isFinite(Number(monthlyBudget)) && Number(monthlyBudget) > 0
      ? Number(monthlyBudget)
      : MONTHLY_BUDGET;
  const categoryTotals = {};
  let totalSpent = 0;

  for (const item of expenses) {
    const amount = Number(item.amount) || 0;
    const category = item.category || "Other";
    totalSpent += amount;
    categoryTotals[category] = Number(
      ((categoryTotals[category] || 0) + amount).toFixed(2),
    );
  }

  totalSpent = Number(totalSpent.toFixed(2));
  const remainingBudget = Number((safeBudget - totalSpent).toFixed(2));
  const percentUsed =
    safeBudget > 0 ? Number(((totalSpent / safeBudget) * 100).toFixed(1)) : 0;

  return {
    monthlyBudget: safeBudget,
    totalSpent,
    remainingBudget,
    percentUsed,
    isOverBudget: remainingBudget < 0,
    count: expenses.length,
    categoryTotals,
  };
}

function extractJsonObject(text) {
  if (!text || typeof text !== "string") {
    throw new Error("Empty LLM response received from sarvam-105b");
  }

  // Strip optional reasoning blocks or markdown code fences
  let cleaned = text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Could not parse strict JSON from sarvam-105b response");
  }
}

function normalizeExpense(raw) {
  const rawAmount =
    typeof raw.amount === "string"
      ? Number(raw.amount.replace(/[^\d.]/g, ""))
      : Number(raw.amount);

  const amount =
    Number.isFinite(rawAmount) && rawAmount >= 0
      ? Number(rawAmount.toFixed(2))
      : 0;

  const merchant =
    typeof raw.merchant === "string" && raw.merchant.trim()
      ? raw.merchant.trim().slice(0, 80)
      : "General Merchant";

  const matchedCategory = ALLOWED_CATEGORIES.find(
    (cat) => cat.toLowerCase() === String(raw.category || "").trim().toLowerCase(),
  );
  const category = matchedCategory || "Other";

  const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
  const date =
    typeof raw.date === "string" && isoDateRegex.test(raw.date.trim())
      ? raw.date.trim()
      : getTodayIsoDate();

  const nudge =
    typeof raw.nudge === "string" && raw.nudge.trim()
      ? raw.nudge.trim().slice(0, 220)
      : "Expense logged! Keeping track daily helps you stay on budget.";

  return { amount, merchant, category, date, nudge };
}

function buildFallbackConfirmation(expense, languageCode) {
  if (languageCode === "te-IN") {
    return `₹${expense.amount} ${expense.merchant} ఖర్చు ${expense.category}లో సేవ్ చేశాను. ${expense.nudge}`;
  }
  if (languageCode === "hi-IN") {
    return `₹${expense.amount} ${expense.merchant} का खर्च ${expense.category} में सेव कर दिया है। ${expense.nudge}`;
  }
  if (languageCode === "ta-IN") {
    return `₹${expense.amount} ${expense.merchant} செலவு ${expense.category} பிரிவில் சேமிக்கப்பட்டது. ${expense.nudge}`;
  }
  if (languageCode === "kn-IN") {
    return `₹${expense.amount} ${expense.merchant} ವೆಚ್ಚವನ್ನು ${expense.category} ನಲ್ಲಿ ಉಳಿಸಲಾಗಿದೆ. ${expense.nudge}`;
  }
  if (languageCode === "ml-IN") {
    return `₹${expense.amount} ${expense.merchant} ചെലവ് ${expense.category}-ൽ സേവ് ചെയ്തു. ${expense.nudge}`;
  }
  return `Saved ₹${expense.amount} at ${expense.merchant} under ${expense.category}. ${expense.nudge}`;
}

function inferAudioFilename(file) {
  if (file.originalname && file.originalname.includes(".")) {
    return file.originalname;
  }
  const mime = (file.mimetype || "").toLowerCase();
  if (mime.includes("wav")) return "recording.wav";
  if (mime.includes("mp3") || mime.includes("mpeg")) return "recording.mp3";
  if (mime.includes("ogg")) return "recording.ogg";
  if (mime.includes("mp4") || mime.includes("m4a")) return "recording.m4a";
  if (mime.includes("flac")) return "recording.flac";
  return "recording.webm";
}

function resolveTtsConfig(replyLang) {
  if (!replyLang || !SUPPORTED_TTS_LANGS.has(replyLang)) {
    return {
      supported: false,
      languageCode: replyLang || "unknown",
      speaker: null,
      reason: `Voice audio is not available for ${getLanguageName(replyLang)} yet. Showing text reply instead.`,
    };
  }

  const speaker =
    process.env.SARVAM_TTS_SPEAKER?.trim() || TTS_SPEAKER_BY_LANG[replyLang];

  return {
    supported: true,
    languageCode: replyLang,
    speaker,
    reason: null,
  };
}

function formatErrorMessage(error) {
  if (!error) return "Unexpected server error";
  if (error.body?.error?.message) return error.body.error.message;
  if (error.body?.message) return error.body.message;
  if (typeof error.body === "string") return error.body;
  return error.message || "Unexpected server error";
}

app.get("/api/health", (_req, res) => {
  const key = process.env.SARVAM_API_KEY?.trim();
  res.json({
    status: "ok",
    hasApiKey: Boolean(key && key !== "your_sarvam_api_key_here"),
    databasePath: path.basename(DATABASE_PATH),
    ...getLegacyStatus(),
  });
});

// ---- Auth Routes ----
app.post("/api/auth/register", (req, res) => {
  try {
    const name = typeof req.body?.name === "string" ? req.body.name.trim().slice(0, 60) : "";
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!authLimiter.check(req, res, `register:${email}`)) return;

    if (!name) {
      return res.status(400).json({ error: "Please enter your name." });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }

    const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
    if (existing) {
      authLimiter.recordFailure(req, `register:${email}`);
      return res.status(409).json({ error: "An account with this email already exists." });
    }

    const userId = crypto.randomUUID();
    const passwordHash = hashPassword(password);
    const createdAt = new Date().toISOString();

    db.prepare(
      `INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`,
    ).run(userId, name, email, passwordHash, createdAt);
    ensureUserSettings(db, userId);

    const { token } = createSession(db, userId);
    setSessionCookie(req, res, token);
    authLimiter.clear(req, `register:${email}`);

    res.status(201).json({
      user: { id: userId, name, email, createdAt },
      ...getLegacyStatus(),
    });
  } catch (error) {
    console.error("POST /api/auth/register error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/auth/login", (req, res) => {
  try {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!authLimiter.check(req, res, email)) return;

    const row = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email);
    if (!row || !verifyPassword(password, row.password_hash)) {
      authLimiter.recordFailure(req, email);
      return res.status(401).json({ error: "Invalid email or password." });
    }

    authLimiter.clear(req, email);
    const { token } = createSession(db, row.id);
    setSessionCookie(req, res, token);

    res.json({
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        createdAt: row.created_at,
      },
      ...getLegacyStatus(),
    });
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/auth/logout", (req, res) => {
  const cookies = parseCookies(req.headers.cookie || "");
  revokeSession(db, cookies[SESSION_COOKIE_NAME]);
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({
    user: req.user,
    ...getLegacyStatus(),
  });
});

app.post("/api/auth/claim-legacy", requireAuth, async (req, res) => {
  try {
    const rateKey = `claim:${req.user.id}`;
    if (!authLimiter.check(req, res, rateKey)) return;

    const expectedCode = process.env.LEGACY_CLAIM_CODE?.trim();
    if (!isLegacyClaimConfigured()) {
      return res.status(503).json({
        error: "LEGACY_CLAIM_CODE is not configured in backend/.env.",
      });
    }

    const providedCode = typeof req.body?.setupCode === "string" ? req.body.setupCode.trim() : "";
    if (!timingSafeEqualString(providedCode, expectedCode)) {
      authLimiter.recordFailure(req, rateKey);
      return res.status(403).json({ error: "Invalid setup code." });
    }

    authLimiter.clear(req, rateKey);
    const report = await claimLegacyDataForUser(db, DATA_DIR, req.user.id);
    const settings = ensureUserSettings(db, req.user.id);
    const expenses = getUserExpenses(db, req.user.id);
    const budgetSummary = computeBudgetSummary(expenses, settings.monthlyBudget);

    res.json({
      ok: true,
      report,
      settings,
      budgetSummary,
      ...getLegacyStatus(),
    });
  } catch (error) {
    const status = error.statusCode || 500;
    res.status(status).json({ error: formatErrorMessage(error) });
  }
});

app.get("/api/expenses", requireAuth, (req, res) => {
  try {
    const expenses = getUserExpenses(db, req.user.id);
    const settings = ensureUserSettings(db, req.user.id);
    const budgetSummary = computeBudgetSummary(expenses, settings.monthlyBudget);

    res.json({
      expenses,
      categoryTotals: budgetSummary.categoryTotals,
      totalSpent: budgetSummary.totalSpent,
      monthlyBudget: budgetSummary.monthlyBudget,
      remainingBudget: budgetSummary.remainingBudget,
      percentUsed: budgetSummary.percentUsed,
      isOverBudget: budgetSummary.isOverBudget,
      count: budgetSummary.count,
    });
  } catch (error) {
    console.error("GET /api/expenses error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.put("/api/budget", requireAuth, (req, res) => {
  try {
    const raw = req.body?.monthlyBudget;
    const amount = Number(raw);
    if (
      raw === "" ||
      raw === null ||
      raw === undefined ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      return res.status(400).json({
        error: "Monthly budget must be a positive amount greater than ₹0.",
      });
    }
    if (amount > MAX_MONTHLY_BUDGET) {
      return res.status(400).json({
        error: "Monthly budget cannot exceed ₹1,00,00,000.",
      });
    }

    const roundedBudget = Number(amount.toFixed(2));
    const settings = updateUserSettingsRow(db, req.user.id, {
      monthlyBudget: roundedBudget,
    });
    const expenses = getUserExpenses(db, req.user.id);
    const budgetSummary = computeBudgetSummary(expenses, roundedBudget);

    res.json({
      monthlyBudget: roundedBudget,
      budgetSummary,
      settings,
    });
  } catch (error) {
    console.error("PUT /api/budget error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.patch("/api/expenses/:id/privacy", requireAuth, (req, res) => {
  try {
    const isPrivate = Boolean(req.body?.isPrivate);
    const updated = updateExpensePrivacy(db, req.user.id, req.params.id, isPrivate);
    if (!updated) {
      return res.status(404).json({ error: "Expense not found" });
    }
    res.json({ expense: updated });
  } catch (error) {
    console.error("PATCH /api/expenses/:id/privacy error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.delete("/api/expenses/:id", requireAuth, (req, res) => {
  try {
    const { id } = req.params;
    const { deleted, unlinkedBillCount } = deleteUserExpense(db, req.user.id, id);

    if (!deleted) {
      return res.status(404).json({ error: "Expense not found" });
    }

    const expenses = getUserExpenses(db, req.user.id);
    const fixedBills = buildFixedBillsResponse(req.user.id);

    res.json({
      deletedId: id,
      unlinkedBillCount,
      expenses,
      budgetSummary: fixedBills.budgetSummary,
      fixedBills,
    });
  } catch (error) {
    console.error("DELETE /api/expenses/:id error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

const BUILT_IN_TIPS = {
  "Food & Dining": "Tip: Cooking one extra meal at home this week can save ₹300–₹600.",
  Groceries: "Tip: A quick pantry check before shopping helps avoid duplicate buys.",
  Transport: "Tip: Grouping errands into one trip cuts daily commute costs.",
  "Bills & Utilities": "Tip: Switching off idle plugs keeps monthly electricity bills steady.",
  Shopping: "Tip: Waiting 24 hours before non-essential buys curbs impulse spending.",
  Health: "Tip: Keeping receipts handy helps track medical spends and reimbursements.",
  Entertainment: "Tip: Reviewing unused subscriptions once a month frees up extra savings.",
  Travel: "Tip: Booking tickets earlier usually keeps travel costs well within budget.",
  Education: "Tip: Steady investments in learning pay off in the long run.",
  Other: "Tip: Logging every small expense builds clear daily awareness.",
};

function getTodayIstYmd() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

app.post("/api/expenses", requireAuth, (req, res) => {
  try {
    const isBatch = Array.isArray(req.body?.items);
    const rawItems = isBatch ? req.body.items : [req.body || {}];

    if (rawItems.length === 0) {
      return res.status(400).json({ error: "Please add at least one expense item." });
    }
    if (rawItems.length > 50) {
      return res.status(400).json({ error: "You can save up to 50 items at a time." });
    }

    const todayIst = getTodayIstYmd();
    const validated = [];
    const rowErrors = [];

    for (let i = 0; i < rawItems.length; i++) {
      const item = rawItems[i] || {};
      const source = item.source === "manual" ? "manual" : (item.source || "receipt");
      const errs = {};

      const rawAmount = Number(item.amount);
      if (
        item.amount === "" ||
        item.amount === null ||
        item.amount === undefined ||
        !Number.isFinite(rawAmount) ||
        rawAmount <= 0
      ) {
        errs.amount = "Enter a valid positive amount.";
      }

      const category = ALLOWED_CATEGORIES.find(
        (cat) => cat.toLowerCase() === String(item.category || "").trim().toLowerCase(),
      );
      if (!category) {
        errs.category = "Choose a category.";
      }

      const rawMerchant =
        typeof item.merchant === "string" ? item.merchant.trim().slice(0, 80) : "";
      if (source !== "manual" && !rawMerchant) {
        errs.merchant = "Enter a merchant name.";
      }
      const merchant = rawMerchant || category || "Expense";

      const date = parseIndianBillDate(item.date);
      if (!date) {
        errs.date = "Enter a valid date (DD/MM/YYYY or YYYY-MM-DD).";
      } else if (source === "manual" && date > todayIst) {
        errs.date = "Future dates are not allowed.";
      }

      if (Object.keys(errs).length > 0) {
        rowErrors.push({ index: i, errors: errs });
      } else {
        const clientId =
          typeof item.clientId === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(item.clientId.trim())
            ? item.clientId.trim()
            : null;
        validated.push({
          id: clientId || crypto.randomUUID(),
          amount: Number(rawAmount.toFixed(2)),
          merchant,
          category,
          date,
          nudge:
            typeof item.nudge === "string" && item.nudge.trim()
              ? item.nudge.trim().slice(0, 220)
              : source === "manual"
                ? BUILT_IN_TIPS[category] || BUILT_IN_TIPS.Other
                : "Logged from scanned bill.",
          source,
          isPrivate: Boolean(item.isPrivate),
          languageCode:
            typeof item.languageCode === "string" && item.languageCode.trim()
              ? item.languageCode.trim()
              : "en-IN",
        });
      }
    }

    if (rowErrors.length > 0) {
      const firstErr = Object.values(rowErrors[0].errors)[0];
      return res.status(400).json({
        error: isBatch
          ? `Please fix ${rowErrors.length} invalid item${rowErrors.length === 1 ? "" : "s"} before saving. Nothing was saved.`
          : firstErr,
        rowErrors,
      });
    }

    const saved = [];
    const createdAt = new Date().toISOString();
    const insertStmt = db.prepare(
      `INSERT OR IGNORE INTO expenses (
        id, user_id, amount, merchant, category, date,
        nudge, transcript, language_code, source, is_private, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    db.exec("BEGIN;");
    try {
      for (const entry of validated) {
        const result = insertStmt.run(
          entry.id,
          req.user.id,
          entry.amount,
          entry.merchant,
          entry.category,
          entry.date,
          entry.nudge,
          "",
          entry.languageCode,
          entry.source,
          entry.isPrivate ? 1 : 0,
          createdAt,
        );
        if (result.changes > 0) {
          saved.push({
            id: entry.id,
            userId: req.user.id,
            amount: entry.amount,
            merchant: entry.merchant,
            category: entry.category,
            date: entry.date,
            nudge: entry.nudge,
            transcript: "",
            languageCode: entry.languageCode,
            source: entry.source,
            isPrivate: entry.isPrivate,
            createdAt,
          });
        }
      }
      db.exec("COMMIT;");
    } catch (txErr) {
      db.exec("ROLLBACK;");
      throw txErr;
    }

    const expenses = getUserExpenses(db, req.user.id);
    const settings = ensureUserSettings(db, req.user.id);
    const budgetSummary = computeBudgetSummary(expenses, settings.monthlyBudget);

    res.status(201).json({
      expense: saved[0] || null,
      expenses: saved,
      insertedCount: saved.length,
      allExpenses: expenses,
      budgetSummary,
    });
  } catch (error) {
    console.error("POST /api/expenses error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.post(
  "/api/expense/receipt",
  requireAuth,
  enforceSarvamQuota,
  receiptRateLimit,
  receiptUpload.single("receipt"),
  async (req, res) => {
    const tempPath = req.file?.path || null;
    try {
      if (!req.file || !tempPath) {
        return res.status(400).json({
          error: "Please upload a JPG, PNG, or PDF bill in multipart/form-data (field name: receipt).",
        });
      }

      const mime = (req.file.mimetype || "").toLowerCase();
      if (mime === "application/pdf") {
        const pdfBuffer = await fs.readFile(tempPath);
        const pageCount = countPdfPages(pdfBuffer);
        if (pageCount < 1) {
          return res.status(400).json({
            error: "Could not read this PDF file. Please upload a valid 1–2 page PDF.",
          });
        }
        if (pageCount > MAX_PDF_PAGES) {
          return res.status(400).json({
            error: `This PDF has ${pageCount} pages. Only 1–2 page PDFs are accepted.`,
          });
        }
      }

      const client = getSarvamClient();
      const requestedLang =
        typeof req.body?.languageCode === "string" && req.body.languageCode.trim()
          ? req.body.languageCode.trim()
          : undefined;

      const docResult = await runDocAiReceiptExtract({
        docAiClient: client.docAi,
        filePath: tempPath,
        filename: req.file.originalname || "receipt",
        contentType: mime || "application/octet-stream",
        language: requestedLang,
      });

      const normalized = normalizeExtractedReceipt(
        docResult.result,
        docResult.annotations,
      );
      const existingExpenses = getUserExpenses(db, req.user.id);
      const duplicateWarnings = findPossibleDuplicates(
        normalized.extracted,
        existingExpenses,
      );

      res.json({
        ...normalized,
        lowConfidenceThreshold: LOW_CONFIDENCE_THRESHOLD,
        duplicateWarnings,
        jobId: docResult.jobId,
        status: docResult.status,
      });
    } catch (error) {
      console.error("POST /api/expense/receipt error:", error);
      const status = error.statusCode || error.status || 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: formatErrorMessage(error),
      });
    } finally {
      // ALWAYS delete uploaded receipt file after processing (success or error)
      await safeUnlink(tempPath);
    }
  },
);

app.post("/api/expense/voice", requireAuth, enforceSarvamQuota, upload.any(), async (req, res) => {
  try {
    const client = getSarvamClient();

    const uploadedFile =
      req.file || (Array.isArray(req.files) && req.files.length > 0 ? req.files[0] : null);

    if (!uploadedFile || !uploadedFile.buffer?.length) {
      return res.status(400).json({
        error: "Please upload an audio file in multipart/form-data (field name: audio).",
      });
    }

    const requestedLang =
      typeof req.body?.languageCode === "string" && req.body.languageCode.trim()
        ? req.body.languageCode.trim()
        : "unknown";

    // 1) Speech-to-Text with Sarvam saaras:v4 (mode: "transcribe")
    const filename = inferAudioFilename(uploadedFile);
    const sttResponse = await client.speechToText.transcribe({
      file: {
        data: uploadedFile.buffer,
        filename,
        contentType: uploadedFile.mimetype || "audio/webm",
      },
      model: "saaras:v4",
      mode: "transcribe",
      language_code: requestedLang,
    });

    const transcript = sttResponse.transcript?.trim() || "";
    const isAutoMode = requestedLang === "unknown";
    const detectedLanguage =
      sttResponse.language_code && sttResponse.language_code !== "unknown"
        ? sttResponse.language_code
        : isAutoMode
          ? "unknown"
          : requestedLang;

    if (!transcript) {
      return res.status(422).json({
        error: "Could not hear any speech in the recording. Please try speaking closer to the mic.",
      });
    }

    // Load current spend context so sarvam-105b can give a budget-aware coaching nudge
    const existingExpenses = getUserExpenses(db, req.user.id);
    const activeSettings = ensureUserSettings(db, req.user.id);
    const activeMonthlyBudget = activeSettings.monthlyBudget;
    const currentBudget = computeBudgetSummary(existingExpenses, activeMonthlyBudget);
    const today = getTodayIsoDate();

    // If user picked a specific language pill, honor it strictly.
    // In Auto mode, use the language detected by Sarvam saaras:v4 STT (never default to Telugu).
    const replyLang = !isAutoMode
      ? requestedLang
      : detectedLanguage !== "unknown"
        ? detectedLanguage
        : "en-IN";
    const replyLangName = getLanguageName(replyLang);

    // 2) Extract strict JSON expense + coaching nudge with sarvam-105b
    const systemPrompt = [
      "You are DhanaMitra, a warm, friendly Indian personal finance & expense-logging voice assistant.",
      "Users speak any Indian language or English.",
      `The user's target response language is ${replyLangName} (${replyLang}).`,
      "IMPORTANT: You MUST write BOTH \"nudge\" and \"spoken_reply\" strictly in " +
        `${replyLangName} (${replyLang}). Do NOT switch to Telugu or any other language.`,
      "Extract the expense from the user's transcript and return STRICT JSON ONLY (no markdown, no explanation).",
      "Required JSON keys:",
      "{",
      '  "amount": number (numeric INR amount, 0 if unclear),',
      '  "merchant": string (short merchant/store/item name in Latin/English script, e.g. "Swiggy", "DMart", "Auto"),',
      `  "category": string (EXACTLY one of: ${ALLOWED_CATEGORIES.join(", ")}),`,
      `  "date": string (YYYY-MM-DD; resolve "today" as ${today} and relative dates like "yesterday" accordingly),`,
      `  "nudge": string (one short, practical, encouraging money-coaching tip written in ${replyLangName} (${replyLang}), max 16 words),`,
      `  "spoken_reply": string (one warm short spoken confirmation under 22 words written strictly in ${replyLangName} (${replyLang}) using its native script and digits for numbers)`,
      "}",
    ].join("\n");

    const userPrompt = [
      `Today's date: ${today}`,
      `Requested language mode: ${isAutoMode ? "auto-detect" : requestedLang}`,
      `Detected/target language: ${replyLangName} (${replyLang})`,
      `Current monthly spend: ₹${currentBudget.totalSpent} / ₹${currentBudget.monthlyBudget} (Remaining: ₹${currentBudget.remainingBudget})`,
      `Top category totals so far: ${JSON.stringify(currentBudget.categoryTotals)}`,
      `User voice transcript: "${transcript}"`,
    ].join("\n");

    const llmResponse = await client.chat.completions({
      model: "sarvam-105b",
      reasoning_effort: null,
      temperature: 0.2,
      max_tokens: 400,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    });

    const llmContent = llmResponse.choices?.[0]?.message?.content || "";
    const rawParsed = extractJsonObject(llmContent);
    const parsed = normalizeExpense(rawParsed);

    // 3) Save transaction to SQLite scoped to this user
    const isPrivate =
      req.body?.isPrivate === true ||
      req.body?.isPrivate === "true" ||
      req.body?.isPrivate === "1";

    const newExpense = insertExpense(db, req.user.id, {
      ...parsed,
      transcript,
      languageCode: replyLang,
      source: "voice",
      isPrivate,
    });

    const updatedExpenses = getUserExpenses(db, req.user.id);
    const updatedBudgetSummary = computeBudgetSummary(
      updatedExpenses,
      activeMonthlyBudget,
    );

    // Remember detected language on server so Auto-mode greetings & push reminders match
    if (replyLang && replyLang !== "unknown") {
      pushService.setLastDetectedLanguage(req.user.id, replyLang);
    }

    // 4) Generate short spoken confirmation via Bulbul v4 Flash (ONLY if voice is supported for replyLang)
    const ttsConfig = resolveTtsConfig(replyLang);
    const confirmationText =
      typeof rawParsed.spoken_reply === "string" && rawParsed.spoken_reply.trim()
        ? rawParsed.spoken_reply.trim().slice(0, 260)
        : buildFallbackConfirmation(parsed, replyLang);

    let audioBase64 = null;
    let audioMimeType = "audio/mpeg";
    let ttsError = null;

    if (!ttsConfig.supported) {
      ttsError = ttsConfig.reason;
    } else {
      try {
        const ttsResponse = await client.textToSpeech.convert({
          text: confirmationText,
          language_code: ttsConfig.languageCode,
          model: "bulbul:v4-flash",
          speaker: ttsConfig.speaker,
          output_audio_codec: "mp3",
          enable_preprocessing: true,
          pace: 1.0,
        });

        audioBase64 = ttsResponse.audios?.[0] || null;
        if (!audioBase64) {
          ttsError = `Audio unavailable for ${replyLangName}. Showing text reply instead.`;
        }
      } catch (err) {
        console.warn("TTS generation failed (transaction still saved):", formatErrorMessage(err));
        ttsError = `Audio unavailable for ${replyLangName}: ${formatErrorMessage(err)}`;
      }
    }

    return res.status(201).json({
      transcript,
      languageCode: replyLang,
      languageName: replyLangName,
      requestedLanguage: requestedLang,
      detectedLanguage,
      parsed,
      expense: newExpense,
      confirmationText,
      speaker: ttsConfig.speaker,
      audioBase64,
      audioMimeType,
      ttsError,
      budgetSummary: updatedBudgetSummary,
    });
  } catch (error) {
    console.error("POST /api/expense/voice error:", error);
    const status = error.statusCode || error.status || 500;
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: formatErrorMessage(error),
    });
  }
});

// ---- Family Connect Phase 2 Routes (management only; no shared spending dashboard yet) ----
function buildFamilyStateResponse(userId) {
  const membership = getUserFamilyMembership(db, userId);
  if (!membership) {
    return {
      membership: null,
      pendingRequest: getUserPendingRequest(db, userId),
      sharingSummary: FAMILY_SHARING_SUMMARY,
    };
  }
  const members = getFamilyMembers(db, membership.family.id);
  const isAdmin = membership.role === "admin";
  return {
    membership: {
      ...membership,
      members,
      activeInvite: isAdmin ? getActiveInvite(db, membership.family.id) : null,
      pendingRequests: isAdmin ? getPendingJoinRequests(db, membership.family.id) : [],
    },
    pendingRequest: null,
    sharingSummary: FAMILY_SHARING_SUMMARY,
  };
}

app.get("/api/family/dashboard", requireAuth, (req, res) => {
  try {
    const period = typeof req.query?.period === "string" ? req.query.period : "monthly";
    res.json(getFamilyDashboard(db, req.user.id, period));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.get("/api/family/me", requireAuth, (req, res) => {
  try {
    res.json(buildFamilyStateResponse(req.user.id));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/family", requireAuth, (req, res) => {
  try {
    createFamily(db, req.user.id, req.body?.name);
    res.status(201).json(buildFamilyStateResponse(req.user.id));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/family/invites", requireAuth, (req, res) => {
  try {
    const invite = regenerateFamilyInvite(db, req.user.id);
    res.status(201).json({
      invite,
      ...buildFamilyStateResponse(req.user.id),
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.delete("/api/family/invites", requireAuth, (req, res) => {
  try {
    revokeFamilyInvite(db, req.user.id);
    res.json(buildFamilyStateResponse(req.user.id));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

// Preview shows ONLY family name + expiry + what will be shared.
// Zero member list, budget, or expense data is returned before admin approval.
app.post("/api/family/invite/preview", requireAuth, (req, res) => {
  const rateKey = `invite:${req.user.id}`;
  if (!inviteCodeLimiter.check(req, res, rateKey)) return;

  const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
  const invite = findValidInviteByCode(db, code);
  if (!invite) {
    inviteCodeLimiter.recordFailure(req, rateKey);
    return res.status(404).json({
      error: "This invite code is invalid, cancelled, or expired.",
    });
  }

  inviteCodeLimiter.clear(req, rateKey);
  res.json({
    familyName: invite.familyName,
    expiresAt: invite.expiresAt,
    sharingSummary: FAMILY_SHARING_SUMMARY,
  });
});

app.post("/api/family/join-requests", requireAuth, (req, res) => {
  try {
    const rateKey = `invite:${req.user.id}`;
    if (!inviteCodeLimiter.check(req, res, rateKey)) return;

    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    const invite = findValidInviteByCode(db, code);
    if (!invite) {
      inviteCodeLimiter.recordFailure(req, rateKey);
      return res.status(404).json({
        error: "This invite code is invalid, cancelled, or expired.",
      });
    }

    inviteCodeLimiter.clear(req, rateKey);
    const request = createJoinRequest(db, req.user.id, invite);
    res.status(201).json({
      request,
      ...buildFamilyStateResponse(req.user.id),
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.delete("/api/family/join-requests/mine", requireAuth, (req, res) => {
  try {
    cancelUserJoinRequest(db, req.user.id);
    res.json(buildFamilyStateResponse(req.user.id));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/family/requests/:id/approve", requireAuth, (req, res) => {
  try {
    approveJoinRequest(db, req.user.id, req.params.id);
    res.json(buildFamilyStateResponse(req.user.id));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/family/requests/:id/reject", requireAuth, (req, res) => {
  try {
    rejectJoinRequest(db, req.user.id, req.params.id);
    res.json(buildFamilyStateResponse(req.user.id));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/family/leave", requireAuth, (req, res) => {
  try {
    leaveFamily(db, req.user.id);
    res.json(buildFamilyStateResponse(req.user.id));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.delete("/api/family/members/:userId", requireAuth, (req, res) => {
  try {
    removeFamilyMember(db, req.user.id, req.params.userId);
    res.json(buildFamilyStateResponse(req.user.id));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/family/transfer-admin", requireAuth, (req, res) => {
  try {
    const targetUserId =
      typeof req.body?.targetUserId === "string" ? req.body.targetUserId.trim() : "";
    if (!targetUserId) {
      return res.status(400).json({ error: "Please choose a member to transfer admin role to." });
    }
    transferFamilyAdmin(db, req.user.id, targetUserId);
    res.json(buildFamilyStateResponse(req.user.id));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.delete("/api/family", requireAuth, (req, res) => {
  try {
    closeFamily(db, req.user.id);
    res.json(buildFamilyStateResponse(req.user.id));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

// ---- Bank Statement CSV Import Routes (in-memory only, zero disk writes, zero AI calls) ----
app.post(
  "/api/expense/statement/preview",
  requireAuth,
  statementUpload.single("statement"),
  (req, res) => {
    try {
      if (!req.file || !req.file.buffer?.length) {
        return res.status(400).json({ error: "Please upload a .csv bank statement file." });
      }
      const csvText = req.file.buffer.toString("utf8");
      const rows = parseCsvRows(csvText);
      if (rows.length < 2) {
        return res.status(400).json({
          error: "This CSV needs a header row and at least one transaction row.",
        });
      }
      const headers = rows[0];
      const sampleRows = rows.slice(1, 6);
      const suggestedMapping = suggestColumnMapping(headers);
      res.json({
        headers,
        sampleRows,
        totalDataRows: rows.length - 1,
        suggestedMapping,
      });
    } catch (error) {
      res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
    }
  },
);

app.post(
  "/api/expense/statement/parse",
  requireAuth,
  statementUpload.single("statement"),
  (req, res) => {
    try {
      if (!req.file || !req.file.buffer?.length) {
        return res.status(400).json({ error: "Please upload a .csv bank statement file." });
      }
      const dateCol = Number(req.body?.dateCol);
      const descriptionCol = Number(req.body?.descriptionCol);
      const debitCol = Number(req.body?.debitCol);

      if (
        !Number.isInteger(dateCol) ||
        dateCol < 0 ||
        !Number.isInteger(descriptionCol) ||
        descriptionCol < 0 ||
        !Number.isInteger(debitCol) ||
        debitCol < 0
      ) {
        return res.status(400).json({
          error: "Please select valid Date, Description, and Debit columns.",
        });
      }

      const csvText = req.file.buffer.toString("utf8");
      const rows = parseCsvRows(csvText);
      const headers = rows[0] || [];
      if (dateCol >= headers.length || descriptionCol >= headers.length || debitCol >= headers.length) {
        return res.status(400).json({ error: "Selected column index is out of range." });
      }

      const existingExpenses = getUserExpenses(db, req.user.id);
      const result = parseStatementDebits({
        rows,
        dateCol,
        descriptionCol,
        debitCol,
        existingExpenses,
      });

      res.json(result);
    } catch (error) {
      res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
    }
  },
);

// ---- "Can I afford this?" Routes (math strictly in code; NEVER saves an expense) ----
function runAffordCheckForUser(userId, item, price) {
  const expenses = getUserExpenses(db, userId);
  const settings = ensureUserSettings(db, userId);
  const fixedBills = getUserFixedBills(db, userId);
  const goals = getUserGoals(db, userId);
  const mainGoal = goals.find((g) => g.isPrimary) || goals[0] || null;
  const budgetSummary = computeBudgetSummary(expenses, settings.monthlyBudget);

  return computeAffordability({
    item,
    price,
    monthlyBudget: budgetSummary.monthlyBudget,
    totalSpent: budgetSummary.totalSpent,
    unpaidBillsTotal: fixedBills.unpaidBillsTotal,
    dailyLimit: settings.dailyLimit,
    mainGoal,
  });
}

// Typed question: ZERO Sarvam AI credits used
app.post("/api/afford/check", requireAuth, (req, res) => {
  try {
    const rawPrice = req.body?.price;
    const price = Number(rawPrice);
    if (
      rawPrice === "" ||
      rawPrice === null ||
      rawPrice === undefined ||
      !Number.isFinite(price) ||
      price <= 0
    ) {
      return res.status(400).json({ error: "Please enter a valid positive price." });
    }
    const item = typeof req.body?.item === "string" ? req.body.item.trim() : "";
    const result = runAffordCheckForUser(req.user.id, item, price);
    res.json({ source: "typed", result });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

// Spoken question: Sarvam ONLY understands the question (STT + {item, price}) and speaks the code-computed answer (TTS)
app.post("/api/afford/voice", requireAuth, enforceSarvamQuota, upload.any(), async (req, res) => {
  try {
    const client = getSarvamClient();
    const uploadedFile =
      req.file || (Array.isArray(req.files) && req.files.length > 0 ? req.files[0] : null);

    if (!uploadedFile || !uploadedFile.buffer?.length) {
      return res.status(400).json({
        error: "Please upload an audio clip in multipart/form-data (field name: audio).",
      });
    }

    const requestedLang =
      typeof req.body?.languageCode === "string" && req.body.languageCode.trim()
        ? req.body.languageCode.trim()
        : "unknown";

    // 1) STT with saaras:v4
    const filename = inferAudioFilename(uploadedFile);
    const sttResponse = await client.speechToText.transcribe({
      file: {
        data: uploadedFile.buffer,
        filename,
        contentType: uploadedFile.mimetype || "audio/webm",
      },
      model: "saaras:v4",
      mode: "transcribe",
      language_code: requestedLang,
    });

    const transcript = sttResponse.transcript?.trim() || "";
    const isAutoMode = requestedLang === "unknown";
    const detectedLanguage =
      sttResponse.language_code && sttResponse.language_code !== "unknown"
        ? sttResponse.language_code
        : isAutoMode
          ? "unknown"
          : requestedLang;

    if (!transcript) {
      return res.status(422).json({
        error: "Could not hear your question. Please try speaking again or type it instead.",
      });
    }

    const replyLang = !isAutoMode
      ? requestedLang
      : detectedLanguage !== "unknown"
        ? detectedLanguage
        : "en-IN";

    // 2) Extract ONLY { item, price } via sarvam-105b — NEVER guesses a missing price
    const { item, price } = await parseAffordQuestionWithLlm(
      client,
      transcript,
      extractJsonObject,
    );

    if (price === null) {
      return res.json({
        source: "voice",
        needsPrice: true,
        transcript,
        languageCode: replyLang,
        item,
        price: null,
        message: item
          ? `I heard "${item}", but the price wasn't clear. Please type the price below to check.`
          : "I couldn't hear a clear price. Please type the price below to check.",
      });
    }

    // 3) Calculate affordability strictly in code (NEVER with AI, NEVER saved as an expense)
    const result = runAffordCheckForUser(req.user.id, item, price);
    const spokenText = buildSpokenAffordReply(result, replyLang);

    // 4) Speak the code-computed answer via bulbul:v4-flash (if supported for replyLang)
    const ttsConfig = resolveTtsConfig(replyLang);
    let audioBase64 = null;
    let audioMimeType = "audio/mpeg";
    let ttsError = null;

    if (!ttsConfig.supported) {
      ttsError = ttsConfig.reason;
    } else {
      try {
        const ttsResponse = await client.textToSpeech.convert({
          text: spokenText,
          language_code: ttsConfig.languageCode,
          model: "bulbul:v4-flash",
          speaker: ttsConfig.speaker,
          output_audio_codec: "mp3",
          enable_preprocessing: true,
          pace: 1.0,
        });
        audioBase64 = ttsResponse.audios?.[0] || null;
        if (!audioBase64) {
          ttsError = `Audio unavailable for ${getLanguageName(replyLang)}. Showing text answer instead.`;
        }
      } catch (err) {
        ttsError = `Audio unavailable for ${getLanguageName(replyLang)}: ${formatErrorMessage(err)}`;
      }
    }

    res.json({
      source: "voice",
      needsPrice: false,
      transcript,
      languageCode: replyLang,
      result,
      spokenText,
      audioBase64,
      audioMimeType,
      ttsError,
    });
  } catch (error) {
    console.error("POST /api/afford/voice error:", error);
    const status = error.statusCode || error.status || 500;
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: formatErrorMessage(error),
    });
  }
});

// ---- Fixed Bills Routes (strictly private per user, zero AI calls) ----
function buildFixedBillsResponse(userId) {
  const fixedBills = getUserFixedBills(db, userId);
  const expenses = getUserExpenses(db, userId);
  const settings = ensureUserSettings(db, userId);
  const budgetSummary = computeBudgetSummary(expenses, settings.monthlyBudget);
  const safeToSpend = Number(
    (budgetSummary.monthlyBudget - budgetSummary.totalSpent - fixedBills.unpaidBillsTotal).toFixed(2),
  );
  return {
    ...fixedBills,
    safeToSpend,
    budgetSummary,
  };
}

app.get("/api/fixed-bills", requireAuth, (req, res) => {
  try {
    res.json(buildFixedBillsResponse(req.user.id));
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/fixed-bills", requireAuth, (req, res) => {
  try {
    const bill = createUserFixedBill(db, req.user.id, req.body || {});
    res.status(201).json({ bill, ...buildFixedBillsResponse(req.user.id) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.put("/api/fixed-bills/:id", requireAuth, (req, res) => {
  try {
    const bill = updateUserFixedBill(db, req.user.id, req.params.id, req.body || {});
    const allExpenses = getUserExpenses(db, req.user.id);
    res.json({ bill, allExpenses, ...buildFixedBillsResponse(req.user.id) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/fixed-bills/:id/undo-payment", requireAuth, (req, res) => {
  try {
    const result = undoFixedBillPayment(db, req.user.id, req.params.id);
    const allExpenses = getUserExpenses(db, req.user.id);
    res.json({ ...result, allExpenses, ...buildFixedBillsResponse(req.user.id) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/fixed-bills/:id/sync-mismatch", requireAuth, (req, res) => {
  try {
    const result = syncFixedBillMismatch(db, req.user.id, req.params.id);
    const allExpenses = getUserExpenses(db, req.user.id);
    res.json({ ...result, allExpenses, ...buildFixedBillsResponse(req.user.id) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.delete("/api/fixed-bills/:id", requireAuth, (req, res) => {
  try {
    deleteUserFixedBill(db, req.user.id, req.params.id);
    res.json({ ok: true, ...buildFixedBillsResponse(req.user.id) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/fixed-bills/:id/mark-paid", requireAuth, (req, res) => {
  try {
    const result = markFixedBillPaid(db, req.user.id, req.params.id);
    const expenses = getUserExpenses(db, req.user.id);
    res.status(result.alreadyPaid ? 200 : 201).json({
      ...result,
      allExpenses: expenses,
      ...buildFixedBillsResponse(req.user.id),
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

// ---- Savings Goals Routes (strictly private per user, zero Sarvam calls, never expenses) ----
app.get("/api/goals", requireAuth, (req, res) => {
  try {
    res.json({ goals: getUserGoals(db, req.user.id) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/goals", requireAuth, (req, res) => {
  try {
    const goal = createUserGoal(db, req.user.id, req.body || {});
    res.status(201).json({ goal, goals: getUserGoals(db, req.user.id) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.put("/api/goals/:id", requireAuth, (req, res) => {
  try {
    const goal = updateUserGoal(db, req.user.id, req.params.id, req.body || {});
    res.json({ goal, goals: getUserGoals(db, req.user.id) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.delete("/api/goals/:id", requireAuth, (req, res) => {
  try {
    deleteUserGoal(db, req.user.id, req.params.id);
    res.json({ ok: true, goals: getUserGoals(db, req.user.id) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/goals/:id/transactions", requireAuth, (req, res) => {
  try {
    const goal = recordGoalTransaction(db, req.user.id, req.params.id, req.body || {});
    res.status(201).json({ goal, goals: getUserGoals(db, req.user.id) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: formatErrorMessage(error) });
  }
});

// Check-in Settings & Web Push routes (VAPID private key stays strictly on the server)
app.get("/api/push/public-key", requireAuth, (_req, res) => {
  const publicKey = pushService.getPublicKey();
  if (!publicKey) {
    return res.status(503).json({ error: "Web Push is still initializing." });
  }
  res.json({ publicKey });
});

app.get("/api/settings", requireAuth, (req, res) => {
  try {
    const settings = pushService.getSettings(req.user.id);
    const expenses = getUserExpenses(db, req.user.id);
    const subs = pushService.getSubscriptions(req.user.id);
    const checkinSummary = computeCheckinSummary(
      expenses,
      settings.dailyLimit,
      new Date(),
      settings.weeklyLimit,
    );
    res.json({
      settings,
      checkinSummary,
      subscriptionCount: subs.length,
    });
  } catch (error) {
    console.error("GET /api/settings error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.put("/api/settings", requireAuth, (req, res) => {
  try {
    const body = req.body || {};
    const current = pushService.getSettings(req.user.id);

    const hasDaily = body.dailyLimit !== undefined;
    const hasWeekly = body.weeklyLimit !== undefined;
    if (hasDaily || hasWeekly) {
      const nextDaily = hasDaily ? Number(body.dailyLimit) : Number(current.dailyLimit);
      const nextWeekly = hasWeekly ? Number(body.weeklyLimit) : Number(current.weeklyLimit);

      if (!Number.isFinite(nextDaily) || nextDaily < 50 || nextDaily > 100000) {
        return res.status(400).json({
          error: "Daily limit must be between ₹50 and ₹1,00,000.",
        });
      }
      const roundedDaily = Math.round(nextDaily);
      const minWeekly = roundedDaily;
      const maxWeekly = roundedDaily * 7;

      if (!Number.isFinite(nextWeekly) || nextWeekly < minWeekly || nextWeekly > maxWeekly) {
        const fmt = (n) =>
          new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            maximumFractionDigits: 0,
          }).format(n);
        return res.status(400).json({
          error: `Enter ${fmt(minWeekly)} to ${fmt(maxWeekly)} for the weekly limit (daily limit to 7 × daily limit).`,
        });
      }

      body.dailyLimit = roundedDaily;
      body.weeklyLimit = Math.round(nextWeekly);
    }

    const settings = pushService.updateSettings(req.user.id, body);
    const expenses = getUserExpenses(db, req.user.id);
    const checkinSummary = computeCheckinSummary(
      expenses,
      settings.dailyLimit,
      new Date(),
      settings.weeklyLimit,
    );
    res.json({ settings, checkinSummary });
  } catch (error) {
    console.error("PUT /api/settings error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/checkin/complete", requireAuth, (req, res) => {
  try {
    const { settings, alreadyCheckedIn } = pushService.markDailyCheckinDone(req.user.id);
    const expenses = getUserExpenses(db, req.user.id);
    const checkinSummary = computeCheckinSummary(
      expenses,
      settings.dailyLimit,
      new Date(),
      settings.weeklyLimit,
    );
    res.json({ settings, checkinSummary, alreadyCheckedIn });
  } catch (error) {
    console.error("POST /api/checkin/complete error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/push/subscribe", requireAuth, (req, res) => {
  try {
    const subscription = req.body?.subscription || req.body;
    const result = pushService.saveSubscription(req.user.id, subscription);
    res.status(201).json({ ok: true, subscriptionCount: result.count });
  } catch (error) {
    const status = error.statusCode || 500;
    res.status(status).json({ error: formatErrorMessage(error) });
  }
});

app.delete("/api/push/subscribe", requireAuth, (req, res) => {
  try {
    const endpoint = req.body?.endpoint;
    const result = pushService.removeSubscription(req.user.id, endpoint);
    res.json({ ok: true, subscriptionCount: result.count });
  } catch (error) {
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/push/test", requireAuth, async (req, res) => {
  try {
    const endpoint = req.body?.endpoint || null;
    const result = await pushService.sendTestReminder(req.user.id, endpoint);
    res.json(result);
  } catch (error) {
    console.error("POST /api/push/test error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

// Return JSON 404 for unknown /api routes so the SPA fallback never masks API errors
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "API route not found." });
});

// Serve built frontend (single Render web service) when frontend/dist exists
const FRONTEND_DIST = path.resolve(__dirname, "../frontend/dist");
if (fsSync.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));
  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
    res.sendFile(path.join(FRONTEND_DIST, "index.html"));
  });
}

// Express 5 error handler (catches multer size/type errors, etc.)
app.use((err, req, res, _next) => {
  if (req?.file?.path) {
    safeUnlink(req.file.path);
  }
  if (err instanceof multer.MulterError) {
    const msg =
      err.code === "LIMIT_FILE_SIZE"
        ? "File is too large. Maximum size is 10 MB."
        : `Upload error: ${err.message}`;
    return res.status(400).json({ error: msg });
  }
  if (err?.statusCode === 400) {
    return res.status(400).json({ error: err.message });
  }
  console.error("Unhandled middleware error:", err);
  res.status(500).json({ error: formatErrorMessage(err) });
});

fs.mkdir(DATA_DIR, { recursive: true })
  .then(async () => {
    await pushService.initVapid();
    pushService.startScheduler();
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`DhanaMitra server running on port ${PORT}`);
      const hasKey = Boolean(
        process.env.SARVAM_API_KEY?.trim() &&
          process.env.SARVAM_API_KEY.trim() !== "your_sarvam_api_key_here",
      );
      if (!hasKey) {
        console.warn("Warning: SARVAM_API_KEY is not configured in backend/.env");
      }
    });
  })
  .catch((err) => {
    console.error("Failed to initialize data directory:", err);
    process.exit(1);
  });
