import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Bus,
  Film,
  GraduationCap,
  HeartPulse,
  Mic,
  Minus,
  MoreHorizontal,
  PieChart as PieChartIcon,
  Plane,
  ShoppingBag,
  ShoppingBasket,
  TrendingUp,
  Utensils,
  Zap,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatINR, getCategoryMeta } from "../utils/formatters";
import { computeInsights } from "../utils/insights";

const PERIOD_TABS = [
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
  { id: "yearly", label: "Yearly" },
];

const CATEGORY_ICONS = {
  "Food & Dining": Utensils,
  Groceries: ShoppingBasket,
  Transport: Bus,
  "Bills & Utilities": Zap,
  Shopping: ShoppingBag,
  Health: HeartPulse,
  Entertainment: Film,
  Travel: Plane,
  Education: GraduationCap,
  Other: MoreHorizontal,
};

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  const entry = payload[0].payload;
  const title = entry.name || entry.label || label;
  const amount = entry.amount ?? entry.value ?? 0;

  return (
    <div className="rounded-xl bg-light-ink-green text-white px-3 py-2 text-xs shadow-lg border border-dark-outline">
      <p className="font-semibold">{title}</p>
      <p className="text-dark-saffron font-bold tabular-nums mt-0.5">{formatINR(amount)}</p>
    </div>
  );
}

