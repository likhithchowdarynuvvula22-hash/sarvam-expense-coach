import {
  Bus,
  Film,
  GraduationCap,
  HeartPulse,
  Lock,
  LockOpen,
  MoreHorizontal,
  Plane,
  ReceiptText,
  ShoppingBag,
  ShoppingBasket,
  Trash2,
  Utensils,
  Zap,
} from "lucide-react";
import {
  formatDisplayDate,
  formatINR,
  getCategoryMeta,
  isFixedBillCategory,
} from "../utils/formatters";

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

export default function TransactionsList({
  expenses,
  onDelete,
  onTogglePrivacy,
  deletingId,
  togglingPrivacyId,
}) {
  return (
    <section className="flex flex-col gap-3" aria-label="Recent transactions">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-light-on-surface dark:text-dark-on-surface">
          Recent transactions
        </h2>
        <span className="text-xs font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted tabular-nums">
          {expenses.length} {expenses.length === 1 ? "entry" : "entries"}
        </span>
      </div>

      {expenses.length === 0 ? (
        <div className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-6 text-center flex flex-col items-center gap-1.5 shadow-xs">
          <ReceiptText
            className="w-6 h-6 text-light-primary dark:text-dark-primary"
            aria-hidden="true"
          />
          <p className="text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card">
            No recent transactions
          </p>
          <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
            Tap the mic above to log your next expense.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-light-outline dark:divide-dark-outline rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline shadow-xs overflow-hidden">
          {expenses.map((item) => {
            const Icon = CATEGORY_ICONS[item.category] || MoreHorizontal;
            const meta = getCategoryMeta(item.category);
            const isBill = isFixedBillCategory(item.category);

            return (
              <li key={item.id} className="p-4 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${meta.badgeClass}`}
                    >
                      <Icon className="w-4.5 h-4.5" aria-hidden="true" />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card truncate flex items-center gap-1.5">
                        <span className="truncate">{item.merchant}</span>
                        {item.isPrivate && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle px-1.5 py-0.5 text-[10px] font-semibold text-light-on-surface-muted dark:text-dark-on-surface-muted shrink-0">
                            <Lock className="w-2.5 h-2.5" aria-hidden="true" />
                            <span>Private</span>
                          </span>
                        )}
                      </span>
                      <span className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted leading-snug">
                        {isBill ? "Bills · Counted separately" : `${item.category} · ${formatDisplayDate(item.date)}`}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-sm font-bold text-light-on-surface-card dark:text-dark-on-surface-card tabular-nums mr-0.5">
                      {formatINR(item.amount)}
                    </span>
                    {onTogglePrivacy && (
                      <button
                        type="button"
                        onClick={() => onTogglePrivacy(item.id, !item.isPrivate)}
                        disabled={togglingPrivacyId === item.id}
                        aria-label={
                          item.isPrivate
                            ? `Make ${item.merchant} visible to family`
                            : `Mark ${item.merchant} private`
                        }
                        title={
                          item.isPrivate
                            ? "Private in family view (click to share)"
                            : "Shared in family view (click to make private)"
                        }
                        className={`inline-flex items-center justify-center w-8 h-8 rounded-full transition-colors cursor-pointer disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
                          item.isPrivate
                            ? "bg-light-primary-soft dark:bg-dark-primary-soft text-light-primary dark:text-dark-primary"
                            : "bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary"
                        }`}
                      >
                        {item.isPrivate ? (
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <LockOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDelete(item.id)}
                      disabled={deletingId === item.id}
                      aria-label={`Delete ${item.merchant}`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-muted dark:text-dark-on-surface-muted transition-colors hover:bg-light-error-soft dark:hover:bg-dark-error-soft hover:text-light-on-error-soft dark:hover:text-dark-on-error-soft cursor-pointer disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {item.nudge && (
                  <p className="text-[11px] font-medium text-light-on-primary-soft dark:text-dark-on-primary-soft bg-light-primary-soft/75 dark:bg-dark-primary-soft/70 rounded-xl px-2.5 py-1.5 leading-snug ml-[52px]">
                    {item.nudge}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
