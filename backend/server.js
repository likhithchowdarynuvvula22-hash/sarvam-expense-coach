import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import multer from "multer";
import { SarvamAIClient } from "sarvamai";
import { computeCheckinSummary, createPushService } from "./pushService.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 5000;
const MONTHLY_BUDGET = Number(process.env.MONTHLY_BUDGET) || 25000;
const DATA_DIR = path.join(__dirname, "data");
const EXPENSES_FILE = path.join(DATA_DIR, "expenses.json");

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

async function ensureExpensesFile() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(EXPENSES_FILE);
  } catch {
    await fs.writeFile(EXPENSES_FILE, "[]\n", "utf8");
  }
}

async function readExpenses() {
  await ensureExpensesFile();
  const raw = await fs.readFile(EXPENSES_FILE, "utf8");
  if (!raw.trim()) return [];
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [];
}

async function writeExpenses(expenses) {
  await ensureExpensesFile();
  await fs.writeFile(EXPENSES_FILE, `${JSON.stringify(expenses, null, 2)}\n`, "utf8");
}

const pushService = createPushService({
  dataDir: DATA_DIR,
  readExpenses,
});

function getTodayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function computeBudgetSummary(expenses) {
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
  const remainingBudget = Number((MONTHLY_BUDGET - totalSpent).toFixed(2));
  const percentUsed =
    MONTHLY_BUDGET > 0
      ? Number(Math.min(100, (totalSpent / MONTHLY_BUDGET) * 100).toFixed(1))
      : 0;

  return {
    monthlyBudget: MONTHLY_BUDGET,
    totalSpent,
    remainingBudget,
    percentUsed,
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
    monthlyBudget: MONTHLY_BUDGET,
  });
});

app.get("/api/expenses", async (_req, res) => {
  try {
    const expenses = await readExpenses();
    const sorted = [...expenses].sort((a, b) =>
      String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date)),
    );
    const budgetSummary = computeBudgetSummary(sorted);

    res.json({
      expenses: sorted,
      categoryTotals: budgetSummary.categoryTotals,
      totalSpent: budgetSummary.totalSpent,
      monthlyBudget: budgetSummary.monthlyBudget,
      remainingBudget: budgetSummary.remainingBudget,
      percentUsed: budgetSummary.percentUsed,
      count: budgetSummary.count,
    });
  } catch (error) {
    console.error("GET /api/expenses error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.delete("/api/expenses/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const expenses = await readExpenses();
    const filtered = expenses.filter((item) => item.id !== id);

    if (filtered.length === expenses.length) {
      return res.status(404).json({ error: "Expense not found" });
    }

    await writeExpenses(filtered);
    const sorted = [...filtered].sort((a, b) =>
      String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date)),
    );
    const budgetSummary = computeBudgetSummary(sorted);

    res.json({
      deletedId: id,
      expenses: sorted,
      budgetSummary,
    });
  } catch (error) {
    console.error("DELETE /api/expenses/:id error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/expense/voice", upload.any(), async (req, res) => {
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
    const existingExpenses = await readExpenses();
    const currentBudget = computeBudgetSummary(existingExpenses);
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

    // 3) Save transaction to local JSON store (data/expenses.json)
    const newExpense = {
      id: crypto.randomUUID(),
      ...parsed,
      transcript,
      languageCode: replyLang,
      createdAt: new Date().toISOString(),
    };

    const updatedExpenses = [newExpense, ...existingExpenses];
    await writeExpenses(updatedExpenses);
    const updatedBudgetSummary = computeBudgetSummary(updatedExpenses);

    // Remember detected language on server so Auto-mode greetings & push reminders match
    if (replyLang && replyLang !== "unknown") {
      pushService.setLastDetectedLanguage(replyLang).catch(() => {});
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

// Check-in Settings & Web Push routes (VAPID private key stays strictly on the server)
app.get("/api/push/public-key", (_req, res) => {
  const publicKey = pushService.getPublicKey();
  if (!publicKey) {
    return res.status(503).json({ error: "Web Push is still initializing." });
  }
  res.json({ publicKey });
});

app.get("/api/settings", async (_req, res) => {
  try {
    const [settings, expenses, subs] = await Promise.all([
      pushService.getSettings(),
      readExpenses(),
      pushService.getSubscriptions(),
    ]);
    const checkinSummary = computeCheckinSummary(expenses, settings.dailyLimit);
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

app.put("/api/settings", async (req, res) => {
  try {
    const settings = await pushService.updateSettings(req.body || {});
    const expenses = await readExpenses();
    const checkinSummary = computeCheckinSummary(expenses, settings.dailyLimit);
    res.json({ settings, checkinSummary });
  } catch (error) {
    console.error("PUT /api/settings error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/checkin/complete", async (_req, res) => {
  try {
    const { settings, alreadyCheckedIn } = await pushService.markDailyCheckinDone();
    const expenses = await readExpenses();
    const checkinSummary = computeCheckinSummary(expenses, settings.dailyLimit);
    res.json({ settings, checkinSummary, alreadyCheckedIn });
  } catch (error) {
    console.error("POST /api/checkin/complete error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/push/subscribe", async (req, res) => {
  try {
    const subscription = req.body?.subscription || req.body;
    const result = await pushService.saveSubscription(subscription);
    res.status(201).json({ ok: true, subscriptionCount: result.count });
  } catch (error) {
    const status = error.statusCode || 500;
    res.status(status).json({ error: formatErrorMessage(error) });
  }
});

app.delete("/api/push/subscribe", async (req, res) => {
  try {
    const endpoint = req.body?.endpoint;
    const result = await pushService.removeSubscription(endpoint);
    res.json({ ok: true, subscriptionCount: result.count });
  } catch (error) {
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

app.post("/api/push/test", async (req, res) => {
  try {
    const endpoint = req.body?.endpoint || null;
    const result = await pushService.sendTestReminder(endpoint);
    res.json(result);
  } catch (error) {
    console.error("POST /api/push/test error:", error);
    res.status(500).json({ error: formatErrorMessage(error) });
  }
});

// Express 5 error handler (catches multer size limit errors, etc.)
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: `Audio upload error: ${err.message}` });
  }
  console.error("Unhandled middleware error:", err);
  res.status(500).json({ error: formatErrorMessage(err) });
});

ensureExpensesFile()
  .then(async () => {
    await pushService.initVapid();
    pushService.startScheduler();
    app.listen(PORT, () => {
      console.log(`DhanaMitra backend running at http://localhost:${PORT}`);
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
