import {
  Check,
  Copy,
  Crown,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../utils/authSession";
import FamilyDashboard from "./FamilyDashboard";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

function formatExpiry(iso) {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function FamilyView({ currentUser, settings, onSettingsUpdate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [familyName, setFamilyName] = useState("");
  const [inviteInput, setInviteInput] = useState("");
  const [preview, setPreview] = useState(null);
  const [copied, setCopied] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);

  const loadFamily = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch(`${API_BASE}/api/family/me`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}: Could not load family.`);
      setData(json);
    } catch (err) {
      setError(err.message || "Could not load family details.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFamily();
  }, [loadFamily]);

  async function runAction(url, options = {}, successMsg = "") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await apiFetch(`${API_BASE}${url}`, {
        headers: options.body ? { "Content-Type": "application/json" } : undefined,
        ...options,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}: Action failed.`);
      if ("membership" in json) {
        setData(json);
        setDashboardRefreshKey((k) => k + 1);
      }
      if (successMsg) setNotice(successMsg);
      return json;
    } catch (err) {
      setError(err.message || "Action failed.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateFamily(e) {
    e.preventDefault();
    if (!familyName.trim()) {
      setError("Please enter a family name.");
      return;
    }
    const res = await runAction(
      "/api/family",
      { method: "POST", body: JSON.stringify({ name: familyName.trim() }) },
      "Family created! You are the admin.",
    );
    if (res) setFamilyName("");
  }

  async function handlePreviewInvite(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    setPreview(null);
    const code = inviteInput.trim();
    if (!code) {
      setError("Please paste an invite code.");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch(`${API_BASE}/api/family/invite/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Invite code is invalid or expired.");
      setPreview({ code, ...json });
    } catch (err) {
      setError(err.message || "Could not verify invite code.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendJoinRequest() {
    if (!preview?.code) return;
    const res = await runAction(
      "/api/family/join-requests",
      { method: "POST", body: JSON.stringify({ code: preview.code }) },
      `Join request sent to ${preview.familyName}. Waiting for admin approval.`,
    );
    if (res) {
      setPreview(null);
      setInviteInput("");
    }
  }

  async function handleCopyCode(code) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setNotice("Could not copy automatically — select the code and copy manually.");
    }
  }

  if (loading) {
    return (
      <div className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-6 text-sm text-light-on-surface-muted dark:text-dark-on-surface-muted">
        Loading Family Connect...
      </div>
    );
  }

  const membership = data?.membership || null;
  const pendingRequest = data?.pendingRequest || null;
  const isAdmin = membership?.role === "admin";
  const sharingSummary = data?.sharingSummary || [];

  return (
    <div className="flex flex-col gap-5 w-full max-w-4xl mx-auto">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-xl font-bold text-light-on-surface dark:text-dark-on-surface flex items-center gap-2">
            <Users className="w-5 h-5 text-light-primary dark:text-dark-primary" aria-hidden="true" />
            <span>Family Connect</span>
          </h2>
          <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted mt-0.5">
            Shared monthly budgets, spending views, and membership settings
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft px-4 py-3 text-xs font-medium"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-2xl bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft px-4 py-3 text-xs font-medium"
        >
          {notice}
        </div>
      )}

      {/* Not in a family */}
      {!membership && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          {/* Create Family */}
          <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-light-primary-soft dark:bg-dark-primary-soft text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                <Crown className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-semibold">Create a family</h3>
                <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  You will be the admin and approve join requests.
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateFamily} className="flex flex-col gap-3">
              <input
                type="text"
                value={familyName}
                onChange={(e) => setFamilyName(e.target.value)}
                placeholder="e.g. Nuvvula Family"
                maxLength={60}
                className="w-full rounded-2xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary py-2.5 px-4 text-sm font-semibold hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                <Users className="w-4 h-4" aria-hidden="true" />
                <span>Create family</span>
              </button>
            </form>
          </section>

          {/* Join Family */}
          <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-light-primary-soft dark:bg-dark-primary-soft text-light-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-base font-semibold">Join with an invite code</h3>
                <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  Preview what is shared before requesting to join.
                </p>
              </div>
            </div>

            {pendingRequest ? (
              <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-4 flex flex-col gap-3">
                <div>
                  <p className="text-sm font-semibold">Request pending</p>
                  <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted mt-0.5">
                    Waiting for the admin of <strong>{pendingRequest.familyName}</strong> to approve your request. No family data is visible yet.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      "/api/family/join-requests/mine",
                      { method: "DELETE" },
                      "Join request cancelled.",
                    )
                  }
                  className="self-start inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline px-3.5 py-1.5 text-xs font-semibold hover:bg-light-error-soft dark:hover:bg-dark-error-soft hover:text-light-on-error-soft dark:hover:text-dark-on-error-soft cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cancel request</span>
                </button>
              </div>
            ) : (
              <>
                <form onSubmit={handlePreviewInvite} className="flex flex-col gap-3">
                  <input
                    type="text"
                    value={inviteInput}
                    onChange={(e) => {
                      setInviteInput(e.target.value);
                      setPreview(null);
                    }}
                    placeholder="Paste invite code"
                    className="w-full rounded-2xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center justify-center gap-2 rounded-full border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface py-2.5 px-4 text-sm font-semibold hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft disabled:opacity-60 cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    <span>Preview family &amp; privacy</span>
                  </button>
                </form>

                {preview && (
                  <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-primary/40 dark:border-dark-primary/40 p-4 flex flex-col gap-3">
                    <div>
                      <p className="text-xs font-semibold text-light-primary dark:text-dark-primary">
                        You are requesting to join
                      </p>
                      <h4 className="text-base font-bold mt-0.5">{preview.familyName}</h4>
                      <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                        Invite expires {formatExpiry(preview.expiresAt)}
                      </p>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <p className="text-xs font-semibold">What will be shared after approval:</p>
                      <ul className="list-disc pl-4 text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted flex flex-col gap-1">
                        {(preview.sharingSummary || sharingSummary).map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex gap-2 flex-wrap">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSendJoinRequest}
                        className="inline-flex items-center gap-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 text-xs font-semibold hover:opacity-95 disabled:opacity-60 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Send join request</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreview(null)}
                        className="rounded-full border border-light-outline dark:border-dark-outline px-3.5 py-2 text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* In a family */}
      {membership && (
        <div className="flex flex-col gap-5">
          <FamilyDashboard
            refreshKey={dashboardRefreshKey}
            settings={settings}
            onSettingsUpdate={onSettingsUpdate}
          />

          {/* Family Overview Header */}
          <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-lg font-bold">{membership.family.name}</h3>
                <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  {membership.members.length} member{membership.members.length === 1 ? "" : "s"}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft">
                {isAdmin && <Crown className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>{isAdmin ? "Admin" : "Member"}</span>
              </span>
            </div>

            <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5">
              <p className="text-xs font-semibold mb-1.5 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-light-india-green dark:text-dark-india-green" aria-hidden="true" />
                <span>Sharing rules</span>
              </p>
              <ul className="list-disc pl-4 text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted flex flex-col gap-1">
                {sharingSummary.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </section>

          {/* Admin Invite Controls */}
          {isAdmin && (
            <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h3 className="text-base font-semibold flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-light-primary dark:text-dark-primary" aria-hidden="true" />
                    <span>Invite code (24-hour expiry)</span>
                  </h3>
                  <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Share privately. You still approve every join request.
                  </p>
                </div>
              </div>

              {membership.activeInvite ? (
                <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <code className="text-sm font-mono font-semibold break-all select-all">
                      {membership.activeInvite.code}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(membership.activeInvite.code)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft px-3 py-1.5 text-xs font-semibold cursor-pointer shrink-0"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                    Expires: {formatExpiry(membership.activeInvite.expiresAt)}
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          "/api/family/invites",
                          { method: "POST" },
                          "Generated a new 24-hour invite code. The old code is cancelled.",
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline px-3.5 py-1.5 text-xs font-semibold hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Regenerate</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          "/api/family/invites",
                          { method: "DELETE" },
                          "Invite code cancelled.",
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline px-3.5 py-1.5 text-xs font-semibold hover:bg-light-error-soft dark:hover:bg-dark-error-soft hover:text-light-on-error-soft dark:hover:text-dark-on-error-soft cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Cancel code</span>
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      "/api/family/invites",
                      { method: "POST" },
                      "Created a new 24-hour invite code.",
                    )
                  }
                  className="self-start inline-flex items-center gap-2 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 text-xs font-semibold hover:opacity-95 disabled:opacity-60 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Generate invite code</span>
                </button>
              )}
            </section>
          )}

          {/* Admin Pending Join Requests */}
          {isAdmin && (
            <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-3">
              <h3 className="text-base font-semibold">
                Pending join requests ({membership.pendingRequests.length})
              </h3>

              {membership.pendingRequests.length === 0 ? (
                <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  No pending requests right now.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {membership.pendingRequests.map((req) => (
                    <li
                      key={req.id}
                      className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5 flex items-center justify-between gap-3 flex-wrap"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">{req.name}</p>
                        <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted truncate">
                          {req.email}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runAction(
                              `/api/family/requests/${encodeURIComponent(req.id)}/approve`,
                              { method: "POST" },
                              `${req.name} joined the family.`,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-full bg-light-india-green dark:bg-dark-india-green text-white px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runAction(
                              `/api/family/requests/${encodeURIComponent(req.id)}/reject`,
                              { method: "POST" },
                              `Rejected request from ${req.name}.`,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-light-outline dark:border-dark-outline px-3 py-1.5 text-xs font-semibold hover:bg-light-error-soft dark:hover:bg-dark-error-soft hover:text-light-on-error-soft dark:hover:text-dark-on-error-soft cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Reject</span>
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* Members List */}
          <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-3">
            <h3 className="text-base font-semibold">Members</h3>
            <ul className="flex flex-col gap-2.5">
              {membership.members.map((member) => {
                const isSelf = member.id === currentUser?.id;
                return (
                  <li
                    key={member.id}
                    className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5 flex items-center justify-between gap-3 flex-wrap"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold flex items-center gap-1.5 flex-wrap">
                        <span>{member.name}</span>
                        {isSelf && (
                          <span className="text-[11px] font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
                            (you)
                          </span>
                        )}
                        <span className="rounded-full px-2 py-0.5 text-[10.5px] font-semibold bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft">
                          {member.role === "admin" ? "Admin" : "Member"}
                        </span>
                      </p>
                      <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted truncate">
                        {member.email}
                      </p>
                    </div>

                    {isAdmin && !isSelf && (
                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runAction(
                              "/api/family/transfer-admin",
                              {
                                method: "POST",
                                body: JSON.stringify({ targetUserId: member.id }),
                              },
                              `Transferred admin role to ${member.name}.`,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-light-outline dark:border-dark-outline px-3 py-1.5 text-xs font-semibold hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft cursor-pointer"
                        >
                          <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Make admin</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runAction(
                              `/api/family/members/${encodeURIComponent(member.id)}`,
                              { method: "DELETE" },
                              `Removed ${member.name} from the family. Their expenses are untouched.`,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-light-outline dark:border-dark-outline px-3 py-1.5 text-xs font-semibold hover:bg-light-error-soft dark:hover:bg-dark-error-soft hover:text-light-on-error-soft dark:hover:text-dark-on-error-soft cursor-pointer"
                        >
                          <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Remove</span>
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Leave / Close Family */}
          <section className="rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-5 shadow-xs flex flex-col gap-3">
            {isAdmin ? (
              <>
                <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  As admin, you must transfer the admin role to another member or close the family before leaving. Closing never deletes anyone&apos;s personal expenses.
                </p>
                {!confirmClose ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmClose(true)}
                    className="self-start inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline px-4 py-2 text-xs font-semibold text-light-on-error-soft dark:text-dark-on-error-soft hover:bg-light-error-soft dark:hover:bg-dark-error-soft cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Close family</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold">Close &ldquo;{membership.family.name}&rdquo;?</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const res = await runAction(
                          "/api/family",
                          { method: "DELETE" },
                          "Family closed. All personal expenses remain safe.",
                        );
                        if (res) setConfirmClose(false);
                      }}
                      className="rounded-full bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft px-4 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      Yes, close family
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClose(false)}
                      className="rounded-full border border-light-outline dark:border-dark-outline px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
                  You can leave anytime. Your personal expenses remain untouched in your account.
                </p>
                {!confirmLeave ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmLeave(true)}
                    className="self-start inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline px-4 py-2 text-xs font-semibold text-light-on-error-soft dark:text-dark-on-error-soft hover:bg-light-error-soft dark:hover:bg-dark-error-soft cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Leave family</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold">Leave &ldquo;{membership.family.name}&rdquo;?</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        const res = await runAction(
                          "/api/family/leave",
                          { method: "POST" },
                          "You left the family. Your expenses remain safe.",
                        );
                        if (res) setConfirmLeave(false);
                      }}
                      className="rounded-full bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft px-4 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      Yes, leave
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmLeave(false)}
                      className="rounded-full border border-light-outline dark:border-dark-outline px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