export default function InsightsView({ expenses, onRecordClick }) {
  const [period, setPeriod] = useState("monthly");
  const [chartType, setChartType] = useState("bar");

  const insights = useMemo(() => computeInsights(expenses, period), [expenses, period]);
  const hasEntries = insights.entryCount > 0 && insights.total > 0;

  function renderChangeIndicator() {
    if (insights.prevTotal <= 0) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>No data for {insights.prevLabel}</span>
        </span>
      );
    }

    if (insights.delta === 0) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted">
          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Same as {insights.prevLabel} ({formatINR(insights.prevTotal)})</span>
        </span>
      );
    }

    const spentMore = insights.delta > 0;
    const absPct = Math.abs(insights.percentChange ?? 0);
    return (
      <span
        className={`inline-flex items-center gap-1 text-xs font-semibold tabular-nums ${
          spentMore
            ? "text-light-progress-coral dark:text-dark-progress-coral"
            : "text-light-india-green dark:text-dark-india-green"
        }`}
      >
        {spentMore ? (
          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <ArrowDownRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>
          {absPct}% {spentMore ? "more" : "less"} than {insights.prevLabel} (
          {formatINR(insights.prevTotal)})
        </span>
      </span>
    );
  }

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[22px] leading-7 font-bold text-light-on-surface dark:text-dark-on-surface">
            Spending Insights
          </h2>
          <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted mt-0.5">
            Calculated in IST (Asia/Kolkata) · Week runs Mon–Sun
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline px-3 py-1 text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
          {insights.entryCount} {insights.entryCount === 1 ? "entry" : "entries"}
        </span>
      </div>

      {/* Segmented Control: Daily, Weekly, Monthly, Yearly */}
      <div
        role="tablist"
        aria-label="Time period"
        className="grid grid-cols-4 gap-1 p-1 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline shadow-xs w-full max-w-xl"
      >
        {PERIOD_TABS.map((tab) => {
          const active = period === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setPeriod(tab.id)}
              className={`rounded-full py-2 px-2 text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
                active
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-xs"
                  : "text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {!hasEntries ? (
        <article className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-6 sm:p-10 shadow-xs flex flex-col items-center text-center gap-3">
          <div className="w-16 h-16 rounded-full bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-primary dark:text-dark-primary flex items-center justify-center">
            <TrendingUp className="w-8 h-8" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1 max-w-sm">
            <h3 className="text-base font-semibold text-light-on-surface-card dark:text-dark-on-surface-card">
              No spending recorded for {insights.caption}
            </h3>
            <p className="text-xs sm:text-sm text-light-on-surface-muted dark:text-dark-on-surface-muted leading-relaxed">
              Start by telling DhanaMitra what you spent in any Indian language or English.
            </p>
          </div>
          <button
            type="button"
            onClick={onRecordClick}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-6 py-2.5 text-sm font-semibold shadow-xs hover:opacity-95 transition-opacity cursor-pointer"
          >
            <Mic className="w-4 h-4" aria-hidden="true" />
            <span>Record with voice</span>
          </button>
        </article>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Chart Card */}
          <article className="lg:col-span-7 w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-4 sm:p-6 shadow-xs flex flex-col gap-5 min-w-0">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-xs font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  {insights.caption}
                </span>
                <span className="text-[30px] sm:text-[34px] leading-9 font-bold tracking-[-0.4px] text-light-primary dark:text-dark-primary tabular-nums">
                  {formatINR(insights.total)}
                </span>
                {renderChangeIndicator()}
              </div>

              {/* Bar / Donut Toggle */}
              <div
                role="group"
                aria-label="Chart view"
                className="inline-flex items-center p-1 rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-outline dark:border-dark-outline shrink-0"
              >
                <button
                  type="button"
                  aria-pressed={chartType === "bar"}
                  onClick={() => setChartType("bar")}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    chartType === "bar"
                      ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-xs"
                      : "text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary"
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Bar</span>
                </button>
                <button
                  type="button"
                  aria-pressed={chartType === "donut"}
                  onClick={() => setChartType("donut")}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    chartType === "donut"
                      ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-xs"
                      : "text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary"
                  }`}
                >
                  <PieChartIcon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Donut</span>
                </button>
              </div>
            </header>

            {chartType === "bar" ? (
              <div className="flex flex-col gap-2">
                <div className="h-56 sm:h-64 md:h-72 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={insights.buckets}
                      margin={{ top: 10, right: 8, left: -14, bottom: 4 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="rgba(87, 97, 91, 0.22)"
                      />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: "#57615B" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "#57615B" }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => `₹${v}`}
                      />
                      <Tooltip
                        content={<ChartTooltip />}
                        cursor={{ fill: "rgba(6, 95, 70, 0.08)" }}
                      />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={44}>
                        {insights.buckets.map((bucket) => (
                          <Cell
                            key={bucket.label}
                            fill={
                              bucket.highlight
                                ? "#16A34A"
                                : bucket.value > 0
                                  ? "rgba(22, 163, 74, 0.45)"
                                  : "rgba(190, 201, 194, 0.35)"
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  {insights.footnote}
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4">
                <div className="relative h-56 sm:h-64 w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={insights.categories}
                        dataKey="amount"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius="55%"
                        outerRadius="85%"
                        paddingAngle={3}
                        strokeWidth={0}
                        isAnimationActive={false}
                      >
                        {insights.categories.map((cat) => (
                          <Cell key={cat.name} fill={cat.color} />
                        ))}
                      </Pie>
                      <Tooltip content={<ChartTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
                    <span className="text-[11px] font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
                      Total
                    </span>
                    <span className="text-lg sm:text-xl font-bold text-light-primary dark:text-dark-primary tabular-nums">
                      {formatINR(insights.total)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
                  {insights.categories.map((cat) => (
                    <span
                      key={cat.name}
                      className="inline-flex items-center gap-1.5 text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                        aria-hidden="true"
                      />
                      <span>{cat.name}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </article>

          {/* Ranked Category Breakdown */}
          <section
            aria-label="Spending by category"
            className="lg:col-span-5 flex flex-col gap-3 min-w-0"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-light-on-surface dark:text-dark-on-surface">
                Categories
              </h3>
              <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
                {insights.categories.length}{" "}
                {insights.categories.length === 1 ? "category" : "categories"}
              </span>
            </div>

            <ul className="divide-y divide-light-outline dark:divide-dark-outline rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline shadow-xs overflow-hidden">
              {insights.categories.map((cat) => {
                const Icon = CATEGORY_ICONS[cat.name] || MoreHorizontal;
                const meta = getCategoryMeta(cat.name);
                return (
                  <li key={cat.name} className="p-4 flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${meta.badgeClass}`}
                    >
                      <Icon className="w-4.5 h-4.5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card truncate">
                          {cat.name}
                        </span>
                        <span className="text-sm font-bold text-light-on-surface-card dark:text-dark-on-surface-card tabular-nums shrink-0">
                          {formatINR(cat.amount)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${Math.max(cat.percent, 2)}%`,
                              backgroundColor: cat.color,
                            }}
                          />
                        </div>
                        <span className="text-xs font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums w-9 text-right shrink-0">
                          {cat.percent}%
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
