# Day 5 setup and verification

Use a disposable personal repository with non-sensitive code first. You need permission to send its changes to Google. The demo works without any of these services. No paid service is required by the implementation. Verify current free allowances before enabling automation.

## 1. Prepare the account

1. Use Node 24 and npm. Run `npm ci`. If you have no local configuration, copy `.env.example` to `.env.local`. Preserve any existing local values.
2. Follow [the Day 3 setup](SUPABASE_SETUP.md) including GitHub OAuth. Keep `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `GEMINI_API_KEY` and optional `GEMINI_MODEL`. Check that the selected model supports structured JSON.
3. In the Supabase SQL Editor, check that `public.profiles` and `public.touch_updated()` exist. If starting fresh, run [001](supabase/migrations/001_workspace.sql) first. Never reapply it to an existing Day 3 database. Back up existing data before changes.
4. Run the full [002 migration](supabase/migrations/002_pull_requests.sql) once. It runs in a transaction. Verify the new tables in Table Editor and RLS in Policies. The internal pr_attempts table has no browser access. No existing review data is migrated.
5. Put the project service role key from Supabase API Keys in `SUPABASE_SERVICE_ROLE_KEY`. This key bypasses RLS. Never put it in a browser, a public environment variable, Git, logs or a screenshot. Use a separate project for live testing.

## 2. Configure the GitHub App

1. In [GitHub developer settings](https://github.com/settings/apps) choose **New GitHub App**. Give it a unique name and a homepage. Use a private App for your portfolio test. The existing OAuth App handles sign-in separately. No additional OAuth callback is needed for this installation.
2. Grant **Metadata read**, **Contents read** and **Pull requests read**. To use manual publishing grant **Pull requests read and write** and accept the updated permissions on the installation. No issues, administration, workflows or contents-write permission is necessary. The server requests a read token for ordinary actions and requests write access only on publication.
3. Enable webhooks and subscribe to **Pull request**. Use an HTTPS endpoint ending in `/api/github/webhook`. GitHub cannot reach localhost directly. For local development forward just this path via a trusted HTTPS relay that preserves the raw bytes and GitHub headers. Keep SSL verification on. For manual review only, leave webhooks disabled.
4. Generate two independent secrets locally, for example run `openssl rand -hex 32` twice. Set the first as both GitHub's webhook secret and `GITHUB_WEBHOOK_SECRET`. Use the second only as `PR_WORKER_SECRET`.
5. Save the App, then record its numeric **App ID** as `GITHUB_APP_ID` and the URL segment after github.com/apps/ as `GITHUB_APP_SLUG`. Generate a private key. Store it outside the checkout. Set `GITHUB_APP_PRIVATE_KEY` to the full PEM including header and footer in a quoted multiline value or with literal backslash-n line breaks. Do not use the client secret or a personal access token.
6. Under **Install App**, select your personal GitHub account and only the test repository. Organization and collaborator access are intentionally unsupported. The verified GitHub identity, installation target and repository owner must match.
7. Set `REVIEWPILOT_URL` to the exact browser origin, normally `http://localhost:3000`, without a path. This controls origin checks and the backlink. A local URL only works for you. Never use an untrusted origin. Restart Next.js after environment edits.

## 3. Run checks and the queue

Run the following in the project directory. Playwright uses a local Supabase fixture, intercepted requests and its own build. Keep real secrets out of automated test environments.

```sh
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm test
npm run dev
```

If Chromium is already installed set CHROMIUM_PATH to its executable. The API suite alone runs with `npm run test:api`. It creates disposable PostgreSQL databases with PGlite.

The webhook and manual analysis both commit a job before starting work with Next.js after(). **Schedule a worker** for recovery, retries and quota overflow. From a trusted machine with the worker secret and origin loaded in its environment, run this once per minute with cron or another existing scheduler. For a local check run it by hand. Never expose the credential in a URL.

```sh
curl --fail --silent --show-error -X POST \
  -H "Authorization: Bearer $PR_WORKER_SECRET" \
  "$REVIEWPILOT_URL/api/github/worker"
```

Each call claims at most one due job. A false result can mean idle or throttled. Allow up to 120 seconds per handler. Failed attempts wait 30 then 60 seconds plus scheduler delay. A crashed worker's lease lasts four minutes. The third failed attempt is terminal. A manual retry starts a new attempt cycle. GitHub does not guarantee automatic redelivery on HTTP failure. Inspect **Advanced → Recent deliveries** and redeliver a failed event after fixing the cause.

## 4. Test a real PR safely

1. Run the app, visit /login using the configured origin and choose **Continue with GitHub**. Under **Repositories → PR automation**, enter the exact owner/repo and connect. Return to Repositories to browse the default branch of a public test repository and import a small supported file into the editor. The file browser uses the existing OAuth grant independently of App permissions. Check the text before running a file review.
2. Open a small test PR with a harmless change on a new branch. Search for its title under **Pull requests**. Open it and compare the displayed additions and deletions with GitHub. Click **Analyze**. A successful review should survive refresh and appear in Dashboard and Analytics.
3. Use **Preview on GitHub** and cancel. This displays the Markdown locally. **Publish comments** is a real external write. Use it only with explicit authorization. No approval, change request or merge is sent.
4. To test automation, enable it for the test repository. Open a draft, push a change and check that no job starts. Mark it ready. Expect a signed delivery, one job and one saved review. Redeliver the same event and confirm the count stays unchanged. Push another commit and check that its SHA gets a new job. Turn automation off when done. It does not cancel a request already running.
5. For an isolation check, sign in to a different test account. The original reports should be absent. Do not share an admin key to perform this check.

## Limits, cost and troubleshooting

- A list page uses GitHub search and up to eight PR detail calls plus installation and ownership checks. GitHub search may lag and caps results at 1,000. The Contents API lists up to 1,000 entries per directory. Import supports the editor languages, 50,000 characters and 2,000 lines. See [Day 4](DAY_4_GITHUB.md) for filename limits.
- A PR is capped at 80 files and 4,000 changed lines. Patches over 50,000 characters, missing patches, common dependencies, generated files, lockfiles and suspected secrets are excluded. Only hunks with additions enter analysis. The serialized context limit is 120,000 characters. No repository code runs. Filters can miss secrets or hide safe content. Review data and suggested snippets remain in Supabase. Single-file History deletion does not clear PR records.
- Automation also processes eligible contributions from forks. Gemini receives paths and patch context. Each attempt may cost input and output tokens, including retries. Maximum output is 16,384 tokens. Check [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing), data terms, Supabase usage and GitHub limits. The shared budget allows 12 job claims per rolling minute. Browser actions also have a 60 per minute per user per process cap. These limits do not guarantee a spending ceiling.
- **403** — compare browser origin and REVIEWPILOT_URL, then check sign-in, selected repositories and installation permissions. After reinstalling, reconnect the repository. Renames may also require reconnection.
- **401 webhook** — compare the secret and confirm no proxy has decoded or rewritten the payload. Worker 401 means the bearer token is missing or incorrect.
- **No result** — inspect review_jobs status, message, attempts and due. Check the scheduler, service key, model access, quota, request size and migration. A base change can invalidate a previous review. Refresh and analyze again.
- **Sending** after a timeout — inspect the GitHub PR first. The app deliberately blocks ambiguous repeat posts. Only after reconciling with GitHub should an administrator set that specific pr_reviews row's publication to published or, if definitely absent, private. A rejected API request with a definite 4xx response can be retried after correction.
