# RIPPLE — implementation plan

## Product and architecture

Rebuild the supplied RIPPLE project as a polished responsive AI observability workspace, preserving its local-first Express/React architecture, SQLite storage, bcrypt password hashing, HTTP-only JWT sessions, two-tier trust cascade, explainable evaluation records, multilingual signals, analytics, and existing settings. Keep current logins and conversations compatible. Add secure forgot/reset-password, authenticated chat history, privacy-minded PDF/PPTX/DOCX/TXT/Markdown/CSV extraction, and image attachments. Text-document binaries are parsed in memory and discarded; image bytes are stored under a user-scoped local upload directory for authenticated preview and optional configured visual-model use, and removed when a user deletes the image/source. Bound file sizes, extracted characters, image dimensions to 4,096 × 4,096 pixels, session attachment count, and per-session combined context. In Manus-hosted WebDev, prefer the built-in Manus AI chat-completions service when server runtime credentials are present, with no separate model key; for self-hosted Windows installs, use a configured OpenAI-compatible provider or remain in the source-grounded local fallback. Keep all provider credentials server-side. Extracted text is sent only to the selected AI provider; local image bytes are not forwarded to the managed text model, and are sent to an external vision provider only when explicitly configured. Present explicitly labeled empty/configuration states rather than fabricated user metrics or claiming unavailable external alerts.

## Implementation approach

- Preserve and extend the existing React 19 + TypeScript + Vite client and Express API. Reuse current application components and endpoints where their behavior remains correct.
- Preserve the documented adaptive portion of RIPPLE's cascade: store every Tier 2 score beside its Tier 1 baseline; after five comparisons, use up to the latest twelve to make conservative per-account threshold adjustments (greater disagreement increases review coverage, sustained agreement gradually reduces judge calls), bounded by the existing 0.30–0.95 user range.
- Extend `server/database.js` with idempotent SQLite migrations for password-reset tokens, session invalidation, source documents, agent-safety events, and evidence snapshots. Scope each operation to the authenticated account; hash single-use reset tokens before persistence, expire and consume them once.
- Add authenticated document ingest/list/delete endpoints under chat sessions. Parse formats with established Node libraries; accept only supported formats, validate signatures, bound request/extracted-text sizes, reject invalid or empty files with actionable messages, and index extracted text as source evidence. Store image bytes locally for authorized preview and configured vision-provider requests only.
- Include bounded attached source text and, when configured, images in answer generation and two-tier evaluations. Label private uploaded evidence in the UI; preserve a source-context snapshot with each evaluation.
- Add polished login, registration, forgot-password, and reset-password states. Preserve bcrypt/JWT authentication and use `SameSite=None; Secure` for HTTPS Preview cookies, with a separate secure local-HTTP path; do not expose reset tokens in production responses.
- Upgrade the authenticated workspace with clear dashboard navigation, accessible chat history, a drag/drop document affordance, upload progress/error/empty states, evidence management, evaluation detail, and responsive mobile layout. Maintain dark/light theme and RIPPLE's existing orbital signal/monospace motifs.
- Provide user-owned agent event intake with a preflight block for the documented bulk-data-read followed by external-send pattern. Add dashboard visibility for actual evaluation trends, quality shifts, and safety events without implying that monitored events represent a live integration not yet connected.
- Maintain route declarations at `/manus-routes.json` for every actual browser page. Configure TypeScript and JavaScript diagnostics and use existing build/check/lint commands.

## Project structure

```text
server/
  index.js                 Express bootstrap, API registration, production frontend serving
  database.js              SQLite schema, safe migrations, user-scoped persistence
  documents.js             Upload validation, PDF/PPTX/DOCX/text extraction
  _core/llm.js             Managed server-side LLM calls and live model catalog
  middleware/auth.js       JWT validation, cookie/session handling
  routes/auth.js           Register/login/logout/forgot/reset/session endpoints
  routes/chat.js           Conversation history, messages, document ingest/indexing
  routes/agent.js          User-scoped agent event logging and blocking decisions
  routes/dashboard.js      Evaluation metrics, drift and safety overview
  chatbot.js               Local responses and optional server-side model/judge calls
  evaluator.js             Tier-1 heuristics and escalation policy
src/
  App.tsx, api.ts, types.ts Authentication shell, API client, shared domain types
  components/AuthPage.tsx  Login, register, forgot-password and reset-password UI
  components/Workspace.tsx Workspace navigation/history and top-level state
  components/ChatView.tsx  Chat, source evidence, attachment interaction and inspector
  components/*View.tsx    Dashboard, evaluation detail and settings views
public/
  manus-routes.json        Static manifest for actual browser routes
plan.md                   This implementation/design plan
TODO.md                   Product outcomes and progress
```

## Design

**Reuse the existing RIPPLE product style** because its uploaded UI already establishes the brand and the user asked to rebuild the same idea rather than replace it. Preserve the midnight observability-console foundation, cyan signal accent, dark/light themes, concentric ripple mark, small live-status lights, and paired Inter/JetBrains Mono typography, while refining spacing, hierarchy, surface contrast, forms, and responsive behavior.

- **Design Movement:** Instrument-grade observability console with a calm editorial dashboard, not a generic chat clone.
- **Core Principles:** Trust through explicit evidence; quiet default surfaces with sharp alert contrast; dense data made scannable; mobile behavior designed intentionally.
- **Color Philosophy:** Deep ink surfaces convey privacy and operational focus; cyan marks active signal and navigation; mint indicates verified/healthy; amber/red are reserved for uncertain or harmful states. Keep a readable light theme.
- **Layout Paradigm:** Persistent slim navigation rail and conversation history beside a flexible conversation canvas, with a contextual evidence inspector that collapses below the chat on narrow screens.
- **Signature Elements:** A custom concentric RIPPLE mark; a thin live-signal status line; tier badges and source-grounded mismatch highlighting.
- **Interaction Philosophy:** Reveal complexity on demand—quick local checks are unobtrusive, uncertainty is explicit, and evaluation evidence is one click away. Every network operation gets clear busy, success, empty, and retryable error states.
- **Animation:** Short 120–220 ms fades/slides for panel changes and upload progress; restrained live pulse for healthy status only; no parallax or looping decorative motion. Honor `prefers-reduced-motion`.
- **Typography System:** Inter for interface/body, JetBrains Mono for metrics, labels, statuses, and compact technical metadata; strong sentence-case page headings and restrained uppercase section labels.
- **Brand Essence:** A private, explainable AI quality control room for teams monitoring production assistants. Personality: precise, composed, accountable.
- **Brand Voice:** Clear and evidence-led; headlines name the job and microcopy explains the next step. Examples: “Every answer. Accountable.” “Attach a source to check what the model actually supports.”
- **Wordmark & Logo:** Keep RIPPLE's existing drawn orbital mark—three concentric rings with a lit center—paired with a compact custom-tracked RIPPLE wordmark.
- **Signature Brand Color:** Signal cyan, used as an intentional accent for active controls and evidence links rather than broad decoration.
