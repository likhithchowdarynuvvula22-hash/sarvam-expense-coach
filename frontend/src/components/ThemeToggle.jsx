import { Check, Contrast, Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const THEME_OPTIONS = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
];

export function applyThemePreference(pref) {
  const mql = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const isDark = pref === "dark" || (pref === "system" && Boolean(mql?.matches));
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.setAttribute("data-theme-pref", pref);
  const meta = document.getElementById("theme-color-meta");
  if (meta) {
    meta.setAttribute("content", isDark ? "#071A12" : "#F8FAF9");
  }
}

export default function ThemeToggle() {
  const [pref, setPref] = useState(() => {
    try {
      return localStorage.getItem("dhanamitra-theme") || "system";
    } catch {
      return "system";
    }
  });
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    applyThemePreference(pref);
  }, [pref]);

  useEffect(() => {
    const mql = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    if (!mql?.addEventListener) return;
    const onChange = () => {
      if (pref === "system") applyThemePreference("system");
    };
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [pref]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("click", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("click", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function selectTheme(nextPref) {
    setPref(nextPref);
    try {
      localStorage.setItem("dhanamitra-theme", nextPref);
    } catch {
      // ignore storage errors
    }
    setOpen(false);
  }

  const ActiveIcon = pref === "light" ? Sun : pref === "dark" ? Moon : Contrast;

  return (
    <div className="relative" ref={wrapperRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Theme mode"
        className="w-9 h-9 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface flex items-center justify-center shadow-xs transition-colors hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
      >
        <ActiveIcon className="w-4 h-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Choose theme"
          className="absolute right-0 mt-1.5 w-40 max-w-[calc(100vw-2rem)] rounded-2xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline shadow-lg p-1.5 z-50 flex flex-col gap-0.5"
        >
          {THEME_OPTIONS.map(({ value, label, Icon }) => {
            const active = pref === value;
            return (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => selectTheme(value)}
                className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-light-on-surface-card dark:text-dark-on-surface-card hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </span>
                {active && (
                  <Check
                    className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
