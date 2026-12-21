# Deploying a ReviewPilot preview

Use an isolated test project, disposable accounts and a repository you have permission to share. Leave real payments, DNS and production promotion alone. A successful build proves the application compiles. Provider credentials, webhook delivery and worker recovery require separate checks.

## 1. Build without secrets

Use Node 24 and npm. From the repository root run the following in a clean environment. The browser suite occupies 3200 and 3201 and uses an isolated production build in `.next-e2e`.

```sh
npm ci
npx playwright install chromium
npm run lint
npm run typecheck
npm run build
npm test
npm run start
```

Visit [the local demo](http://localhost:3000/demo/dashboard). Check PR #248, switch to After and run the editor. These actions should work without provider keys. For development stop the production server and run `npm run dev`. If using a different local port, adjust both the origin and redirect URLs.

## 2. Prepare Vercel

Use an existing authorized Vercel project linked to this repository. Confirm that the production branch remains main, the root contains package.json, Node 24 is selected and the target environment is **Preview**. Use a non-production branch deployment only. Avoid importing a project in a way that triggers a production build. The checked-in [vercel.json](vercel.json) selects Next.js, runs npm ci and npm run build, and adds a noindex header for private and demo paths. Retain the default Next.js output directory. The postinstall step copies Monaco into public/monaco. Do not enable static export or skip install scripts.

Use the automatically assigned HTTPS preview URL for a demo-only deployment. For integrations use a stable preview alias from the existing project. Set `REVIEWPILOT_URL` to that exact origin without a trailing path. Do not copy a localhost value to Vercel. Public canonical and social links use this setting, then VERCEL_URL, then http://localhost:3000. The preview environment disables indexing. Rebuild after changing an origin, public key or pricing configuration. Keep preview protection enabled. If a provider cannot reach a protected preview, use an approved test endpoint or defer that test. Do not turn off protection globally.

## 3. Environment inventory

[.env.example](.env.example) is the template. For local integration, copy it to .env.local only if that file does not already exist. On Vercel use preview-scoped environment variables. Never put private keys in a client bundle, a screenshot, a URL or a Git commit.

| Purpose | Settings and expected values |
| --- | --- |
| Origin | `REVIEWPILOT_URL` for origin checks, links and Stripe redirects. Vercel supplies `VERCEL_ENV` and `VERCEL_URL`. |
| Account | `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from one project. These two values are browser-visible. |
| Privileged operations | `SUPABASE_SERVICE_ROLE_KEY` for background jobs, repository indexing and billing. Keep this on the server. |
| Reviews | `GEMINI_API_KEY` and `GEMINI_MODEL` (template uses `gemini-3.1-flash-lite`). Verify model availability and quota in the target account. |
| GitHub App | `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_PRIVATE_KEY` (full PEM), `GITHUB_WEBHOOK_SECRET` and independent `PR_WORKER_SECRET`. |
| Retrieval | `RAG_ENABLED=false` until configured. Set `PINECONE_API_KEY`, `PINECONE_INDEX_NAME=reviewpilot-code`, `GEMINI_EMBEDDING_MODEL=gemini-embedding-2`, `EMBEDDING_DIMENSION=768` and an independent `RAG_WORKER_SECRET`. |
| Index limits | `RAG_BATCH_SIZE=8`, `RAG_MAX_FILES=100`, `RAG_MAX_BYTES=1000000`, `RAG_MAX_FILE_BYTES=32000`, `RAG_MAX_CALLS=1200`, `RAG_MAX_EMBEDDINGS=500`. |
| Retrieval limits | `RAG_OVERLAP=4`, `RAG_TOP_K=5`, `RAG_THRESHOLD=0.55`, `RAG_CONTEXT_BYTES=12000`. |
| Sandbox | `BILLING_ENABLED=false`, `BILLING_FREE_LIMIT=20`, `BILLING_PRO_LIMIT=500`, `STRIPE_SECRET_KEY` (test only), `STRIPE_PRO_PRICE_ID` and `STRIPE_WEBHOOK_SECRET`. Pro must be at least Free. |
| Testing only | `REVIEWPILOT_E2E` is set by Playwright. Leave it unset on Vercel. `CHROMIUM_PATH` optionally points to an existing browser executable. |

## 4. Provision services in order

1. **Supabase**. Back up any existing database and inspect its migration history. Run only missing SQL files in [supabase/migrations](supabase/migrations) in order, once each. Apply 001_workspace, 002_pull_requests, 003_repository_rag, 004_billing and 005_review_reliability, in that strict order. Migration 005 depends on objects from all four earlier files, uses plain `create function` and is wrapped in one transaction, so apply it exactly once and never re-run it. It adds `save_metered_review`, `finish_metered_pr` and `rag_status` plus four indexes. Apply it before enabling billing or opening the repository indexing page. Verify row-level security and restricted worker functions. Test that one account cannot read a second account’s records. See [Supabase setup](SUPABASE_SETUP.md).
2. **Authentication**. In Supabase Auth set the test site origin and allow the exact URLs `<origin>/auth/callback` and `<origin>/auth/callback?flow=reset` for each authorized test origin. Enable email and GitHub sign-in. In the GitHub OAuth app, set the callback to the URL displayed by Supabase, normally `https://<project-ref>.supabase.co/auth/v1/callback`. Keep the OAuth client secret in Supabase. Test signup, confirmation, reset, GitHub login and logout.
3. **Gemini**. Verify structured responses with a small, non-sensitive file. Reopen it after logout and login. Inspect service errors without logging source code, tokens or prompts.
4. **GitHub App**. The installation is separate from OAuth. Grant Metadata, Contents and Pull requests read on a selected personal test repo. Enable Pull requests write only for explicitly authorized posting. Subscribe to pull_request events at `<origin>/api/github/webhook` with a shared webhook secret. Use a different secret for worker calls. Confirm one job for a ready PR and no duplicate for the same delivery. See [PR setup](DAY_5_SETUP.md).
5. **Pinecone**. Use a ready dense cosine index with self-supplied vectors matching the embedding dimension. Verify the key belongs to the same project. Enable RAG after migration 003 and worker setup. Index a small authorized repo, inspect a citation, change the commit and confirm stale results are excluded. Delete the test index through the application and wait for cleanup before removing access. See [repository context](DAY_6_SETUP.md).
6. **Stripe sandbox**. After migration 004 configure a fixed monthly recurring test price and a test portal for invoices and cancellation. Send `customer.subscription.created`, `.updated`, `.deleted`, `.paused` and `.resumed` events (all with the customer.subscription prefix) to `<origin>/api/billing/webhook`. Use the signing secret for that endpoint. Enable billing only for a controlled test, then verify cancellation, duplicate events, account isolation and quota release. See [sandbox runbook](DAY_8_BILLING.md). No live keys.

## 5. Serverless execution and recovery

The review endpoint exports 95 seconds, analytics 50 seconds, and GitHub PR, GitHub webhook, RAG and both worker routes 120 seconds. Check [function duration](https://vercel.com/docs/functions/configuring-functions/duration) and project settings against these values. Use the Node runtime. Keep durable data in Postgres and Pinecone. A successful response from a webhook means work can be queued, not that a review is complete.

Use a trusted scheduler that can make **POST** requests with independent bearer headers every minute. Configure two jobs equivalent to these shell commands, with the variables injected securely by the scheduler. Allow more than 120 seconds client timeout. Do not substitute an unauthenticated link or a GET-only schedule.

```sh
curl -fsS --max-time 135 -X POST -H "Authorization: Bearer $PR_WORKER_SECRET" "$REVIEWPILOT_URL/api/github/worker"
curl -fsS --max-time 135 -X POST -H "Authorization: Bearer $RAG_WORKER_SECRET" "$REVIEWPILOT_URL/api/rag/worker"
```

### Running the workers

| Worker | Endpoint | How to run | Behavior |
| --- | --- | --- | --- |
| Repository indexing (RAG) | `POST /api/rag/worker` | `npm run worker:rag` loops once a minute. `npm run worker:rag -- --once` makes one pass. | Needs `REVIEWPILOT_URL` (HTTPS, or a local http origin) and `RAG_WORKER_SECRET`. Success is HTTP 204. It never follows redirects, exits 1 on 401 or 403 and prints no URLs or secrets. |
| Pull request review | `POST /api/github/worker` | No runner script. Use the curl command above from a scheduler. | Each call claims and processes **at most one** due job and returns `{"processed": true or false}`. Call it repeatedly, or on a short schedule, to drain a backlog. |

Both endpoints return 401 without the correct bearer secret and use separate secrets. Put the shared origin in `REVIEWPILOT_URL` and keep it exact, because the RAG runner rejects paths, query strings and credentials.

An idle PR worker can return processed=false. A successful RAG worker can return 204. For 401 check worker secrets, for 403 check the exact origin and repository owner, and for repeated 503s inspect migrations, service credentials and provider quotas. Track queue age, failed jobs, delayed cleanup, timeouts and unresolved billing reservations. Reconcile ambiguous GitHub publication against the actual PR before retrying.

### Atomic usage accounting and indexing status

When billing is enabled the server reserves a credit and issues a ticket. A file review then calls `save_metered_review`, which marks the ticket complete and saves the report in one transaction. A PR review calls `finish_metered_pr`, which completes the ticket and the job together. If either step fails both roll back, and a ticket older than ten minutes cannot be redeemed. Unmetered work keeps using `save_review` and `finish_pr`. The indexing page reads `rag_status`, one query per page, which never returns manifests, leases or source text.

## 6. Release decision

Verify the [launch checklist](FINAL_LAUNCH_CHECKLIST.md) against the integrated Day 9 and Day 10 commit. Use [Vercel preview environments](https://vercel.com/docs/deployments/environments) and [Supabase GitHub OAuth](https://supabase.com/docs/guides/auth/social-sign-in/auth-github) for the current dashboard steps. If a preview fails, stop its schedulers and automation, keep the logs, and redeploy a known good preview revision. Do not undo database migrations blindly. Production needs a separate owner decision.
