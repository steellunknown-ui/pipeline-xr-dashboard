# Pipeline XR — Architecture Overview

This document explains the technical design behind Pipeline XR's deployment pipeline, multi-language detection, AI recovery loop, sandbox verification, and operational safeguards.

---

## 1. High-Level System Boundaries

Pipeline XR is organized as a full-stack **Next.js 16 (App Router)** control plane with clear separation between user-facing UI, authenticated API routes, security utilities, and external build/AI providers:

```mermaid
flowchart LR
  subgraph Client["Browser Client"]
    UI["Dashboard & Marketing UI\n(React 19 + Tailwind 4)"]
    PACK["Client Folder/.ZIP Packer\n(lib/zip-client-pack.ts)"]
    MD["XSS-Safe AI Renderer\n(components/ai/AIMessageRenderer.tsx)"]
  end

  subgraph Server["Pipeline XR Server (Next.js App Router)"]
    MW["Session Middleware\n(middleware.ts)"]
    RL["Sliding-Window Rate Limiter\n(lib/rate-limit.ts)"]
    GRD["AI Guardrails & Leak Filter\n(lib/ai-guardrails.ts)"]
    DET["Runtime Detector\n(lib/runtime-detector.ts)"]
    CRYPTO["AES-256-GCM Vault\n(lib/crypto.ts)"]
    EXP["Deployment Explainer\n(lib/deployment-explainer.ts)"]
  end

  subgraph Infra["External Services"]
    DB["Supabase Auth + PostgreSQL (RLS)"]
    GH["GitHub REST & Webhooks"]
    BLD["Remote Build Cluster & Domains API"]
    LLM["AI Providers (Built-in / BYOK)"]
  end

  UI --> MW --> RL
  PACK --> API_ZIP["/api/projects/zip-deploy"]
  API_ZIP --> DET
  RL --> DB
  RL --> GH
  RL --> BLD
  RL --> GRD --> LLM
  Server --> CRYPTO
  Server --> EXP
```

---

## 2. Multi-Language Detection & Deployment Pipeline

Implemented in `lib/runtime-detector.ts`, `lib/zip-client-pack.ts`, and `lib/vercel-deploy.ts`:

1. **Client-Side Filtering (Drag & Drop):**
   - Recursively traverses dropped folders or `.ZIP` files inside the browser.
   - Excludes heavy/transient paths in O(1) per segment: `node_modules`, `.git`, `.next`, `dist`, `build`, `.turbo`, `.vercel`, `.cache`, `coverage`, `__pycache__`, `.venv`, `venv`, `.pytest_cache`, `.mypy_cache`, `.ruff_cache`, `.eggs`, `*.pyc`, `*.pyo`, and Rust `target/`.
2. **Unified Runtime Detection:**
   - Scans manifest contents (`package.json`, `requirements.txt`, `pyproject.toml`, `Pipfile`, `manage.py`, `go.mod`, `Gemfile`, `Cargo.toml`) to resolve `{ language, frameworkPreset, displayName, usesNode, entrypoint, buildHint }`.
   - Zero-config framework presets handle Next.js, Vite+React/Vue, SvelteKit, Nuxt, Astro, Remix, Gatsby, Angular, Express, Hono, FastAPI, Flask, and Django.
   - Generic Python apps outside `api/` without an existing config automatically receive a minimal generated routing configuration.
3. **Encrypted Secret Sync & Remote Build:**
   - Decrypted environment variables are synced directly to the isolated project environment prior to build execution.
   - Build output streams back via **Server-Sent Events (SSE)** into the 5-stage deployment timeline (`Queued → Fetch/Unpack → Install → Build → Live/Failed`).

---

## 3. Closed-Loop AI Auto-Fix & Ephemeral Sandbox Verification

Implemented in `app/api/ai-fix/route.ts`, `app/api/ai-fix/verify-build/route.ts`, `app/api/ai-fix/push/route.ts`, and `lib/project-source.ts`:

