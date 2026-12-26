# DhanaMitra — ధనమిత్ర

**Your Voice Savings Friend** — a mobile-first, Telugu-first voice expense coach for India.

Just say what you spent — *"స్విగ్గీలో 340 రూపాయలకు బిర్యానీ ఆర్డర్ చేశాను"* — and DhanaMitra
transcribes it, extracts the amount / merchant / category / date, saves the expense,
gives a short budget-aware coaching tip (*nudge*), and speaks the confirmation back to you.
You can also photograph a bill and let Sarvam Document AI read it, then review before saving.

Powered end-to-end by **Sarvam AI**: Saaras v4 speech-to-text → Sarvam 105B extraction →
Bulbul v4 Flash text-to-speech, plus Sarvam Document AI for bills.

![DhanaMitra home design](./design/stitch_dhanamitra_telugu_expense_tracker/dhanamitra_home/screen.png)

## Table of Contents

- [Features](#features)
- [How It Works](#how-it-works)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [Data & Storage](#data--storage)
- [Scripts](#scripts)
- [Deployment Notes](#deployment-notes)
- [Privacy & Security](#privacy--security)
- [Troubleshooting](#troubleshooting)
- [Known Limitations](#known-limitations)
- [Design Reference](#design-reference)

## Features

### 🎙️ Voice expense logging

- Hold or tap the big tri-colour microphone button (auto-stops at 30 s), or upload an audio clip.
- Speech-to-text with **Sarvam Saaras v4** (`saaras:v4`, `mode: "transcribe"`) across 23
  Indian language codes (Hindi, Bengali, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil,
  Telugu, Indian English, Gujarati, Assamese, Urdu, Nepali, Konkani, Kashmiri, Sindhi,
  Sanskrit, Santali, Manipuri, Bodo, Maithili, Dogri), including Tenglish / Hinglish mixes.
- **Auto language detection** (default) or an explicit language pill: Auto, తెలుగు, हिंदी,
  English, தமிழ், ಕನ್ನಡ, മലയാളം. A picked language is honoured strictly; in Auto mode the
  reply always follows the detected language — never a hard-coded default.
- Extraction with **Sarvam 105B** returning strict JSON
  `{ amount, merchant, category, date, nudge, spoken_reply }`. The model is given your current
  spend vs. budget, so the nudge is coaching, not generic.
- Spoken confirmation with **Bulbul v4 Flash** (`bulbul:v4-flash`, MP3 returned as base64 and
  auto-played), using a native speaker persona per language
  (Telugu `kavitha_te_conversation`, Hindi `simran_hi_conversation`, Kannada
  `chaitra_kn_conversation`, Tamil `gokul_ta_narration`, Bengali `arnab_bn_conversation`,
  Gujarati `pooja_gu_conversational`, Marathi `ishita_mr_conversational`, Punjabi
  `anand_pa_conversation`, English `simran_en_conversation`, overridable via `SARVAM_TTS_SPEAKER`).
  Languages without a Bulbul v4 persona (e.g. Malayalam, Odia) fall back to a text reply with a
  `ttsError` reason — the expense is still saved.

### 🧾 Receipt / bill scanning

- “Scan bill” from camera (JPG/PNG) or file upload (JPG, PNG, or 1–2 page PDF, max 10 MB),
  rate-limited to 6 scans/minute/IP.
- Extraction with **Sarvam Document AI** under a strict schema: **only the final payable grand
  total** (never subtotal, GST, discount or cash tendered), merchant, category, and the bill
  date parsed strictly day-first as Indian `DD/MM/YYYY`. Missing/illegible fields come back
  `null` — the system never guesses.
- A review card highlights missing fields (red) and low-confidence fields below 0.75 (amber),
  warns about possible duplicates (same amount + date/merchant), and **nothing is saved until
  you tap “Save expense”**. Uploaded files are deleted from the server immediately after reading.

### 💰 Budget & everyday-spend guardrails

- Monthly budget (default ₹25,000, editable in the UI from ₹1 to ₹1 crore) with a
  green → amber → coral progress bar and over-budget state.
- A separate **daily everyday limit** (default ₹500): `Bills & Utilities` (rent & bills) are
  counted separately and excluded from the daily/weekly “everyday” totals.
- Categories: Food & Dining, Groceries, Transport, Bills & Utilities, Shopping, Health,
  Entertainment, Travel, Education, Other.

### 📊 Insights & check-ins

- **Insights tab** — Daily / Weekly (Mon–Sun) / Monthly / Yearly views computed in IST
  (Asia/Kolkata), Recharts bar & donut charts, period-over-period delta, and a ranked
  category breakdown.
- **Check-in tab** — daily “Did you spend anything else today?” prompt with saved/over
  amounts and a check-in streak, plus a Sunday weekly review (biggest category + one goal
  for next week), all localised in English, Telugu, Hindi, Tamil, Kannada and Malayalam.
- **Web Push reminders** (VAPID, service worker in `frontend/public/sw.js`): daily at 21:00
  IST and weekly on Sunday at 20:00 IST by default — both configurable, with a test-reminder
  button. The backend scheduler ticks every 30 s in IST and de-duplicates via persisted state.

### 👤 Accounts

- Sign-in / create-account screen (`AuthScreen.jsx`) backed by register / login / logout /
  current-user endpoints with scrypt password hashing, timing-safe verification, hashed
  session tokens in an `httpOnly` 30-day cookie (`dm_session`), and failed-attempt rate
  limiting (5 per 15 min per IP + email). The app stays on the auth screen until you sign in,
  and every data endpoint (expenses, voice, receipts, settings, push) requires that session.
- Per-user expenses, budget, settings, push subscriptions and scheduler state stored in
  SQLite (built-in `node:sqlite`, WAL mode); the push scheduler iterates users and sends each
  person only their own reminders.
- A one-time **legacy claim** flow (`LEGACY_CLAIM_CODE`, with an in-app import banner) that
  idempotently migrates the older local `expenses.json` / `settings.json` data into the
  signed-in account without modifying the original files.

### 🎨 Interface

- React 19 + Vite 8 + Tailwind CSS 4, mobile-first with a 3-tab bottom bar
  (Home · Insights · Check-in), light / dark / system themes persisted in `localStorage`.
- “Festive Morning” design: India-green primary, saffron accents, rangoli dot motif,
  tri-colour rings/ribbons, Plus Jakarta Sans + Noto Sans Telugu.

## How It Works

```mermaid
flowchart LR
    subgraph Voice["Voice logging"]
        A["Tap / hold mic or upload audio"] --> B["POST /api/expense/voice"]
        B --> C["Saaras v4<br/>speech-to-text"]
        C --> D["Sarvam 105B<br/>strict-JSON extraction<br/>+ budget-aware nudge"]
        D --> E["Bulbul v4 Flash<br/>spoken confirmation (MP3)"]
        E --> F["UI auto-plays reply<br/>+ shows receipt card"]
    end
    subgraph Receipt["Bill scanning"]
        G["Photo / JPG / PNG / PDF"] --> H["POST /api/expense/receipt"]
        H --> I["Sarvam Document AI<br/>grand total, merchant,<br/>date, category + confidence"]
        I --> J["Review card<br/>(missing / low-confidence<br/>/ duplicate warnings)"]
        J --> K["POST /api/expenses<br/>(only on confirm)"]
    end
    subgraph Explore["Understand & remember"]
        L["Insights<br/>daily · weekly · monthly · yearly (IST)"]
        M["Daily 9 PM & Sunday check-ins<br/>Web Push (VAPID) + streak"]
    end
    D --> L
    K --> L
    L --> M
```

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, Vite 8, Tailwind CSS 4 (`@tailwindcss/vite`), Recharts 3, Lucide icons |
| Backend | Node.js (ES modules), Express 5, Multer 2, CORS, dotenv |
| AI | Sarvam AI (`sarvamai` SDK) — Saaras v4 STT, Sarvam 105B chat, Bulbul v4 Flash TTS, Document AI |
| Database | SQLite via built-in `node:sqlite` (`DatabaseSync`, WAL), per-user tables (see [Data & Storage](#data--storage)) |
| Auth | scrypt password hashing, SHA-256-hashed session tokens, httpOnly cookies |
| Push | Web Push API + VAPID (`web-push`), PWA service worker |
| Lint | Oxlint |

## Project Structure

```text
sarvam-expense-coach/
├── README.md
├── backend/
│   ├── server.js          # Express API: voice pipeline, auth-guarded expenses/budget,
│   │                      # receipt & push routes, CORS, multer uploads
│   ├── db.js              # SQLite schema + per-user expense/settings queries, legacy claim
│   ├── auth.js            # scrypt hashing, sessions/cookies, auth attempt limiter
│   ├── receiptService.js  # Document AI extract + polling, PDF page count,
│   │                      # Indian DD/MM/YYYY parsing, confidence & duplicate checks
│   ├── pushService.js     # VAPID init, per-user settings/subscriptions (SQLite),
│   │                      # IST scheduler, daily/weekly check-in summaries
│   ├── i18n.js            # Localised greetings & daily/weekly/test push bodies (6 languages)
│   ├── data/
│   │   ├── expenses.json  # Legacy JSON data (claim-legacy import source only)
│   │   ├── settings.json  # Legacy JSON settings (claim-legacy import source only)
│   │   ├── vapid-keys.json  # Auto-generated VAPID keys (git-ignored)
│   │   └── dhanamitra.db  # SQLite database: users, expenses, settings, push (git-ignored)
│   ├── uploads/           # Temporary bill uploads — deleted after each scan (git-ignored)
│   ├── .env.example       # Environment template (no real secrets)
│   └── package.json
└── frontend/
    ├── index.html         # Shell: theme bootstrap, fonts, title “DhanaMitra — Your Voice Savings Friend”
    ├── vite.config.js     # React + Tailwind plugins; dev proxy /api → http://localhost:5000
    ├── public/
    │   ├── sw.js          # Service worker: push display + notification click routing
    │   ├── dhanamitra-logo-round.png, dhanamitra-icon-192.png, favicon.svg, icons.svg
    └── src/
        ├── main.jsx
        ├── App.jsx        # Tabs (Home/Insights/Check-in), budget card, Today card,
        │                  # voice + receipt orchestration, language pills
        ├── index.css      # Tailwind 4 theme tokens (light/dark), festive/tri-colour utilities
        ├── components/
        │   ├── AuthScreen.jsx          # Sign-in / create-account gate shown before the app
        │   ├── VoiceRecorderCard.jsx   # Hold/tap mic (MediaRecorder), audio upload, scan-bill entry + consent
        │   ├── TranscriptCoachCard.jsx # Transcript, parsed badges, nudge, auto-playing Bulbul reply
        │   ├── ReceiptReviewCard.jsx   # Editable review of scanned bill before saving
        │   ├── TransactionsList.jsx    # Recent expenses with category icons + delete
        │   ├── CategoryChartCard.jsx   # Donut/bar spending breakdown (recharts)
        │   ├── InsightsView.jsx        # Daily/weekly/monthly/yearly charts & category ranking
        │   ├── CheckInView.jsx         # Daily/weekly check-ins, streak, reminder settings, test push
        │   ├── BottomNav.jsx           # Fixed 3-tab navigation
        │   └── ThemeToggle.jsx         # Light / dark / system theme picker
        └── utils/
            ├── formatters.js  # INR/date formatting, categories, language options, sample prompts
            ├── i18n.js        # UI copy, greetings, brand script names (6 languages)
            ├── insights.js    # IST period bucketing & previous-period comparison
            └── pushClient.js  # Service-worker registration & push subscription helpers
└── design/
    └── stitch_dhanamitra_telugu_expense_tracker/   # Stitch design exports (HTML + screen.png per screen)
```

## Prerequisites

- **Node.js 22+** (the backend uses the built-in `node:sqlite` module; developed on Node 24) and npm.
- A **Sarvam AI API key** ([sarvam.ai](https://www.sarvam.ai)) for voice, LLM, TTS and Document AI calls.
- A modern browser. Microphone and Web Push require a secure context — `http://localhost`
  counts as secure; on a real device use HTTPS.

## Quick Start

### 1. Backend

```bash
cd backend
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
# then set SARVAM_API_KEY in .env (see Environment Variables)
npm install
npm start                   # or: npm run dev  (node --watch)
```

Runs at `http://localhost:5000`. Check `GET /api/health` — it reports `hasApiKey`,
the database filename, and legacy-data claim status.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Opens at `http://localhost:5173`. Vite proxies `/api` to `http://localhost:5000`, so no
CORS or base-URL setup is needed locally.

### Try it

1. Create an account on the sign-in screen (or sign in), then tap the mic and say:
   *“స్విగ్గీలో 340 రూపాయలకు బిర్యానీ ఆర్డర్ చేశాను”* (or tap a sample chip).
   If you have pre-account local data and `LEGACY_CLAIM_CODE` is configured, an
   “Import expenses” banner on Home claims it into your account.
2. Hear the spoken confirmation, see the amount/merchant/category/date receipt card and the nudge.
3. Use **Scan bill** with a photo or PDF of a bill, correct anything highlighted, then save.
4. Open **Insights** for period charts and **Check-in** to set reminder times and send a test push.

## Environment Variables

Copy `backend/.env.example` to `backend/.env`:

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `SARVAM_API_KEY` | **Yes** | — | Sarvam AI subscription key (server-only; never expose it in the frontend) |
| `PORT` | No | `5000` | Backend port |
| `MONTHLY_BUDGET` | No | `25000` | Default monthly budget (₹) for new accounts |
| `FRONTEND_ORIGIN` | No | reflect request origin | Comma-separated allowed CORS origin(s), e.g. `http://localhost:5173` |
| `SARVAM_TTS_SPEAKER` | No | per-language persona | Override the Bulbul v4 Flash speaker |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | No | auto-generated into `data/vapid-keys.json` | Web Push VAPID keys; subject defaults to `mailto:hello@dhanamitra.app` |
| `DATABASE_PATH` | No | `./data/dhanamitra.db` | SQLite file path — point this at persistent storage when hosted |
| `LEGACY_CLAIM_CODE` | No | unset (claim disabled) | One-time setup code required to claim pre-login JSON data |
| `NODE_ENV` | No | — | Set to `production` on HTTPS hosts so the session cookie gets the `Secure` flag |

Frontend (optional): set `VITE_API_URL` at build time to point at a separately hosted API;
when unset, requests use the Vite dev proxy (relative `/api`).

## API Reference

Base URL: `http://localhost:5000`. JSON everywhere; errors are `{ "error": "..." }`
with a suitable HTTP status. 🔒 = requires the `dm_session` session cookie.

| Method & path | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | – | `{ status, hasApiKey, databasePath, hasLegacyData, legacyClaimed, legacyClaimConfigured }` |
| `POST /api/auth/register` | – | `{ name, email, password }` (password ≥ 8 chars) → `201 { user, …legacyStatus }`, sets session cookie |
| `POST /api/auth/login` | – | `{ email, password }` → `{ user, …legacyStatus }`, sets session cookie |
| `POST /api/auth/logout` | – | Revokes the session and clears the cookie |
| `GET /api/auth/me` | 🔒 | Current user |
| `POST /api/auth/claim-legacy` | 🔒 | `{ setupCode }` migrates legacy JSON expenses/settings into this account (idempotent; one account only) |
| `GET /api/expenses` | 🔒 | Per-user expenses plus `categoryTotals`, `totalSpent`, `monthlyBudget`, `remainingBudget`, `percentUsed`, `isOverBudget`, `count` |
| `POST /api/expenses` | 🔒 | Save a confirmed expense `{ amount, merchant, category, date }` (`date` as `DD/MM/YYYY` or `YYYY-MM-DD`; optional `nudge`, `source`, `isPrivate`, `languageCode`) → `201 { expense, budgetSummary }` |
| `DELETE /api/expenses/:id` | 🔒 | Delete one of your expenses → updated list + budget summary |
| `PUT /api/budget` | 🔒 | `{ monthlyBudget }` (₹1 – ₹1,00,00,000) → updated budget summary |
| `POST /api/expense/voice` | 🔒 | `multipart/form-data`: `audio` file (max 10 MB) + optional `languageCode` (`unknown` = auto-detect, or e.g. `te-IN`, `hi-IN`) → `201 { transcript, languageCode, languageName, requestedLanguage, detectedLanguage, parsed, expense, confirmationText, speaker, audioBase64, audioMimeType, ttsError, budgetSummary }` |
| `POST /api/expense/receipt` | 🔒 (rate-limited) | `multipart/form-data`: `receipt` file (JPG/PNG/PDF, max 10 MB, PDFs 1–2 pages) + optional `languageCode` → `{ extracted, fieldConfidence, missingFields, lowConfidenceFields, lowConfidenceThreshold, duplicateWarnings, jobId, status }` — extraction only, nothing is saved |
| `GET /api/settings` | 🔒 | Your reminder/budget settings, today's check-in summary, your subscription count |
| `PUT /api/settings` | 🔒 | Update `dailyEnabled`, `dailyTime`, `weeklyEnabled`, `weeklyTime`, `dailyLimit` (₹50–₹1,00,000), `monthlyBudget`, `preferredLanguage` (times are `HH:MM` IST) |
| `POST /api/checkin/complete` | 🔒 | Mark today's check-in done; advances your streak (idempotent per day) |
| `GET /api/push/public-key` | 🔒 | `{ publicKey }` VAPID application server key for subscribing |
| `POST /api/push/subscribe` | 🔒 | Save a Web Push subscription for your account (`{ subscription }` or the subscription object) |
| `DELETE /api/push/subscribe` | 🔒 | `{ endpoint }` removes one of your subscriptions |
| `POST /api/push/test` | 🔒 | `{ endpoint? }` sends a test reminder (to one of your endpoints, or all of yours) |

Text states:

- Voice: silent / inaudible recordings return `422`; missing file `400`; upload over 10 MB `400`.
- Receipt: unsupported type / >2-page PDF `400`; rate limit `429` with `Retry-After`;
  scan timeouts and unreadable bills return a 4xx/5xx error with a plain-language message.

## Data & Storage

All runtime data is per-user in SQLite (`backend/data/dhanamitra.db`, or `DATABASE_PATH`):
tables `users`, `sessions`, `expenses`, `user_settings`, `push_subscriptions`, `push_state`
and `meta`. The voice pipeline saves straight into the caller's `expenses` rows, settings /
check-ins / push state live in `user_settings` / `push_state`, and the scheduler sends each
user only their own reminders. Every data route is scoped by the session's `user_id` —
expenses and subscriptions queried for one account are never visible to another.

The older single-user JSON files (`backend/data/expenses.json`, `settings.json`) are kept
only as a migration source: `POST /api/auth/claim-legacy` copies them into a signed-in
account exactly once (tracked in `meta`, and only when `LEGACY_CLAIM_CODE` is configured);
the JSON files themselves are never modified or deleted by the claim.

Generated and git-ignored: `data/vapid-keys.json`, `data/backups/`, the SQLite
`-wal`/`-shm` files, and the temp `uploads/` folder.

## Scripts

Backend (`backend/package.json`):

| Script | Command |
| --- | --- |
| Start | `npm start` → `node server.js` |
| Dev (auto-restart) | `npm run dev` → `node --watch server.js` |

Frontend (`frontend/package.json`):

| Script | Command |
| --- | --- |
| Dev server | `npm run dev` → Vite on port 5173 with `/api` proxy |
| Production build | `npm run build` → `dist/` |
| Preview build | `npm run preview` |
| Lint | `npm run lint` → Oxlint (React + Oxc rules) |

There is currently no automated test suite in this repo.

## Deployment Notes

- **Backend**: `cd backend && npm install && npm start`. Host it anywhere Node 22+ runs.
  Set `DATABASE_PATH` to durable storage, `FRONTEND_ORIGIN` to your frontend origin,
  `NODE_ENV=production`, and a real `SARVAM_API_KEY`. The server exposes the API only — it
  does not serve the frontend build.
- **Frontend**: `cd frontend && npm run build`, then serve `dist/` from any static host.
  Set `VITE_API_URL` at build time if the API is on a different origin (CORS is enabled
  server-side with credentials for cookie auth).
- **HTTPS is required** in production for microphone access, service workers and Web Push
  (localhost is exempt).

## Privacy & Security

- `SARVAM_API_KEY` and the VAPID private key live only in `backend/.env` / server-side files
  and are never sent to the browser (`.env`, DB and key files are git-ignored).
- Passwords: scrypt with a per-user salt, verified in constant time. Session tokens are
  256-bit random values; only their SHA-256 hash is stored, in an `httpOnly`, `SameSite=Lax`
  cookie (30-day expiry, `Secure` in production).
- Receipt privacy: the first scan shows a consent notice; uploads are sent to Sarvam Document
  AI, kept only in a temp `uploads/` file during processing, and deleted afterwards
  (success or failure). Nothing from a scan is persisted until you confirm in the review card.
- Auth attempts and receipt scans are rate-limited in memory. Note this is per-process —
  use Redis/an external limiter if you run multiple instances.

## Troubleshooting

- **`SARVAM_API_KEY is missing…`** — set a real key in `backend/.env` (not the placeholder),
  then restart the backend. `GET /api/health` shows `hasApiKey: true` when configured.
- **Microphone not working** — allow mic permission, and use `localhost` or HTTPS. You can
  also upload an audio clip (wav/mp3/m4a/ogg/webm/flac) instead of recording.
- **“Audio unavailable for …” on a voice reply** — that language has no Bulbul v4 Flash
  persona yet (e.g. Malayalam/Odia); the reply is shown as text and the expense is still saved.
- **Receipt rejected** — only JPG/PNG or 1–2 page PDFs up to 10 MB; try a clearer, straighter
  photo. Dates must be readable as day-first `DD/MM/YYYY`.
- **No push notifications** — notifications must be granted (not blocked) in the browser;
  use the “Send test reminder” button in Check-in → Reminders to verify end-to-end delivery.
- **`401 Please sign in to continue`** — all data endpoints require a session cookie.
  Sign in on the auth screen, or call `/api/auth/register` / `/api/auth/login` with
  `credentials: "include"` (and `FRONTEND_ORIGIN` set to your frontend origin when the
  API is on a different host).

## Known Limitations

Being upfront about the current state of the codebase:

- **Sessions must be sent cross-origin:** when the frontend and API are on different
  origins, every fetch needs `credentials: "include"` and `FRONTEND_ORIGIN` must list the
  frontend origin exactly — otherwise data calls return `401`.
- `CategoryChartCard.jsx` is implemented but not currently rendered (Insights has its own
  charts); `App.css` is legacy and unused.
- Rate limiters (auth attempts, receipt scans) are in-memory per process.
- No automated tests, no CI, and no `LICENSE` file yet.

## Design Reference

Original Stitch explorations live in `design/stitch_dhanamitra_telugu_expense_tracker/`
(home in light/dark mode, insights, daily/weekly check-ins, reminder settings) together with
`dhanamitra_design_system.md`, which documents the “Festive Morning” palette (primary
`#065F46`, saffron `#FF9933`, India green `#138808`), typography (Plus Jakarta Sans +
Noto Sans Telugu), spacing, shapes and motion tokens implemented in `frontend/src/index.css`.

---

<p align="center"><i>DhanaMitra · ధనమిత్ర — your voice savings friend.</i></p>
