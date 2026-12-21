# <img src="src/app/icon.svg" width="36" alt=""> ReviewPilot AI

**Find a risky line, understand the problem and check a proposed fix.** A Next.js code review workspace for snippets and GitHub pull requests, built by [Khush Raghav](https://github.com/raghavhub-ux).

[Try locally](#run-the-demo) · [Architecture](PROJECT_ARCHITECTURE.md) · [Deployment](DEPLOYMENT.md) · [Launch checks](FINAL_LAUNCH_CHECKLIST.md)

![ReviewPilot landing page and interactive PR preview](docs/screenshots/landing.png)

## A one-minute tour

A reviewer sees a new authentication function. The diff looks small, but a signing key lives in the source. How should the developer respond, and which other files might change the answer?

1. Open **Try live demo → Compare fixes** on the dashboard. In the sample PR, expand the high-severity finding on line 4. Switch to **After** to see a server-side configuration helper replace the literal. The sample score changes from 82 to 100. That means the local rules stopped matching. It cannot prove the code is secure.
2. Choose **Try the editor**, edit an example and run a review. Open **Review history** to find the result. Filter **Analytics** by repository.
3. In a configured account, opt into repository context, run a Gemini review and inspect the cited source. Publishing GitHub comments requires a separate manual step.

The demo uses sample data and local pattern checks. No login, API key or Gemini request is needed. Screenshots below are from the running demo.

| Dashboard | Before and after |
| --- | --- |
| ![Local activity and findings](docs/screenshots/dashboard.png) | ![An authentication PR with highlighted findings](docs/screenshots/compare.png) |

[Mobile view](docs/screenshots/phone.png) · [Light theme](docs/screenshots/light.png)

## What the application does

| Problem | Implementation |
| --- | --- |
| Review comments lose their connection to code | Monaco editor, eight language examples, severity, line references, suggested changes and text export |
| A diff omits important context | Optional retrieval-augmented generation (RAG) finds relevant source excerpts from an authorized repository snapshot |
| Repeated review work | GitHub App installation, signed events, queued PR analysis and manual publication |
| Findings disappear across sessions | Supabase authentication, persisted file reviews and account-scoped history |
| It is hard to tell whether a problem recurs | File and PR analytics, period comparisons, printable reports and optional Gemini insights from aggregates |
| AI usage needs limits | Postgres credit reservations and Stripe sandbox subscriptions, disabled by default |

## How it fits together

```mermaid
flowchart TD
  UI["Next.js and React"] -->|Demo| Local["Rules and session storage"]
  UI -->|Account| API["Route handlers"]
  API --> DB["Supabase Auth and Postgres"]
  API --> Review["Review service"]
  GH["GitHub App"] -->|Signed events| Jobs["Postgres jobs"]
  Jobs --> Worker["PR and indexing workers"]
  Worker --> Review
  Worker --> Search["Pinecone"]
  Review -->|Optional context| Search
  Review --> Gemini["Gemini"]
  Review --> DB
  API -->|Checkout| Stripe["Stripe sandbox"]
  Stripe -->|Signed event| API
```

**Frontend** uses the Next.js App Router, React, TypeScript, Tailwind CSS, Geist, Lucide, Monaco and Recharts. **Server** code uses Next.js route handlers, Zod, Supabase, the Google Gen AI SDK, Pinecone and Stripe. **Tests** combine Node’s test runner, PGlite and Playwright.

- **Sign-in and storage.** Supabase handles email and GitHub OAuth. The app exchanges the callback code, checks the account and loads profiles, preferences, reviews and findings under row-level security. PR, indexing and billing records have separate tables.
- **Gemini.** The server validates the request, checks capacity, reserves a credit when enabled, calls Gemini with structured output, validates the response and saves the report. The client receives a review ID for history.
- **Embeddings and RAG.** A worker splits allowed files into line ranges. Google produces embedding vectors. Pinecone searches vectors scoped to an authorized snapshot. The service checks matches against stored chunks, applies a context budget and validates citations.
- **GitHub.** OAuth enables file browsing. The App receives signed PR events and reads eligible patches. Workers analyze queued changes, save reports and leave posting to the user.
- **Billing.** The app reads the sandbox price from Stripe. A verified subscription event updates entitlement. A checkout redirect alone grants nothing. Free and Pro defaults are 20 and 500 monthly credits when enabled.

See [the system design](PROJECT_ARCHITECTURE.md) for endpoint boundaries, schema and failure handling.

## Run the demo

Install Git, Node.js 24 and npm.

```sh
git clone https://github.com/raghavhub-ux/-reviewpilot-ai.git reviewpilot
cd reviewpilot
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) or [the dashboard](http://localhost:3000/demo/dashboard). The install script serves Monaco locally. To use another port, run `npm run dev -- -p 3004` and update your origin and redirect URLs.

### Configure an account

1. Copy [.env.example](.env.example) to `.env.local` if absent. Never commit that file. Supply the public Supabase URL and publishable key, the server-only Gemini key and the exact app origin.
2. For an empty Supabase project apply [001](supabase/migrations/001_workspace.sql), [002](supabase/migrations/002_pull_requests.sql), [003](supabase/migrations/003_repository_rag.sql), [004](supabase/migrations/004_billing.sql) and [005](supabase/migrations/005_review_reliability.sql) in strict numeric order. Back up an existing project and skip migrations already applied.
3. [Set up sign-in](SUPABASE_SETUP.md), then enable only the services you need. [GitHub](DAY_5_SETUP.md), [repository indexing](DAY_6_SETUP.md), [analytics](DAY_7_ANALYTICS.md) and [test billing](DAY_8_BILLING.md) have separate runbooks. Restart after environment changes.

### Verify and deploy

```sh
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm test
```

`npm run test:api` runs the server suite alone. `npm test` also starts a local auth fixture and a production-mode app on ports 3201 and 3200. Use a clean shell without live provider secrets. `npm run start` serves the normal production build.

### Days 6–8 integration test

With Docker Compose v2 running, use `npm run test:local`. The test creates a temporary PostgreSQL 17 database, Supabase Auth and PostgREST on random loopback ports. It applies migrations 001 through 005 and signs in two disposable accounts. It checks indexing, incremental reuse, citations, combined analytics, concurrent credit reservations and signed subscription events. Containers and volumes are removed at the end.

GitHub, Gemini, Pinecone and Stripe subscription reads use local fixtures. Stripe signature verification runs through the SDK. No external accounts or .env file are needed. This test does not measure model relevance or complete a hosted checkout. See [repository setup](DAY_6_SETUP.md), [analytics](DAY_7_ANALYTICS.md) and [sandbox billing](DAY_8_BILLING.md) for hosted checks.

### Other test modes

The default tests use mocked Gemini HTTP responses and a production test build on port 3200 with a local Supabase fixture on 3201 and an embedded PostgreSQL policy test. Set `CHROMIUM_PATH` to use a locally installed Chromium instead of downloading one. Run `npm run test:api` for Node tests alone. With a real key, `npm run test:live` submits up to six small synthetic examples through the shared review service with simulated storage and stops at the first error. It skips when no key is available.

Use [DEPLOYMENT.md](DEPLOYMENT.md) for the full variable list, callbacks, separate POST schedulers and Vercel Preview steps. Live service checks remain separate from the automated tests.

## Repository map

| Path | Responsibility |
| --- | --- |
| `src/app` | Public pages, demo, protected workspace, metadata and HTTP routes |
| `src/components` | Shared UI, interactive review, charts, editor and navigation |
| `src/demo` | Local rules, fixtures and provider state |
| `src/lib` | Models, validation, clients and Supabase helpers |
| `src/services` | Gemini, GitHub, PR jobs, RAG, analytics and billing |
| `supabase/migrations` | Tables, RLS policies and transactional database functions |
| `tests` | API, database, mock auth and browser scenarios |

## Tradeoffs and next steps

The local demo is predictable but cannot judge arbitrary logic. An index can go stale between commits, so the retrieval layer checks the snapshot and can return no evidence. A background function can time out, so durable jobs need a scheduler. Usage finalization can fail after a successful save. Reconcile before relying on totals.

This branch supports personal GitHub installations and sandbox billing. Process-local rate limits do not coordinate replicas. Next steps include distributed limits, live integration checks, queue monitoring and a reviewed retention policy. The public legal pages are drafts.

[Day 10 notes](DAY_10_LEARNING.md) · [Interview walkthrough](INTERVIEW_PREPARATION.md) · [Portfolio copy](RESUME_PROJECT.md)
