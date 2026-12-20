# Day 5 · From a Git push to a private AI review

Imagine you changed a shopping cart's total calculation. Your branch is called fix-total. A **pull request** (PR) asks a team to compare that branch with a target such as main, discuss the changes and decide whether to merge them. GitHub calls the source the head and the target the base. Each saved Git commit has an identifier called a SHA. PR #7 can have many different head SHAs as you push updates.

## The architecture

```mermaid
flowchart LR
  Browser -->|session cookie| Next[Next.js workspace API]
  Next -->|verify user| Auth[Supabase Auth]
  Next -->|short-lived token| GH[GitHub App and REST API]
  GH -->|signed delivery| Hook[Webhook route]
  Hook --> Queue[(Postgres jobs)]
  Next --> Queue
  Timer[Scheduled POST] --> Worker
  Queue -->|lease| Worker
  Worker -->|current PR and files| GH
  Worker -->|filtered numbered hunks| Gemini
  Gemini -->|JSON| Worker
  Worker -->|validated transaction| DB[(Reviews and findings)]
  DB -->|owner-only reads| Browser
  Browser -->|preview then explicit publish| Next
```

The Day 4 file browser uses a separate read-only OAuth grant cached in server memory for one hour. The PR flow uses App installation tokens. The repo has two environments inside one app. Signed-in pages call real services. The /demo pages continue using sample data in the browser. A service failure in the signed-in workspace never produces a fake success.

## Sign-in and repository access

**OAuth** lets Supabase verify who signed in through GitHub. Each provider identity has an ID. ReviewPilot reads that ID from the verified user returned by Supabase. Editable display names and typed repository names do not prove ownership.

A **GitHub App** has its own identity. You install it on selected repositories and choose permissions. The server signs a short-lived JSON Web Token with the App's private key and asks GitHub for an installation token restricted to the selected repository. The token stays on the server. In this version the installation must belong to the same personal GitHub account as the signed-in user. Supporting teams would require separate organization membership and permission checks.

An API is a contract between programs. For example, the server sends an authenticated HTTP GET to /repos/owner/project/pulls/7. GitHub returns JSON describing the PR. The files endpoint adds patches. Search finds matching PR numbers and a separate detail request supplies the statistics for each row. The Contents API powers the default-branch file browser. Imported files open in the Day 3 Monaco editor and require an explicit analysis click.

## Read a diff

A diff describes what changed. Each block is called a hunk. The header below says the old and new sections both start at line 9 and contain two lines.

```diff
@@ -9,2 +9,2 @@
 const shipping = 5
-return subtotal
+return subtotal + shipping
```

The space means unchanged context. A minus means removed. A plus means added. New line 9 is context. The deletion does not advance the new counter. The addition is new line 10. A new hunk resets the counter. GitHub calls this side RIGHT. ReviewPilot sends each line with its right-hand number and a flag identifying additions. It rejects a finding on a deleted line, unchanged context or unknown path. The UI displays the original hunks directly so separated sections keep their actual numbers.

## What happens after a push

A webhook is an HTTP message sent when an event happens. GitHub sends the pull_request event with action synchronize when the branch gets another commit. Other supported actions are opened, reopened and ready_for_review. Drafts wait until ready.

```mermaid
sequenceDiagram
  participant G as GitHub
  participant N as Next.js
  participant D as Postgres
  participant W as Worker
  participant M as Gemini
  G->>N: Signed pull_request delivery
  N->>N: Verify raw bytes, action and installation
  N->>D: enqueue_pr with delivery ID and head SHA
  D-->>N: Job ID or duplicate
  N-->>G: HTTP 202
  N->>W: Start after response for new work
  W->>D: claim_pr obtains lease
  W->>G: Verify owner and latest commit, read files
  W->>M: Send filtered hunks without tools
  M-->>W: Structured response
  W->>W: Validate fields and changed lines
  W->>G: Recheck head and base
  W->>D: finish_pr saves report and findings
```

**Why sign it?** A webhook URL is public. GitHub and the server share a secret. GitHub computes an HMAC with SHA-256 over the exact request bytes. The server recomputes it and compares the two values using a timing-safe comparison. Reformatting JSON first could change spaces and invalidate the signature. A signature alone cannot stop a replay. The database also checks delivery IDs and the combination of owner, repo, PR and SHA.

**Why use a queue?** Model calls may take longer than GitHub will wait. A job row survives a server restart. Next.js after() starts the first attempt once the response is sent. A scheduled request to the worker endpoint recovers missed or failed attempts. A lease gives one worker temporary ownership. A new lease invalidates an old worker's ability to save. Slow or failed work can still consume model quota. Saving one result and making one external call are different guarantees.

