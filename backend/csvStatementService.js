import { parseIndianBillDate } from "./receiptService.js";

/**
 * RFC-4180-friendly CSV parser (no external deps, runs purely in memory).
 */
export function parseCsvRows(csvText) {
  const text = String(csvText || "").replace(/^\uFEFF/, ""); // strip UTF-8 BOM
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      field = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c !== "")) rows.push(row);

  return rows;
}

/**
 * Strips UPI IDs, bank account numbers, masked card numbers, and long numeric
 * transaction references from bank statement descriptions.
 */
export function sanitizeStatementDescription(raw) {
  let s = String(raw || "");

  // Remove UPI handles (e.g. user@okaxis, 9876543210@ybl, merchant.pay@icici)
  s = s.replace(/\b[a-zA-Z0-9._-]+@[a-zA-Z][a-zA-Z0-9.-]*\b/g, " ");

  // Remove labeled account/card/ref fragments (e.g. "A/C No 1234567890", "Acct: XX1234", "UTR 123456789012")
  s = s.replace(
    /\b(?:a\/c|acct|account|acc|card|utr|rrn|ref|txnid|txn)\s*(?:no\.?|num\.?|number|#|:|-)?\s*[xX*#]*[a-zA-Z0-9-]{4,}\b/gi,
    " ",
  );

  // Remove masked numbers like XXXX1234, ****5678, XX987654
  s = s.replace(/\b[xX*]{2,}[0-9]{2,}\b/g, " ");

  // Remove standalone long numeric IDs (8+ digits: account numbers, phone numbers, UTRs)
  s = s.replace(/\b\d{8,}\b/g, " ");

  // Clean up bank slash/dash/pipe separators and redundant spaces
  s = s
    .replace(/[|/\\]+/g, " ")
    .replace(/[-_]{2,}/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s.,;:-]+|[\s.,;:-]+$/g, "")
    .trim();

  return s.slice(0, 80) || "Bank Debit";
}

/**
 * Parses a debit column cell into a positive number, or null if blank / non-debit / zero.
 */
export function parseDebitAmount(raw) {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s) return null;

  // Reject explicit credit markers like "100 CR"
  if (/\bcr\b/i.test(s)) return null;

  // Remove currency symbols, "DR" suffix, commas, and spaces
  s = s
    .replace(/(?:₹|rs\.?|inr)/gi, "")
    .replace(/\bdr\b/gi, "")
    .replace(/,/g, "")
    .replace(/\s+/g, "")
    .trim();

  // Remove optional leading minus if statement encodes debits negatively (not credits)
  if (s.startsWith("-")) {
    s = s.slice(1);
  }
  if (!s || !/^\d+(?:\.\d{1,2})?$/.test(s)) return null;

  const num = Number(s);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Number(num.toFixed(2));
}

const CATEGORY_RULES = [
  ["Food & Dining", /\b(swiggy|zomato|biryani|restaurant|cafe|coffee|tea|chai|hotel|bakery|dominos|pizza|burger|kfc|mcdonald|dining)\b/i],
  ["Groceries", /\b(dmart|d-mart|bigbasket|blinkit|zepto|instamart|supermarket|grocery|groceries|kirana|reliance smart|more retail|vegetables|fruits|milk)\b/i],
  ["Transport", /\b(uber|ola|rapido|metro|irctc|petrol|diesel|fuel|hpcl|bpcl|iocl|shell|fastag|parking|auto|cab|bus|train)\b/i],
  ["Bills & Utilities", /\b(electricity|tsspdcl|bescom|msedcl|water bill|gas bill|lpg|indane|hp gas|bharat gas|airtel|jio|vodafone|vi\b|bsnl|broadband|wifi|wi-fi|act fibernet|recharge|rent|maintenance|emi|insurance)\b/i],
  ["Health", /\b(apollo|medplus|pharmacy|medical|hospital|clinic|doctor|diagnostic|lab|health|1mg|pharmeasy|netmeds)\b/i],
  ["Shopping", /\b(amazon|flipkart|myntra|ajio|meesho|nykaa|decathlon|westside|zudio|mall|shopping|apparel|electronics|croma)\b/i],
  ["Entertainment", /\b(netflix|prime video|hotstar|disney|spotify|youtube|bookmyshow|pvr|inox|cinema|movie|game|gaming)\b/i],
  ["Travel", /\b(makemytrip|goibibo|cleartrip|indigo|air india|vistara|flight|airline|booking\.com|oyo|redbus|resort)\b/i],
  ["Education", /\b(school|college|tuition|course|udemy|coursera|books|stationery|exam|fee|education)\b/i],
];

