# ReviewPilot AI

Review individual files and GitHub pull requests with Gemini, or explore a local demo. The Day 1 Next.js workspace, themes, Monaco editor, dashboard, history, Recharts analytics and sample pull requests are preserved.

## Days 7 and 8

[Analytics](DAY_7_ANALYTICS.md) compares saved file and PR reviews, shows recurring findings, and offers printable reports and optional Gemini recommendations. [Billing](DAY_8_BILLING.md) adds monthly usage limits, Stripe sandbox checkout and a customer portal. Billing defaults to disabled. Read the setup guide before applying migration 004.

## Day 6 · Repository context

[Set up Pinecone and Gemini embeddings](DAY_6_SETUP.md) after Day 5. Apply migration 003 once in a test project and configure the separate RAG worker. Index a personal GitHub App repository explicitly under [Repository context](http://localhost:3000/repositories/context). Opt in per editor review or separately for PRs with a matching base. Saved reports show selected excerpts, finding titles and commit links. RAG defaults to disabled. See the [learning guide](DAY_6_LEARNING.md), [test evidence](DAY_6_TESTING.md) and [integration guide](DAY_6_INTEGRATION.md).

## Day 5 pull request reviews

Follow [Day 5 setup](DAY_5_SETUP.md) after configuring Supabase below. Apply 002 once, set the additional server variables in .env.example and configure a GitHub App and scheduled worker. Sign in with GitHub to connect a personally owned repository. Automatic analysis is opt-in. Every publication requires manual action. See the [walkthrough and interview guide](DAY_5_LEARNING.md).

## Day 4 · GitHub file reviews

After account setup, open [Repositories](http://localhost:3000/repositories). Sign in with GitHub, select a repository and browse its default branch. Open one source file, remove any secrets and click **Analyze Code** to save a Gemini review. See [Day 4 setup and verification](DAY_4_GITHUB.md).

## Day 3 account setup

Start with [the Supabase setup checklist](SUPABASE_SETUP.md). Apply `supabase/migrations/001_workspace.sql` once, enable email confirmation, register the callback URLs and configure GitHub OAuth. Keep your local Gemini settings. The [learning guide](DAY_3_LEARNING.md) traces a review and includes 20 interview questions.

## Local setup

Install Node.js 24 LTS and npm. The SDK requires Node.js 22 or newer. From a new parent directory run

```sh
git clone https://github.com/raghavhub-ux/-reviewpilot-ai.git reviewpilot-ai
cd reviewpilot-ai
npm ci
cp .env.example .env.local
```

On PowerShell use `Copy-Item .env.example .env.local` for the copy step. In an existing checkout, keep your current `.env.local` and update only the settings below. Monaco workers and fonts are served locally. If installation scripts were disabled, run `node scripts/monaco.mjs`.

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public sb_publishable_ key for authenticated requests under RLS. |
| `GEMINI_API_KEY` | Server-only [Google AI Studio key](https://aistudio.google.com/apikey). Leave blank for demo mode. |
| `GEMINI_MODEL` | Optional Gemini model ID. Defaults to `gemini-3.1-flash-lite`. Choose a [supported text model](https://ai.google.dev/gemini-api/docs/models) with JSON Schema support. |

Enter the key in `.env.local` using a text editor. Never commit the file or give the Gemini key a `NEXT_PUBLIC_` prefix. Restart the Next.js server after changing these values.

```sh
npm run dev
```

Sign in at [/login](http://localhost:3000/login) and open [the editor](http://localhost:3000/editor). For a production run, stop the development server and run `npm run build` followed by `npm start`.

## Review a file

1. Choose Python, JavaScript, Java, C, C++, TypeScript, Go or Rust. Paste code, or use **Load example**. Remove credentials, private data and any code you lack permission to share.
2. With a configured key, click **Analyze Code**. Standard file reviews send code and language to Google. Opting into context also sends a retrieval query with file information and may add relevant source excerpts to the prompt. Usage can incur charges and is subject to [Google’s data terms](https://ai.google.dev/gemini-api/terms). A configured key is verified on submission.
3. Review the summary, score, complexity estimates, severity filters and highlighted lines. Copy the proposed source or select **Compare changes** for a Monaco diff. Export downloads a plain-text report including the suggested code.
4. Choose **Edit code** to revise the original. Each successful run creates its own history entry. Dashboard and Analytics show one review source at a time.
5. For local checks open [/demo/editor](http://localhost:3000/demo/editor) and **Run review**. No code leaves the browser in this mode. Five illustrative pattern checks flag only their first matching line. Demo scores are synthetic. Errors from Gemini never become demo results.

## Routes

| URL | Function |
| --- | --- |
| `/` | Landing page, sample review and FAQ |
| `/editor`, `/reviews/[id]` | Monaco input and report with severity filters |
| `/history`, `/dashboard`, `/analytics` | Account history, summary and trends |
| `/repositories/automation`, `/pull-requests`, `/pull-requests/[repo]/[number]` | GitHub App settings, changes, analysis and publication preview |
| `/api/github/pr`, `/api/github/webhook`, `/api/github/worker` | Authenticated actions, signed deliveries and scheduled retries |
| `/repositories/context`, `/api/rag`, `/api/rag/worker` | Index controls, saved references and authenticated background processing |
| `/repositories`, `/api/github` | Signed-in GitHub repository browser and read-only server API |
| `/demo/repositories`, `/demo/pull-requests` | Mock repository management and sample changes |
| `/settings` | Display name and persistent editor preferences |
| `/login`, `/signup` | Email and GitHub authentication |
| `/forgot-password`, `/reset-password`, `/auth/callback` | Recovery and code exchange |
| `/demo/dashboard`, `/demo/editor`, `/demo/history`, `/demo/settings` | Separate local workspace |
| `/api/review` | Authenticated GET availability and POST Gemini analysis |

## Limits and privacy

- Indexing sends eligible source text to Google. Pinecone receives vectors and file metadata. Supabase stores chunks and reference previews. Committed .gitignore and .reviewpilotignore exclusions supplement conservative filters. Check permissions and secrets yourself. Index deletion schedules vector cleanup. Review previews remain until their parent review is deleted.

- The app does not execute submitted or generated code. Gemini can miss issues or propose incorrect fixes. Inspect and test the output yourself.
- Input is limited to 50,000 UTF-16 units and 2,000 lines. Large outputs can exceed the model budget. Reduce the input if an incomplete review is reported.
- Signed-in single-file reviews include both code versions and findings. They stay in Supabase until deleted through History. Search filenames, summaries or finding titles and combine language, severity and local date filters. In the demo, source and reports are stored in this tab’s session storage, up to 20 submissions plus examples, subject to browser quota. Closing the tab normally clears them, but session restore may recover them. Use **Settings → Reset workspace** to clear them explicitly. Unsaved editor changes are lost on navigation. Theme uses local storage.
- Signed-in users can spend Gemini quota. Keep a keyed deployment private. The shared 12-attempt rolling minute limit per process is a basic safeguard. Public deployment still needs distributed limits and provider spend controls.
- A rejected key or model requires a server configuration change. For quota errors wait and check the provider’s plan. Cancelling stops local waiting and may not stop provider billing.

## Verification

```sh
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm test
```

### Days 6–8 integration test

With Docker Compose v2 running, use `npm run test:local`. The test creates a temporary PostgreSQL 17 database, Supabase Auth and PostgREST on random loopback ports. It applies migrations 001 through 005 and signs in two disposable accounts. It checks indexing, incremental reuse, citations, combined analytics, concurrent credit reservations and signed subscription events. Containers and volumes are removed at the end.

GitHub, Gemini, Pinecone and Stripe subscription reads use local fixtures. Stripe signature verification runs through the SDK. No external accounts or .env file are needed. This test does not measure model relevance or complete a hosted checkout. See [repository setup](DAY_6_SETUP.md), [analytics](DAY_7_ANALYTICS.md) and [sandbox billing](DAY_8_BILLING.md) for hosted checks.

### Other test modes

The default tests use mocked Gemini HTTP responses and a production test build on port 3200 with a local Supabase fixture on 3201 and an embedded PostgreSQL policy test. Set `CHROMIUM_PATH` to use a locally installed Chromium instead of downloading one. Run `npm run test:api` for Node tests alone. With a real key, `npm run test:live` submits up to six small synthetic examples through the shared review service with simulated storage and stops at the first error. It skips when no key is available.

Read [Architecture](ARCHITECTURE.md), [Day 2 learning notes](DAY_2_LEARNING.md) and the [Development log](DEVELOPMENT_LOG.md).
