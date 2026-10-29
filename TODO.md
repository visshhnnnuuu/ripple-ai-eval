# RIPPLE delivery outcomes

## Secure accounts and password recovery — complete
- Users can create an account and sign in with email and password; passwords are hashed, sessions are HTTP-only, session verification is enforced for protected APIs, and the signed-in state can be logged out.
- A user can request password recovery without revealing whether an email address is registered. Reset tokens are single-use, time-limited, stored only as hashes, and change the password only after valid token verification. Reset secrets are not exposed in production API responses or logs.
- The response reports only whether workspace email delivery is configured, identically for every address; when reset email is unavailable, the recovery page states that an administrator must enable delivery instead of implying an email was sent. Local development may expose a reset link only when the explicit development flag is enabled; production responses never include tokens.
- HTTPS embedded Preview cookies use `SameSite=None; Secure`; plain local HTTP remains usable without weakening HTTPS cookie settings.
- In production, state-changing browser API requests require an exact Origin match to the configured `APP_BASE_URL` (or `CLIENT_URL`); the origin check does not select cookie attributes, which remain secure for HTTPS Preview.

## Persistent private chat workspaces — complete
- Signed-in users can create, list, load, edit source context for, and delete conversations; every session query is scoped to the authenticated user's ID, and the interface provides access to the complete returned conversation history rather than only the latest 12.
- User and assistant messages, timestamps, provider metadata, evaluations, scores, confidence, tier, language, explanation, mismatch, flags, and latency are persisted and returned with the conversation.
- Users can see recent conversations, start a new conversation, reopen history, and inspect response evaluations; loading and request failures have visible UI feedback.

## Document and media evidence — complete
- The chat workspace accepts user uploads for common documents including PDF, PowerPoint presentations (`.pptx`), DOCX, TXT, Markdown, and CSV, validates supported types and size limits, and displays upload/loading/failure states.
- The server extracts readable text from PDF, PPTX, DOCX, TXT, Markdown, and CSV documents in memory; document bytes are discarded after extraction. PNG, JPG/JPEG, and WEBP image bytes are stored privately under the authenticated user for protected preview and optional configured vision-model use.
- Every uploaded source is isolated by authenticated user and conversation, shows its name and text/image status, and can be removed; removal deletes stored image bytes. Uploads are limited to 12 MB each, image dimensions to 4,096 × 4,096 pixels, and 12 files per conversation; extracted text is limited to 30,000 characters per file and 100,000 per conversation, with explicit rejection when the combined evidence limit is exceeded.
- Extracted text and available attached images are included in response generation as applicable; evaluations preserve an immutable extracted-text snapshot and attached-image references so later source removal does not rewrite the historical evaluation record.

## Two-tier evaluation and explainability — complete
- Each chatbot response receives a fast local Tier 1 evaluation; uncertain responses are escalated to a configured Tier 2 LLM judge, otherwise the UI explains that a second review is unavailable.
- Evaluation details expose overall trust, faithfulness, relevance, safety, confidence, tier, latency, language, flags, explanation, and any exact mismatch; where available, source evidence is compared with the answer.
- Each Tier 2 comparison persists its Tier 1 baseline and disagreement for that account. With adaptive calibration enabled, after at least five comparisons RIPPLE examines up to the latest 12: mean disagreement of 0.18 or greater raises the threshold by 0.02; mean disagreement of 0.06 or less lowers it by 0.01; adjustments stay within 0.30–0.95. Users can disable threshold adaptation separately from automatic Tier 2 escalation.
- The app remains useful without an external AI provider and keeps optional provider credentials and calls on the server.

## Multilingual and private-by-default operation — complete
- Preserve Unicode-aware evaluation and language signals for Malayalam, Hindi/Devanagari, Bengali, Punjabi, Gujarati, Odia, Tamil, Telugu, Kannada, Sinhala, Arabic/Urdu, and English, including Malayalam questions and answers; display a language label and language-level score where available.
- Preserve local-first operation: local heuristic checks, local database, source-grounded fallback replies, and conversation persistence function without a configured external AI provider. Clearly identify provider-backed responses when enabled.

## Quality dashboard, drift, and agent safety — complete
- The authenticated dashboard presents available response-quality trends, score breakdowns, flagged responses, evaluation counts, latency, Tier 1/Tier 2 usage or escalation rate, and language-level signals from real user-owned records. With no evaluations yet, score and latency summaries display “—”/“No evaluations yet” rather than fabricating a zero score.
- Drift/quality change and alert visibility provide useful dashboard status without fabricating historical telemetry or claiming email/Slack delivery when no notification provider is configured.
- Agent-safety visibility represents risky actions, unsafe outputs, policy violations, and anomalous behavior, including the documented bulk-read-followed-by-external-send pattern where agent events are supplied; blocked/flagged states are clearly labeled.

## Responsive RIPPLE experience — complete
- Retain RIPPLE's recognizable orbital mark, private observability-console aesthetic, cyan signal accent, readable dark/light themes, and existing core navigation while improving visual hierarchy, spacing, feedback, and mobile layouts.
- Login, registration, password-recovery, chat, uploads, history, evaluation evidence, dashboard, and settings are operable with keyboard-visible focus, readable contrast, and reduced-motion support.
- Static `/manus-routes.json` lists every browser page route and is served as JSON on the website origin.
