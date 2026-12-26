# Pipeline XR

**Deploy, Analyze, Recover** — an autonomous, multi-language deployment platform that ships GitHub repositories or dragged project folders with zero external hosting tokens, streams real-time build logs, explains failures in plain English, and verifies AI-generated fixes in an isolated sandbox before touching your production code.

![Next.js](https://img.shields.io/badge/Next.js-16.0.7-000000?style=flat-square&logo=nextdotjs)
![React](https://img.shields.io/badge/React-19.2.0-149ECA?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss)
![Tests](https://img.shields.io/badge/Tests-47%2F47_Passing-10B981?style=flat-square)
![Routes](https://img.shields.io/badge/App_Routes-58-18181B?style=flat-square)

---

## Why Pipeline XR?

Modern hosting makes happy-path deployments easy, but **broken builds still dump raw compiler errors on developers**. Pipeline XR closes the entire recovery loop inside one workspace:

1. **Zero Hosting Tokens Required** — Sign in with GitHub (or Google/Email, with a compulsory one-time GitHub link) and deploy immediately without managing external hosting accounts or API tokens.
2. **Two Deployment Modes** — Automated **GitHub CI/CD webhooks** or **Smart Drag & Drop** folders/archives that strip `node_modules`, `.venv`, `target/`, `__pycache__`, and build caches in the browser before upload.
3. **Closed-Loop AI Auto-Fix** — When a build fails, AI reads the real logs, shows a **Before / After diff**, runs an **isolated sandbox build verification**, and pushes to GitHub (or patches your saved `.ZIP`) **only after you approve**.
4. **Security-First by Default** — Encrypted secrets (`AES-256-GCM`), Email OTP edit lock, Row-Level Security, live npm CVE upgrade detection, rate limiting, and hardened prompt-injection/secret-redaction AI guardrails.

---

## Architecture

```mermaid
flowchart TD
  U["Developer Browser\n(Next.js 16 + React 19 + Tailwind 4)"] --> API["Next.js App Router API\n(Auth · Rate Limits · RLS)"]
  API --> DB["PostgreSQL + Auth\n(Row-Level Security · Encrypted Secrets)"]
  API --> DET["Multi-Language Runtime Detector\n(JS/TS · Python · Go · Ruby · Rust · Static)"]
  DET --> BUILD["Remote Build Cluster\n(Live SSE Log Stream · 5-Stage Timeline)"]
  BUILD -->|Success| LIVE["Live HTTPS URL\n+ Custom Domains + Safe Rollbacks"]
  BUILD -->|Failed| AI["AI Recovery Engine\n(Built-in or BYOK: OpenAI / Anthropic / Gemini / Groq / OpenRouter)"]
  AI --> SBX["Ephemeral Verification Sandbox\n(Remote Preview / Local D:\\pxr-sandbox)"]
  SBX -->|"finally: Auto-Purge"| CLN["Zero Stale Builds\n& Zero Temp Secret Retention"]
  SBX -->|Pass + User Approval| LIVE
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the complete technical deep-dive and [SECURITY.md](./SECURITY.md) for the threat model and controls.

---

## Key Features

| Capability | Description |
| :--- | :--- |
| **Multi-Language Auto-Detection** | Detects **18+ frameworks & runtimes** from `package.json`, `requirements.txt`, `pyproject.toml`, `Pipfile`, `go.mod`, `Gemfile`, and `Cargo.toml` (Next.js, Vite+React/Vue, SvelteKit, Nuxt, Astro, Remix, Express, Hono, FastAPI, Flask, Django, Go, Ruby, Rust, Static HTML/CSS/JS). |
| **Smart Drag & Drop / `.ZIP`** | Packages folders client-side while filtering `node_modules`, `.git`, `.next`, `.venv`, `venv`, `__pycache__`, `*.pyc`, and Rust `target/`. Supports full **AI Auto-Fix on uploaded `.ZIP` archives** with downloadable patched `.ZIP`. |
| **Closed-Loop AI Auto-Fix** | Reads real failure logs, requests explicit permission before inspecting code, renders Before/After diffs, verifies fixes inside an isolated sandbox, and never force-pushes `main`. |
| **Live Security CVE Upgrades** | Proactive pre-deploy vulnerability scans plus reactive `SecurityFatalError` resolution using live npm bulk advisories, companion package verification, and `package-lock.json` sync. |
| **Bring Your Own AI Key (BYOK)** | Connect OpenAI, Anthropic Claude, Google Gemini, Groq, or OpenRouter with live connection testing (`ms` latency) and `AES-256-GCM` encrypted server-side storage. |
| **Beginner A-to-Z Explainer** | Converts cryptic JS/TS, Python (`ModuleNotFoundError`, `IndentationError`), Go, Ruby, and Rust compiler logs into plain-English summaries, exact error lines, and a jargon glossary. |
| **5-Stage Timeline & Live Logs** | Real-time SSE log streaming across **Queued → Fetch/Unpack → Install → Build → Live/Failed**, with copy-all and copy-errors-only helpers. |
| **Safe Non-Destructive Rollbacks** | Restore from failed builds or pick **any older working version** via a side-by-side comparison modal without deleting newer deployment history. |
| **Custom Domains** | Connect user-owned apex or subdomain URLs with RFC validation, copyable DNS records, and live verification directly inside Project Settings. |
| **Hardened Dual AI Assistants** | Public **PipelineBot** (homepage) and authenticated **XR DevOps AI Copilot** (dashboard, with CSV/PDF/DOCX/TXT/JSON/`.env` upload analysis), custom XSS-safe Markdown renderer, copyable prompt-free command cards, strict scope guardrails, friendly greetings, and secret output redaction. |
| **Unified Command Palette (`⌘K`)** | Search all pages, live projects, quick actions, and a **nested Project Settings picker** (General, Custom Domains, Env Vars, Webhooks, Danger Zone) with zero ambiguity against Account Settings. |
| **Modern Workspace UI** | Collapsible zero-jitter hover sidebar, sticky topbar, light/dark parity, separate **All / Passed / Failed / Active** deployment filters with exact timestamps, real audit trail, and real-data Account Settings (working name edit, linked OAuth status, password reset, `DELETE`-confirmed account deletion). |

---

## Tech Stack

- **Frontend:** Next.js `16.0.7` (App Router, Turbopack), React `19.2.0`, TypeScript `5`, Tailwind CSS `4`, Framer Motion `12`, Radix UI, Lucide Icons, Sonner, `cmdk`
- **Backend & Data:** Next.js Route Handlers & Server Actions, Supabase (`@supabase/ssr`, PostgreSQL + RLS + OAuth + Manual Account Linking), Zod `4`, Octokit REST
- **Build & Packaging:** JSZip, remote build cluster API (ephemeral preview sandboxes + custom domain API), local isolated verification fallback
- **AI & Document Intelligence:** Multi-provider router with fallback chain, BYOK SDK support (`openai`, `@anthropic-ai/sdk`), `unpdf`, `mammoth`
- **Email & Crypto:** Resend (Email OTP & password verification), Node `crypto` (`AES-256-GCM`, HMAC-SHA256 webhook verification, signed 10-hour session cookies)
- **Testing:** Node.js native test runner (`node --experimental-strip-types --test`) — **47/47 unit & integration checks passing**

---

## Local Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Create `.env.local` in the project root (never commit this file):

```env
# Database & Auth
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Encryption & Sessions
ENCRYPTION_KEY=your-32-byte-hex-or-passphrase
SESSION_SECRET=your-session-signing-secret

# Deployment Engine
VERCEL_TOKEN=your-build-token
VERCEL_TEAM_ID=optional-team-id

# Built-in AI Provider (users can also configure BYOK in Settings)
GROQ_API_KEY=your-groq-key
OPENAI_API_KEY=optional-openai-key
GOOGLE_API_KEY=optional-gemini-key

# Email OTP
RESEND_API_KEY=your-resend-key

# Optional Controls
RATE_LIMIT_BYPASS_USER_IDS=optional-comma-separated-owner-uuids
PXR_SANDBOX_MODE=auto            # auto | cloud
PXR_SANDBOX_DIR=D:\pxr-sandbox   # optional local sandbox path
PXR_KEEP_PREVIEW_DEPLOY=0        # 0 auto-deletes temp cloud sandboxes
```

### 3. Apply Database Migrations
Run the SQL migrations inside `database/migrations/` (including `008_security_rls_hardening.sql` and `009_user_ai_config.sql`) in your Supabase SQL Editor. Enable **Manual Linking** in Supabase Authentication settings so Google/Email users can link their GitHub account without creating duplicates.

### 4. Run & Verify
```bash
npm run dev          # Start development server at http://localhost:3000
npx tsc --noEmit     # Strict TypeScript typecheck
npm test             # Run all 47 automated tests
npm run build        # Verify production build (58 routes)
```

---

## Test Suite Overview

| Test File | What It Verifies |
| :--- | :--- |
| `tests/ai-guardrails.test.mjs` | Prompt-injection defense, secret/cross-tenant blocks, internal probing blocks, off-topic refusals, friendly greetings, history hygiene, and output secret redaction |
| `tests/ai-message.test.mjs` | Markdown block parsing, nested lists/tables, XSS-safe links, and shell prompt stripping for error-free copy/paste |
| `tests/byok-zip.test.mjs` | BYOK config validation, upload exclusion filters, ZIP root stripping, archive patching, and UI brand-scrub checks |
| `tests/deployment-explainer.test.mjs` | Plain-English diagnosis for `SecurityFatalError`, `ETARGET`, glossary matching, and error-line extraction |
| `tests/rate-limit-domains.test.mjs` | Sliding-window rate limiter, `x-forwarded-for` parsing, owner UUID bypass, and strict custom-domain validation |
| `tests/runtime-detector.test.mjs` | JS/TS, Express, Hono, Python (FastAPI/Flask/Django), Go, Ruby, Rust, Static detection, `.venv`/`target` skips, and Python error diagnosis |
| `tests/security-upgrade.test.mjs` | Semver comparison, npm advisory matching, companion package upgrades, and lockfile cleanup |
| `tests/session-timeout.test.mjs` | Signed 10-hour session expiry token creation, verification, and tamper rejection |

---

## Roadmap

- Dedicated self-hosted Docker/AWS ECS build runners for arbitrary `Dockerfile` apps, long-running background workers, and WebSockets
- Wildcard custom domain (`*.pipeline-xr.app`) for platform-hosted URLs
- Distributed Redis-backed rate limiting (drop-in upgrade from bounded in-memory sliding windows)
- Versioned `.ZIP` snapshot history (`v1`, `v2`, `v3`) for one-click archive rollbacks
