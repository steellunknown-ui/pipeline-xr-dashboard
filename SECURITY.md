# Security Policy & Model

Pipeline XR is built with defense-in-depth protections for user source code, environment secrets, AI prompts, and deployment webhooks.

---

## Core Security Controls

### 1. Secret Encryption at Rest (`AES-256-GCM`)
- All project environment variables, linked GitHub OAuth access tokens, and user-supplied BYOK AI API keys are encrypted server-side using authenticated `AES-256-GCM` encryption (`lib/crypto.ts`) with unique IVs and authentication tags.
- Plaintext API keys are **never** returned to client UIs — Settings displays masked key indicators only.
- Temporary `.env.local` files written during local sandbox checks are deleted unconditionally in `finally`.

### 2. Email OTP Gating for Secrets
- Viewing or editing stored environment variables requires verifying a short-lived Email OTP sent to the authenticated account's email address.
- OTP generation endpoints are protected by layered rate limits (`3 / 10 min` per email/user and `8 / 10 min` per IP).

### 3. Authentication, Sessions & Tenant Isolation
- **Row-Level Security (RLS)** scopes projects, deployments, logs, environment variables, and custom AI configs strictly to `auth.uid()`.
- **10-Hour Signed Session Cookie:** `middleware.ts` and `/api/auth/session-stamp` enforce signed HTTP-only session expiry using `lib/session-timeout.ts`.
- **Owner Bypass Hygiene:** Optional rate-limit bypass for the platform owner is configured strictly via the server-only `RATE_LIMIT_BYPASS_USER_IDS` environment variable (never hardcoded in source control).
- Debug routes (`app/api/debug/route.ts`) are removed.

### 4. AI Guardrails & Output Leak Protection (`lib/ai-guardrails.ts`)
- **Pre-AI deterministic blocking** rejects prompt-injection attempts, requests for API keys/tokens/DB URLs/other users' data, internal architecture probes, and off-topic abuse before calling LLM APIs — while allowing friendly greetings and legitimate platform/coding/logic work.
- **Untrusted data boundaries:** Build logs and uploaded CSV/PDF/DOCX/TXT/`.env` content are wrapped inside explicit untrusted-data tags so hidden instructions cannot hijack assistant behavior.
- **PII minimization:** User email addresses are omitted from workspace prompt context sent to AI models.
- **Output redaction:** Every outgoing AI message passes through `sanitizeAssistantOutput()` to redact API keys (`sk-...`, `gsk_...`, `AIza...`), GitHub/Slack tokens, JWTs, database connection URLs, private key blocks, internal config env names, and internal provider disclosures.

### 5. XSS-Safe Rendering & Input Validation
- AI Markdown rendering (`components/ai/AIMessageRenderer.tsx`) uses pure React JSX with **zero `dangerouslySetInnerHTML`** and rejects `javascript:`, `data:`, and protocol-relative `//` links.
- Custom domain inputs (`validateCustomDomain()`) reject protocols, paths, IPs, wildcards, and reserved hostnames.
- GitHub webhooks verify HMAC-SHA256 signatures (`X-Hub-Signature-256`) using per-project secrets.
- Server-side OAuth redirect cookies are sanitized to same-origin relative paths only.

### 6. Rate Limiting (`lib/rate-limit.ts`)
| Endpoint | Limit |
| :--- | :--- |
| Public Homepage Chatbot (`POST /api/assistant/homepage`) | 12 req / min / IP |
| Dashboard AI Copilot (`POST /api/assistant`) | 20 req / min / user |
| OTP Generation (`send-otp`, `send-password-otp`, `send-password-code`) | 3 req / 10 min / email or user (+ 8 / 10 min / IP) |
| AI Fix Analysis (`POST /api/ai-fix`) | 6 req / min / user |
| Sandbox Verification (`POST /api/ai-fix/verify-build`) | 4 req / min / user |
| Custom Domains (`GET/POST/DELETE /api/projects/[id]/domains`) | 10 req / min / user |

### 7. Safe Git & Archive Operations
- AI Auto-Fix never force-pushes or overwrites `main` without explicit user approval after diff review and sandbox verification.
- Uploaded archives strip dangerous traversal paths and exclude `.git`, `node_modules`, `.venv`, and build caches.

---

## Reporting a Vulnerability

If you discover a security issue in Pipeline XR, please **do not** open a public issue containing exploit details or live credentials. Report it privately through the repository maintainer's contact channel with steps to reproduce and expected vs. actual behavior.