```mermaid
sequenceDiagram
  participant User
  participant UI as AI Fix Assistant
  participant API as /api/ai-fix & verify-build
  participant SBX as Ephemeral Sandbox
  participant Src as GitHub Repo or Saved .ZIP

  User->>UI: Grants permission to inspect source
  UI->>API: POST /api/ai-fix (logs + consent)
  API->>Src: Fetches file tree & offending file(s)
  API-->>UI: Streams analysis + Before/After diff
  User->>UI: Clicks "Run Build Verification"
  UI->>API: POST /api/ai-fix/verify-build (patched file in memory)
  API->>SBX: Cloud preview build (VERCEL=1 or non-Node) / local D:\pxr-sandbox
  SBX-->>UI: Streams live build logs (SSE)
  API->>SBX: finally: auto-delete temp preview / env & cache cleanup
  alt Build Passed
    User->>UI: Approves Push / Save Patch
    UI->>API: POST /api/ai-fix/push
    API->>Src: Commits patch (GitHub) or replaces archive (.ZIP)
  else Build Failed
    API-->>UI: Returns extracted error lines for Attempt #N+1
  end
```

### Ephemeral Cleanup Guarantees
- **Cloud Mode (`VERCEL=1`, `PXR_SANDBOX_MODE=cloud`, or non-Node runtimes):**
  - Never runs `npm run build` on the web server itself.
  - Submits an isolated `preview` deployment tagged `pipelineXrSandbox: "true"`.
  - Deletes the temporary preview deployment inside `finally` (`deleteVercelDeployment()`) immediately after streaming results — keeping hosting storage and deployment history lightweight regardless of user volume.
- **Local Dev Mode:**
  - Defaults to `D:\pxr-sandbox` when `D:` exists on Windows (or `PXR_SANDBOX_DIR` / `os.tmpdir()`).
  - Always removes `.env.local` and `.pxr-npm-cache` in `finally`, and deletes the full `sandboxDir` once verification passes.

---

## 4. Security & Stack Upgrade Flow

Implemented in `lib/security-upgrade.ts` and `app/api/projects/security-check/route.ts`:

- **Proactive (Pre-Deploy):** `DragDropUploader` checks `package.json` against live npm security advisories before upload and offers one-click upgrading with stale `package-lock.json` removal.
- **Reactive (Post-Failure):** Parses `SecurityFatalError` logs, checks companion package versions (e.g. `eslint-config-next`) for real npm publish availability, installs with `--prefer-online` (retrying once with a fresh isolated cache on `ETARGET`), and syncs regenerated `package-lock.json` back cleanly.

---

## 5. Safe Non-Destructive Rollbacks

Implemented in `app/api/deployments/[id]/rollback/route.ts` and `components/deployment/RollbackModal.tsx`:

- Supports rolling back from a **failed deployment** (`mode: "previous"`) OR restoring **any specific older successful version** (`mode: "self"` / `targetDeploymentId`).
- Creates a **new** deployment record pointing to the selected version's `branch`, `commit_sha`, and `source` — newer deployment records and logs are preserved intact.
- Records an audit trail event and redirects directly to the live rollback log stream.

---

## 6. Custom Domains

Implemented in `app/api/projects/[id]/domains/route.ts` and `components/settings/CustomDomainsSection.tsx`:

- Strictly validates hostnames via `validateCustomDomain()` (rejects protocols, paths, IP addresses, wildcards, `localhost`, and `.vercel.app`).
- Supports listing, attaching, DNS verification, and removal behind authenticated `user_id` ownership checks and rate limiting.

---

## 7. Authentication & Compulsory GitHub Linking

- Users can sign up/log in via **GitHub**, **Google**, or **Email**.
- Signed HTTP-only session cookie enforces a **10-hour session lifetime** (`lib/session-timeout.ts`).
- Non-GitHub accounts hitting `/dashboard/*` encounter `GitHubRequiredGate`, which uses `supabase.auth.linkIdentity()` (`/api/github/link`) to attach GitHub cleanly to their **existing** account via `/auth/callback` (zero duplicate accounts) and saves their encrypted GitHub access token.

---

## 8. Key Trade-Offs & Future Scaling Path

| Current MVP Design | Why It Fits Now | Production Upgrade Path |
| :--- | :--- | :--- |
| Bounded in-memory sliding-window rate limiter (`lib/rate-limit.ts`) | Zero external dependencies; instant protection on free tier | Swap bucket store to Redis / Upstash REST for multi-region consistency |
| Remote preview build cluster for sandboxes | Zero server disk load and free-tier friendly | Dedicated AWS ECS / Fargate ephemeral Docker runners for arbitrary `Dockerfile` builds and multi-minute monorepos |
| Shared build account + per-project custom domains | Zero hosting token friction for users | Wildcard domain (`*.pipeline-xr.app`) and isolated tenant build pools |
