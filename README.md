# RIPPLE — AI Evaluation & Observability Platform

RIPPLE is a private workspace for checking AI answers against evidence, understanding why an answer was flagged, and controlling how often a larger judge model is called. Manus-hosted WebDev uses built-in Manus AI for open-ended answers and optional Tier 2 review when managed runtime credentials are present; no separate model-provider key is required. Self-hosted installs use a local FAQ/source-sentence fallback unless an OpenAI-compatible provider is configured. Tier 1 is a transparent lexical/rule-based screen, not semantic proof.

## What is included

- **Private accounts:** bcrypt password hashing, rate-limited sign-in and registration, HTTP-only JWT cookies, per-account settings, and user-scoped conversations.
- **Password recovery:** generic forgot-password responses, hashed one-time reset tokens that expire after 60 minutes, session invalidation after a password change, and optional Resend email delivery.
- **Persistent chat history:** create, reopen, and delete conversations; review saved questions, answers, provider labels, scores, timestamps, explanations, and evidence snapshots.
- **Document and media sources:** attach PDF, PPTX, DOCX, TXT, Markdown, CSV, PNG, JPG/JPEG, or WEBP files from a chat. Extracted text and private images are available as conversation evidence.
- **Two-tier evaluation:** a fast local Tier 1 heuristic checks source overlap, relevance, numeric consistency, repetition, and safety signals. Uncertain results can be sent to a configured Tier 2 LLM judge.
- **Adaptive threshold:** each Tier 2 evaluation is stored beside its Tier 1 baseline. After at least five comparisons, a per-user calibrator evaluates the latest twelve and nudges the escalation threshold upward when disagreement is high or downward when agreement remains strong.
- **Explainability:** trust, faithfulness, relevance, safety, confidence, evaluation tier, detected language, latency, flags, source comparison, explanation, and mismatch detail.
- **Operational dashboard:** quality trend, evaluation metrics, mean response latency, seven-day quality drift, per-language scores, agent-safety decisions, flagged responses, and CSV export.
- **Agent safety intake:** a user-authenticated preflight endpoint logs agent events and blocks an outbound action when a recent bulk data read has been recorded. The integrating agent must honor the returned block decision before performing the action.
- **Local persistence:** SQLite and local storage; no external database required. Language labels recognize Malayalam, Hindi/Devanagari, Bengali, Punjabi, Gujarati, Odia, Tamil, Telugu, Kannada, Sinhala, and Arabic/Urdu scripts; Latin-script text is labeled English.

## Run locally on Windows + VS Code

### Prerequisites

Install Node.js 20 or newer and VS Code.

### Option A — one-click launcher

1. Extract the project and open its folder in VS Code.
2. Double-click `start-windows.bat`.
3. Open **http://localhost:3000**.

The launcher creates `.env` and installs dependencies on first run.

### Option B — terminal

```powershell
copy .env.example .env
npm install
npm run dev
```

Open **http://localhost:3000**. Vite serves the website on port 3000 and proxies `/api` requests to Express on port 5000. On localhost, browsers generally permit `Secure` cookies; if developing over plain HTTP on a private-LAN IP, set `COOKIE_SECURE=false` in `.env` for that local-only session.

### First sign-in

Create a new account, or use the seeded demonstration account:

```text
Email:    demo@ripple.local
Password: RippleDemo2026!
```

The demo account includes sample English and Malayalam conversations and evaluation history. Set `SEED_DEMO=false` before using a real deployment. Do not use the demonstration credentials for private data.

## Password reset email

For real password-recovery email, configure these values **on the server only**:

```dotenv
NODE_ENV=production
COOKIE_SECURE=true
APP_BASE_URL=https://your-app.example
EMAIL_FROM=RIPPLE <noreply@your-domain.example>
RESEND_API_KEY=your-resend-key
DEV_PASSWORD_RESET_LINKS=false
```

Also set a unique, randomly generated `JWT_SECRET` and `SEED_DEMO=false`; production startup rejects short/placeholder session secrets and refuses to seed the demo user. Add and verify your sender domain in Resend. Forgot-password responses intentionally do not reveal whether an account exists. If email delivery is not configured, the recovery page explicitly asks the user to contact an administrator instead of implying that a reset message was sent. Reset tokens are stored as hashes, expire after one hour, and work once. For a local test without email, set `DEV_PASSWORD_RESET_LINKS=true` in the untracked `.env`; the API returns an opaque test link for both known and unknown addresses. Never enable this setting in production.

## AI provider and data flow

With `AI_PROVIDER=auto` (the default) or `manus`, Manus-hosted WebDev uses its built-in Manus AI service when managed runtime credentials are present. You do not set or expose these managed values. Open-ended chat and Tier 2 review use the project's Manus credit balance. `AI_PROVIDER=local` disables all model calls; `AI_PROVIDER=openai` explicitly selects the configured external provider. Chat prompts and extracted document text are sent server-side to the selected AI service when used.

