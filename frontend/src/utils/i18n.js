import { formatINR } from "./formatters";

const IST_TIMEZONE = "Asia/Kolkata";

export const SUPPORTED_UI_LANGS = new Set([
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

/**
 * IST time-of-day bucket:
 * - morning:   05:00–11:59
 * - afternoon: 12:00–16:59
 * - evening:   17:00–21:59  (9 PM uses "good evening", not "good night")
 * - night:     22:00–04:59
 */
export function getIstDayPart(date = new Date()) {
  const h = Number(istHourFmt.format(date)) % 24;
  if (h >= 5 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 22) return "evening";
  return "night";
}

export function resolveUiLanguage(selectedLanguage = "unknown", lastDetectedLanguage = null) {
  if (selectedLanguage && selectedLanguage !== "unknown" && SUPPORTED_UI_LANGS.has(selectedLanguage)) {
    return selectedLanguage;
  }
  if (lastDetectedLanguage && SUPPORTED_UI_LANGS.has(lastDetectedLanguage)) {
    return lastDetectedLanguage;
  }
  return "en-IN";
}

export const UI_COPY = {
  "en-IN": {
    greetings: {
      morning: "Good morning",
      afternoon: "Good afternoon",
      evening: "Good evening",
      night: "Good night",
    },
    dailyTitle: "Daily Check-in",
    dailyQuestion: "Did you spend anything else today?",
    dailyBannerUnder: (greeting, spent, diff) =>
      `${greeting}! You spent ${spent} today (${diff} saved). Anything else to log?`,
    dailyBannerOver: (greeting, spent, diff) =>
      `${greeting}! You spent ${spent} today (${diff} over limit). Tap to check in.`,
    weeklyBannerUnder: (greeting, diff, limit) =>
      `${greeting}! Great week — you finished ${diff} under your ${limit} weekly limit.`,
    weeklyBannerOver: (greeting, spent, diff, limit) =>
      `${greeting}! Weekly review: ${spent} spent (${diff} over your ${limit} limit).`,
    checkedInSuccess: (greeting) => `All done for today! ${greeting}.`,
    alreadyCheckedIn: "Already checked in today — your streak is saved.",
    addExpense: "Add expense",
    thatsAll: "That's all",
    checkedInBtn: "Checked in",
  },
  "te-IN": {
    greetings: {
      morning: "శుభోదయం",
      afternoon: "శుభ మధ్యాహ్నం",
      evening: "శుభ సాయంత్రం",
      night: "శుభరాత్రి",
    },
    dailyTitle: "రోజువారీ చెక్-ఇన్",
    dailyQuestion: "ఈరోజు ఇంకేమైనా ఖర్చు చేశారా?",
    dailyBannerUnder: (greeting, spent, diff) =>
      `${greeting}! ఈరోజు మీరు ${spent} ఖర్చు చేశారు (${diff} ఆదా). ఇంకేమైనా ఖర్చు చేశారా?`,
    dailyBannerOver: (greeting, spent, diff) =>
      `${greeting}! ఈరోజు మీరు ${spent} ఖర్చు చేశారు (పరిమితి కంటే ${diff} ఎక్కువ). ఒకసారి చూసుకోండి.`,
    weeklyBannerUnder: (greeting, diff, limit) =>
      `${greeting}! ఈ వారం మీరు ${limit} పరిమితిలో ${diff} ఆదా చేశారు.`,
    weeklyBannerOver: (greeting, spent, diff) =>
      `${greeting}! ఈ వారం మీరు ${spent} ఖర్చు చేశారు (${diff} ఎక్కువ). వచ్చే వారం లక్ష్యం సెట్ చేయండి.`,
    checkedInSuccess: (greeting) => `ఈరోజు చెక్-ఇన్ పూర్తయింది! ${greeting}.`,
    alreadyCheckedIn: "ఈరోజు ఇప్పటికే చెక్-ఇన్ చేశారు — మీ స్ట్రీక్ సురక్షితం.",
    addExpense: "ఖర్చు జోడించండి",
    thatsAll: "అంతే ఈరోజుకి",
    checkedInBtn: "చెక్-ఇన్ పూర్తయింది",
  },
  "hi-IN": {
    greetings: {
      morning: "सुप्रभात",
      afternoon: "शुभ दोपहर",
      evening: "शुभ संध्या",
      night: "शुभ रात्रि",
    },
    dailyTitle: "दैनिक चेक-इन",
    dailyQuestion: "क्या आज आपने कुछ और खर्च किया?",
    dailyBannerUnder: (greeting, spent, diff) =>
      `${greeting}! आज आपने ${spent} खर्च किए (${diff} बचाए)। क्या कुछ और खर्च हुआ?`,
    dailyBannerOver: (greeting, spent, diff) =>
      `${greeting}! आज आपने ${spent} खर्च किए (सीमा से ${diff} अधिक)। कृपया चेक-इन करें।`,
    weeklyBannerUnder: (greeting, diff, limit) =>
      `${greeting}! इस सप्ताह आपने ${limit} की सीमा से ${diff} बचाए।`,
    weeklyBannerOver: (greeting, spent, diff) =>
      `${greeting}! इस सप्ताह आपने ${spent} खर्च किए (${diff} अधिक)। अगले सप्ताह का लक्ष्य तय करें।`,
    checkedInSuccess: (greeting) => `आज का चेक-इन पूरा हुआ! ${greeting}।`,
    alreadyCheckedIn: "आज पहले ही चेक-इन हो चुका है — आपकी स्ट्रीक सुरक्षित है।",
    addExpense: "खर्च जोड़ें",
    thatsAll: "बस इतना ही",
    checkedInBtn: "चेक-इन हो गया",
  },
  "ta-IN": {
    greetings: {
      morning: "காலை வணக்கம்",
      afternoon: "மதிய வணக்கம்",
      evening: "மாலை வணக்கம்",
      night: "இனிய இரவு",
    },
    dailyTitle: "தினசரி சரிபார்ப்பு",
    dailyQuestion: "இன்று வேறு ஏதேனும் செலவு செய்தீர்களா?",
    dailyBannerUnder: (greeting, spent, diff) =>
      `${greeting}! இன்று நீங்கள் ${spent} செலவு செய்தீர்கள் (${diff} சேமிப்பு). வேறு ஏதேனும் செலவு உள்ளதா?`,
    dailyBannerOver: (greeting, spent, diff) =>
      `${greeting}! இன்று நீங்கள் ${spent} செலவு செய்தீர்கள் (வரம்பை விட ${diff} அதிகம்). சரிபார்க்கவும்.`,
    weeklyBannerUnder: (greeting, diff, limit) =>
      `${greeting}! இந்த வாரம் ${limit} வரம்பில் ${diff} சேமித்துள்ளீர்கள்.`,
    weeklyBannerOver: (greeting, spent, diff) =>
      `${greeting}! இந்த வாரம் ${spent} செலவு செய்தீர்கள் (${diff} அதிகம்). அடுத்த வார இலக்கை அமைக்கவும்.`,
    checkedInSuccess: (greeting) => `இன்றைய சரிபார்ப்பு முடிந்தது! ${greeting}.`,
    alreadyCheckedIn: "இன்று ஏற்கனவே சரிபார்த்துவிட்டீர்கள்.",
    addExpense: "செலவு சேர்",
    thatsAll: "அவ்வளவுதான்",
    checkedInBtn: "முடிந்தது",
  },
  "kn-IN": {
    greetings: {
      morning: "ಶುಭೋದಯ",
      afternoon: "ಶುಭ ಮಧ್ಯಾಹ್ನ",
      evening: "ಶುಭ ಸಂಜೆ",
      night: "ಶುಭ ರಾತ್ರಿ",
    },
    dailyTitle: "ದೈನಂದಿನ ಚೆಕ್-ಇನ್",
    dailyQuestion: "ಇಂದು ನೀವು ಬೇರೆ ಏನಾದರೂ ಖರ್ಚು ಮಾಡಿದ್ದೀರಾ?",
    dailyBannerUnder: (greeting, spent, diff) =>
      `${greeting}! ಇಂದು ನೀವು ${spent} ಖರ್ಚು ಮಾಡಿದ್ದೀರಿ (${diff} ಉಳಿತಾಯ). ಬೇರೆ ಏನಾದರೂ ಖರ್ಚಾಗಿದೆಯೇ?`,
    dailyBannerOver: (greeting, spent, diff) =>
      `${greeting}! ಇಂದು ನೀವು ${spent} ಖರ್ಚು ಮಾಡಿದ್ದೀರಿ (ಮಿತಿಯಿಂದ ${diff} ಹೆಚ್ಚು). ಪರಿಶೀಲಿಸಿ.`,
    weeklyBannerUnder: (greeting, diff, limit) =>
      `${greeting}! ಈ ವಾರ ${limit} ಮಿತಿಯಲ್ಲಿ ${diff} ಉಳಿಸಿದ್ದೀರಿ.`,
    weeklyBannerOver: (greeting, spent, diff) =>
      `${greeting}! ಈ ವಾರ ${spent} ಖರ್ಚು ಮಾಡಿದ್ದೀರಿ (${diff} ಹೆಚ್ಚು). ಮುಂದಿನ ವಾರದ ಗುರಿ ನಿಗದಿಪಡಿಸಿ.`,
    checkedInSuccess: (greeting) => `ಇಂದಿನ ಚೆಕ್-ಇನ್ ಪೂರ್ಣಗೊಂಡಿದೆ! ${greeting}.`,
    alreadyCheckedIn: "ಇಂದು ಈಗಾಗಲೇ ಚೆಕ್-ಇನ್ ಆಗಿದೆ.",
    addExpense: "ಖರ್ಚು ಸೇರಿಸಿ",
    thatsAll: "ಇಷ್ಟು ಸಾಕು",
    checkedInBtn: "ಚೆಕ್-ಇನ್ ಆಗಿದೆ",
  },
  "ml-IN": {
    greetings: {
      morning: "സുപ്രഭാതം",
      afternoon: "ശുഭ ഉച്ച",
      evening: "ശുഭ സായാഹ്നം",
      night: "ശുഭരാത്രി",
    },
    dailyTitle: "ദിവസേനയുള്ള ചെക്ക്-ഇൻ",
    dailyQuestion: "ഇന്ന് നിങ്ങൾ മറ്റെന്തെങ്കിലും ചെലവഴിച്ചോ?",
    dailyBannerUnder: (greeting, spent, diff) =>
      `${greeting}! ഇന്ന് നിങ്ങൾ ${spent} ചെലവഴിച്ചു (${diff} ലാഭിച്ചു). മറ്റെന്തെങ്കിലും ചെലവുണ്ടോ?`,
    dailyBannerOver: (greeting, spent, diff) =>
      `${greeting}! ഇന്ന് നിങ്ങൾ ${spent} ചെലവഴിച്ചു (പരിധിയേക്കാൾ ${diff} കൂടുതൽ). പരിശോധിക്കൂ.`,
    weeklyBannerUnder: (greeting, diff, limit) =>
      `${greeting}! ഈ ആഴ്ച ${limit} പരിധിയിൽ ${diff} ലാഭിച്ചു.`,
    weeklyBannerOver: (greeting, spent, diff) =>
      `${greeting}! ഈ ആഴ്ച ${spent} ചെലവഴിച്ചു (${diff} കൂടുതൽ). അടുത്ത ആഴ്ചത്തെ ലക്ഷ്യം നിശ്ചയിക്കൂ.`,
    checkedInSuccess: (greeting) => `ഇന്നത്തെ ചെക്ക്-ഇൻ പൂർത്തിയായി! ${greeting}.`,
    alreadyCheckedIn: "ഇന്ന് ഇതിനകം ചെക്ക്-ഇൻ ചെയ്തിട്ടുണ്ട്.",
    addExpense: "ചെലവ് ചേർക്കുക",
    thatsAll: "ഇത്രയേയുള്ളൂ",
    checkedInBtn: "ചെക്ക്-ഇൻ പൂർത്തിയായി",
  },
};

export const BRAND_SCRIPT_NAMES = {
  "en-IN": null,
  "te-IN": "ధనమిత్ర",
  "hi-IN": "धनमित्र",
  "ta-IN": "தனமித்ரா",
  "kn-IN": "ಧನಮಿತ್ರ",
  "ml-IN": "ധനമിത്ര",
};

export function getBrandScriptName(lang) {
  return BRAND_SCRIPT_NAMES[lang] || null;
}

export function getUiCopy(lang) {
  return UI_COPY[SUPPORTED_UI_LANGS.has(lang) ? lang : "en-IN"];
}

export function getGreeting(lang, date = new Date(), dayPartOverride = null) {
  const copy = getUiCopy(lang);
  const part = dayPartOverride || getIstDayPart(date);
  return copy.greetings[part];
}

export { formatINR };
