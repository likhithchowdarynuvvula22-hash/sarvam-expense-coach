import { AudioLines, Camera, FileSpreadsheet, Loader2, Lock, LockOpen, Mic, PenLine, ScanLine, Square, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatDuration, LANGUAGE_OPTIONS, SAMPLE_PROMPTS } from "../utils/formatters";

const HOLD_THRESHOLD_MS = 280;
const RECEIPT_CONSENT_KEY = "dhanamitra-receipt-consent";
const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;
const ALLOWED_RECEIPT_TYPES = new Set(["image/jpeg", "image/png", "application/pdf"]);

export default function VoiceRecorderCard({
  isProcessing,
  isScanningReceipt = false,
  statusLabel,
  selectedLanguage,
  isPrivate = false,
  onTogglePrivate,
  onOpenManualEntry,
  onOpenStatementImport,
  onAudioReady,
  onReceiptReady,
  onError,
}) {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [holdMode, setHoldMode] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [hintText, setHintText] = useState("");
  const [showScanMenu, setShowScanMenu] = useState(false);
  const [pendingConsentSource, setPendingConsentSource] = useState(null); // "camera" | "file" | null

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const cancelledRef = useRef(false);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const sourceRef = useRef(null);
  const rafRef = useRef(null);
  const smoothedLevelRef = useRef(0);
  const pointerDownTimeRef = useRef(0);
  const startedByPointerRef = useRef(false);
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const receiptFileInputRef = useRef(null);

  useEffect(() => {
    return () => {
      cleanupStream();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  function prefersReducedMotion() {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function stopAudioMeter() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.disconnect();
      } catch {
        // ignore disconnect errors
      }
      sourceRef.current = null;
    }
    analyserRef.current = null;
    if (audioContextRef.current) {
      const ctx = audioContextRef.current;
      audioContextRef.current = null;
      if (ctx.state !== "closed") {
        ctx.close().catch(() => {});
      }
    }
    smoothedLevelRef.current = 0;
    setMicLevel(0);
  }

  function startAudioMeter(stream) {
    stopAudioMeter();
    if (prefersReducedMotion()) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;

      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);

      audioContextRef.current = ctx;
      analyserRef.current = analyser;
      sourceRef.current = source;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const norm = (data[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / data.length);
        // Amplify conversational speech cleanly into [0, 1]
        const target = Math.min(1, Math.max(0, (rms - 0.015) * 4.5));
        const smoothed = smoothedLevelRef.current * 0.74 + target * 0.26;
        smoothedLevelRef.current = smoothed;
        setMicLevel(smoothed);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      stopAudioMeter();
    }
  }

  function cleanupStream() {
    stopAudioMeter();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }

  function pickMimeType() {
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg;codecs=opus",
    ];
    if (typeof MediaRecorder === "undefined") return "";
    return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
  }

  async function startRecording() {
    if (isRecording || isProcessing) return;

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      onError?.("Your browser does not support voice recording. Try uploading an audio file instead.");
      return;
    }

    try {
      onError?.("");
      setHintText("");
      cancelledRef.current = false;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      startAudioMeter(stream);

      const mimeType = pickMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = cancelledRef.current;
        cancelledRef.current = false;
        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];
        cleanupStream();
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setIsRecording(false);
        setHoldMode(false);
        setElapsedSeconds(0);

        if (wasCancelled) return;

        if (blob.size < 1000) {
          onError?.("Recording was too short. Hold or tap to speak for at least a second.");
          return;
        }

        const ext = finalMime.includes("mp4")
          ? "m4a"
          : finalMime.includes("ogg")
            ? "ogg"
            : "webm";
        onAudioReady(blob, `expense-${Date.now()}.${ext}`);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(200);
      setIsRecording(true);
      setElapsedSeconds(0);

      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => {
          if (prev >= 29) {
            stopRecording();
            return 30;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      cleanupStream();
      setIsRecording(false);
      onError?.(
        err?.name === "NotAllowedError"
          ? "Microphone permission denied. Please allow mic access or upload an audio clip."
          : "Could not access microphone. Please check your device settings.",
      );
    }
  }

  function stopRecording() {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    } else {
      cleanupStream();
      setIsRecording(false);
    }
  }

  function cancelRecording() {
    cancelledRef.current = true;
    stopRecording();
  }

  function handlePointerDown(e) {
    if (isProcessing || e.button > 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointerDownTimeRef.current = Date.now();

    if (!isRecording) {
      startedByPointerRef.current = true;
      setHoldMode(true);
      startRecording();
    } else {
      startedByPointerRef.current = false;
    }
  }

  function handlePointerUp() {
    if (isProcessing) return;
    const heldMs = Date.now() - pointerDownTimeRef.current;

    if (startedByPointerRef.current) {
      if (heldMs >= HOLD_THRESHOLD_MS) {
        stopRecording();
      } else {
        setHoldMode(false);
      }
      startedByPointerRef.current = false;
    } else if (isRecording) {
      stopRecording();
    }
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    onError?.("");
    setHintText("");
    onAudioReady(file, file.name);
    e.target.value = "";
  }

  function hasReceiptConsent() {
    try {
      return localStorage.getItem(RECEIPT_CONSENT_KEY) === "accepted";
    } catch {
      return false;
    }
  }

  function triggerReceiptPicker(source) {
    setShowScanMenu(false);
    if (!hasReceiptConsent()) {
      setPendingConsentSource(source);
      return;
    }
    if (source === "camera") cameraInputRef.current?.click();
    else receiptFileInputRef.current?.click();
  }

  function confirmConsentAndOpen() {
    try {
      localStorage.setItem(RECEIPT_CONSENT_KEY, "accepted");
    } catch {
      // continue even if storage is unavailable
    }
    const source = pendingConsentSource;
    setPendingConsentSource(null);
    if (source === "camera") cameraInputRef.current?.click();
    else receiptFileInputRef.current?.click();
  }

  function handleReceiptFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!ALLOWED_RECEIPT_TYPES.has((file.type || "").toLowerCase())) {
      onError?.("Unsupported bill file type. Please upload a JPG, PNG, or 1–2 page PDF.");
      return;
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      onError?.("Bill file is too large. Maximum size is 10 MB.");
      return;
    }

    onError?.("");
    setHintText("");
    onReceiptReady?.(file);
  }

  const activeLang =
    LANGUAGE_OPTIONS.find((lang) => lang.code === selectedLanguage) || LANGUAGE_OPTIONS[0];

  return (
    <section
      className="flex flex-col items-center text-center gap-3 py-2"
      aria-label="Voice expense logger"
    >
      {/* Hero Mic Button with Saffron-White-Green Tri-Color Ring */}
      <div className="relative flex items-center justify-center">
        {isRecording && (
          <div
            className="absolute w-36 h-36 sm:w-40 sm:h-40 rounded-full bg-light-saffron-soft dark:bg-dark-saffron-soft mic-listening-halo"
            aria-hidden="true"
          />
        )}

        <div className="tricolor-mic-ring p-1.5 rounded-full relative z-10">
          <div className="bg-light-surface-card dark:bg-dark-surface-card p-1.5 rounded-full">
            <button
              type="button"
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={() => {
                if (isRecording && holdMode) stopRecording();
              }}
              disabled={isProcessing}
              aria-label={
                isRecording
                  ? "Stop recording expense"
                  : "Hold or tap to record expense by voice"
              }
              className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full flex flex-col items-center justify-center gap-1 shadow-md transition-transform duration-180 select-none touch-none cursor-pointer focus:outline-none focus-visible:ring-4 focus-visible:ring-light-saffron dark:focus-visible:ring-dark-saffron active:scale-95 ${
                isProcessing
                  ? "bg-light-ink-green dark:bg-dark-surface-subtle text-white cursor-wait"
                  : isRecording
                    ? "bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error scale-105"
                    : "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-95"
              }`}
            >
              {isProcessing ? (
                <Loader2 className="w-9 h-9 animate-spin" aria-hidden="true" />
              ) : isRecording ? (
                <>
                  <Square className="w-7 h-7 fill-current" aria-hidden="true" />
                  <span className="text-[11px] font-bold tabular-nums leading-none">
                    {formatDuration(elapsedSeconds)}
                  </span>
                </>
              ) : (
                <Mic className="w-9 h-9" strokeWidth={2.2} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-0.5">
        <p className="text-base font-semibold text-light-primary dark:text-dark-primary">
          {isProcessing
            ? statusLabel || "Coaching your expense..."
            : isRecording
              ? holdMode
                ? "Listening… release to send"
                : "Listening… tap again to stop"
              : "Hold or tap to record"}
        </p>
        <p className="text-xs font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted">
          {activeLang.prompt}
        </p>
      </div>

      {/* Sample phrase chips */}
      <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 w-full max-w-full">
        {SAMPLE_PROMPTS.map((chip) => (
          <button
            key={chip.text}
            type="button"
            disabled={isProcessing || isRecording}
            onClick={() =>
              setHintText(`Tap the mic and try saying ${chip.text}`)
            }
            className={`inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline px-3 py-1.5 text-xs font-medium max-w-full text-left transition-colors cursor-pointer disabled:opacity-50 ${
              chip.accent
                ? "bg-light-saffron-soft dark:bg-dark-saffron-soft text-light-on-saffron-soft dark:text-dark-on-saffron-soft hover:bg-light-saffron dark:hover:bg-dark-saffron hover:text-light-on-saffron dark:hover:text-dark-on-saffron"
                : "bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-subtle dark:text-dark-on-surface-subtle hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft hover:text-light-on-primary-soft dark:hover:text-dark-on-primary-soft"
            }`}
          >
            {chip.accent ? (
              <AudioLines
                className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary shrink-0"
                aria-hidden="true"
              />
            ) : (
              <Mic
                className="w-3.5 h-3.5 text-light-primary dark:text-dark-primary shrink-0"
                aria-hidden="true"
              />
            )}
            <span className="leading-snug break-words">{chip.text}</span>
          </button>
        ))}
      </div>

      {hintText && (
        <p className="text-[11px] font-medium text-light-primary dark:text-dark-primary px-3">
          {hintText}
        </p>
      )}

      {/* Secondary actions: Upload audio clip + Scan bill */}
      <div className="pt-1 flex flex-wrap items-center justify-center gap-2 relative">
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.wav,.mp3,.m4a,.ogg,.webm,.flac"
          onChange={handleFileChange}
          className="hidden"
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/jpeg,image/png"
          capture="environment"
          onChange={handleReceiptFileChange}
          className="hidden"
        />
        <input
          ref={receiptFileInputRef}
          type="file"
          accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf"
          onChange={handleReceiptFileChange}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isProcessing || isRecording || isScanningReceipt}
          className="inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-3 py-1.5 text-xs font-medium text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          Upload audio clip
        </button>

        {onTogglePrivate && (
          <button
            type="button"
            onClick={() => onTogglePrivate(!isPrivate)}
            aria-pressed={isPrivate}
            title="Private expenses count in family totals, but merchant, transcript, coach tip, and category are hidden from others"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              isPrivate
                ? "bg-light-primary-soft dark:bg-dark-primary-soft border-light-primary/40 dark:border-dark-primary/40 text-light-primary dark:text-dark-primary"
                : "border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card text-light-on-surface-muted dark:text-dark-on-surface-muted hover:text-light-primary dark:hover:text-dark-primary"
            }`}
          >
            {isPrivate ? (
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <LockOpen className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{isPrivate ? "Private entry" : "Share with family"}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowScanMenu((v) => !v)}
          disabled={isProcessing || isRecording || isScanningReceipt}
          className="inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline bg-light-saffron-soft dark:bg-dark-saffron-soft px-3.5 py-1.5 text-xs font-semibold text-light-on-saffron-soft dark:text-dark-on-saffron-soft hover:bg-light-saffron dark:hover:bg-dark-saffron hover:text-light-on-saffron dark:hover:text-dark-on-saffron transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {isScanningReceipt ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <ScanLine className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{isScanningReceipt ? "Scanning bill..." : "Scan bill"}</span>
        </button>

        {onOpenManualEntry && (
          <button
            type="button"
            onClick={onOpenManualEntry}
            disabled={isProcessing || isRecording || isScanningReceipt}
            className="inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-3.5 py-1.5 text-xs font-semibold text-light-on-surface-card dark:text-dark-on-surface-card hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft hover:text-light-primary dark:hover:text-dark-primary transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add manually</span>
          </button>
        )}

        {onOpenStatementImport && (
          <button
            type="button"
            onClick={onOpenStatementImport}
            disabled={isProcessing || isRecording || isScanningReceipt}
            className="inline-flex items-center gap-1.5 rounded-full border border-light-outline dark:border-dark-outline bg-light-surface-card dark:bg-dark-surface-card px-3.5 py-1.5 text-xs font-semibold text-light-on-surface-card dark:text-dark-on-surface-card hover:bg-light-primary-soft dark:hover:bg-dark-primary-soft hover:text-light-primary dark:hover:text-dark-primary transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Import CSV</span>
          </button>
        )}

        {showScanMenu && !isScanningReceipt && (
          <div className="w-full flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => triggerReceiptPicker("camera")}
              className="inline-flex items-center gap-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-3 py-1.5 text-xs font-semibold shadow-xs cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
              Take photo
            </button>
            <button
              type="button"
              onClick={() => triggerReceiptPicker("file")}
              className="inline-flex items-center gap-1.5 rounded-full bg-light-surface-card dark:bg-dark-surface-card border border-light-outline dark:border-dark-outline text-light-on-surface dark:text-dark-on-surface px-3 py-1.5 text-xs font-semibold shadow-xs cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Upload JPG / PNG / PDF
            </button>
          </div>
        )}
      </div>

      {/* First-upload privacy notice before sending bill to Sarvam */}
      {pendingConsentSource && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Bill scanning privacy notice"
          className="w-full mt-2 rounded-2xl bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline p-3.5 text-left flex flex-col gap-2.5 shadow-sm"
        >
          <p className="text-xs font-semibold text-light-on-surface dark:text-dark-on-surface">
            Send bill to Sarvam AI for reading?
          </p>
          <p className="text-xs text-light-on-surface-muted dark:text-dark-on-surface-muted leading-relaxed">
            Your uploaded photo or 1–2 page PDF is sent to Sarvam AI (Document AI) to read the
            final total, merchant, date, and category. The file is deleted from the server right
            after reading, and nothing is saved until you confirm.
          </p>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingConsentSource(null)}
              className="rounded-full px-3 py-1.5 text-xs font-semibold bg-light-surface-subtle dark:bg-dark-surface-subtle text-light-on-surface dark:text-dark-on-surface cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmConsentAndOpen}
              className="rounded-full px-3.5 py-1.5 text-xs font-semibold bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary cursor-pointer"
            >
              Got it, continue
            </button>
          </div>
        </div>
      )}
      {/* Listening Overlay: live saffron, white, and green aurora bloom reacting to mic volume */}
      {isRecording && (
        <div
          role="dialog"
          aria-live="polite"
          aria-label="Listening for your expense"
          className="fixed inset-x-0 bottom-0 z-40 pointer-events-none flex flex-col items-center justify-end h-56 sm:h-64 overflow-hidden"
        >
          {/* Subtle contrast scrim so the white band is clearly visible in light AND dark modes */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-slate-900/20 via-slate-900/5 to-transparent dark:from-black/55 dark:via-black/20"
          />

          {/* Three blooming aurora ribbons driven by live micLevel */}
          <div
            aria-hidden="true"
            className={`aurora-ribbon-saffron absolute -bottom-10 left-[-8%] w-[52%] h-40 rounded-full transition-transform duration-100 ${
              micLevel < 0.04 ? "aurora-idle-saffron" : ""
            }`}
            style={{
              transform: `scaleY(${0.75 + micLevel * 0.95}) scaleX(${1 + micLevel * 0.14})`,
              opacity: 0.65 + micLevel * 0.35,
            }}
          />
          <div
            aria-hidden="true"
            className="aurora-ribbon-white absolute -bottom-8 left-[22%] w-[56%] h-44 rounded-full transition-transform duration-100 ring-1 ring-slate-200/50 dark:ring-white/20"
            style={{
              transform: `scaleY(${0.78 + micLevel * 1.05}) scaleX(${1 + micLevel * 0.12})`,
              opacity: 0.8 + micLevel * 0.2,
            }}
          />
          <div
            aria-hidden="true"
            className={`aurora-ribbon-green absolute -bottom-10 right-[-8%] w-[52%] h-40 rounded-full transition-transform duration-100 ${
              micLevel < 0.04 ? "aurora-idle-green" : ""
            }`}
            style={{
              transform: `scaleY(${0.75 + micLevel * 0.95}) scaleX(${1 + micLevel * 0.14})`,
              opacity: 0.65 + micLevel * 0.35,
            }}
          />

          {/* Clear interactive controls above the bloom */}
          <div className="relative z-10 pointer-events-auto mb-6 flex items-center gap-3 rounded-full bg-light-surface-card/95 dark:bg-dark-surface-card/95 border border-light-outline dark:border-dark-outline px-4 py-2 shadow-lg backdrop-blur-md">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums">
              <span className="w-2 h-2 rounded-full bg-light-progress-coral dark:bg-dark-progress-coral" aria-hidden="true" />
              Listening · {formatDuration(elapsedSeconds)} / 0:30
            </span>
            <button
              type="button"
              onClick={cancelRecording}
              className="rounded-full border border-light-outline dark:border-dark-outline px-3 py-1 text-xs font-semibold hover:bg-light-surface-subtle dark:hover:bg-dark-surface-subtle cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-3.5 py-1 text-xs font-semibold shadow-sm hover:opacity-95 cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
