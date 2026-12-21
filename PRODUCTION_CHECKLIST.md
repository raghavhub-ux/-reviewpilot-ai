# ReviewPilot AI · Release checklist

**Current release gate** — keep this branch in draft until the staging checks below are complete. No real payments or production deployment are included. Use disposable accounts, a separate Supabase project, non-sensitive synthetic source and an unbilled test environment. Record evidence per environment. A passing fixture suite cannot verify a hosted account.

## 1. Reproduce the build

Use Git and Node 24 with npm. Open PowerShell in a fresh parent folder.

```powershell
git clone --branch feature/final-integration-qa https://github.com/raghavhub-ux/-reviewpilot-ai.git reviewpilot-release
Set-Location reviewpilot-release
git status --short --branch
node --version
npm ci
npm run lint
npm run typecheck
npm run build
node scripts/route-sizes.mjs
npx playwright install chromium
npm test
```

- [ ] Run these checks without private credentials. Leave ports 3200 and 3201 free for Playwright. Check the GitHub Actions run for the exact PR commit.
- [ ] Review the [security notes](DAY_9_SECURITY.md), [test report](DAY_9_TESTING.md) and the Day 10 file overlap list. Confirm no secrets, local databases, node_modules or Next builds are tracked.
- [ ] Verify branch ancestry and resolve any migration-number conflict before integration. Keep reviewed history intact.

### Final integration handoff

Do not treat a successful test run on one contributor branch as a release gate for a different commit. Record the full Git SHA for the integrated candidate and for every test run.

- [ ] Integrate the reviewed backend and frontend fixes and rerun the complete suite at the combined SHA. The delivered backend report lists 81 API tests and 35 browser tests passing on its own branch; these are not final integration results.
- [ ] Review changes to secret detection before enabling live PR reviews or indexing. Use synthetic fixtures for labeled secrets, unlabelled token-like values, valid digests and type annotations. Confirm excluded files and rejected patches never reach the AI provider.
- [ ] Recheck signed-in theme preference persistence, light-mode contrast, and Monaco comparison navigation after combining branches.
- [ ] Run the independent evaluation harness in mock mode first. For a live benchmark, approve a request and cost budget, use synthetic data, and record the model, case count, token usage and failures. Never present mock metrics as live model quality.
- [ ] Run the disposable database integration suite with Docker. If unavailable, record this as an unverified gate rather than a pass.
- [ ] Record the preview URL, commit SHA, migration status, test counts, open issues and approval decision before promoting to production.

## 2. Prepare Supabase in staging

- [ ] Create a separate project. Follow [Supabase setup](SUPABASE_SETUP.md). Configure the exact site origin and allowed callback URLs for sign-in, email confirmation and recovery. Register the Supabase provider callback with the GitHub OAuth App. Limit redirect URLs to trusted hosts. Configure email delivery, password policy, token lifetime, rotation, provider rate limits and an abuse response plan.
- [ ] Inspect migration history and take a restorable backup. In an existing project use the SQL Editor for this read-only inventory.

```sql
select to_regclass('public.code_reviews') as workspace,
       to_regclass('public.pr_reviews') as pull_requests,
       to_regclass('public.rag_jobs') as repository_context,
       to_regclass('public.billing_usage') as billing,
       to_regprocedure('public.save_metered_review(jsonb,uuid)') as metered_files,
       to_regprocedure('public.finish_metered_pr(uuid,uuid,jsonb,uuid)') as metered_prs,
       to_regprocedure('public.rag_status(uuid)') as index_status;
```

- [ ] On a new empty staging project, apply 001_workspace, 002_pull_requests, 003_repository_rag and 004_billing in order, each once. If those are already applied, skip them. Check any partial state against the migration log first. Never replay an existing migration.
- [ ] Open [005_review_reliability.sql](supabase/migrations/005_review_reliability.sql), copy the complete transaction to a new SQL Editor query in the verified staging project and run once. Confirm the three functions above are present. Allow for index creation locks. The new code needs 005 for metered saves and RAG status. No data backfill is required.
- [ ] Confirm authenticated users can call the metered file RPC but cannot read billing tables, claim workers or execute the PR completion or RAG status RPC. Check with real RLS roles and two accounts. Review indexes and query plans on representative data.

## 3. Configure the app privately

