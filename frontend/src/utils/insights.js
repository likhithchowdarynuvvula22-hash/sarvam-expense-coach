import { getCategoryMeta } from "./formatters.js";

export const IST_TIMEZONE = "Asia/Kolkata";

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const MONTH_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const hourFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TIMEZONE,
  hour: "2-digit",
  hour12: false,
});

function formatYmd(year, month1Based, day) {
  return `${year}-${String(month1Based).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseYmd(ymd) {
  const [y, m, d] = String(ymd).split("-").map(Number);
  return { year: y, month: m, day: d };
}

function addDaysYmd(ymd, deltaDays) {
  const { year, month, day } = parseYmd(ymd);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/**
 * Returns YYYY-MM-DD in Asia/Kolkata.
 * Plain YYYY-MM-DD strings are treated as already being calendar dates in IST.
 */
export function getIstDateKey(value) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  const dt = value ? new Date(value) : new Date();
  if (Number.isNaN(dt.getTime())) {
    return dateFormatter.format(new Date());
  }
  return dateFormatter.format(dt);
}

/**
 * Returns 0-23 hour in Asia/Kolkata for a timestamp, or null if no time info.
 */
export function getIstHour(expense) {
  if (!expense?.createdAt) return null;
  const dt = new Date(expense.createdAt);
  if (Number.isNaN(dt.getTime())) return null;
  const h = Number(hourFormatter.format(dt));
  return Number.isFinite(h) ? h % 24 : null;
}

/**
 * Returns weekday index with Monday = 0 ... Sunday = 6 for an IST YYYY-MM-DD date.
 */
function getMondayFirstDayIndex(ymd) {
  const { year, month, day } = parseYmd(ymd);
  const jsDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay(); // 0=Sun..6=Sat
  return (jsDay + 6) % 7;
}

function daysInMonth(year, month1Based) {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function formatShortDay(ymd) {
  const { month, day } = parseYmd(ymd);
  return `${day} ${MONTH_SHORT[month - 1]}`;
}

function summarizeCategories(items, total) {
  const map = new Map();
  for (const item of items) {
    const category = item.category || "Other";
    const amount = Number(item.amount) || 0;
    const prev = map.get(category) || { name: category, amount: 0, count: 0 };
    prev.amount = Number((prev.amount + amount).toFixed(2));
    prev.count += 1;
    map.set(category, prev);
  }

  return Array.from(map.values())
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .map((entry) => ({
      ...entry,
      percent: total > 0 ? Math.round((entry.amount / total) * 100) : 0,
      color: getCategoryMeta(entry.name).color,
    }));
}

export function computeInsights(expenses, period = "monthly", now = new Date()) {
  const todayIst = dateFormatter.format(now);
  const { year: curYear, month: curMonth, day: curDay } = parseYmd(todayIst);

  const normalized = (expenses || []).map((item) => ({
    ...item,
    _amount: Number(item.amount) || 0,
    _istDate: getIstDateKey(item.date || item.createdAt),
    _istHour: getIstHour(item),
  }));

  let currentItems = [];
  let prevItems = [];
  let buckets = [];
  let caption = "";
  let footnote = "";
  let prevLabel = "";

  if (period === "daily") {
    const yesterdayIst = addDaysYmd(todayIst, -1);
    currentItems = normalized.filter((e) => e._istDate === todayIst);
    prevItems = normalized.filter((e) => e._istDate === yesterdayIst);
    caption = `Today · ${curDay} ${MONTH_SHORT[curMonth - 1]} ${curYear}`;
    footnote = "Spending by time of day (IST)";
    prevLabel = "yesterday";

    const slotLabels = ["12–4a", "4–8a", "8–12p", "12–4p", "4–8p", "8–12a"];
    buckets = slotLabels.map((label) => ({ label, value: 0, highlight: false }));
    for (const item of currentItems) {
      const slot = item._istHour === null ? 3 : Math.min(5, Math.floor(item._istHour / 4));
      buckets[slot].value = Number((buckets[slot].value + item._amount).toFixed(2));
      buckets[slot].highlight = true;
    }
  } else if (period === "weekly") {
    const dayIdx = getMondayFirstDayIndex(todayIst);
    const weekStart = addDaysYmd(todayIst, -dayIdx);
    const weekEnd = addDaysYmd(weekStart, 6);
    const prevWeekStart = addDaysYmd(weekStart, -7);
    const prevWeekEnd = addDaysYmd(weekStart, -1);

    currentItems = normalized.filter((e) => e._istDate >= weekStart && e._istDate <= weekEnd);
    prevItems = normalized.filter((e) => e._istDate >= prevWeekStart && e._istDate <= prevWeekEnd);
    caption = `${formatShortDay(weekStart)} – ${formatShortDay(weekEnd)} ${curYear}`;
    footnote = "Monday to Sunday breakdown (IST)";
    prevLabel = "last week";

    buckets = WEEKDAY_LABELS.map((label, idx) => {
      const bucketDate = addDaysYmd(weekStart, idx);
      const value = currentItems
        .filter((e) => e._istDate === bucketDate)
        .reduce((sum, e) => sum + e._amount, 0);
      return {
        label,
        date: bucketDate,
        value: Number(value.toFixed(2)),
        highlight: bucketDate === todayIst,
      };
    });
  } else if (period === "yearly") {
    const prevYear = curYear - 1;
    currentItems = normalized.filter((e) => e._istDate.startsWith(`${curYear}-`));
    prevItems = normalized.filter((e) => e._istDate.startsWith(`${prevYear}-`));
    caption = `Year ${curYear}`;
    footnote = `Month-by-month breakdown for ${curYear} (IST)`;
    prevLabel = `${prevYear}`;

    buckets = MONTH_SHORT.map((label, idx) => {
      const prefix = `${curYear}-${String(idx + 1).padStart(2, "0")}-`;
      const value = currentItems
        .filter((e) => e._istDate.startsWith(prefix))
        .reduce((sum, e) => sum + e._amount, 0);
      return {
        label,
        value: Number(value.toFixed(2)),
        highlight: idx + 1 === curMonth,
      };
    });
  } else {
    // monthly
    const curPrefix = `${curYear}-${String(curMonth).padStart(2, "0")}-`;
    const prevMonthDate = new Date(Date.UTC(curYear, curMonth - 2, 1));
    const prevYear = prevMonthDate.getUTCFullYear();
    const prevMonth = prevMonthDate.getUTCMonth() + 1;
    const prevPrefix = `${prevYear}-${String(prevMonth).padStart(2, "0")}-`;

    currentItems = normalized.filter((e) => e._istDate.startsWith(curPrefix));
    prevItems = normalized.filter((e) => e._istDate.startsWith(prevPrefix));
    caption = `${MONTH_LONG[curMonth - 1]} ${curYear}`;
    footnote = `Weekly breakdown for ${MONTH_LONG[curMonth - 1]} (IST)`;
    prevLabel = MONTH_LONG[prevMonth - 1];

    const totalDays = daysInMonth(curYear, curMonth);
    const weekRanges = [];
    for (let start = 1; start <= totalDays; start += 7) {
      weekRanges.push({
        label: `Wk ${weekRanges.length + 1}`,
        startDay: start,
        endDay: Math.min(totalDays, start + 6),
      });
    }

    buckets = weekRanges.map((wk) => {
      const value = currentItems
        .filter((e) => {
          const d = parseYmd(e._istDate).day;
          return d >= wk.startDay && d <= wk.endDay;
        })
        .reduce((sum, e) => sum + e._amount, 0);
      return {
        label: wk.label,
        value: Number(value.toFixed(2)),
        highlight: curDay >= wk.startDay && curDay <= wk.endDay,
      };
    });
  }

  const total = Number(currentItems.reduce((sum, e) => sum + e._amount, 0).toFixed(2));
  const prevTotal = Number(prevItems.reduce((sum, e) => sum + e._amount, 0).toFixed(2));
  const delta = Number((total - prevTotal).toFixed(2));
  const percentChange = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;

  const categories = summarizeCategories(currentItems, total);

  return {
    period,
    caption,
    footnote,
    total,
    prevTotal,
    prevLabel,
    delta,
    percentChange,
    buckets,
    categories,
    entryCount: currentItems.length,
    entries: currentItems,
  };
}
