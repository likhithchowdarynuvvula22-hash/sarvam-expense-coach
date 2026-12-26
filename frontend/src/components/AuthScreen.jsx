import { Lock, LogIn, Mail, User, UserPlus } from "lucide-react";
import { useState } from "react";
import ThemeToggle from "./ThemeToggle";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState("login"); // "login" | "register"
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    const trimmedEmail = email.trim().toLowerCase();
    if (mode === "register" && !name.trim()) {
      setError("Please enter your name.");
      return;
    }
    if (!trimmedEmail) {
      setError("Please enter your email address.");
      return;
    }
    if (mode === "register" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register"
          ? { name: name.trim(), email: trimmedEmail, password }
          : { email: trimmedEmail, password };

      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.error ||
            (mode === "register"
              ? "Could not create account."
              : "Could not sign in."),
        );
      }

      onAuthenticated?.(data);
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface festive-canvas-bg flex flex-col">
      <div className="flex justify-end p-4 sm:p-6">
        <ThemeToggle />
      </div>

      <main className="flex-1 flex items-center justify-center px-4 pb-12">
        <div className="w-full max-w-md rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-6 sm:p-8 shadow-sm flex flex-col gap-6">
          <div className="flex flex-col items-center text-center gap-3">
            <img
              src="/dhanamitra-logo-round.png"
              alt="DhanaMitra logo"
              className="w-20 h-20 rounded-full object-cover bg-white ring-2 ring-light-outline/80 dark:ring-dark-outline shadow-sm"
            />
            <div>
              <h1 className="text-2xl font-bold text-light-primary dark:text-dark-primary">
                DhanaMitra
              </h1>
              <p className="text-xs font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted mt-0.5">
                Your Voice Savings Friend · Private account
              </p>
            </div>
          </div>

          <div
            className="grid grid-cols-2 p-1 rounded-full bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline"
            role="tablist"
            aria-label="Account mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`rounded-full py-2 text-sm font-semibold transition-colors cursor-pointer ${
                mode === "login"
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-xs"
                  : "text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface"
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`rounded-full py-2 text-sm font-semibold transition-colors cursor-pointer ${
                mode === "register"
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary shadow-xs"
                  : "text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-on-surface dark:hover:text-dark-on-surface"
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            {mode === "register" && (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="auth-name"
                  className="text-xs font-semibold text-light-on-surface-subtle dark:text-dark-on-surface-subtle"
                >
                  Full name
                </label>
                <div className="relative">
                  <User
                    className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-light-on-surface-muted dark:text-dark-on-surface-muted"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Likhith"
                    autoComplete="name"
                    className="w-full rounded-2xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="auth-email"
                className="text-xs font-semibold text-light-on-surface-subtle dark:text-dark-on-surface-subtle"
              >
                Email
              </label>
              <div className="relative">
                <Mail
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-light-on-surface-muted dark:text-dark-on-surface-muted"
                  aria-hidden="true"
                />
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="w-full rounded-2xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="auth-password"
                className="text-xs font-semibold text-light-on-surface-subtle dark:text-dark-on-surface-subtle"
              >
                Password
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-light-on-surface-muted dark:text-dark-on-surface-muted"
                  aria-hidden="true"
                />
                <input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === "register" ? "At least 8 characters" : "Enter password"
                  }
                  autoComplete={
                    mode === "register" ? "new-password" : "current-password"
                  }
                  className="w-full rounded-2xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-2xl bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft px-3.5 py-2.5 text-xs font-medium"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 inline-flex items-center justify-center gap-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary py-3 text-sm font-semibold shadow-sm hover:opacity-95 disabled:opacity-60 transition cursor-pointer"
            >
              {mode === "register" ? (
                <UserPlus className="w-4 h-4" aria-hidden="true" />
              ) : (
                <LogIn className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? mode === "register"
                    ? "Creating account..."
                    : "Signing in..."
                  : mode === "register"
                    ? "Create account"
                    : "Sign in"}
              </span>
            </button>
          </form>

          <p className="text-[11px] text-center text-light-on-surface-muted dark:text-dark-on-surface-muted leading-relaxed">
            Your expenses, budget, and reminders stay private to your account in
            local SQLite storage.
          </p>
        </div>
      </main>
    </div>
  );
}
