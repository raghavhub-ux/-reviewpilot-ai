# Day 4 · GitHub repository reviews

## Start locally

1. Keep the Day 3 environment file and Supabase project. No new SQL, keys or npm dependencies are needed. Run `npm run dev` on port 3000.
2. Sign in to ReviewPilot and open **Repositories**. Choose **Continue with GitHub** if prompted. This uses the same Supabase sign-in flow and the existing `/auth/callback` URL. Choose the same verified email to keep your current account. A different GitHub account can open a different workspace.
3. Select a repository. Search filters the current page of 50 repositories or the current folder. Open a folder and select a supported source file. Check the preview and remove secrets. You can edit the copy before review.
4. **Analyze Code** sends the displayed code and its language to Gemini and saves the result, code and filename in Supabase. The API may consume quota. Browsing alone does not submit code to Gemini. The file browser never writes changes to GitHub. PR automation and optional comments use a separate GitHub App.
5. Open **Review history**, search for the owner and repository, then reopen the review. Refresh or sign out and back into the same account. The stored code is a snapshot of the edited submission. Later GitHub changes do not change the review.

## Access and privacy

The server checks the Supabase user, reads the provider token from a one-hour server memory cache using an opaque HttpOnly cookie and checks its GitHub user ID against the verified account's GitHub identity. The repository endpoint uses read-only GitHub requests with caching and redirects disabled. It does not return tokens or upstream download URLs. No separate GitHub credential is saved in the database. If a token expires, the process restarts or a request goes to a different instance, reconnect through **Repositories**.

The existing OAuth flow requests no additional repository scopes. Public repositories are the starting point. Private files are available only when the existing user grant allows access. For a GitHub App, check installation on the selected repositories and read access to **Contents** and **Metadata**. Only share code you are authorized to send to Gemini and store in Supabase. Revoking GitHub access does not erase existing reviews. Delete stored copies from **Review history**.

## Limits

- The browser follows the repository's default branch. If a file changes between selection and download, refresh the folder and select the file again.
- GitHub's Contents API lists up to 1,000 entries per folder. Search is local to the current page or folder.
- Python, JavaScript, TypeScript, Java, C, C++, Go and Rust are supported. Empty files, binary data, invalid UTF-8 and Git LFS pointers are rejected. The editor limit is 50,000 UTF-16 code units and 2,000 lines.
- The Day 3 database stores `github:owner/repository/path` in the existing filename column. The full label must fit in 80 characters. A longer path is disabled before any Gemini call. Existing playground reviews and demo fixtures still work. Repository names are source labels, not proof of an unedited commit.

## Verify

Run `npm run lint`, `npm run typecheck`, `npm run build`, `npx playwright install chromium` and `npm test`. Tests use fixtures for GitHub, Supabase and Gemini with a temporary PostgreSQL database for policy tests. Local test ports 3200 and 3201 should be free.

For a live check, choose a small file you own, such as `src/lib/models.ts` in ReviewPilot. Check the source in the editor before submitting, then verify the file and repository in History after reloading. Check a second account cannot see the first account's stored review. If GitHub sign-in fails, verify the exact provider callback in Supabase and the local redirect in the Day 3 setup guide.

[GitHub repositories API](https://docs.github.com/en/rest/repos/repos#list-repositories-for-the-authenticated-user) · [GitHub Contents API](https://docs.github.com/en/rest/repos/contents#get-repository-content) · [Supabase GitHub sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-github)
