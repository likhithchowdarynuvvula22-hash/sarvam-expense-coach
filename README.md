<div align="center">
  <img src="./frontend/public/dhanamitra-logo-round.png" alt="DhanaMitra logo" width="112" height="112" />
  <h1>DhanaMitra </h1>
  <p><strong>Your Voice Savings Friend</strong></p>
</div>

DhanaMitra helps Indian households track everyday spending, understand where money goes, and build savings habits together — by voice, by scanning bills, or by quick manual entry. Families can share a single budget view while keeping personal expenses private, and every member can track their own private savings goals.

---

## Features

- **Voice Expense Logging**
  - Hold or tap the microphone button (auto-stops at 30 s) or upload an audio clip (up to 10 MB).
  - **Live tri-colour voice glow:** uses Web Audio (`AudioContext` + `AnalyserNode`) on the same recording stream to bloom saffron, white, and green aurora ribbons from the bottom as you speak, settling in silence, with a clear **Cancel** / **Stop** overlay and `prefers-reduced-motion` support.
  - Transcribes speech, extracts amount, merchant, category, date, and a short budget-aware coaching tip, saves the transaction, and plays back a spoken confirmation (when a voice persona exists for that language).
  - Includes a **Share with family / Private entry** toggle before recording.
- **Bill / Receipt Scanning**
  - Upload a JPG, PNG, or **1–2 page PDF** (max 10 MB) or take a camera photo.
  - Extracts the **final payable total** (not subtotal, tax, cash tendered, or change), merchant, Indian `DD/MM/YYYY` date, and category.
  - Shows a first-upload privacy notice before sending a bill to Sarvam AI, highlights missing and low-confidence fields (`< 0.75`), warns about possible duplicates, and saves **only after you confirm**.
  - Includes a **Private** checkbox on the review card. Uploaded files are deleted from the server immediately after processing.
- **Manual Expense Entry (Zero AI Credits)**
  - Accessible via **Add manually** beside **Scan bill** on Home and in **Check-in**.
  - Fields: required amount, required category (icon chips), optional merchant/item (defaults to category name), date (default today in `Asia/Kolkata`, no future dates), and per-row **Private / Shared** toggle.
  - Multi-item batch entry with **Add another** and a live running total. Saved atomically — if one row is invalid, nothing is saved and invalid rows are highlighted.
  - Double-save protection via client submit lock and per-row `clientId` (`INSERT OR IGNORE`).
- **Bank Statement Import (CSV, Zero AI Credits)**
  - Accessible via **Import CSV** beside **Add manually** on Home (max 2 MB `.csv`).
  - **Processed in memory only** — the uploaded file is never stored on disk, and account numbers, masked card numbers, UTRs, and UPI IDs are stripped from saved descriptions.
  - Lets you map **Date** (Indian `DD/MM/YYYY`), **Description**, and **Debit** columns with auto-suggested defaults and sample row preview.
  - Imports **debits only** (skips credits, blank rows, and invalid/future dates).
  - Shows a review list with editable categories, **Private / Shared** toggles, tick/untick checkboxes, and duplicate warnings (against both already-saved expenses and rows inside the CSV, unticked by default). Saves **only** what you confirm via `POST /api/expenses`.
  - Older imports do **not** affect check-in streaks and respect family join-date rules.
- **Languages & Localised Interface**
  - Default language mode is **Auto** (`unknown`), using Sarvam speech-to-text auto-detection so replies stay in the spoken language.
  - Explicit language pills: Auto, తెలుగు (`te-IN`), हिंदी (`hi-IN`), English (`en-IN`), தமிழ் (`ta-IN`), ಕನ್ನಡ (`kn-IN`), മലയാളം (`ml-IN`).
  - Header script name follows the active/detected language (hidden for English or Auto with no detection).
  - Check-in greetings (IST morning, afternoon, evening, night) and push reminder copy are written in native scripts for those 6 languages.
- **Monthly Budget, Fixed Bills & Safe to Spend**
  - Editable monthly budget (`PUT /api/budget`, default ₹25,000, range ₹1 to ₹1,00,00,000) with progress bar, percentage used, remaining amount, and over-budget state.
  - **Fixed Bills** (no AI calls, private per user): name, amount, and due day (1–31), sorted by due day.
    - **Mark as paid** creates one `Bills & Utilities` expense per IST month (`UNIQUE(bill_id, month_key)`) with no duplicates.
    - Editing a paid bill updates this month's linked expense in the same transaction (with a preview warning before saving) without touching earlier months.
    - **Undo payment** (with confirmation) removes this month's linked expense and marks the bill unpaid. Deleting the linked expense from Recent transactions also marks the bill unpaid, while deleting a bill keeps past expenses.
    - Flags any pre-existing payment/bill mismatch with an explicit **Update payment** button.
  - **Safe to spend** on Home: `monthly budget − spent − unpaid bills this month` (no double-counting).
