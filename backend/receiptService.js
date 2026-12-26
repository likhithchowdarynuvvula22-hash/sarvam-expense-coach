import fs from "node:fs";

export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_PDF_PAGES = 2;
export const LOW_CONFIDENCE_THRESHOLD = 0.75;

export const ALLOWED_RECEIPT_MIME = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
]);

export const ALLOWED_RECEIPT_EXT = new Set([".jpg", ".jpeg", ".png", ".pdf"]);

export const ALLOWED_CATEGORIES = [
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

export const RECEIPT_SCHEMA = JSON.stringify({
  type: "object",
  properties: {
    amount: {
      type: ["number", "null"],
      description:
        "ONLY the final payable grand total / net amount payable in INR. Do NOT return subtotal, tax/GST, discount, cash given/tendered, or change returned. Return null if not clearly visible.",
    },
    merchant: {
      type: ["string", "null"],
      description:
        "Merchant, store, restaurant, or vendor name printed on the bill. Return null if not clearly visible.",
    },
    date: {
      type: ["string", "null"],
      description:
        "Bill/invoice date in Indian format DD/MM/YYYY (day first, e.g. 26/12/2026). Return null if not clearly visible.",
    },
    category: {
      type: ["string", "null"],
      enum: [...ALLOWED_CATEGORIES, null],
      description:
        "Best matching expense category from the list, or null if unclear.",
    },
  },
});

export const RECEIPT_INSTRUCTIONS = [
  "Extract the expense details from this Indian receipt or bill.",
  "AMOUNT RULE: Extract ONLY the final payable grand total (net payable amount). NEVER use subtotal, taxable value, CGST/SGST/IGST, discount, cash given/tendered, balance, or change returned.",
  "DATE RULE: Indian bills use DD/MM/YYYY (day first). Return the date exactly as DD/MM/YYYY (for example 05/03/2026 for 5 March 2026).",
  "NEVER GUESS: If amount, merchant, date, or category is missing, illegible, or ambiguous, return null.",
].join(" ");

/**
 * Counts pages in a PDF buffer without external native dependencies.
 * Matches `/Type /Page` (excluding `/Type /Pages`) and falls back to `/Count N`.
 */
export function countPdfPages(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) return 0;
  // Verify %PDF- header
  if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
    return 0;
  }

  const content = buffer.toString("latin1");
  const pageMatches = content.match(/\/Type\s*\/Page(?![sA-Za-z0-9])/g);
  if (pageMatches && pageMatches.length > 0) {
    return pageMatches.length;
  }

  const countMatches = [...content.matchAll(/\/Count\s+(\d+)/g)];
  if (countMatches.length > 0) {
    return Math.max(...countMatches.map((m) => Number(m[1]) || 0));
  }

  return 0;
}

/**
 * Parses Indian DD/MM/YYYY (or DD-MM-YYYY, DD.MM.YYYY, ISO YYYY-MM-DD) strictly day-first.
 * Returns normalized YYYY-MM-DD or null if missing/invalid.
 */
export function parseIndianBillDate(raw) {
  if (!raw || typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s) return null;

  let day;
  let month;
  let year;

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (strictly Indian day-first!)
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (dmy) {
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    year = Number(dmy[3]);
    if (year < 100) year += 2000;
  } else {
    // ISO YYYY-MM-DD
    const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!iso) return null;
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  }

  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function normalizeExtractedReceipt(rawResult = {}, rawAnnotations = {}) {
  const rawAmt = rawResult?.amount;
  let amount = null;
  if (rawAmt !== null && rawAmt !== undefined && rawAmt !== "") {
    const num =
      typeof rawAmt === "string"
        ? Number(rawAmt.replace(/[^\d.]/g, ""))
        : Number(rawAmt);
    if (Number.isFinite(num) && num > 0) {
      amount = Number(num.toFixed(2));
    }
  }

  const merchant =
    typeof rawResult?.merchant === "string" && rawResult.merchant.trim()
      ? rawResult.merchant.trim().slice(0, 80)
      : null;

  const date = parseIndianBillDate(rawResult?.date);

  const matchedCategory = ALLOWED_CATEGORIES.find(
    (cat) => cat.toLowerCase() === String(rawResult?.category || "").trim().toLowerCase(),
  );
  const category = matchedCategory || null;

  const extractConfidence = (field) => {
    const entry = rawAnnotations?.[field];
    const conf = typeof entry === "number" ? entry : entry?.confidence;
    return typeof conf === "number" && Number.isFinite(conf)
      ? Number(Math.max(0, Math.min(1, conf)).toFixed(2))
      : null;
  };

  const fieldConfidence = {
    amount: extractConfidence("amount"),
    merchant: extractConfidence("merchant"),
    date: extractConfidence("date"),
    category: extractConfidence("category"),
  };

  const missingFields = [];
  if (amount === null) missingFields.push("amount");
  if (merchant === null) missingFields.push("merchant");
  if (date === null) missingFields.push("date");
  if (category === null) missingFields.push("category");

  const lowConfidenceFields = Object.entries(fieldConfidence)
    .filter(
      ([field, conf]) =>
        conf !== null &&
        conf < LOW_CONFIDENCE_THRESHOLD &&
        !missingFields.includes(field),
    )
    .map(([field]) => field);

  return {
    extracted: { amount, merchant, date, category },
    fieldConfidence,
    missingFields,
    lowConfidenceFields,
  };
}

