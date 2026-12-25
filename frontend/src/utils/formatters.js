export const DAILY_EVERYDAY_LIMIT = 500;
export const FIXED_BILL_CATEGORIES = new Set(["Bills & Utilities"]);

export const LANGUAGE_OPTIONS = [
  {
    code: "unknown",
    label: "Auto",
    sublabel: "22 Indic",
    prompt: "Speak in any Indian language or English — DhanaMitra auto-detects it",
    ttsSupported: true,
  },
  {
    code: "te-IN",
    label: "తెలుగు",
    sublabel: "Telugu",
    prompt: "మీ ఖర్చును తెలుగులో చెప్పండి — నేను రాసుకుంటాను",
    ttsSupported: true,
  },
  {
    code: "hi-IN",
    label: "हिंदी",
    sublabel: "Hindi",
    prompt: "अपना खर्च हिंदी में बोलें — मैं लिख लूँगा",
    ttsSupported: true,
  },
  {
    code: "en-IN",
    label: "English",
    sublabel: "India",
    prompt: "Say what you spent — DhanaMitra will log it",
    ttsSupported: true,
  },
  {
    code: "ta-IN",
    label: "தமிழ்",
    sublabel: "Tamil",
    prompt: "உங்கள் செலவை தமிழில் சொல்லுங்கள்",
    ttsSupported: true,
  },
  {
    code: "kn-IN",
    label: "ಕನ್ನಡ",
    sublabel: "Kannada",
    prompt: "ನಿಮ್ಮ ಖರ್ಚನ್ನು ಕನ್ನಡದಲ್ಲಿ ಹೇಳಿ",
    ttsSupported: true,
  },
  {
    code: "ml-IN",
    label: "മലയാളം",
    sublabel: "Malayalam",
    prompt: "നിങ്ങളുടെ ചെലവ് മലയാളത്തിൽ പറയൂ (text reply only — no voice yet)",
    ttsSupported: false,
  },
];

export const SAMPLE_PROMPTS = [
  {
    lang: "te-IN",
    text: '"స్విగ్గీలో 340 రూపాయలకు బిర్యానీ ఆర్డర్ చేశాను"',
    accent: true,
  },
  {
    lang: "te-IN",
    text: '"ఆటోకు ₹80 ఇచ్చాను"',
    accent: false,
  },
  {
    lang: "en-IN",
    text: '"Vegetables ₹120"',
    accent: false,
  },
];

// Clearly distinct category colours for high contrast in both light & dark modes
export const CATEGORY_META = {
  "Food & Dining": {
    color: "#EA580C", // Deep Saffron Orange
    chipClass: "bg-orange-100 dark:bg-orange-950/60 text-orange-800 dark:text-orange-200",
    badgeClass: "bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300",
  },
  Groceries: {
    color: "#16A34A", // India Green
    chipClass: "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200",
    badgeClass: "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300",
  },
  Transport: {
    color: "#2563EB", // Royal Blue
    chipClass: "bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200",
    badgeClass: "bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300",
  },
  "Bills & Utilities": {
    color: "#7C3AED", // Violet
    chipClass: "bg-violet-100 dark:bg-violet-950/60 text-violet-800 dark:text-violet-200",
    badgeClass: "bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300",
  },
  Shopping: {
    color: "#DB2777", // Magenta / Rose
    chipClass: "bg-pink-100 dark:bg-pink-950/60 text-pink-800 dark:text-pink-200",
    badgeClass: "bg-pink-100 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300",
  },
  Health: {
    color: "#DC2626", // Crimson Red
    chipClass: "bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-200",
    badgeClass: "bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300",
  },
  Entertainment: {
    color: "#0891B2", // Cyan
    chipClass: "bg-cyan-100 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-200",
    badgeClass: "bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300",
  },
  Travel: {
    color: "#4F46E5", // Indigo
    chipClass: "bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200",
    badgeClass: "bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300",
  },
  Education: {
    color: "#CA8A04", // Warm Gold
    chipClass: "bg-yellow-100 dark:bg-yellow-950/60 text-yellow-800 dark:text-yellow-200",
    badgeClass: "bg-yellow-100 dark:bg-yellow-950/60 text-yellow-700 dark:text-yellow-300",
  },
  Other: {
    color: "#64748B", // Slate Grey
    chipClass: "bg-slate-100 dark:bg-slate-800/70 text-slate-800 dark:text-slate-200",
    badgeClass: "bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300",
  },
};

export function getCategoryMeta(category) {
  return CATEGORY_META[category] || CATEGORY_META.Other;
}

export function isFixedBillCategory(category) {
  return FIXED_BILL_CATEGORIES.has(category);
}

export function formatINR(value) {
  const num = Number(value) || 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

export function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(isoDate) {
  if (!isoDate) return "";
  const today = getLocalTodayIso();
  if (isoDate === today) return "Today";
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yesterday = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;
  if (isoDate === yesterday) return "Yesterday";
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
  });
}

export function formatDuration(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}
