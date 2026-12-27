import { AlertCircle, CheckCircle2, HelpCircle, Mic, Square, Target, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../utils/authSession";
import { formatINR } from "../utils/formatters";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export default function AffordCheckCard({ selectedLanguage = "unknown" }) {
  const [item, setItem] = useState("");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState("");
  const [promptMsg, setPromptMsg] = useState("");
  const [response, setResponse] = useState(null);

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const audioRef = useRef(null);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  function playBase64Audio(base64, mimeType = "audio/mpeg") {
    if (!base64) return;
    try {
      const audio = new Audio(`data:${mimeType};base64,${base64}`);
      audioRef.current = audio;
      audio.play().catch(() => {});
    } catch {
      // ignore playback restriction errors
    }
  }

  async function handleCheckTyped(e) {
    e.preventDefault();
    setError("");
    setPromptMsg("");
    const numPrice = Number(price);
    if (price === "" || !Number.isFinite(numPrice) || numPrice <= 0) {
      setError("Enter a valid positive price to check.");
      return;
    }

    setBusy(true);
    try {
      const res = await apiFetch(`${API_BASE}/api/afford/check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item: item.trim(), price: numPrice }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not check affordability.");
      setResponse(json);
    } catch (err) {
      setError(err.message || "Could not check affordability.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleVoice() {
    setError("");
    setPromptMsg("");

    if (recording) {
      recorderRef.current?.stop();
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice recording is not supported in this browser. Type your question instead.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        setRecording(false);
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        if (blob.size < 500) {
          setError("Recording was too short. Please try again.");
          return;
        }
        await sendVoiceQuestion(blob);
      };

      recorder.start();
      setRecording(true);
    } catch {
      setError("Could not access microphone. Please allow mic access or type your question.");
    }
  }

  async function sendVoiceQuestion(blob) {
    setBusy(true);
    setError("");
    setPromptMsg("");
    try {
      const formData = new FormData();
      formData.append("audio", blob, `afford-${Date.now()}.webm`);
      formData.append("languageCode", selectedLanguage);

      const res = await apiFetch(`${API_BASE}/api/afford/voice`, {
        method: "POST",
        body: formData,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Could not understand voice question.");

      if (json.needsPrice) {
        if (json.item) setItem(json.item);
        setPromptMsg(json.message || "Price wasn't clear — please type it above.");
        setResponse(null);
        return;
      }

      if (json.result?.item && json.result.item !== "Item") setItem(json.result.item);
      if (json.result?.price) setPrice(String(json.result.price));
      setResponse(json);
      if (json.audioBase64) {
        playBase64Audio(json.audioBase64, json.audioMimeType);
      }
    } catch (err) {
      setError(err.message || "Could not check affordability by voice.");
    } finally {
      setBusy(false);
    }
  }

  const result = response?.result || null;
  const verdictStyle =
    result?.verdict === "doesnt_fit"
      ? "bg-light-error-soft/65 dark:bg-dark-error-soft/55 text-light-on-error-soft dark:text-dark-on-error-soft border-light-progress-coral/40"
      : result?.verdict === "tight"
        ? "bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft border-light-progress-amber/40"
        : "bg-light-primary-soft/65 dark:bg-dark-primary-soft/55 text-light-on-primary-soft dark:text-dark-on-primary-soft border-light-primary/30";

  return (
    <article
      aria-label="Can I afford this?"
      className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline p-4 sm:p-5 shadow-xs flex flex-col gap-3"
    >
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
            <span>Can I afford this?</span>
          </h2>
          <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted">
            Typed checks use no AI credits · Never saved as an expense
          </p>
        </div>
        {result && (
          <button
            type="button"
            onClick={() => {
              setResponse(null);
              setPromptMsg("");
            }}
            aria-label="Clear affordability result"
            className="w-7 h-7 rounded-full flex items-center justify-center text-light-on-surface-muted dark:text-dark-on-surface-muted hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </header>

      <form onSubmit={handleCheckTyped} className="flex flex-col gap-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            maxLength={80}
            placeholder="Item (optional, e.g. Shoes)"
            value={item}
            onChange={(e) => setItem(e.target.value)}
            className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
          />
          <input
            type="number"
            step="0.01"
            min="1"
            placeholder="Price (₹)"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className="rounded-xl border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface px-3 py-2 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="submit"
            disabled={busy || recording}
            className="inline-flex items-center justify-center rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-2 text-xs font-semibold hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            {busy && !recording ? "Checking..." : "Check affordability"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleToggleVoice}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
              recording
                ? "bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft border-light-progress-coral"
                : "border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft"
            }`}
          >
            {recording ? (
              <>
                <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                <span>Stop &amp; ask</span>
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ask by voice</span>
              </>
            )}
          </button>
        </div>
      </form>

      {error && (
        <div role="alert" className="rounded-2xl bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft px-3 py-2 text-xs font-medium flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {promptMsg && (
        <div role="status" className="rounded-2xl bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft px-3 py-2 text-xs font-medium">
          {promptMsg}
        </div>
      )}

      {result && (
        <div className={`rounded-2xl border p-3.5 flex flex-col gap-2.5 text-xs ${verdictStyle}`}>
          <div className="flex items-center gap-1.5 font-bold text-sm">
            {result.verdict === "fits" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-light-india-green dark:text-dark-india-green" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{result.verdictLabel}</span>
          </div>

          <p className="leading-relaxed">{result.reason}</p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 border-t border-current/15 tabular-nums">
            <div>
              <span className="opacity-75 block text-[10.5px]">Safe before</span>
              <span className="font-bold">{formatINR(result.safeToSpendBefore)}</span>
            </div>
            <div>
              <span className="opacity-75 block text-[10.5px]">
                {result.safeToSpendAfter < 0 ? "Short by" : "Safe after"}
              </span>
              <span className="font-bold">
                {formatINR(result.safeToSpendAfter < 0 ? result.shortfall : result.safeToSpendAfter)}
              </span>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <span className="opacity-75 block text-[10.5px]">
                New daily ({result.remainingDays}d left)
              </span>
              <span className="font-bold">{formatINR(result.dailyAfter)}/day</span>
            </div>
          </div>

          {result.goalEffect && (
            <p className="pt-1.5 border-t border-current/15 flex items-start gap-1.5 text-[11px] leading-snug">
              <Target className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{result.goalEffect.note}</span>
            </p>
          )}

          {response?.ttsError && (
            <p className="text-[11px] opacity-80 italic">{response.ttsError}</p>
          )}
        </div>
      )}
    </article>
  );
}
