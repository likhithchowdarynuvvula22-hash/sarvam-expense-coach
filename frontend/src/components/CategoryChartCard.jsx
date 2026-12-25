import { BarChart3, PieChart as PieChartIcon } from "lucide-react";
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

function CustomTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const entry = payload[0].payload;
  return (
    <div className="rounded-xl bg-light-ink-green text-white px-3 py-2 text-xs shadow-lg border border-dark-outline">
      <p className="font-semibold">{entry.name}</p>
      <p className="text-dark-saffron font-bold tabular-nums mt-0.5">
        {formatINR(entry.value)}
      </p>
    </div>
  );
}

export default function CategoryChartCard({ categoryTotals, totalSpent }) {
  const [chartType, setChartType] = useState("pie");

  const data = useMemo(() => {
    return Object.entries(categoryTotals || {})
      .map(([name, value]) => ({
        name,
        shortName: name.split(" ")[0],
        value: Number(value) || 0,
        color: getCategoryMeta(name).color,
      }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [categoryTotals]);

  return (
    <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline shadow-sm p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-light-on-surface-card dark:text-dark-on-surface-card">
            Spending Breakdown
          </h3>
          <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
            Total tracked:{" "}
            <span className="font-semibold text-light-primary dark:text-dark-primary tabular-nums">
              {formatINR(totalSpent)}
            </span>
          </p>
        </div>

        <div className="inline-flex rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle border border-light-outline dark:border-dark-outline p-0.5">
          <button
            type="button"
            onClick={() => setChartType("pie")}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              chartType === "pie"
                ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-xs"
                : "text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary"
            }`}
            aria-label="Show donut chart"
          >
            <PieChartIcon className="w-3.5 h-3.5" aria-hidden="true" />
            Donut
          </button>
          <button
            type="button"
            onClick={() => setChartType("bar")}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
              chartType === "bar"
                ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-xs"
                : "text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary"
            }`}
            aria-label="Show bar chart"
          >
            <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
            Bar
          </button>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="h-52 flex items-center justify-center rounded-2xl bg-light-surface dark:bg-dark-surface border border-dashed border-light-outline dark:border-dark-outline">
          <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
            No expenses logged yet.
          </p>
        </div>
      ) : (
        <>
          <div className="h-56 sm:h-64 md:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              {chartType === "pie" ? (
                <PieChart>
                  <Pie
                    data={data}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius="52%"
                    outerRadius="82%"
                    paddingAngle={3}
                    strokeWidth={0}
                  >
                    {data.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<CustomTooltip />} />
                </PieChart>
              ) : (
                <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(87, 97, 91, 0.2)" />
                  <XAxis
                    dataKey="shortName"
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
                  <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(6, 95, 70, 0.08)" }} />
                  <Bar dataKey="value" radius={[8, 8, 0, 0]} maxBarSize={42}>
                    {data.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {data.map((entry) => {
              const pct = totalSpent > 0 ? Math.round((entry.value / totalSpent) * 100) : 0;
              return (
                <div
                  key={entry.name}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-light-surface dark:bg-dark-surface px-3 py-2.5 border border-light-outline dark:border-dark-outline"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: entry.color }}
                    />
                    <span className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                      {entry.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="text-xs font-bold text-light-on-surface dark:text-dark-on-surface">
                      {formatINR(entry.value)}
                    </span>
                    <span className="text-[11px] font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted w-8 text-right">
                      {pct}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