**How does AI analysis work?** The worker reads only eligible patches and their nearby context. It excludes common secret files, suspicious text, unavailable patches and large inputs. It leaves the description out of the prompt. The instructions treat repository text as data. Gemini has no execution tools. A Zod schema describes the expected answer and validates it again locally. The score is a model estimate. The application calculates the file list and severity counts from actual inputs and validated findings. Filters and AI are fallible. Always check the patch and run your own tests in an appropriate development environment.

## How persistence works

```mermaid
erDiagram
  AUTH_USERS ||--o{ GITHUB_REPOSITORIES : owns
  GITHUB_REPOSITORIES ||--o{ PULL_REQUESTS : contains
  GITHUB_REPOSITORIES ||--o{ WEBHOOK_EVENTS : receives
  PULL_REQUESTS ||--o{ REVIEW_JOBS : queues
  PULL_REQUESTS ||--o{ PR_REVIEWS : records
  PR_REVIEWS ||--o{ PR_FINDINGS : includes
```

A primary key identifies a record. A foreign key connects records and prevents a child from pointing to a nonexistent parent. Including user_id in the relationship prevents accidental links across accounts. A transaction saves the review, its findings, the reviewed SHA and job status together. A failed insert rolls the transaction back. Indexes help find due jobs and the latest report. The small pr_attempts table counts recent job reservations across workers.

Row Level Security (RLS) filters browser reads with auth.uid(). Users cannot directly change PR scores, queue jobs or grant themselves installations. The server's service role bypasses RLS, so the API must check session ownership on every requested repository. Dashboard counts unique PRs and uses all completed reviews for averages, issue totals and trends. Opening a PR shows its current version. Older results remain stored.

## Manual review and publication

1. Analyze calls the authenticated API. It checks the head SHA and queues work through the same database function as a webhook. Re-analyze permits another report for a finished commit. The page checks progress while the job is queued or running.
2. Preview reloads the latest PR, files and saved review. It checks path and line mappings again and shows the proposed Markdown and inline comments locally.
3. Publish requests a write-capable installation token. The server reserves the review by changing private to sending before it posts one COMMENT review bound to the commit. On success the status becomes published. An uncertain response requires reconciliation. The worker has no publishing path.

## Code reading order

Start with [the PR list](src/app/%28workspace%29/pull-requests/page.tsx), then [the authenticated route](src/app/api/github/pr/route.ts), [GitHub client](src/services/pr/github.ts), [webhook](src/app/api/github/webhook/route.ts), [SQL](supabase/migrations/002_pull_requests.sql), [worker](src/services/pr/jobs.ts), [patch parser](src/services/pr/patch.ts), [Gemini adapter](src/services/gemini.ts) and [preview formatter](src/services/pr/publish.ts). Run [the tests](tests/api/pulls.test.ts) and change a fixture line number to see validation fail.

## 20 interview questions and answers

1. **What does a PR represent?** A proposed comparison between two branches where reviewers can discuss changes before merging.
2. **Why store the SHA?** The PR number stays fixed while the code changes. A SHA identifies the exact revision reviewed.
3. **Why also check the base?** Changes on the target branch can alter the context that a review refers to.
4. **What does OAuth establish here?** It lets Supabase verify the user's GitHub identity for sign-in.
5. **Why use an App installation?** It gives background workers scoped access without depending on the user's browser session.
6. **How do you prevent a forged repo ID from exposing code?** Verify the account, repository mapping, installation scope and current GitHub owner before reading files.
7. **Why paginate?** A repository can have thousands of PRs. Fetching a small page controls latency and API usage.
8. **When does GitHub send synchronize?** When the source branch of a PR receives a new revision.
9. **Why verify the raw body?** The signature covers exact bytes. Parsing and serializing can produce different bytes.
10. **What is idempotency?** Repeating a request has the same intended effect as doing it once. Replaying a delivery cannot enqueue a second review.
11. **Why check the SHA as well as delivery ID?** Different events can refer to the same commit.
12. **What is a lease?** A temporary claim that can be replaced after a worker crashes. Only the current holder may finish.
13. **Why retry with a delay?** An overloaded upstream service needs time to recover. Immediate repeated requests can increase load.
14. **What does RIGHT mean in an inline review?** It refers to the new version of a file. Removed lines have no new line number.
15. **How do you limit prompt injection?** Send bounded, separated input, give the model no tools, validate results and require a person to publish.
16. **Why validate structured responses twice?** A provider schema guides generation. Local code also checks limits and facts such as actual changed line numbers.
17. **What does a transaction protect?** A report cannot appear complete with only some of its findings written.
18. **What does RLS protect?** It limits the database rows a signed-in client can access even if the client changes its filters.
19. **Why avoid auto-retrying a timed-out comment POST?** GitHub may already have accepted it. A second POST could duplicate the review.
20. **How would you test the design without credentials?** Intercept external requests, use fixture patches, run migrations in embedded Postgres and use Playwright to check private routes and preview behavior.
