# Pipeline XR

AI-powered deployment dashboard for GitHub + Vercel. When a build fails, Pipeline XR reads the logs, asks an LLM for the root cause, commits a fix to the repo and triggers a redeploy.

**Live demo:** https://pipeline-xr-dashboard.vercel.app

![Dashboard](docs/screenshots/dashboard.png)
<!-- Add 2-3 screenshots or one GIF of the AI fix flow in docs/screenshots/ -->

---

## What it does

1. Sign in with GitHub or Google (Supabase Auth).
2. Import a repository and pick a branch.
3. Add environment variables in a pre-flight modal (stored encrypted in Supabase).
4. Deploy to Vercel through the Vercel API.
5. Watch status, health and traffic on the dashboard.
6. If the build fails, the AI Fixer runs automatically (see below).

## AI Fixer flow

```
Vercel build fails
      |
      v
Webhook (HMAC verified) -> /api/webhooks/vercel
      |
      v
Fetch build logs -> OpenRouter LLM (GLM, Nemotron) -> root cause + patched file
      |
      v
Commit fix to GitHub branch (GitHub REST API)
      |
      v
Trigger Vercel redeploy -> status shown live in the UI
```

- Models: GLM and NVIDIA Nemotron via OpenRouter.
- Fix accuracy: ~90% on [N] test failures (self-measured, [describe the test set: e.g. missing imports, type errors, bad env vars]).

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | Next.js 14 (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Framer Motion |
| Backend / DB | Next.js API routes, Supabase (PostgreSQL, Auth, Row Level Security) |
| Integrations | Vercel API, GitHub REST API, OpenRouter |
| Hosting | Vercel |

## Architecture

```
app/          Next.js routes and API handlers
components/   UI components
lib/          API clients (GitHub, Vercel, OpenRouter, Supabase)
database/     SQL schema and RLS policies
server/       Server-side helpers
docs/         Notes and screenshots
```

## Known issues

- **Failed-deployment loop:** when a deployment fails, the failed state is not triggering correctly and the flow can get stuck in a retry loop. The success path works end to end. Fix in progress.
- [Add any other limitations, e.g. supported frameworks, rate limits]

## Roadmap

- [ ] Fix the failed-state trigger and loop
- [ ] Cap retries per deployment and surface the final error to the user
- [ ] Add tests for the webhook handler and fix pipeline
- [ ] Dockerfile and CI workflow

## Setup

```bash
git clone https://github.com/steellunknown-ui/pipeline-xr-dashboard.git
cd pipeline-xr-dashboard
npm install
cp .env.example .env.local   # fill in Supabase, Vercel, GitHub and OpenRouter keys
npm run dev
```

### Vercel webhook (required)

1. Vercel Team Dashboard > Settings > Webhooks > Add Webhook.
2. Endpoint URL: `https://<your-domain>/api/webhooks/vercel`
3. Events: `deployment.created`, `deployment.succeeded`, `deployment.error`, `deployment.canceled`
4. Copy the generated secret into your environment as `PIPELINE_WEBHOOK_SECRET`. Incoming payloads are verified with an HMAC signature before anything is written to the database.

## Author

Abhishek Vishwakarma - [GitHub](https://github.com/steellunknown-ui)
