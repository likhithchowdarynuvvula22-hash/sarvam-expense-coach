const IST_TIMEZONE = "Asia/Kolkata";

const istYmdFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Returns today's IST date string and remaining calendar days in the current
 * IST month, INCLUSIVE of today (always >= 1).
 */
export function getIstRemainingDaysInMonth(now = new Date()) {
  const ymd = istYmdFmt.format(now);
  const [year, month, day] = ymd.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    todayIst: ymd,
    lastDay,
    remainingDays: Math.max(1, lastDay - day + 1),
  };
}

function round2(n) {
  return Number((Number(n) || 0).toFixed(2));
}

function formatINR(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

/**
 * Pure deterministic affordability calculation — NO AI used for any math.
 * Unpaid bills are subtracted ONCE (safeToSpendBefore = budget - spent - unpaidBillsTotal).
 */
export function computeAffordability({
  item = "",
  price,
  monthlyBudget,
  totalSpent,
  unpaidBillsTotal,
  dailyLimit = 500,
  mainGoal = null,
  now = new Date(),
}) {
  const cleanItem = typeof item === "string" ? item.trim().slice(0, 80) : "";
  const numericPrice = round2(price);
  const budget = round2(monthlyBudget);
  const spent = round2(totalSpent);
  const unpaidBills = round2(unpaidBillsTotal);

  const safeToSpendBefore = round2(budget - spent - unpaidBills);
  const safeToSpendAfter = round2(safeToSpendBefore - numericPrice);
  const shortfall = safeToSpendAfter < 0 ? round2(Math.abs(safeToSpendAfter)) : 0;

  const { todayIst, remainingDays } = getIstRemainingDaysInMonth(now);
  const dailyBefore = safeToSpendBefore > 0 ? round2(safeToSpendBefore / remainingDays) : 0;
  const dailyAfter = safeToSpendAfter > 0 ? round2(safeToSpendAfter / remainingDays) : 0;

  const subject = cleanItem ? `"${cleanItem}" (${formatINR(numericPrice)})` : formatINR(numericPrice);
  const daysWord = remainingDays === 1 ? "day" : "days";

  let verdict = "fits";
  let verdictLabel = "Fits your budget";
  let reason = "";

  if (safeToSpendAfter < 0) {
    verdict = "doesnt_fit";
    verdictLabel = "Doesn't fit right now";
    reason =
      safeToSpendBefore < 0
        ? `Buying ${subject} puts you ${formatINR(shortfall)} short this month (you're already ${formatINR(Math.abs(safeToSpendBefore))} below zero after unpaid bills).`
        : `Buying ${subject} takes you ${formatINR(shortfall)} below zero after accounting for spent money and unpaid bills.`;
  } else if (
    (dailyLimit > 0 && dailyAfter < dailyLimit * 0.5) ||
    (safeToSpendBefore > 0 && numericPrice > safeToSpendBefore * 0.5)
  ) {
    verdict = "tight";
    verdictLabel = "Fits, but tight";
    reason = `You'd have ${formatINR(safeToSpendAfter)} safe to spend left — about ${formatINR(dailyAfter)}/day for the remaining ${remainingDays} ${daysWord} (including today).`;
  } else {
    verdict = "fits";
    verdictLabel = "Fits your budget";
    reason = `After ${subject}, you'd still have ${formatINR(safeToSpendAfter)} safe to spend — about ${formatINR(dailyAfter)}/day for the remaining ${remainingDays} ${daysWord} (including today).`;
  }

  // Only include main goal impact when real data supports it (has targetDate, remaining > 0, weeklyTarget > 0)
  let goalEffect = null;
  if (
    mainGoal &&
    Number(mainGoal.remaining) > 0 &&
    mainGoal.targetDate &&
    mainGoal.weeklyTarget !== null &&
    Number(mainGoal.weeklyTarget) > 0
  ) {
    const weeklyTarget = round2(mainGoal.weeklyTarget);
    const weeksEquivalent = round2(numericPrice / weeklyTarget);
    const shortNote =
      shortfall > 0
        ? `Covering the ${formatINR(shortfall)} shortfall from your goal would pause it by about ${round2(shortfall / weeklyTarget)} weeks.`
        : `That amount equals about ${weeksEquivalent} ${weeksEquivalent === 1 ? "week" : "weeks"} of your ${formatINR(weeklyTarget)}/week target for "${mainGoal.name}".`;

    goalEffect = {
      goalName: mainGoal.name,
      targetDate: mainGoal.targetDate,
      remaining: round2(mainGoal.remaining),
      weeklyTarget,
      weeksEquivalent,
      note: shortNote,
    };
  }

  return {
    item: cleanItem || "Item",
    price: numericPrice,
    todayIst,
    remainingDays,
    monthlyBudget: budget,
    totalSpent: spent,
    unpaidBillsTotal: unpaidBills,
    safeToSpendBefore,
    safeToSpendAfter,
    shortfall,
    dailyBefore,
    dailyAfter,
    verdict,
    verdictLabel,
    reason,
    goalEffect,
  };
}

/**
 * Builds a concise spoken answer from code-computed numbers (never AI-invented math).
 */
export function buildSpokenAffordReply(result, languageCode) {
  const item = result.item && result.item !== "Item" ? result.item : "";
  const amt = formatINR(result.price);
  const after = formatINR(Math.abs(result.safeToSpendAfter));
  const daily = formatINR(result.dailyAfter);
  const days = result.remainingDays;

  if (languageCode === "te-IN") {
    if (result.verdict === "doesnt_fit") {
      return `${item ? `${item} ` : ""}${amt} ప్రస్తుతం బడ్జెట్‌కు సరిపోదు. నెలలో ${after} తక్కువ పడుతుంది.`;
    }
    if (result.verdict === "tight") {
      return `${item ? `${item} ` : ""}${amt} సరిపోతుంది, కానీ కొంచెం టైట్. ${after} మిగులుతుంది, రోజుకు ${daily} (${days} రోజులు).`;
    }
    return `అవును, ${item ? `${item} ` : ""}${amt} సరిపోతుంది. ఇంకా ${after} మిగులుతుంది, రోజుకు ${daily} (${days} రోజులు).`;
  }

  if (languageCode === "hi-IN") {
    if (result.verdict === "doesnt_fit") {
      return `${item ? `${item} ` : ""}${amt} अभी बजट में फिट नहीं बैठता। इस महीने ${after} की कमी होगी।`;
    }
    if (result.verdict === "tight") {
      return `${item ? `${item} ` : ""}${amt} हो सकता है, लेकिन थोड़ा टाइट है। ${after} बचेंगे, यानी ${daily} प्रतिदिन (${days} दिन)।`;
    }
    return `हाँ, ${item ? `${item} ` : ""}${amt} आसानी से फिट बैठता है। ${after} बचेंगे, यानी ${daily} प्रतिदिन (${days} दिन)।`;
  }

  if (languageCode === "ta-IN") {
    if (result.verdict === "doesnt_fit") {
      return `${item ? `${item} ` : ""}${amt} இப்போது பட்ஜெட்டில் பொருந்தாது. ${after} குறைவு ஏற்படும்.`;
    }
    if (result.verdict === "tight") {
      return `${item ? `${item} ` : ""}${amt} பொருந்தும், ஆனால் கொஞ்சம் இறுக்கம். ${after} மீதம் இருக்கும், நாளுக்கு ${daily}.`;
    }
    return `ஆம், ${item ? `${item} ` : ""}${amt} பொருந்தும். ${after} மீதம் இருக்கும், நாளுக்கு ${daily}.`;
  }

  if (languageCode === "kn-IN") {
    if (result.verdict === "doesnt_fit") {
      return `${item ? `${item} ` : ""}${amt} ಸದ್ಯಕ್ಕೆ ಬಜೆಟ್‌ಗೆ ಸರಿಹೊಂದುವುದಿಲ್ಲ. ${after} ಕೊರತೆ ಆಗುತ್ತದೆ.`;
    }
    if (result.verdict === "tight") {
      return `${item ? `${item} ` : ""}${amt} ಸರಿಹೊಂದುತ್ತದೆ, ಆದರೆ ಸ್ವಲ್ಪ ಬಿಗಿ. ${after} ಉಳಿಯುತ್ತದೆ, ದಿನಕ್ಕೆ ${daily}.`;
    }
    return `ಹೌದು, ${item ? `${item} ` : ""}${amt} ಸರಿಹೊಂದುತ್ತದೆ. ${after} ಉಳಿಯುತ್ತದೆ, ದಿನಕ್ಕೆ ${daily}.`;
  }

  if (result.verdict === "doesnt_fit") {
    return `${item ? `${item} for ` : ""}${amt} doesn't fit right now — you'd be ${after} short this month.`;
  }
  if (result.verdict === "tight") {
    return `${item ? `${item} for ` : ""}${amt} fits, though it's tight. You'd have ${after} left, about ${daily} per day for ${days} days.`;
  }
  return `Yes, ${item ? `${item} for ` : ""}${amt} fits. You'd have ${after} left, about ${daily} per day for ${days} days.`;
}

/**
 * Extracts ONLY { item, price } from a voice transcript using Sarvam 105B.
 * Never guesses a price — returns price: null when unclear.
 */
export async function parseAffordQuestionWithLlm(client, transcript, extractJsonObject) {
  const response = await client.chat.completions({
    model: "sarvam-105b",
    reasoning_effort: null,
    temperature: 0,
    max_tokens: 150,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: [
          "Extract ONLY the item name and price in INR from the user's 'Can I afford this?' question.",
          "Return STRICT JSON ONLY: { \"item\": string, \"price\": number | null }.",
          "IMPORTANT: If the price is missing, vague, or unclear, return \"price\": null. NEVER guess a price.",
        ].join("\n"),
      },
      { role: "user", content: transcript },
    ],
  });

  const content = response.choices?.[0]?.message?.content || "";
  const raw = extractJsonObject(content);
  const item = typeof raw.item === "string" ? raw.item.trim().slice(0, 80) : "";
  const parsedPrice = raw.price === null || raw.price === undefined || raw.price === "" ? NaN : Number(raw.price);
  const price = Number.isFinite(parsedPrice) && parsedPrice > 0 ? round2(parsedPrice) : null;
  return { item, price };
}
