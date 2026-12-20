# ReviewPilot AI • Day 3 setup

Use the same browser and the same host throughout. This guide uses **http://localhost:3000**. Keep your existing Gemini settings. Day 3 needs only the public Supabase configuration. [Day 5](DAY_5_SETUP.md) also requires a server-only service key for the queue and a GitHub App for repository access.

## 1. Prepare the app

1. Open the Day 3 project folder in VS Code. Open Terminal → New Terminal. Check that `package.json` and `supabase` are in this folder. Use Node 24 and Git.
2. Run `npm ci`, then `node scripts/monaco.mjs` if npm disabled installation scripts. This copies the editor assets to the public directory.
3. Keep your existing `.env.local` in the same folder as package.json. If you have a new checkout, copy your private file there locally. Only if you have no file, use `Copy-Item .env.example .env.local` in PowerShell.
4. Open the correct project in [Supabase](https://supabase.com/dashboard). Click **Connect** for your Project URL and **Settings → API Keys** for the publishable key. In your local file check the variable names below. Replace example values with your own. Never paste secrets in chat or into a public repository.

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
GEMINI_API_KEY=keep_your_existing_key
GEMINI_MODEL=gemini-3.1-flash-lite
```

The URL and publishable key are designed for browser clients. Keep the Gemini key server-only. Run `git check-ignore .env.local` and expect the filename. Restart Next after edits. Rebuild before using a production build with changed public variables.

## 2. Create the database

1. Confirm the project name. Use a fresh project or one without these tables. If a table named profiles or any other target already exists, stop and compare schemas before proceeding. Do not drop existing data.
2. Open [supabase/migrations/001_workspace.sql](supabase/migrations/001_workspace.sql) in VS Code. Select all and copy. This is the **only migration**. It includes tables, constraints, indexes, grants, policies and two account functions.
3. In the Supabase dashboard, open **SQL Editor → New query**. Paste the whole file, from BEGIN through COMMIT, then click **Run** once. Expect success, usually with no rows returned. Do not rerun after success.
4. Open **Table Editor → public** and find profiles, user_preferences, code_reviews and review_findings. Ensure the Data API is enabled for public in your project settings.
5. In another SQL Editor query run this read-only check.

```sql
select c.relname, c.relrowsecurity as rls_enabled, p.policyname, p.roles,
       p.cmd, p.qual, p.with_check
from pg_class c join pg_namespace n on n.oid=c.relnamespace
left join pg_policies p on p.schemaname=n.nspname and p.tablename=c.relname
where n.nspname='public' and c.relname in
 ('profiles','user_preferences','code_reviews','review_findings')
order by c.relname;
```

Expect four rows, RLS true, policy own_rows, role authenticated and command ALL. Both expressions compare user_id with auth.uid(). An administrator in SQL Editor may bypass RLS. Use two app logins to check isolation. Profile and preference rows appear on first authenticated workspace access.

## 3. Configure Supabase Auth

1. In **Authentication → URL Configuration** set Site URL to `http://localhost:3000`. Add both entries below under Redirect URLs and save. Keep the reset query string.
   - `http://localhost:3000/auth/callback`
   - `http://localhost:3000/auth/callback?flow=reset`
2. Under **Authentication → Sign In / Providers** enable new user signups and **Confirm email**. Open Email, enable the Email provider and choose a minimum password length of at least eight. Save. Label placement can vary by dashboard version.
3. In **Authentication → Emails → Templates**, keep the default confirmation and password recovery links using `{{ .ConfirmationURL }}`. Supabase verifies the link and redirects with a one-time code. Do not replace it with the bare app URL. Keep the original browser open, and open the email link in that browser profile so it has the matching verifier cookie.
4. Supabase's built-in email sender is limited. Use an approved project team address for local checks or configure your own SMTP under Authentication → Emails → SMTP Settings. Check spam and Auth logs if delivery fails. Avoid repeatedly requesting links.

## 4. Configure GitHub sign-in

1. In Supabase **Authentication → Sign In / Providers → GitHub**, copy the callback URL displayed there. For a standard hosted project it is `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`.
2. At [GitHub OAuth Apps](https://github.com/settings/developers), select **New OAuth App**. Set the name to ReviewPilot AI Local, Homepage URL to `http://localhost:3000`, and Authorization callback URL to the **Supabase URL copied in step 1**. Register the application.
3. Copy the Client ID and generate a client secret. Paste both only into the Supabase GitHub provider settings, enable the provider and save. Never put the OAuth secret in Next.js, Git, screenshots or chat. No repository access scopes are requested by the application.
4. Open `http://localhost:3000/login`, choose Continue with GitHub and authorize the OAuth app. GitHub returns to Supabase. Supabase returns to the app's /auth/callback, which exchanges the code and redirects to /dashboard.

## 5. Verify locally

Run `npm run dev`. If port 3000 is occupied, stop the other local dev server first. Visit the URLs below with that host and port.

1. In a fresh browser profile open /dashboard. Expect /login. Open /api/review and expect an unauthorized response. Open /demo/editor and run the example. It must work without signing in. No database row should appear.
2. Go to /signup, enter a name and valid email, choose a strong password and confirm from your inbox. Check Authentication → Users. Sign in at /login, reload, change display name, language and wrap under Settings, then reload again. Check the saved values.
3. Use /editor with a non-sensitive example. Analyze Code sends the code to Gemini and stores the result. Test with a small example such as `def add(a,b): return a-b`. A live request can consume quota. Check the original and improved versions, score, summary, complexity and each reported finding. A correct empty findings list is allowed.
4. Open /history. Search by filename, combine language, local date and severity filters, and open the result. Copy its URL. Confirm it survives reload and a logout/login cycle. In Table Editor check the review user_id, the matching review_id on findings and the saved timestamp. Check the Dashboard period, number of reviews, sum of findings and rounded average score.
5. In a separate browser profile create a second test account with another address. Paste the first user's result URL. Expect Review unavailable. The first account's data must be absent from History. Sign out of the second account.
6. Back as the first user, delete only the test review via History. Cancel once, then confirm. The review and its findings should disappear together. Reload and check the statistics.
7. Log out. Use Forgot password, open the link in the requesting browser, save a different password and log out again. Verify that the old password fails and the new one works. Also test GitHub login and the mobile navigation.

## Automated checks

```sh
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm test
```

Stop other test servers on ports 3200 and 3201. The tests build a separate .next-e2e app against a loopback fixture, run Chromium, and apply the migration only to a temporary embedded PostgreSQL instance. Never point this mock server at private data. Use `npm run test:api` for only Node and database checks. Optional `npm run test:live` calls the real Gemini SDK with synthetic inputs and an in-memory saver. It can incur charges and does not test Supabase.

## Troubleshooting

- **Setup message** — check the public variable names and the sb_publishable_ prefix. Restart after edits.
- **Link expired** — check both redirect entries, host, browser profile and latest link. A new flow can replace the old verifier. Request a fresh link in the same browser.
- **Workspace unavailable** — verify that the entire migration committed in the project identified by your URL, Data API is enabled and the authenticated role has access. Do not disable RLS.
- **Storage not confirmed** — check History after refreshing before retrying. A network interruption can hide a successful commit.
- **OAuth callback mismatch** — compare the URL in GitHub with the exact provider callback shown in Supabase.

Official references: [SSR clients](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [password auth](https://supabase.com/docs/guides/auth/passwords), [GitHub](https://supabase.com/docs/guides/auth/social-sign-in/auth-github), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
