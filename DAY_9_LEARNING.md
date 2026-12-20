# Day 9 · Explaining production hardening in an interview

## The problem you can demonstrate

Imagine you click **Analyze Code** twice while the network is slow. You want one result, one credit consumed and a way to recover if the response disappears. Several different failures are possible. A button can fire twice, a second browser can send a request, two servers can compete for the last credit, the model can time out, or the database can reject an insert. Each layer handles a different failure.

The editor keeps an active request reference. The API keeps a short-lived set of fingerprints of work currently in progress. PostgreSQL locks the account while reserving a credit. The provider runs outside the database transaction. Finally the review, its findings and the completed credit are written together. This keeps the database lock short and the final result consistent.

## Authentication flow

```mermaid
sequenceDiagram
  actor U as User
  participant B as Browser
  participant A as Supabase Auth
  participant N as Next.js
  participant D as PostgreSQL
  U->>B: Sign in
  alt Password
    B->>A: Email and password
    A-->>B: Session
  else GitHub OAuth or email callback
    B->>A: Start PKCE flow
    A-->>N: Redirect with short-lived code
    N->>A: Exchange code with verifier
    A-->>N: Session and optional provider credentials
    N->>N: Remove provider tokens and keep opaque GitHub handle
    N-->>B: Session cookies and fixed local redirect
  end
  B->>N: Open private page
  N->>A: Refresh claims and verify user
  alt Missing or expired
    N-->>B: Login or API 401
  else Verified
    N-->>B: Private workspace
    B->>D: Fetch own summaries using session
    D-->>B: Rows permitted by owner policy
  end
```

PKCE pairs the authorization code with a verifier stored by the same browser. A recovery link must be opened in that browser. The callback uses known local destinations. GitHub OAuth signs you in and can grant read-only browsing. The GitHub App separately authorizes repository automation. The browser receives a random HttpOnly handle for the temporary provider grant. Local sign-out attempts to remove it and signs out of Supabase even if that cleanup endpoint is unavailable.

## Review request and response

```mermaid
flowchart TD
  A[Editor submission] --> B[Origin, session, body and Zod checks]
  B --> C{Already running or over burst limit?}
  C -->|Yes| X[409 or 429 with safe message]
  C -->|No| D{Metering enabled?}
  D -->|Yes| E[Lock account and reserve one credit]
  E -->|No capacity| Q[429 monthly limit]
  E -->|Database unavailable| R[503 and no AI call]
  D -->|No| F{Context requested?}
  E -->|Reserved| F
  F -->|Yes| G[Verify GitHub and revision, retrieve approved excerpts]
  F -->|No| H[Gemini structured review]
  G -->|Evidence or fallback| H
  H --> I[Validate findings, lines and source IDs]
  I --> J[Save review and complete any ticket atomically]
  H -->|Error| K[Release unused ticket]
  I -->|Invalid| K
  J -->|Rolled back| K
  J -->|Committed| L[Save optional evidence and return report ID]
  L --> M[History loads summaries, details load on demand]
```

### Important implementation details

- **src/services/http.ts** reads a request stream in chunks. The total is checked as bytes arrive. Missing or misleading Content-Length cannot remove the limit. Abort signals stop waiting for stalled requests. The worker compares a bearer credential using Node's timingSafeEqual after checking buffer lengths.
- **src/services/review-handler.ts** computes a SHA-256 fingerprint of account, filename, context choice, language and code. The volatile set holds a digest only during work. A finally block releases the slot even when a provider rejects the request. This is a duplicate guard within one server process. An intentional later review is allowed.
- **src/services/billing/usage.ts** gets a UUID from the server-only reservation RPC. A SQL null means quota exhaustion. A transport error or malformed ticket means the allowance could not be verified. These outcomes need different user messages.
- **supabase/migrations/005_review_reliability.sql** updates the held ticket only if its owner, kind and time window match. The insert runs in the same transaction. Try the local regression in tests/api/reliability.test.ts. It uses a score above the allowed maximum, observes a rollback, and then successfully uses the original ticket. A PR also needs the current worker lease.
- **src/lib/supabase/history.ts** selects summary fields and finding titles for lists. A detail read supplies both user ID and review ID and limits the result to one. RLS makes the database enforce ownership independently. The browser cancels an obsolete read during navigation.
- **src/components/workspace/overview.tsx** builds a map indexed by local calendar day. Every report updates one bucket. The dashboard avoids scanning all reports once per day. The analytics service uses separate UTC windows for consistent period comparisons.
- **src/services/rag/retrieve.ts** checks account, repository, revision and model before searching. If a match is weak or already in the changed files, the service can skip loading that source. The optional retrieval phase has its own deadline. Without usable evidence the standard review is still available.
- **.github/workflows/ci.yml** installs from the lockfile, checks code quality, runs the API suite, builds the app and executes browser tests using local fixtures. The workflow only needs read access to repository contents.

