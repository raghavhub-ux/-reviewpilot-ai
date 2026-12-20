# ReviewPilot AI architecture

Next.js App Router hosts the existing Day 1 interface and a Node.js Gemini endpoint. The root theme provider, Tailwind tokens, Geist fonts, shadcn/ui components, Lucide icons, mobile navigation and animated landing page remain shared.

## Account and review flow

1. The existing login and signup forms use a browser Supabase client with PKCE. GitHub and confirmation links return through a fixed local callback. Recovery selects /reset-password. The callback accepts no arbitrary destination.
2. Next.js 16 proxy refreshes cookie state with getClaims. The workspace layout and API call account(), which verifies the user with getUser. A fresh server client is created per request. Authentication cookies are shared with the browser SDK. Private responses must never be shared by a cache.
3. The signed-in editor checks GET /api/review and sends only file, code and language to POST. Authentication, origin checks, bounded JSON parsing, strict validation and the process budget run before the Gemini SDK. Only code and language enter the model prompt. The model has no execution tools.
4. After output validation, the server invokes save_review using the user's session and a publishable key. The function inserts the review and all findings in one transaction. Only then does the client receive a result with a database UUID and creation timestamp.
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
| `src/services/contracts.ts` | ReviewEngine interface and reserved persistence, source and retrieval interfaces |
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
- Cap attempts at 12 per rolling minute per server process. This protects a private prototype. It is shared across users, resets on restart and does not coordinate across replicas. Origin checks do not authenticate callers. Add shared quota enforcement before public keyed deployment.
- Limit generation to 32,768 tokens and one SDK attempt. The server deadline is 60 seconds and the browser deadline is 70 seconds. Abort signals are best effort. Some hosts impose shorter function timeouts.
- Return stable error codes for request errors, provider authentication, quota, timeout, blocked content, invalid output and upstream failures. Avoid logging provider messages, source, model output or secrets. Never put keys in client props, exported reports or URLs. Review application and hosting logs before production use.
- Treat source and model output as text. No evaluator, compiler, shell, HTML rendering or model tools are wired to this flow. Prompt separation reduces instruction injection risk but cannot guarantee that suggestions are correct.
- The demo browser retains up to 20 submitted reviews plus demo fixtures in session storage. A quota failure shows a warning and leaves current state in memory. Reset clears submissions and restores examples. Theme selection uses local storage. Google’s own processing and retention terms apply separately.

## Current tradeoffs

History loads in batches of 50 and keeps the complete account list including code in React memory. This keeps the existing editor and comparisons simple for small accounts. Large histories need paginated summaries, server-side aggregates and lazy detail reads. Refresh to see concurrent changes from another tab. Authentication and storage are implemented. See [Day 5](DAY_5_LEARNING.md) for the GitHub App, webhook and queue architecture. PR tables use owner-only reads and service-only writes. Retrieval, billing and deployment remain out of scope.