export function guessCategoryFromDescription(description) {
  const s = String(description || "");
  for (const [category, regex] of CATEGORY_RULES) {
    if (regex.test(s)) return category;
  }
  return "Other";
}

export function suggestColumnMapping(headers = []) {
  const findIdx = (patterns) =>
    headers.findIndex((h) => patterns.some((re) => re.test(String(h || "").trim())));

  const date = findIdx([/date/i, /txn\s*dt/i, /value\s*dt/i]);
  const description = findIdx([/desc/i, /narration/i, /particular/i, /remark/i, /merchant/i, /detail/i]);
  const debit = findIdx([/debit/i, /withdrawal/i, /dr\s*amt/i, /\bdr\b/i, /paid\s*out/i, /spent/i, /amount/i]);

  return {
    date: date >= 0 ? date : 0,
    description: description >= 0 ? description : Math.min(1, Math.max(0, headers.length - 1)),
    debit: debit >= 0 ? debit : Math.min(2, Math.max(0, headers.length - 1)),
  };
}

function getTodayIstYmd() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * Parses mapped CSV rows into debit-only preview items with sanitized descriptions,
 * Indian DD/MM/YYYY date parsing, category suggestions, and duplicate flags
 * (against both existing expenses and earlier rows in the same CSV).
 */
export function parseStatementDebits({
  rows,
  dateCol,
  descriptionCol,
  debitCol,
  existingExpenses = [],
  todayIst = getTodayIstYmd(),
}) {
  if (!Array.isArray(rows) || rows.length < 2) {
    return { items: [], skippedCreditsOrEmpty: 0, skippedInvalidDates: 0 };
  }

  const dataRows = rows.slice(1);
  const items = [];
  const seenInCsv = [];
  let skippedCreditsOrEmpty = 0;
  let skippedInvalidDates = 0;

  for (let i = 0; i < dataRows.length; i++) {
    const r = dataRows[i];
    const amount = parseDebitAmount(r[debitCol]);
    if (amount === null) {
      skippedCreditsOrEmpty++;
      continue;
    }

    const rawDate = r[dateCol];
    const date = parseIndianBillDate(rawDate);
    if (!date || date > todayIst) {
      skippedInvalidDates++;
      continue;
    }

    const merchant = sanitizeStatementDescription(r[descriptionCol]);
    const category = guessCategoryFromDescription(merchant);
    const normMerch = merchant.toLowerCase().replace(/[^a-z0-9]/g, "");

    const matchedExisting = existingExpenses.find((exp) => {
      const expAmt = Number(exp.amount) || 0;
      if (Math.abs(expAmt - amount) > 0.01) return false;
      if (exp.date === date) return true;
      const expMerch = String(exp.merchant || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      if (normMerch && expMerch && (expMerch.includes(normMerch) || normMerch.includes(expMerch))) {
        const diffDays = Math.abs(
          (new Date(`${date}T00:00:00Z`) - new Date(`${exp.date}T00:00:00Z`)) / 86400000,
        );
        return diffDays <= 1;
      }
      return false;
    });

    const matchedCsv = seenInCsv.find((prev) => prev.date === date && Math.abs(prev.amount - amount) <= 0.01);
    const isDuplicate = Boolean(matchedExisting || matchedCsv);
    const duplicateReason = matchedExisting
      ? `Matches saved expense: ${matchedExisting.merchant} (${matchedExisting.date})`
      : matchedCsv
        ? `Duplicate row inside this CSV (${matchedCsv.merchant})`
        : null;

    const item = {
      rowIndex: i + 1,
      date,
      merchant,
      category,
      amount,
      isPrivate: false,
      selected: !isDuplicate,
      isDuplicate,
      duplicateReason,
    };

    items.push(item);
    seenInCsv.push(item);
  }

  return { items, skippedCreditsOrEmpty, skippedInvalidDates };
}
