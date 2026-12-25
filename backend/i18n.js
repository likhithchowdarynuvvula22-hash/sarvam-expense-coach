const IST_TIMEZONE = "Asia/Kolkata";

const SUPPORTED_UI_LANGS = new Set([
  "en-IN",
  "te-IN",
  "hi-IN",
  "ta-IN",
  "kn-IN",
  "ml-IN",
]);

const istHourFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIMEZONE,
  hour: "2-digit",
  hour12: false,
});

function formatINR(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

/**
 * Returns IST time-of-day bucket:
 * - morning:   05:00–11:59
 * - afternoon: 12:00–16:59
 * - evening:   17:00–21:59  (includes 9 PM!)
 * - night:     22:00–04:59
 */
export function getIstDayPart(date = new Date()) {
  const h = Number(istHourFmt.format(date)) % 24;
  if (h >= 5 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 22) return "evening";
  return "night";
}

export function resolveUiLanguage(preferredLanguage = "unknown", lastDetectedLanguage = null) {
  if (preferredLanguage && preferredLanguage !== "unknown" && SUPPORTED_UI_LANGS.has(preferredLanguage)) {
    return preferredLanguage;
  }
  if (lastDetectedLanguage && SUPPORTED_UI_LANGS.has(lastDetectedLanguage)) {
    return lastDetectedLanguage;
  }
  return "en-IN";
}

const GREETINGS = {
  "en-IN": {
    morning: "Good morning",
    afternoon: "Good afternoon",
    evening: "Good evening",
    night: "Good night",
  },
  "te-IN": {
    morning: "శుభోదయం",
    afternoon: "శుభ మధ్యాహ్నం",
    evening: "శుభ సాయంత్రం",
    night: "శుభరాత్రి",
  },
  "hi-IN": {
    morning: "सुप्रभात",
    afternoon: "शुभ दोपहर",
    evening: "शुभ संध्या",
    night: "शुभ रात्रि",
  },
  "ta-IN": {
    morning: "காலை வணக்கம்",
    afternoon: "மதிய வணக்கம்",
    evening: "மாலை வணக்கம்",
    night: "இனிய இரவு",
  },
  "kn-IN": {
    morning: "ಶುಭೋದಯ",
    afternoon: "ಶುಭ ಮಧ್ಯಾಹ್ನ",
    evening: "ಶುಭ ಸಂಜೆ",
    night: "ಶುಭ ರಾತ್ರಿ",
  },
  "ml-IN": {
    morning: "സുപ്രഭാതം",
    afternoon: "ശുഭ ഉച്ച",
    evening: "ശുഭ സായാഹ്നം",
    night: "ശുഭരാത്രി",
  },
};

export function getGreeting(lang, date = new Date(), dayPartOverride = null) {
  const safeLang = SUPPORTED_UI_LANGS.has(lang) ? lang : "en-IN";
  const part = dayPartOverride || getIstDayPart(date);
  return GREETINGS[safeLang][part];
}

export function formatDailyPushBody(lang, { todayEveryday, todaySaved }, date = new Date()) {
  const safeLang = SUPPORTED_UI_LANGS.has(lang) ? lang : "en-IN";
  const greeting = getGreeting(safeLang, date);
  const spent = formatINR(todayEveryday);
  const diff = formatINR(Math.abs(todaySaved));
  const under = todaySaved >= 0;

  if (safeLang === "te-IN") {
    return under
      ? `${greeting}! ఈరోజు మీరు ${spent} ఖర్చు చేశారు (${diff} ఆదా). ఇంకేమైనా ఖర్చు చేశారా?`
      : `${greeting}! ఈరోజు మీరు ${spent} ఖర్చు చేశారు (పరిమితి కంటే ${diff} ఎక్కువ). ఒకసారి చూసుకోండి.`;
  }
  if (safeLang === "hi-IN") {
    return under
      ? `${greeting}! आज आपने ${spent} खर्च किए (${diff} बचाए)। क्या कुछ और खर्च हुआ?`
      : `${greeting}! आज आपने ${spent} खर्च किए (सीमा से ${diff} अधिक)। कृपया चेक-इन करें।`;
  }
  if (safeLang === "ta-IN") {
    return under
      ? `${greeting}! இன்று நீங்கள் ${spent} செலவு செய்தீர்கள் (${diff} சேமிப்பு). வேறு ஏதேனும் செலவு உள்ளதா?`
      : `${greeting}! இன்று நீங்கள் ${spent} செலவு செய்தீர்கள் (வரம்பை விட ${diff} அதிகம்). சரிபார்க்கவும்.`;
  }
  if (safeLang === "kn-IN") {
    return under
      ? `${greeting}! ಇಂದು ನೀವು ${spent} ಖರ್ಚು ಮಾಡಿದ್ದೀರಿ (${diff} ಉಳಿತಾಯ). ಬೇರೆ ಏನಾದರೂ ಖರ್ಚಾಗಿದೆಯೇ?`
      : `${greeting}! ಇಂದು ನೀವು ${spent} ಖರ್ಚು ಮಾಡಿದ್ದೀರಿ (ಮಿತಿಯಿಂದ ${diff} ಹೆಚ್ಚು). ಪರಿಶೀಲಿಸಿ.`;
  }
  if (safeLang === "ml-IN") {
    return under
      ? `${greeting}! ഇന്ന് നിങ്ങൾ ${spent} ചെലവഴിച്ചു (${diff} ലാഭിച്ചു). മറ്റെന്തെങ്കിലും ചെലവുണ്ടോ?`
      : `${greeting}! ഇന്ന് നിങ്ങൾ ${spent} ചെലവഴിച്ചു (പരിധിയേക്കാൾ ${diff} കൂടുതൽ). പരിശോധിക്കൂ.`;
  }
  return under
    ? `${greeting}! You spent ${spent} today (${diff} saved). Anything else to log?`
    : `${greeting}! You spent ${spent} today (${diff} over limit). Tap to check in.`;
}

export function formatWeeklyPushBody(lang, { weekEveryday, weeklyLimit, weekDiff }, date = new Date()) {
  const safeLang = SUPPORTED_UI_LANGS.has(lang) ? lang : "en-IN";
  const greeting = getGreeting(safeLang, date);
  const spent = formatINR(weekEveryday);
  const limit = formatINR(weeklyLimit);
  const diff = formatINR(Math.abs(weekDiff));
  const under = weekDiff >= 0;

  if (safeLang === "te-IN") {
    return under
      ? `${greeting}! ఈ వారం మీరు ${limit} పరిమితిలో ${diff} ఆదా చేశారు.`
      : `${greeting}! ఈ వారం మీరు ${spent} ఖర్చు చేశారు (${diff} ఎక్కువ). వచ్చే వారం లక్ష్యం సెట్ చేయండి.`;
  }
  if (safeLang === "hi-IN") {
    return under
      ? `${greeting}! इस सप्ताह आपने ${limit} की सीमा से ${diff} बचाए।`
      : `${greeting}! इस सप्ताह आपने ${spent} खर्च किए (${diff} अधिक)। अगले सप्ताह का लक्ष्य तय करें।`;
  }
  if (safeLang === "ta-IN") {
    return under
      ? `${greeting}! இந்த வாரம் ${limit} வரம்பில் ${diff} சேமித்துள்ளீர்கள்.`
      : `${greeting}! இந்த வாரம் ${spent} செலவு செய்தீர்கள் (${diff} அதிகம்). அடுத்த வார இலக்கை அமைக்கவும்.`;
  }
  if (safeLang === "kn-IN") {
    return under
      ? `${greeting}! ಈ ವಾರ ${limit} ಮಿತಿಯಲ್ಲಿ ${diff} ಉಳಿಸಿದ್ದೀರಿ.`
      : `${greeting}! ಈ ವಾರ ${spent} ಖರ್ಚು ಮಾಡಿದ್ದೀರಿ (${diff} ಹೆಚ್ಚು). ಮುಂದಿನ ವಾರದ ಗುರಿ ನಿಗದಿಪಡಿಸಿ.`;
  }
  if (safeLang === "ml-IN") {
    return under
      ? `${greeting}! ഈ ആഴ്ച ${limit} പരിധിയിൽ ${diff} ലാഭിച്ചു.`
      : `${greeting}! ഈ ആഴ്ച ${spent} ചെലവഴിച്ചു (${diff} കൂടുതൽ). അടുത്ത ആഴ്ചത്തെ ലക്ഷ്യം നിശ്ചയിക്കൂ.`;
  }
  return under
    ? `${greeting}! Great week — you finished ${diff} under your ${limit} weekly limit.`
    : `${greeting}! Weekly review: ${spent} spent (${diff} over your ${limit} limit).`;
}

export function formatTestPushBody(lang, { todayEveryday, todaySaved, dailyLimit }, date = new Date()) {
  const safeLang = SUPPORTED_UI_LANGS.has(lang) ? lang : "en-IN";
  const greeting = getGreeting(safeLang, date);
  const spent = formatINR(todayEveryday);
  const diff = formatINR(Math.abs(todaySaved));
  const limit = formatINR(dailyLimit);
  const under = todaySaved >= 0;

  if (safeLang === "te-IN") {
    return `${greeting}! టెస్ట్ రిమైండర్: ఈరోజు ${spent} ఖర్చు (${limit} పరిమితిలో ${diff} ${under ? "ఆదా" : "ఎక్కువ"}).`;
  }
  if (safeLang === "hi-IN") {
    return `${greeting}! टेस्ट रिमाइंडर: आज ${spent} खर्च (${limit} सीमा से ${diff} ${under ? "कम" : "अधिक"})।`;
  }
  if (safeLang === "ta-IN") {
    return `${greeting}! சோதனை நினைவூட்டல்: இன்று ${spent} செலவு (${limit} வரம்பில் ${diff} ${under ? "சேமிப்பு" : "அதிகம்"}).`;
  }
  if (safeLang === "kn-IN") {
    return `${greeting}! ಪರೀಕ್ಷಾ ಜ್ಞಾಪನೆ: ಇಂದು ${spent} ಖರ್ಚು (${limit} ಮಿತಿಯಲ್ಲಿ ${diff} ${under ? "ಉಳಿತಾಯ" : "ಹೆಚ್ಚು"}).`;
  }
  if (safeLang === "ml-IN") {
    return `${greeting}! ടെസ്റ്റ് റിമൈൻഡർ: ഇന്ന് ${spent} ചെലവ് (${limit} പരിധിയിൽ ${diff} ${under ? "ലാഭം" : "കൂടുതൽ"}).`;
  }
  return `${greeting}! Test reminder: ${spent} spent today (${diff} ${under ? "under" : "over"} your ${limit} limit).`;
}
