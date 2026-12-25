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

export const CATEGORY_META = {
  "Food & Dining": {
    color: "#D97706",
    chipClass:
      "bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft",
    badgeClass:
      "bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft",
  },
  Groceries: {
    color: "#138808",
    chipClass:
      "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft",
    badgeClass:
      "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft",
  },
  Transport: {
    color: "#065F46",
    chipClass:
      "bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-subtle dark:text-dark-on-surface-subtle",
    badgeClass:
      "bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-subtle dark:text-dark-on-surface-subtle",
  },
  "Bills & Utilities": {
    color: "#FF9933",
    chipClass:
      "bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft",
    badgeClass:
      "bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft",
  },
  Shopping: {
    color: "#B45309",
    chipClass:
      "bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft",
    badgeClass:
      "bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft",
  },
  Health: {
    color: "#E05A47",
    chipClass:
      "bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft",
    badgeClass:
      "bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft",
  },
  Entertainment: {
    color: "#0D9488",
    chipClass:
      "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft",
    badgeClass:
      "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft",
  },
  Travel: {
    color: "#15803D",
    chipClass:
      "bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-subtle dark:text-dark-on-surface-subtle",
    badgeClass:
      "bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-subtle dark:text-dark-on-surface-subtle",
  },
  Education: {
    color: "#047857",
    chipClass:
      "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft",
    badgeClass:
      "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft",
  },
  Other: {
    color: "#57615B",
    chipClass:
      "bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-subtle dark:text-dark-on-surface-subtle",
    badgeClass:
      "bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-subtle dark:text-dark-on-surface-subtle",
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
