import {
  AlertCircle,
  Leaf,
  Pause,
  Play,
  ReceiptText,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatDisplayDate, formatINR } from "../utils/formatters";

export default function TranscriptCoachCard({ result, isProcessing, error }) {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const audioSrc = result?.audioBase64
    ? `data:${result.audioMimeType || "audio/mpeg"};base64,${result.audioBase64}`
    : null;

  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioSrc || !audioEl) return;

    let cancelled = false;
    setAutoplayBlocked(false);

    audioEl.src = audioSrc;
    audioEl.load();

    audioEl
      .play()
      .then(() => {
        if (!cancelled) {
          setIsPlaying(true);
          setAutoplayBlocked(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsPlaying(false);
          setAutoplayBlocked(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [audioSrc, result?.expense?.id]);

  function togglePlayback() {
    const audioEl = audioRef.current;
    if (!audioEl || !audioSrc) return;

    if (isPlaying) {
      audioEl.pause();
      setIsPlaying(false);
    } else {
      audioEl.currentTime = audioEl.ended ? 0 : audioEl.currentTime;
      audioEl
        .play()
        .then(() => {
          setIsPlaying(true);
          setAutoplayBlocked(false);
        })
        .catch(() => setAutoplayBlocked(true));
    }
  }

  // Keep the Home screen airy when idle; show card when processing, error, or result exists
  if (!isProcessing && !error && !result) {
    return null;
  }

  return (
    <article className="w-full rounded-3xl bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-card dark:text-dark-on-surface-card border border-light-outline dark:border-dark-outline shadow-sm overflow-hidden">
      <audio
        ref={audioRef}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        className="hidden"
      />

      {/* Tri-color ribbon matching DhanaMitra Receipt design */}
      <div className="tricolor-receipt-bar h-1.5 w-full" aria-hidden="true" />

      <div className="p-4 flex flex-col gap-3">
        <header className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
              <ReceiptText className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-light-on-surface-card dark:text-dark-on-surface-card leading-tight">
                DhanaMitra Receipt
              </h3>
              <p className="text-[11px] text-light-on-surface-muted dark:text-dark-on-surface-muted">
                {result?.languageName
                  ? `Saved · ${result.languageName}`
                  : result?.languageCode
                    ? `Saved · ${result.languageCode}`
                    : "Voice coach reply"}
              </p>
            </div>
          </div>

          {audioSrc && (
            <button
              type="button"
              onClick={togglePlayback}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                isPlaying
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                  : autoplayBlocked
                    ? "bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft animate-pulse"
                    : "bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft"
              }`}
            >
              {isPlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Playing</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  <span>{autoplayBlocked ? "Tap to Play" : "Replay"}</span>
                </>
              )}
            </button>
          )}
        </header>

        {error && (
          <div className="rounded-2xl bg-light-error-soft dark:bg-dark-error-soft text-light-on-error-soft dark:text-dark-on-error-soft p-3 flex items-start gap-2 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {isProcessing && (
          <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5 space-y-2 animate-pulse">
            <div className="h-3.5 w-3/4 rounded bg-light-surface-subtle dark:bg-dark-surface-subtle" />
            <div className="h-3.5 w-1/2 rounded bg-light-surface-subtle dark:bg-dark-surface-subtle" />
          </div>
        )}

        {!isProcessing && result && (
          <div className="flex flex-col gap-3">
            {/* Spoken transcript */}
            <div className="rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3">
              <p className="text-sm font-medium text-light-on-surface dark:text-dark-on-surface leading-relaxed">
                “{result.transcript}”
              </p>
            </div>

            {/* 2x2 Badges: Amount, Merchant, Category, Date */}
            {result.parsed && (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft p-2.5 flex flex-col gap-0.5">
                  <span className="text-[11px] font-semibold opacity-80">Amount</span>
                  <span className="text-xl font-bold tabular-nums">
                    {formatINR(result.parsed.amount)}
                  </span>
                </div>

                <div className="rounded-xl bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft p-2.5 flex flex-col gap-0.5">
                  <span className="text-[11px] font-semibold opacity-80">Merchant</span>
                  <span className="text-sm font-semibold truncate">{result.parsed.merchant}</span>
                </div>

                <div className="rounded-xl bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-subtle dark:text-dark-on-surface-subtle p-2.5 flex flex-col gap-0.5">
                  <span className="text-[11px] font-semibold opacity-80">Category</span>
                  <span className="text-xs font-semibold truncate">{result.parsed.category}</span>
                </div>

                <div className="rounded-xl bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface-subtle dark:text-dark-on-surface-subtle p-2.5 flex flex-col gap-0.5">
                  <span className="text-[11px] font-semibold opacity-80">Date</span>
                  <span className="text-xs font-semibold">
                    {formatDisplayDate(result.parsed.date)}
                  </span>
                </div>
              </div>
            )}

            {/* Friendly savings nudge + Bulbul reply */}
            <div className="rounded-2xl bg-light-primary-soft dark:bg-dark-primary-soft text-light-on-primary-soft dark:text-dark-on-primary-soft p-3 flex items-start gap-2.5">
              <div className="w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                {isPlaying ? (
                  <div className="flex items-end gap-[2px] h-4">
                    <span className="w-[2.5px] rounded-full bg-light-india-green dark:bg-dark-india-green eq-bar" />
                    <span
                      className="w-[2.5px] rounded-full bg-light-saffron dark:bg-dark-saffron eq-bar"
                      style={{ animationDelay: "0.2s" }}
                    />
                    <span
                      className="w-[2.5px] rounded-full bg-light-primary dark:bg-dark-primary eq-bar"
                      style={{ animationDelay: "0.4s" }}
                    />
                  </div>
                ) : audioSrc ? (
                  <Leaf
                    className="w-4 h-4 text-light-india-green dark:text-dark-india-green"
                    aria-hidden="true"
                  />
                ) : (
                  <VolumeX className="w-4 h-4 opacity-70" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-semibold leading-snug">{result.parsed?.nudge}</p>
                {result.confirmationText && (
                  <p className="text-xs opacity-85 leading-relaxed flex items-start gap-1">
                    {audioSrc && <Volume2 className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />}
                    <span>{result.confirmationText}</span>
                  </p>
                )}
                {result.ttsError && (
                  <p className="text-[11px] font-medium text-light-on-saffron-soft dark:text-dark-on-saffron-soft bg-light-saffron-soft/70 dark:bg-dark-saffron-soft/70 rounded-lg px-2 py-1">
                    Audio unavailable: {result.ttsError}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
