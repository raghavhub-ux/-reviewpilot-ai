# ReviewPilot AI architecture

Next.js App Router hosts the existing Day 1 interface and a Node.js Gemini endpoint. The root theme provider, Tailwind tokens, Geist fonts, shadcn/ui components, Lucide icons, mobile navigation and animated landing page remain shared.

## Account and review flow

1. The existing login and signup forms use a browser Supabase client with PKCE. GitHub and confirmation links return through a fixed local callback. Recovery selects /reset-password. The callback accepts no arbitrary destination.
2. Next.js 16 proxy refreshes cookie state with getClaims. The workspace layout and API call account(), which verifies the user with getUser. A fresh server client is created per request. Authentication cookies are shared with the browser SDK. Private responses must never be shared by a cache.
3. The signed-in editor checks GET /api/review and sends file, code, language and an optional numeric contextRepo to POST. Authentication, origin checks, bounded JSON parsing, strict validation and the process budget run before the Gemini SDK. A standard file prompt contains code and language. Opted-in reviews may also supply selected evidence. The model has no execution tools.
4. After output validation, the server invokes save_review or its save_metered_review wrapper using the user's session and a publishable key. The function inserts the review and all findings in one transaction. Only then does the client receive a result with a database UUID and creation timestamp.
5. On account load, ensure_workspace creates missing defaults. The browser requests profile, preferences and reviews through the Supabase Data API. RLS enforces identity even when the browser changes filters. The dashboard derives counts from saved rows. Deletion waits for the owner's row to be returned before updating state.
6. The demo uses separate URLs and tab storage. Its editor never calls Gemini. The two providers reuse the existing components without copying demo reports into an account. No automatic migration of earlier tab-only reports runs.

## Data model

Each auth.users account has at most one profiles row, one user_preferences row and many code_reviews. A review has up to 30 ordered review_findings. The composite foreign key requires the owner and review to match. Deleting a review cascades to its findings. Authenticated users can manage only their own rows. Anonymous clients have no table privileges. Each owner policy uses auth.uid() for both visibility and validation. Owners can change their own data directly, so these reports are personal records and cannot serve as tamper-proof attestations.

## Files and boundaries

| Module | Responsibility |
| --- | --- |
| `src/app/(workspace)/editor/page.tsx` | Snippet selection, explicit mode, request lifecycle and successful report creation |
| `src/components/workspace/monaco.tsx` | Lazy editor and read-only diff using local assets copied by `scripts/monaco.mjs` |
| `src/lib/review-client.ts` | Same-origin request, error mapping and browser response validation |
| `src/app/api/review/route.ts` | Verify session and bind the database saver |
| `src/services/review-handler.ts` | Availability, bounded body reader, model selection, rate limit and no-store responses |
| `src/services/contracts.ts` | ReviewEngine interface for structured model analysis |
| `src/services/gemini.ts` | Server-only Google GenAI client, instructions, schema conversion, provider errors and parsing |
| `src/lib/models.ts`, `src/lib/review-schema.ts` | Discriminated review types, language allowlist, strict Zod checks and bounds |
| `src/lib/review-errors.ts` | Public allowlist of actionable error messages |
| `src/demo` | Example data, pattern checks, separate demo and signed-in context providers |
| `src/components/review.tsx`, `src/components/workspace/review-detail.tsx` | Escaped source, severity filters, findings, complexity, copy and diff |
| `src/components/workspace/overview.tsx` | Recharts charts derived separately for each source |

## Response contract

An AI report contains an integer score from 0 through 100, nonblank summary, up to 30 findings, nullable time and space complexity estimates, and nonblank improved source. Each finding requires a title, severity, detail, fix, and a line between 1 and the original line count or null for file-wide issues. Severity order is Critical, High, Medium, Low. The adapter converts the validator to the supported JSON Schema subset. Local validation also enforces text limits. Unexpected properties, incomplete generations, invalid JSON and out-of-range lines fail the request.

The server adds `source: "gemini"` and the configured model after validation. Only the browser demo path creates `source: "demo"`.  Browser state is untrusted and cannot prove provenance to another user or server.

## Safety and operations