## 25 internship interview questions and answers

1. **How do authentication and authorization differ?** Authentication establishes which account is signed in. Authorization checks whether that account can see a specific review, connect a repository or spend a credit.
2. **Why verify the user again inside an API route?** A client can call the route directly. A navigation guard alone cannot protect data or provider spending.
3. **What does RLS do?** PostgreSQL evaluates a policy for each row. Even a modified browser filter cannot return another user's records when the policy requires auth.uid() to match the owner.
4. **Why use a composite foreign key?** A finding must belong to both the referenced review and its owner. A composite key prevents an otherwise valid review ID from being paired with a different account.
5. **Why keep the service role on the server?** It bypasses RLS. Each privileged operation must derive the user from the session or a verified job and filter its queries accordingly.
6. **What does HttpOnly protect?** Browser JavaScript cannot read that cookie directly. Requests can still include it. We use it for the GitHub handle and separately verify the signed-in owner.
7. **What do Secure and SameSite=Lax do?** Secure restricts cookie delivery to HTTPS. Lax permits ordinary top-level callback navigation while restricting cross-site delivery in other situations.
8. **Why validate Origin and the session?** Origin describes where the browser request came from. The session identifies the user. A valid cookie alone does not demonstrate that a browser mutation started on the intended site.
9. **Why enforce byte limits before JSON validation?** Parsing an arbitrarily large body can already consume excessive memory. Streaming limits bound the input before Zod validates the parsed structure.
10. **How do you prevent duplicate AI calls?** The editor disables duplicate submission, the API guards in-flight work per account, and PR jobs have a unique revision key. Multiple processes would need a shared idempotency store for equivalent file requests.
11. **How does a rate limit differ from a quota?** A rate limit controls a short burst. The monthly credit budget controls the total successful metered work and pending reservations in the UTC month.
12. **How can two requests compete safely for one slot?** Each reservation locks the account row. The second transaction sees the first hold when checking available capacity.
13. **Why avoid holding a database lock during Gemini generation?** External calls can take many seconds. A short reservation transaction lets other requests proceed while the provider responds.
14. **What was the Day 8 accounting gap?** The review and credit update were separate writes. A crash between them could leave an uncounted saved result. Migration 005 commits the two changes together.
15. **How does failure recovery work?** Known failures release pending holds. An abandoned hold expires after ten minutes. If the client lost a success response, the user should check History before resubmitting.
16. **What does a job lease protect?** It gives a worker temporary ownership. A worker that loses its lease cannot finish the replacement worker's metered PR job.
17. **Why verify webhook signatures against raw bytes?** A signature covers the exact body sent. Parsing and serializing JSON again can change spacing and break verification.
18. **How does the system handle a webhook delivered twice?** Unique delivery or event IDs make applying the same event idempotent. A handler can acknowledge a duplicate without repeating the database change.
19. **Why is returning from Stripe checkout insufficient to grant access?** Anyone can navigate to a return URL. The server checks a signed event, retrieves current subscription state, verifies customer ownership and applies the configured price and period.
20. **What happens on subscription cancellation?** A scheduled cancellation retains qualifying access through the effective end of the period. Immediate cancellation removes eligibility. Usage already incurred stays in the monthly total.
21. **How do you limit model errors?** Validate structured output, line ranges and source IDs. Render plain text. A human reviews the suggestions and tests them before using the changes.
22. **How did you reduce initial data transfer?** History requests omit code and detailed explanations. The application fetches those columns when a specific review is opened or edited.
23. **How did you measure client performance?** I compared the unique JavaScript entries in the production route manifests for two builds, including per-file gzip sizes. This measures initial bundle composition. Real network latency and rendering require separate browser measurements.
24. **Which testing layers give different evidence?** Unit tests cover logic. Mock HTTP exercises SDK serialization. PGlite executes SQL, grants and rollback. Chromium verifies the user flow. Hosted OAuth, payment and vector services still require staging tests.
25. **What would you do before public launch?** Validate two-account isolation and provider behavior in staging, rehearse rollback, add shared traffic controls, monitor queue depth and failed payments, and review privacy and retention with the project owner.