- **Daily & Weekly Everyday Spending Limits**
  - Tracks everyday spending (excluding `Bills & Utilities`) for **Today** and **This week** (Monday–Sunday, `Asia/Kolkata`) with colour-coded progress bars (green `< 70%`, amber `70%–90%`, coral `> 90%`) and **"Over by ₹X"** when exceeded.
  - Weekly limit is strictly validated on both frontend and server to be between **daily limit** and **7 × daily limit** (inclusive). Out-of-range legacy values trigger a prompt to fix rather than auto-changing.
  - Synced across **Home**, **Check-in**, **push reminders**, and **Family** (members can edit only their own limits via **Edit my limits** on their card in Family → Daily/Weekly).
- **"Can I afford this?"**
  - Type or speak an item and price. **All math runs in code**, never with AI: shows safe-to-spend before/after (unpaid bills subtracted once), shortfall if below zero, and the new daily amount for remaining days in the IST month (including today).
  - Shows a clear, non-scolding verdict (**Fits your budget**, **Fits, but tight**, or **Doesn't fit right now**) and main savings goal impact **only** when real dated goal data supports it.
  - **Never saved as an expense.** Typed questions use **no Sarvam credits**; voice questions use Sarvam only to transcribe, extract `{ item, price }` (asks you to type if the price is unclear), and speak the code-computed answer in your language.
- **Insights**
  - **Daily**, **Weekly** (Monday–Sunday), **Monthly**, and **Yearly** views computed in `Asia/Kolkata` (IST).
  - Totals, change from the previous period, Bar/Donut chart toggle (`recharts`), distinct category colours, and ranked category breakdown.
- **Check-ins & Web Push Reminders**
  - Daily check-in (default `21:00` IST) and Sunday weekly summary (default `20:00` IST) with editable times, on/off switches, daily limit, streak tracking, and duplicate prevention.
  - Service worker (`frontend/public/sw.js`), server-scheduled Web Push (`web-push`), blocked-notification warning, and **Send test reminder** button.
  - Weekly check-in offers to record money saved under the weekly limit toward a savings goal **only after you confirm**.
- **Family Connect & Private Expenses**
  - Create a family (creator is admin) with one family per user.
  - 22-character random invite codes that expire after **24 hours**; admin can cancel or regenerate them (wrong-code attempts are rate-limited).
  - Invite preview shows **only** the family name, expiry, and sharing rules — no member list, budgets, or expenses before admin approval.
  - Admin sees each requester's name and email before approving or rejecting; can remove members, transfer admin role, or close the family. Members can leave anytime. Admins must transfer admin or close the family before leaving. None of these actions delete anyone's personal expenses.
  - **Family dashboard**: **Daily**, **Weekly** (Mon–Sun), and **Monthly** views in IST. Shows family monthly budget (sum of member monthly budgets), spent and remaining, per-member breakdown, and Bar/Donut category chart.
  - **Family daily & weekly limits**: Daily and Weekly views show each member's everyday limit, spent (excluding bills), left/over, and the family total (sum of member limits) with an **Edit my limits** button on your own card only and the note *"Includes spending since each member joined"*.
  - Shares **only expenses dated on or after the IST date the member joined**. Leaving or being removed immediately removes that member's data from the family view.
  - **Private expenses**: toggleable on voice, scanned bills, manual entries, and existing transactions. The server strips merchant, transcript, coach tip, and real category before returning them to other members (shown as `"Private"` while still counting in totals and the chart). The owner sees full details.
- **Savings Goals**
  - Private to each user by default with server-side ownership checks.
  - Create, edit, delete, set a **main goal** (shown on Home), add money, and withdraw money with a full history of changes.
  - Displays progress bar, amount left, and weekly savings target when a target date is set.
  - **Records savings progress only** — does not move real money and does not count as an expense.
- **Accounts, Multi-Tab Sync & Theme**
  - Email + password accounts (`scrypt` hashing, SHA-256 hashed session tokens in an `HttpOnly`, `SameSite=Lax` cookie; `Secure` in production/HTTPS), failed-login rate limiting (`5` attempts / `15` min → `429`), and optional one-time legacy data claim protected by `LEGACY_CLAIM_CODE`.
  - Cross-tab auth sync (`BroadcastChannel` + `storage` event), focus/visibility session recheck, and `X-Expected-User-Id` write guard (`409 SESSION_USER_MISMATCH`) so stale tabs never write to the wrong account.
  - Responsive layout with **Light**, **Dark**, and **System** theme modes.

---

## How Sarvam AI Is Used

Only **voice logging**, **bill/receipt scanning**, and **spoken "Can I afford this?"** calls consume Sarvam AI credits:

| Feature | Sarvam AI Model / API | Exact Usage |
| --- | --- | --- |
| Voice speech-to-text | `saaras:v4` | `client.speechToText.transcribe` (`mode: "transcribe"`, 23 language codes + `"unknown"` auto-detect) |
| Expense extraction & coaching tip | `sarvam-105b` | `client.chat.completions` (`reasoning_effort: null`, `response_format: { type: "json_object" }`) |
| Spoken question parsing ("Can I afford this?") | `sarvam-105b` | Extracts only `{ item, price }` (returns `null` if price is unclear; math runs in code) |
| Spoken confirmation / answer audio | `bulbul:v4-flash` | `client.textToSpeech.convert` (MP3 base64, native v4 persona per supported language) |
| Bill / receipt extraction | Document AI (`client.docAi`) | Async `extract` → `getStatus` polling → `getResults` (JSON) |

### Features That Use No Sarvam AI Credits

- **Manual expense entry** (uses built-in category savings tips)
- **Bank statement import (CSV)** (in-memory parser, keyword category suggestions, privacy scrubbing)
- **Fixed Bills & Safe to spend** (create, edit, delete, mark paid, undo payment, mismatch sync)
- **Typed "Can I afford this?"** checks
- **Daily & weekly spending limits** (personal and family)
- **Savings goals** (create, edit, delete, add/withdraw, history)
- **Budget editing**, **Insights**, **Check-ins & Web Push reminders**
- **Family Connect** (create, invite, approve, dashboard, privacy toggles)
- **Accounts, login/logout, and legacy data import**

---

## Tech Stack

- **Frontend:** React 19, Vite 8, Tailwind CSS 4 (`@tailwindcss/vite`), `lucide-react`, `recharts` 3
- **Backend:** Node.js 22.13+ (ES modules, uses built-in `node:sqlite`), Express 5, Multer 2, CORS, `dotenv`, `sarvamai`, `web-push`
- **Database:** SQLite (`DatabaseSync`, WAL mode) with configurable `DATABASE_PATH`
- **Linting:** `oxlint` (frontend)

---

## Folder Structure

```text
sarvam-expense-coach/
├── README.md
├── backend/
│   ├── server.js            # Express API, auth/permission guards, Sarvam, bills, afford & goals routes
│   ├── db.js                # SQLite schema & helpers (users, sessions, expenses, families, goals, bills, push)
│   ├── auth.js              # scrypt password hashing, session cookies, rate limiter
│   ├── affordService.js     # Pure code affordability math, IST days left, LLM {item, price} parser
│   ├── csvStatementService.js # In-memory CSV parser, DD/MM/YYYY, UPI/account scrubbing, duplicate flags
│   ├── receiptService.js    # Sarvam Document AI extract/polling, PDF page check, DD/MM/YYYY parsing
│   ├── pushService.js       # VAPID setup, per-user push subscriptions & IST scheduler
│   ├── i18n.js              # Native-script greetings and check-in push messages (6 languages)
│   ├── .env.example         # Placeholder environment variables
│   ├── .gitignore           # Ignores DB, backups, VAPID keys, push state, temp uploads
│   ├── data/                # Local SQLite DB & secrets (not tracked in Git)
│   ├── uploads/             # Temporary bill uploads (deleted after each scan)
│   └── package.json
├── frontend/
│   ├── index.html
│   ├── vite.config.js       # Dev proxy /api -> http://localhost:5000
│   ├── public/
│   │   ├── sw.js            # Service worker for Web Push notifications
│   │   ├── dhanamitra-logo-round.png
│   │   └── dhanamitra-icon-192.png
│   ├── src/
│   │   ├── App.jsx          # Main shell, header, auth gate, cross-tab sync, Home tab
│   │   ├── index.css        # Tailwind 4 light/dark theme tokens & aurora glow styles
│   │   ├── components/
│   │   │   ├── AffordCheckCard.jsx
│   │   │   ├── AuthScreen.jsx
│   │   │   ├── BottomNav.jsx
│   │   │   ├── CategoryChartCard.jsx
│   │   │   ├── CheckInView.jsx
│   │   │   ├── EverydayLimitsCard.jsx
│   │   │   ├── FamilyDashboard.jsx
│   │   │   ├── FamilyView.jsx
│   │   │   ├── FixedBillsCard.jsx
│   │   │   ├── GoalsView.jsx
│   │   │   ├── InsightsView.jsx
│   │   │   ├── ManualExpenseCard.jsx
│   │   │   ├── ReceiptReviewCard.jsx
│   │   │   ├── StatementImportCard.jsx
│   │   │   ├── ThemeToggle.jsx
│   │   │   ├── TransactionsList.jsx
│   │   │   ├── TranscriptCoachCard.jsx
│   │   │   └── VoiceRecorderCard.jsx
│   │   └── utils/
│   │       ├── authSession.js
│   │       ├── formatters.js
│   │       ├── i18n.js
│   │       ├── insights.js
│   │       └── pushClient.js
│   └── package.json
└── design/                  # Reference UI design exports
```

---

## Local Setup

### Prerequisites

- **Node.js 22.13+** (for built-in `node:sqlite`) and npm
- A **Sarvam AI API key** (only needed for voice and receipt scan; all other features work without it)

### 1. Backend

```bash
cd backend
cp .env.example .env    # PowerShell: Copy-Item .env.example .env
npm install
npm run dev             # runs http://localhost:5000
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev             # runs http://localhost:5173 (proxies /api to port 5000)
```

---

## Environment Variables (`backend/.env`)

Replace placeholders with your own values. Never commit `.env` or real keys.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `SARVAM_API_KEY` | For voice & scan | — | Sarvam AI API key (server-only) |
| `PORT` | No | `5000` | Backend HTTP port |
| `MONTHLY_BUDGET` | No | `25000` | Default monthly budget (₹) for new accounts |
| `FRONTEND_ORIGIN` | No | reflect origin | Comma-separated allowed CORS origin(s) |
| `SARVAM_TTS_SPEAKER` | No | per-language | Optional override for `bulbul:v4-flash` speaker persona |
| `VAPID_PUBLIC_KEY` | No | auto-generated | Web Push public key |
| `VAPID_PRIVATE_KEY` | No | auto-generated | Web Push private key (kept on server) |
| `VAPID_SUBJECT` | No | `mailto:example@example.com` | Contact URI for Web Push |
| `DATABASE_PATH` | No | `./data/dhanamitra.db` | SQLite database file path (use persistent storage when hosted) |
| `LEGACY_CLAIM_CODE` | No | unset | One-time setup code required to claim pre-login `expenses.json` / `settings.json` |
| `NODE_ENV` | No | — | Set to `production` on HTTPS hosts to enable `Secure` session cookies |

Optional frontend build variable: `VITE_API_URL` (leave unset locally to use the Vite `/api` proxy).

---

## Privacy & Security Notes

- API keys (`SARVAM_API_KEY`), VAPID private keys, and session tokens stay strictly on the server.
- Passwords are stored as salted `scrypt` hashes; session tokens are stored as SHA-256 hashes in SQLite.
- Failed logins and wrong family invite codes are rate-limited (`5` attempts / `15` min → `429`).
- Every API route checks authentication and ownership on the server; cross-tab writes send `X-Expected-User-Id` to block stale-tab mismatches (`409`).
- Private family expenses have merchant, transcript, coach tip, and real category stripped server-side before being sent to other family members.
- Uploaded receipt files are deleted from `backend/uploads/` in a `finally` block right after processing.
- `backend/.gitignore` ignores `.env`, `data/dhanamitra.db` (`-wal`/`-shm`), `data/backups/`, `data/vapid-keys.json`, `data/push-subscriptions.json`, `data/push-state.json`, and `uploads/`. Local data and `.env` stay on disk only and are ignored by Git (`backend/.env.example` is kept).

---

## Known Limitations

- **TTS voice availability:** `bulbul:v4-flash` native v4 personas are configured for `te-IN`, `hi-IN`, `kn-IN`, `ta-IN`, `bn-IN`, `gu-IN`, `mr-IN`, `pa-IN`, and `en-IN`. Languages without a dedicated v4 persona (such as `ml-IN` and `od-IN`) show the text reply and skip audio instead of falling back to another language.
- **Receipt PDFs:** Only 1–2 page PDFs (and JPG/PNG images) up to 10 MB are accepted, rate-limited to 6 scans per 60 seconds.
- **Single family per user:** A user can belong to only one family at a time.
- **Savings goals are tracking-only:** Goals do not link to bank accounts or move real money.
- **In-memory rate limiters:** Login, invite-code, and receipt rate limits reset when the server restarts.
- **Built-in SQLite (`node:sqlite`):** Still marked experimental in Node 24; emits a harmless startup warning.

---

## Next Steps

- **Testing:** Add a committed automated test suite (`npm test` covering auth, family permissions, private redaction, manual batch validation, fixed bills, goals, `"Can I afford this?"`, and daily/weekly limits with mocked Sarvam calls) and complete live browser checks across phone, tablet, and desktop widths in both light and dark mode.
- **Deployment:** Configure HTTPS with `NODE_ENV=production`, point `DATABASE_PATH` to a persistent volume, set `FRONTEND_ORIGIN`, `VAPID_*`, and `SARVAM_API_KEY` as host secrets, and move rate limiting/session storage to a shared store if scaling beyond a single server instance.
