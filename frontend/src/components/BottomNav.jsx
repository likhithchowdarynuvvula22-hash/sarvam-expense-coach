import { CalendarCheck2, Home, Target, TrendingUp, Users } from "lucide-react";

const TABS = [
  { id: "home", label: "Home", Icon: Home },
  { id: "insights", label: "Insights", Icon: TrendingUp },
  { id: "goals", label: "Goals", Icon: Target },
  { id: "family", label: "Family", Icon: Users },
  { id: "checkin", label: "Check-in", Icon: CalendarCheck2 },
];

export default function BottomNav({ activeTab, onChange }) {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 inset-x-0 w-full z-30 bg-light-surface-card/95 dark:bg-dark-surface-card/95 backdrop-blur-md border-t border-light-outline dark:border-dark-outline shadow-sm"
    >
      <ul className="grid grid-cols-5 items-center w-full max-w-md md:max-w-xl mx-auto px-1.5 sm:px-6 py-2">
        {TABS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => onChange(id)}
                aria-current={active ? "page" : undefined}
                className={`w-full flex flex-col items-center justify-center gap-1 py-1 text-xs font-semibold transition-colors cursor-pointer rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
                  active
                    ? "text-light-primary dark:text-dark-primary"
                    : "text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary"
                }`}
              >
                <span
                  className={`px-4 py-1 rounded-full flex items-center justify-center transition-colors ${
                    active ? "bg-light-primary-soft dark:bg-dark-primary-soft" : ""
                  }`}
                >
                  <Icon className="w-4.5 h-4.5" strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                </span>
                <span>{label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