```powershell
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Open .env.local locally and merge in any missing variables from [.env.example](.env.example). Preserve existing values. Never send secrets to a browser, Git, an issue or test screenshots.

- [ ] Set REVIEWPILOT_URL to the exact app origin, including port, such as http://localhost:3000 locally. Use HTTPS for staging. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from the same project as the private SUPABASE_SERVICE_ROLE_KEY. Use the public project origin without a path. Rebuild after changing public build-time values.
- [ ] For a permitted synthetic test, configure GEMINI_API_KEY and a supported structured-output GEMINI_MODEL. Verify provider eligibility, limits and usage alerts first. Keep repository text free of private information.
- [ ] Follow [GitHub App setup](DAY_5_SETUP.md) for GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_PRIVATE_KEY and GITHUB_WEBHOOK_SECRET. Install only on the approved personal test repository with read access. Manual publication requires a separate explicit write permission and action. Test raw signed deliveries at /api/github/webhook.
- [ ] Follow [Pinecone setup](DAY_6_SETUP.md) for a Starter-compatible external dense cosine index, 768 dimensions, gemini-embedding-2, PINECONE_API_KEY and PINECONE_INDEX_NAME. Use RAG_ENABLED=true only after grants, worker and quotas are ready. Start with one approved synthetic repository.
- [ ] Generate separate random PR_WORKER_SECRET and RAG_WORKER_SECRET values, for example run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` separately for each. Configure a trusted scheduler to POST every minute to /api/github/worker and /api/rag/worker with the corresponding Authorization bearer header. Keep them out of URLs. Verify a 401 without credentials and successful authenticated responses. Allow 120 seconds per handler and alert on stalled jobs.
- [ ] Keep BILLING_ENABLED=false for unmetered local checks. To exercise quotas set true in staging with BILLING_FREE_LIMIT=1 and BILLING_PRO_LIMIT=3. Follow [Stripe sandbox setup](DAY_8_BILLING.md) with a test-only STRIPE_SECRET_KEY, STRIPE_PRO_PRICE_ID and STRIPE_WEBHOOK_SECRET. Enable sandbox cancellations and the five documented subscription events. The database and worker must share the same limit settings. Day 9 supersedes Day 8's note about separate usage finalization for saved reviews.
- [ ] Run `npm run dev` and sign in at http://localhost:3000/login. For a production-mode local run, stop the dev server and run `npm run build` followed by `npm start`. Restart after configuration changes. Use /demo/editor for local checks without accounts.

## 4. Demonstrate behavior before release

- [ ] Register A and B, confirm both, test OAuth, recovery, refresh, expired sessions and logout in two isolated browser contexts. Confirm A's URLs and API responses reveal no B records. Inspect the host's actual cookie flags, TLS, proxy origin forwarding and cache behavior.
- [ ] Save a file review. Reopen, edit, delete and check analytics. Ensure failed saves give the credit back. Submit two requests against the final monthly slot and verify only one succeeds. Repeat for PRs and insights. Verify UTC rollover.
- [ ] Verify the GitHub App, webhook replay, cancellation and lease recovery, PR revision changes, and revocation. Review previews privately. Check context opt-in, citations, refresh failure, missing keys, deletion and worker cleanup.
- [ ] Complete and cancel sandbox checkout, replay an event, deliver events out of order and verify a scheduled cancellation retains only its valid period. Verify a failed portal call has a recovery path. Redirects must never grant paid access.
- [ ] Run the phone, desktop, keyboard navigation, theme, print, slow-network and accessibility checks. Check browser console, actual page timings and response bytes on realistic histories. Do not equate bundle measurements with user loading times.

## 5. Operations and rollback

- [ ] Set shared rate limiting at the edge or in a distributed store before scaling out. Configure provider budgets, abuse alerts, scheduler monitoring, job backlogs, error rates and latency. Confirm platform and SDK logs omit source, headers, cookies, OAuth codes and event bodies.
- [ ] Confirm retention and deletion policies for saved source, context previews, billing records and backups. Rotate credentials. Validate backup restoration. Review dependency advisories and CI permissions. Require review and green checks on the integration branch.
- [ ] Rehearse rolling back the app to a reviewed commit while leaving the additive database objects intact. Stop new work and drain workers before changing indexing configuration. If metering is unavailable, restrict access to AI routes. Disabling billing would remove credit enforcement. Avoid dropping tables, deleting shared indexes or replaying migrations during rollback.
- [ ] Keep real charging disabled. Any launch needs a separate decision covering payments, privacy, applicable terms, monitoring, capacity and hosted acceptance results.
