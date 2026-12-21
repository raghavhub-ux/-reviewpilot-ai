# ReviewPilot AI system design

## Three paths through the product

A visitor gets statically rendered public pages. React hydrates the mobile menu, theme and Before/After controls. The demo uses its own provider under `/demo`. Its editor calls `checkSnippet` and keeps reports in session storage. A signed-in workspace uses an account provider and Supabase. The same chart and review components can display different sources without mixing their storage.

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Next.js
  participant D as Supabase
  participant R as Retrieval
  participant G as Gemini
  B->>A: Submit file and optional repository
  A->>D: Check user and reserve usage if enabled
  opt Context requested
    A->>R: Find related authorized excerpts
    R-->>A: Evidence or status
  end
  A->>G: Submit bounded review input
  G-->>A: Structured response
  A->>A: Validate findings
  A->>D: Save review and findings
  A->>D: Finalize usage
  A-->>B: Review ID and result
```

## Authentication and ownership

Email confirmation and GitHub OAuth finish at `/auth/callback`. Password recovery sets a reset flow. The proxy refreshes claims on matched paths. The workspace layout checks the account before rendering, and route handlers independently verify the caller. Server code derives ownership from the session or a claimed job. An account ID supplied by a browser cannot establish identity. Privileged workers use a separate service credential and must enforce ownership before reading or writing data.

## Database model

| Migration | Tables | Relationship |
| --- | --- | --- |
| 001 | profiles, user_preferences, code_reviews, review_findings | An account has preferences and many file reviews. Each review owns its findings. |
| 002 | github_repositories, pull_requests, webhook_events, review_jobs, pr_reviews, pr_findings, pr_attempts | A repository has pull requests. Deliveries trigger jobs and saved reports group findings. Attempts support shared throttling. |
| 003 | rag_jobs, rag_files, rag_cleanup, review_context | Jobs build snapshots, files hold indexed material, cleanup retires vectors, and selected evidence stays with the review. |
| 004 | billing_accounts, billing_events, billing_usage | Customer mappings determine access. Event IDs prevent duplicate updates. Usage rows track pending and completed work. |
| 005 | Functions and indexes only | `save_metered_review` and `finish_metered_pr` complete a usage ticket and save the result in one transaction. `rag_status` returns indexing status in one query. New indexes cover cleanup lookups, billing events and PR history paging. Apply after 004, exactly once. |

Postgres is the source of truth for ownership and saved reviews. Pinecone is a search index. A high similarity score alone never grants access. The `save_review` function writes the report and findings. With migration 005, saving a metered review and settling its usage ticket happen in one transaction (`save_metered_review`, or `finish_metered_pr` for PRs), so a saved result always has a consumed credit and a failed save releases it. Evidence persistence remains a separate operation, so reconcile failures rather than assuming one transaction covers the whole request.

## HTTP contract

| Route | Responsibility |
| --- | --- |
| GET / POST `/api/review` | Check provider availability or validate and analyze a file. A bad request fails before generation. |
| POST `/api/github` | Browse repositories and read an allowed file with the GitHub session. |
| POST `/api/github/pr` | Dispatch authorized repository, PR, analysis or publication actions. |
| POST `/api/github/webhook` | Verify delivery and queue eligible work. |
| GET / POST `/api/rag` | Read status or request an indexing action for a connected repository. |
| POST `/api/github/worker` and `/api/rag/worker` | Run bounded recovery and processing with separate bearer secrets. |
| GET / POST `/api/analytics` | Fetch filtered aggregates or request an explicit insight. |
| GET / POST `/api/billing` | Read usage or open a sandbox checkout or portal session. |
| POST `/api/billing/webhook` | Verify the raw event and reconcile the subscription with Stripe. |

These are HTTP endpoints. Several POST handlers use an action field, so the API is a mixture of resource reads and commands. HTTP 401 signals missing identity, 403 a denied operation, 429 a limit, and 503 an unavailable dependency. Individual handlers also report validation and provider-specific failures.

## Pull requests and repository context

GitHub OAuth and GitHub App installation have separate responsibilities. For PRs the server checks the personal owner and App installation, records the event and queues work for a revision. A worker claims a due job, filters patches, asks Gemini for a review and records results. An interrupted attempt can be recovered after the lease expires. A user can inspect Markdown before publishing. If a post times out, check GitHub before retrying to avoid a duplicate.

Indexing filters paths, checks text, chunks files with overlap and embeds batches. Each vector is a list of numbers representing the chunk. Retrieval embeds the query, searches a scoped namespace and checks source path, hash, commit and line ranges against Postgres. It excludes the reviewed file or changed files, de-duplicates overlap and limits bytes. Only selected excerpts enter the review prompt. A validated citation leads back to the snapshot. Missing or stale context can leave the reviewer with a file-only analysis.

## Analytics, quota and scaling

The authenticated report compares UTC periods across file and PR reviews. Gemini insights receive aggregates on explicit request. The default local demo dashboard has a separate sample series.

When enabled, billing locks the account during a short credit reservation. Provider work runs outside the lock. Success consumes the reservation inside the save transaction and failure releases it. Stripe changes entitlement only after verification against customer, subscription, price and event state. Calendar-month quotas and subscription renewal dates are independent.

The file handler on this base allows 12 starts per process per rolling minute. Multiple instances multiply that budget. A distributed limiter, queue-delay alerts, bounded worker concurrency and reconciliation jobs would improve reliability at scale. Verify the independently developed security branch before changing any of these controls. [Deployment](DEPLOYMENT.md) covers function budgets and worker configuration.
