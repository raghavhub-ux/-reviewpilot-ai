# Day 6 · Integration and branch handoff

## Branch boundary

Day 5 included the Day 4 file browser at the time of inspection. Main was still at 697dd1233a0eb69b875594b30d57ff91a9146070. The separate Day 6 worktree branches from the verified day-5-pr-reviews commit **1bab050d4b6f358b849f18a86297c5af177bf521**. Its branch is **feature/day6-pinecone-rag**. Review the [Day 6 comparison](https://github.com/raghavhub-ux/-reviewpilot-ai/compare/day-5-pr-reviews...feature/day6-pinecone-rag) against Day 5 while that work remains unmerged. Keep the PR in draft. No existing branch needs a push.

## Where each piece connects

| Location | Role |
| --- | --- |
| .env.example, package.json and package-lock.json | Off-by-default settings, official Pinecone SDK and ignore rules |
| supabase/migrations/003_repository_rag.sql | Queue, generation and cleanup transactions, ownership and reference retention |
| src/lib/supabase/admin.ts | Shared server-only service client used by Day 5 and Day 6 |
| src/services/rag/config.ts, chunks.ts, github.ts | Limits, versions, content safety, structural boundaries, pinned manifest and ignore rules |
| src/services/rag/providers.ts, indexer.ts | Gemini embedding and Pinecone SDK adapters, resumable processing, incremental copies, cleanup |
| src/services/rag/retrieve.ts, citations.ts | Access checks, evidence selection, optional schema extension, snapshot persistence |
| src/app/api/rag/route.ts, worker/route.ts, src/proxy.ts | Authenticated management, status and reference reads, independent scheduled work |
| src/lib/rag.ts, models.ts, review-client.ts, review-schema.ts | Shared evidence, editor request and compatible response types |
| src/services/review-handler.ts, gemini.ts, src/app/api/review/route.ts | File review opt-in, structured generation and evidence linked to save_review |
| src/services/pr/github.ts, jobs.ts | Optional preference and retrieval before reviewChanges, evidence linked to finish_pr |
| src/app/(workspace)/repositories, pull-requests/[repo]/[number], src/components/workspace | Context management, editor picker, shared file and PR source details |
| tests/api/rag.test.ts, tests/rag.spec.ts | Provider contracts, worker SQL, isolation, fallback and responsive UI tests |

The GitHub App installation remains the authority for personal repository reads. Day 4 OAuth browsing alone cannot enable indexing. Day 5 owns webhook verification, delivery deduplication, analysis jobs and publication. The webhook route and existing migrations remain unchanged. The optional adapter in processOne builds a single query from changed paths and up to 500 characters of additions per file, excludes changed paths, and passes the PR base SHA into retrieve. The query is capped at 1,800 characters overall, so large diffs can favor earlier files. The existing PR head and base check still runs before finish_pr. Rendering of sources is separate from the publication preview.

The shared retrieve function accepts a server-verified account ID, numeric repository ID, query, excluded paths and optionally a base SHA or filename. Only pass identity from the authenticated session or a claimed server job. An empty sources array keeps the base Gemini schema. The existing review transaction finishes first. A second write attaches previews and status, so a storage failure can leave a valid review with no saved evidence. The file response carries contextStatus for the immediate result. Review history depends on the saved row.

Future push processing can enqueue the same kind of job after separate consent, signature and access checks. No push event queues indexing today. Use the dedicated RAG scheduler from [setup](DAY_6_SETUP.md). Never send its secret to the browser.

## Verify the bundle on Windows

If the remote branch already exists, clone it using the setup guide. The bundle is a portable backup with corrected ancestry. To recover it locally instead, put ReviewPilot-Day-6.bundle in the current PowerShell folder. Use a new destination directory.

```powershell
$branch = 'feature/day6-pinecone-rag'
$base = '1bab050d4b6f358b849f18a86297c5af177bf521'
$bundle = (Resolve-Path .\ReviewPilot-Day-6.bundle).Path
git clone --branch $branch $bundle reviewpilot-recovered
Set-Location reviewpilot-recovered
git bundle verify $bundle
git remote set-url origin https://github.com/raghavhub-ux/-reviewpilot-ai.git
git fetch origin
git config --local user.name 'Khush Raghav'
git config --local user.email '238194889+raghavhub-ux@users.noreply.github.com'
git var GIT_AUTHOR_IDENT
git merge-base --is-ancestor $base HEAD
if ($LASTEXITCODE) { throw 'Unexpected base commit' }
git log --format='%h %an <%ae> %s' "$base..HEAD"
git diff --check "$base..HEAD"
git status --short --branch
```

If delivery was unavailable and you have permission to publish, sign in using Git Credential Manager or GitHub CLI. Check for an existing branch or draft before creating anything. Push only the feature branch if missing.

```powershell
gh auth status
git ls-remote --heads origin "refs/heads/$branch"
git push --set-upstream origin "HEAD:refs/heads/$branch"
gh pr list --head $branch --state all
```

If there is no draft and Day 5 is still unmerged, create the draft once with the following command. Stop on any unexpected remote change. Never force a push.

```powershell
gh pr create --draft --head $branch --base day-5-pr-reviews --title 'Day 6 · Repository-aware reviews with Pinecone and Gemini' --body 'Opt-in indexing, isolated retrieval and validated source references. See DAY_6_TESTING.md and DAY_6_SETUP.md. Migration 003 is manual.'
```

## Once Day 5 is merged

1. Fetch origin and verify how Day 5 landed. Inspect the changes against main before changing the PR base.
   ```powershell
   git fetch origin
   git merge-base --is-ancestor 1bab050d4b6f358b849f18a86297c5af177bf521 origin/main
   $included = ($LASTEXITCODE -eq 0)
   git diff --stat origin/main...feature/day6-pinecone-rag
   ```
2. If included, review for conflicts and retarget the existing draft to main through GitHub's **Edit → base** if necessary. If GitHub closed the draft when the old branch was deleted, open a replacement draft against main after checking for duplicates.
3. For a squash or rebase, first confirm the Day 5 files and migration 002 are actually in main. If the old SHA is absent, create a fresh integration branch and replay only the Day 6 range. Leave the original feature branch intact.
   ```powershell
   git switch --create integration/day6-after-day5 origin/main
   git var GIT_AUTHOR_IDENT
   git cherry-pick 1bab050d4b6f358b849f18a86297c5af177bf521..feature/day6-pinecone-rag
   ```
4. Reconcile changes to the PR worker, repository page, review contracts, package lock and migration numbering. Check for a competing 003 before applying anything. Preserve the other branch's migrations and verify owner checks with the revised schema. Run [all checks](DAY_6_TESTING.md) again before proposing a replacement draft. Review and merge decisions stay with the maintainers.