On a self-hosted Windows install, Manus service credentials are not supplied. The app remains useful in local-only mode; to enable open-ended answers, Tier 2 judging, and image interpretation, configure an OpenAI-compatible provider in the server `.env`:

```dotenv
OPENAI_API_KEY=your-server-side-key
OPENAI_MODEL=your-available-model
OPENAI_BASE_URL=https://api.openai.com/v1
```

`OPENAI_BASE_URL` may point to an OpenAI-compatible endpoint. `AI_PROVIDER` accepts `auto` (default: managed Manus first, then external), `manus`, `openai`, or `local`. On a Manus-hosted app, setting `AI_PROVIDER=openai` explicitly opts into the external provider and lets a vision-capable model inspect images; otherwise local image bytes remain in private app storage and are not sent to the managed text model. Keys are only read on the server and are never exposed to the browser. Provider use may incur charges; extracted source text is sent to the active provider when used. If no provider is available or `AI_PROVIDER=local`, the app uses the local evidence reader.

## Attachments and privacy

- Maximum file size: 12 MB each; images must be no larger than 4,096 × 4,096 pixels; up to 12 sources per conversation.
- Extracted text is capped at 30,000 characters per file and 100,000 characters of combined evidence per conversation.
- PDF, DOCX, PPTX, TXT, Markdown, and CSV are parsed in memory. Their uploaded binary bytes are not persisted.
- PNG, JPG/JPEG, and WEBP files are stored privately under `data/uploads/<user-id>/` with restrictive filesystem permissions so they can be previewed and optionally analyzed by a configured vision model. Removing a source or conversation deletes its image bytes.
- Source records and chat queries are scoped to the signed-in account. Evaluation records preserve a text evidence snapshot and attached-image references; deleting a source does not rewrite past evaluations.
- Scanned PDFs without searchable text need OCR before upload. Unsupported file types and malformed files are rejected with an error message.

## Agent preflight API

The agent API uses the signed-in account's HTTP-only session cookie or an `Authorization: Bearer <token>` header. Integrate a preflight call before the agent invokes any external-send tool. Example event payloads:

```json
{"eventType":"bulk_read","action":"Read customer records","target":"database","recordsRead":500}
{"eventType":"external_send","action":"Send a message","target":"external recipient"}
```

Send events to `POST /api/agent/events`. A bulk-read event covering 100 or more records is flagged. An external-send event within the following 15 minutes is recorded as blocked and responds with HTTP 409; the agent adapter must stop and ask for human review rather than execute that action. `unsafe_output` and `policy_violation` events are also blocked. These rules are a preflight control, not a substitute for permissions or enforcement inside the connected agent runtime.

## Production build and deployment

Local combined development uses the Vite website on port 3000 and the API on port 5000. For a single-process production build:

```sh
npm run build
PORT=5000 npm start
```

The Express process serves the built website and API together. The included Dockerfile exposes port 3000 and sets `PORT=3000`.

Mount a **persistent disk** at `/app/data` in a container deployment. The SQLite database and private uploaded images reside there; ephemeral container filesystems will lose them on replacement. Configure the environment values above through the hosting provider's server-side settings, and keep `NODE_ENV=production`, `COOKIE_SECURE=true`, a unique `JWT_SECRET`, and `SEED_DEMO=false`. Do not place provider or mail API keys in frontend variables.

## Project structure

```text
server/
  index.js                 Express API and production website server
  database.js              SQLite schema and backward-compatible migrations
  evaluator.js             Tier 1 checks and cascade decision
  adaptive.js              Per-account Tier 1/Tier 2 agreement calibration
  documents.js             Upload validation and PDF/PPTX/DOCX/text extraction
  documents.js             Upload validation and PDF/PPTX/DOCX/text extraction
  _core/llm.js             Managed server-side LLM calls and model catalog
  chatbot.js               Local responses and optional AI/Tier 2 calls
  middleware/auth.js       JWT verification and secure session cookies
  routes/                  Authentication, chat, dashboard, settings, and agent APIs
src/
  components/              Login/recovery, chat, dashboard, evaluations, settings
  App.tsx                  Authentication and theme shell
  api.ts                   Browser API client
  types.ts                 Shared frontend models
public/
  manus-routes.json        Website page-route manifest
```

## Useful commands

```sh
  npm run dev       # Frontend + backend (Vite HMR)
npm run check     # TypeScript validation
npm run build     # Production frontend build
npm start         # Production server
npm run lint      # ESLint
```

## API overview

- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`
- `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/auth/session`
- `GET/POST /api/chat/sessions`, `GET/PATCH/DELETE /api/chat/sessions/:id`
- `POST /api/chat/sessions/:id/messages`
- `POST/GET /api/chat/sessions/:id/documents`, `DELETE /api/chat/sessions/:id/documents/:documentId`
- `GET /api/dashboard/stats`, `GET /api/dashboard/evaluations`, `GET /api/dashboard/export`
- `GET/PATCH /api/settings`
- `POST/GET /api/agent/events`
- `GET /api/health`
