# Kharchu Coach (ఖర్చు కోచ్)

A mobile-first Telugu & Indic Voice Expense & Receipt Coach MVP powered by **Sarvam AI**:
- **Saaras v4 (`saaras:v4`, `mode: "transcribe"`)** — Speech-to-Text across Telugu, Tenglish, Hindi, Tamil, Kannada, Malayalam, and Indian English.
- **Sarvam 105B (`sarvam-105b`)** — Extracts strict JSON `{ amount, merchant, category, date, nudge }` with budget-aware coaching.
- **Bulbul v4 Flash (`bulbul:v4-flash`)** — Generates natural Indic voice confirmations returned as base64 MP3 and auto-played in the UI.

## Structure

```text
sarvam-expense-coach/
├── backend/
│   ├── server.js          # Express API + Sarvam AI SDK integration
│   ├── data/expenses.json # Local JSON store (seeded with sample entries)
│   ├── .env.example       # Template env vars (no real keys)
│   └── package.json
└── frontend/
    ├── src/
    │   ├── App.jsx
    │   ├── components/
    │   │   ├── VoiceRecorderCard.jsx
    │   │   ├── TranscriptCoachCard.jsx
    │   │   ├── CategoryChartCard.jsx
    │   │   └── TransactionsList.jsx
    │   └── utils/formatters.js
    ├── vite.config.js     # Proxies /api to http://localhost:5000
    └── package.json
```

## Quick Start

### 1. Backend
```bash
cd backend
cp .env.example .env   # then set your real SARVAM_API_KEY
npm install
npm start
```
Runs at `http://localhost:5000`.

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
Opens at `http://localhost:5173`.

## API Endpoints
- `GET /api/health` — Server status & API key check
- `GET /api/expenses` — Returns all saved expenses, category totals, and budget summary
- `POST /api/expense/voice` — Accepts `multipart/form-data` audio file (`audio`) and optional `languageCode` (`te-IN`, `unknown`, `hi-IN`, etc.). Returns `{ transcript, languageCode, parsed, expense, confirmationText, speaker, audioBase64, audioMimeType, budgetSummary }`
- `DELETE /api/expenses/:id` — Removes an expense and returns updated totals