function dayDiff(ymdA, ymdB) {
  if (!ymdA || !ymdB) return Infinity;
  const a = new Date(`${ymdA}T00:00:00Z`).getTime();
  const b = new Date(`${ymdB}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return Infinity;
  return Math.abs(Math.round((a - b) / 86_400_000));
}

export function findPossibleDuplicates(extracted, existingExpenses = []) {
  if (extracted?.amount === null || extracted?.amount === undefined) return [];
  const amt = Number(extracted.amount);
  const merchantLower = (extracted.merchant || "").trim().toLowerCase();

  return existingExpenses
    .filter((item) => {
      const itemAmt = Number(item.amount);
      if (!Number.isFinite(itemAmt) || Math.abs(itemAmt - amt) > 0.01) return false;

      const sameDate = extracted.date && item.date === extracted.date;
      const nearDate = extracted.date ? dayDiff(extracted.date, item.date) <= 1 : false;
      const itemMerchant = String(item.merchant || "").trim().toLowerCase();
      const sameMerchant =
        merchantLower &&
        itemMerchant &&
        (itemMerchant.includes(merchantLower) || merchantLower.includes(itemMerchant));

      return sameDate || (nearDate && sameMerchant);
    })
    .slice(0, 3)
    .map((item) => ({
      id: item.id,
      amount: item.amount,
      merchant: item.merchant,
      category: item.category,
      date: item.date,
    }));
}

/**
 * Simple in-memory per-IP sliding-window rate limiter.
 */
export function createRateLimiter({ maxRequests = 6, windowMs = 60_000 } = {}) {
  const hits = new Map();

  return function receiptRateLimit(req, res, next) {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((ts) => now - ts < windowMs);

    if (recent.length >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
      res.set("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        error: `Too many receipt scans. Please wait ${retryAfterSec} seconds before trying again.`,
      });
    }

    recent.push(now);
    hits.set(ip, recent);
    next();
  };
}

/**
 * Calls Sarvam Document AI extract job asynchronously and polls until terminal status.
 */
export async function runDocAiReceiptExtract({
  docAiClient,
  filePath,
  filename,
  contentType,
  language = undefined,
  pollIntervalMs = 1500,
  maxWaitMs = 45_000,
}) {
  const startResponse = await docAiClient.extract({
    file: [
      {
        data: fs.createReadStream(filePath),
        filename,
        contentType,
      },
    ],
    schema: RECEIPT_SCHEMA,
    instructions: RECEIPT_INSTRUCTIONS,
    output_format: "json",
    mode: "basic",
    auto_orient: true,
    ...(language && language !== "unknown" ? { language } : {}),
  });

  const jobId = startResponse?.job_id;
  if (!jobId) {
    throw new Error("Sarvam Document AI did not return a job_id.");
  }

  const deadline = Date.now() + maxWaitMs;
  let status = String(startResponse?.status || "pending").toLowerCase();

  while (!["completed", "partially_completed", "failed", "rejected"].includes(status)) {
    if (Date.now() > deadline) {
      throw new Error("Receipt scan timed out. Please try a clearer image or smaller PDF.");
    }
    await new Promise((r) => setTimeout(r, pollIntervalMs));
    const statusRes = await docAiClient.getStatus(jobId);
    status = String(statusRes?.status || "").toLowerCase();
  }

  if (status === "failed" || status === "rejected") {
    throw new Error(`Sarvam Document AI could not read this bill (status: ${status}).`);
  }

  const results = await docAiClient.getResults(jobId, { format: "json" });
  return {
    jobId,
    status,
    result: results?.result || {},
    annotations: results?.annotations || {},
  };
}