- Reject cross-site browser submissions, invalid JSON, unsupported languages, blank code, raw payloads over 310,000 bytes, inputs above 50,000 UTF-16 units and files over 2,000 lines.
- Cap file review starts at 12 per account and 60 per process per rolling minute. These short-term limits reset on restart. Optional monthly quotas use a separate Postgres ledger shared across replicas. Origin checks do not authenticate callers.
- Limit generation to 32,768 tokens and one SDK attempt. The generation deadline is 60 seconds. The browser waits 70 seconds for a standard review or 95 seconds with optional retrieval. Abort signals are best effort. Some hosts impose shorter function timeouts.
- Return stable error codes for request errors, provider authentication, quota, timeout, blocked content, invalid output and upstream failures. Avoid logging provider messages, source, model output or secrets. Never put keys in client props, exported reports or URLs. Review application and hosting logs before production use.
- Treat source and model output as text. No evaluator, compiler, shell, HTML rendering or model tools are wired to this flow. Prompt separation reduces instruction injection risk but cannot guarantee that suggestions are correct.
- The demo browser retains up to 20 submitted reviews plus demo fixtures in session storage. A quota failure shows a warning and leaves current state in memory. Reset clears submissions and restores examples. Theme selection uses local storage. Google’s own processing and retention terms apply separately.

## Current tradeoffs

History loads pages of 200 summaries. The browser holds all summaries for global search and dashboard calculations. Opening or editing a saved report loads the source and detailed findings by owner and ID. Very large accounts would benefit from server-side aggregation and search. Refresh to see changes from another tab. See [Day 5](DAY_5_LEARNING.md) for the GitHub App and worker architecture.

[Day 7 analytics](DAY_7_ANALYTICS.md) reads scoped metadata and sends only aggregates for requested insights. [Day 8 billing](DAY_8_BILLING.md) is optional and sandbox-only. With metering enabled, [migration 005](supabase/migrations/005_review_reliability.sql) makes credit consumption atomic with file or PR persistence. Insights finish their own ticket. The same migration provides the service-only RAG status query. See [Day 9 security](DAY_9_SECURITY.md) and the [release checklist](PRODUCTION_CHECKLIST.md).

## Day 6 · Repository-aware reviews

The [architecture diagram](DAY_6_LEARNING.md) traces indexing and retrieval. See [integration boundaries](DAY_6_INTEGRATION.md) for the module map and [configuration](DAY_6_SETUP.md) for deployment-independent setup.

**Write path.** Same-origin POST /api/rag validates an authenticated action, numeric ID and explicit sharing confirmation for indexing. A GitHub App token scoped to the repository verifies ownership. A durable rag_jobs row is both queue entry and snapshot generation. Partial unique indexes allow one build and one ready generation per owner and repository. Next.js after starts a slice. A separate bearer-authenticated POST /api/rag/worker resumes due work with SKIP LOCKED and a four-minute lease. A slice starts up to six steps within 45 seconds. A checkpoint saves the pinned manifest or a file and cursor atomically. Job counters bound attempted calls and embedding inputs. Retriable errors use bounded backoff.

**Index boundary.** Only ordinary supported source blobs at the pinned Git tree are eligible. Nested ignore rules are conservative, so a child rule cannot re-include a parent exclusion. Chunks use declaration hints, at most 72 lines and 3,000 bytes with bounded overlap. Each gets a deterministic ID from the version, path, range and content hash. Gemini embeds independent titled texts. Pinecone stores metadata and dense vectors in a namespace derived from user, repository and generation. Private rag_files rows hold the source. Unchanged blobs copy prior vectors. Missing and renamed paths disappear with the retired generation. Publication checks visibility by record count, then swaps ready rows in one transaction. Failed builds preserve the previous generation. Retired namespaces enter rag_cleanup, which survives account deletion and retries scoped deletion independently.

**Read path.** A fresh installation and owner check, matching model version and revision gate search. A PR must opt in and match its base SHA. The editor uses current default HEAD, allowing unsaved input. The query embedding retrieves four times top K. The server filters tags, loads scoped text, checks hashes and lines, excludes targets, boosts matching symbols and file stems, removes overlaps and enforces the serialized byte cap. Retrieval has a 12-second deadline. No candidate or provider failure leaves the original review path available. The model gets untrusted JSON and an enum of source IDs. Validated IDs map back to stored locations. Generated prose still requires human verification.

**Retention and access.** Service-role writes and owner-only RLS reads protect review_context. Its composite keys point to exactly one file or PR review. A separate post-review write saves up to 800 characters of each supplied excerpt and associated finding titles. Removing an index or revoking GitHub access blocks new use, while earlier saved reviews retain their snapshots. Cancellation may leave in-flight provider work. Cleanup depends on the scheduler and original Pinecone project. Management read, write and start limits are per-process and per-user. Production scale requires distributed quotas and monitoring.
