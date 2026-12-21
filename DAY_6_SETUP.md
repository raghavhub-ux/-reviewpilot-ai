# Day 6 · Set up repository context

Start with a disposable Supabase project and a small personal GitHub repository containing only code you can share. You can run the app, demo and automated tests with RAG disabled. The live exercise below sends data to external services. Check your accounts and usage before starting it.

## 1. Install the project

Install Git and [Node.js 24 LTS](https://nodejs.org/) with npm. Open PowerShell in a new parent folder. Skip cloning if you already have the Day 6 source.

```powershell
git clone --branch feature/day6-8-integration https://github.com/raghavhub-ux/-reviewpilot-ai.git reviewpilot-day6
Set-Location reviewpilot-day6
node --version
npm ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

For a ZIP, extract it and open the folder containing package.json before running the last three commands. Keep existing local values. Open .env.local in a text editor. Never share this file, paste credentials into chat, or commit keys.

## 2. Connect the existing services

1. Create a free project at [Supabase](https://supabase.com/dashboard). Follow [account setup](SUPABASE_SETUP.md) for the project URL, publishable key, callback URLs and GitHub OAuth application. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Put the project's service role key in SUPABASE_SERVICE_ROLE_KEY, accessible only to the server. It bypasses RLS.
2. Follow [Day 5 setup, sections 1 and 2](DAY_5_SETUP.md) for the GitHub App. OAuth signs you in. The App reads authorized files. Give it Metadata read, Contents read and Pull requests read. Install it for your personal account on the test repository only. Webhooks and write access are unnecessary for indexing. Set GITHUB_APP_ID, GITHUB_APP_SLUG and GITHUB_APP_PRIVATE_KEY with the full PEM, and REVIEWPILOT_URL=http://localhost:3000. Preserve any existing PR_WORKER_SECRET and GITHUB_WEBHOOK_SECRET.
3. In [Google AI Studio](https://aistudio.google.com/apikey), check that your account and region qualify for free usage. Select a free, unbilled project, create a key or reuse your existing GEMINI_API_KEY, and keep the text generation model in GEMINI_MODEL separate from the embedding model. Stop if a service asks you to enable billing. Do not include sensitive, confidential or personal information in unpaid API requests.

## 3. Apply the new SQL once

In the test project's SQL Editor open a new query and run this read-only check.

```sql
select to_regclass('public.code_reviews') as day3,
       to_regclass('public.github_repositories') as day5,
       to_regclass('public.rag_jobs') as day6;
```

The first two should exist. For a brand new empty project only, apply [001](supabase/migrations/001_workspace.sql) and [002](supabase/migrations/002_pull_requests.sql) in order, each once. Never repeat an applied migration. If the database is partially configured, inspect migration history first. Back up existing data before changes.

If day6 is null and the earlier migrations are complete, open [003_repository_rag.sql](supabase/migrations/003_repository_rag.sql). Copy the whole file from begin through commit into **SQL Editor → New query**. Check the project name, then run once. It creates four tables, policies, queue functions and a PR preference defaulting to off. Verify all four rows below have RLS enabled.

```sql
select relname, relrowsecurity from pg_class
where relnamespace='public'::regnamespace
and relname in ('rag_jobs','rag_files','rag_cleanup','review_context');
```

The integrated app also needs [004](supabase/migrations/004_billing.sql) and [005](supabase/migrations/005_review_reliability.sql) in order, even when billing is off. The repository list calls `rag_status` from 005. Before applying anything, inspect the actual tables and functions as well as the migration ledger. SQL Editor changes may have no ledger entry. If only the workspace tables exist, verify 001 is complete and start with 002. Run each missing migration once on the test project.

```sql
select to_regclass('public.billing_accounts') as billing,
       to_regprocedure('public.rag_status(uuid)') as index_status,
       to_regprocedure('public.save_metered_review(jsonb,uuid)') as file_save,
       to_regprocedure('public.finish_metered_pr(uuid,uuid,jsonb,uuid)') as pr_save;
```

## 4. Create the Pinecone index

1. Open the [Pinecone console](https://app.pinecone.io/), sign up, verify your email and choose **Starter**. Use a separate project for the test. Check the plan and available quotas in the console.
2. In **Indexes → Create index**, enter **reviewpilot-code**. Pick serverless and **bring your own vectors** or manual configuration. Select a dense vector index, **768** dimensions, **cosine** metric. Use the classic vector interface with the default dense field `_values`. Leave metadata filterable. Skip Pinecone-hosted embedding models. Google creates our vectors.
3. Choose a region included in Starter, for example AWS us-east-1 if available. If these choices require an upgrade, stop. Create the index and wait for **Ready**. No namespace setup is needed.
4. Under **API keys** in the same project create a key for this app. Allow index description and data reads and writes including namespace record deletion. Copy it directly into PINECONE_API_KEY. The app discovers the host from the index name. It never creates a paid index or deletes the physical index.

## 5. Set Day 6 configuration

Merge this block into .env.local at the project root. Replace both placeholder values. Generate a fresh random worker secret locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep this value separate from the PR worker secret. All Day 6 keys are server-only.

```dotenv
RAG_ENABLED=true
PINECONE_API_KEY=replace-with-your-project-key
PINECONE_INDEX_NAME=reviewpilot-code
GEMINI_EMBEDDING_MODEL=gemini-embedding-2
EMBEDDING_DIMENSION=768
RAG_WORKER_SECRET=replace-with-your-random-hex-value
RAG_BATCH_SIZE=8
RAG_MAX_FILES=100
RAG_MAX_BYTES=1000000
RAG_MAX_FILE_BYTES=32000
RAG_MAX_CALLS=1200
RAG_MAX_EMBEDDINGS=500
RAG_OVERLAP=4
RAG_TOP_K=5
RAG_THRESHOLD=0.55
RAG_CONTEXT_BYTES=12000
```

The first six settings above plus the existing services enable indexing and scheduled processing. The remaining values are tunable defaults. The two job budgets count indexing provider requests and attempted embedding inputs, including retries. They exclude ordinary review generation, search, status checks and cleanup. Total bytes count candidate source files after path and size filters. The context budget counts the serialized excerpt array in UTF-8. Restart Next.js after any environment change.

## 6. Start the app and worker

Start the app with `npm run dev`. In a second terminal, run `npm run worker:rag -- --once` to check one pass. Use `npm run worker:rag` for repeated passes until Ctrl+C. The runner reads `REVIEWPILOT_URL` and `RAG_WORKER_SECRET` from the environment or .env.local. Set the URL to your own trusted app origin. HTTP is limited to loopback. Redirects are rejected.

The runner starts one request per minute and waits for each request to finish before starting another. A 401 or 403 stops it. A transient error is retried on the next tick. The one-pass command exits with an error on any failed request. A successful pass may leave work pending, so check the repository status.

An HTTP 204 means the worker ran, including when idle. For unattended use, a trusted scheduler must POST to /api/rag/worker once a minute with that bearer header over HTTPS. The initial Next.js after callback only starts a bounded slice. More invocations resume long jobs, retry failures and clear retired vectors. Allow 120 seconds per invocation. Keep the Day 5 worker separate.

## 7. Verify a small repository

Only do this if you consent to provider usage and have permission to share the test code. Create two files on the default branch of the test repository using GitHub's file editor.

**money.ts**
```ts
export function formatCents(cents: number) {
  return (cents / 100).toFixed(2)
}
```

**receipt.ts**
```ts
import { formatCents } from "./money"
export function receipt(totalDollars: number) {
  return formatCents(totalDollars)
}
```

1. Visit [login](http://localhost:3000/login), continue with GitHub, then [PR automation](http://localhost:3000/repositories/automation). Connect your exact owner/repo. Leave automation off.
2. Open [Repository context](http://localhost:3000/repositories/context). Read the disclosure, select **Index repository** and confirm. Watch file counts, chunks, commit and time. Wait for Ready. The worker can need another cycle while writes become searchable.
3. From Repositories open receipt.ts in the editor, or paste it in the TypeScript editor with filename receipt.ts and select the test repository. Check **Use repository context**, then **Analyze Code**. Expand Repository context on the report. Look for money.ts, compare its lines with the commit link and reopen the report from History. The possible dollars/cents mismatch is a useful check. Model findings and similarity scores can vary.
4. Change one file on the default branch. Refresh status, then refresh the index. The old commit becomes outdated. Unchanged files can reuse vectors. Cancel a refresh to keep the last complete snapshot. A PR can use context if you separately opt in on this page and its base SHA matches. The PR publishing flow still requires manual action.
5. Choose **Delete index** and confirm. Wait for pending cleanup to disappear before disabling RAG, rotating Pinecone projects or changing index names. Existing review previews stay with their reviews. Delete the parent review to remove its saved context. For a file review use History.

## Troubleshooting and cost control

| Symptom | What to check |
| --- | --- |
| Disabled or empty | Confirm exact lowercase true, keys, migrations through 005, server restart, GitHub login and personal App connection. Demo accounts cannot index. |
| 403 or repository unavailable | Use the exact configured origin. Check that the OAuth identity owns the repo and the App still has access. Reconnect after a transfer or reinstall. |
| Worker 401 or stuck queue | Check the separate bearer secret and scheduler. A crashed lease can last four minutes. Temporary failures retry after 30 and 60 seconds plus scheduling delay. Retry a terminal failure explicitly. |
| Dimension, schema or model error | Use a ready dense cosine index matching the configured dimension. Use the approved model ID. Clear old snapshots before switching indexes. Rebuild after a version change. |
| No results | Check the default commit, file extension, ignored paths and size limits. The reviewed path and PR changes are excluded. A high threshold or low byte cap can exclude every result. |
| Quota or 429 | Stop new jobs, let quotas recover and check each provider's usage page. Reduce the repository with committed .reviewpilotignore rules such as fixtures/ or **/*.generated.ts. |
| Pending cleanup | Leave the worker running with the original project, key access and index name. Check rag_cleanup attempts and due time in the test database. Never empty a shared index manually. |

[Google model specifications](https://ai.google.dev/gemini-api/docs/models/gemini-embedding-2) and [embedding instructions](https://ai.google.dev/gemini-api/docs/embeddings) document gemini-embedding-2, an 8,192-token input limit and 128–3,072 output dimensions. Recommended sizes include 768, 1,536 and 3,072. This app uses text only, with a conservative 6,000-byte per-input guard. [Google pricing](https://ai.google.dev/gemini-api/docs/pricing) listed free-tier text embeddings when checked. Availability and quotas vary. [Google terms](https://ai.google.dev/gemini-api/terms) require eligible regions and age 18+, permit product improvement and human review for unpaid use, and require paid services for clients offered to users in the EEA, Switzerland or UK. Check current terms before any public use.

[Pinecone Starter](https://docs.pinecone.io/guides/manage-cost/understanding-cost) has a limited free allowance. [Namespaces](https://docs.pinecone.io/guides/manage-data/manage-namespaces) and copies during refresh consume capacity. Review [SDK compatibility](https://docs.pinecone.io/reference/sdks/node/overview). Keep billing disabled, watch quotas, leave PR context off during experiments and use RAG_ENABLED=false when finished. Application limits cannot guarantee a zero bill for a paid account.
