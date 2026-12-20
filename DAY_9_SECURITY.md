# Day 9 · Security and reliability review

## Scope and change control

The base is feature/day7-8-analytics-billing at `911baa7a7a9c72753718aef5795d6f1355117c30`. Its ancestry includes main at b8e49c2 and the Day 6 branch at 3b937a1. I checked the App Router pages, API handlers, shared providers, Supabase access, Gemini adapters, GitHub App and OAuth paths, indexing worker, analytics, Stripe test integration, package scripts and migrations 001–004. I used a separate worktree and kept the main README, public landing page, branding and deployment configuration unchanged.

This is an engineering review with regression coverage. It cannot certify the hosted system, its OAuth settings, provider permissions, retention policies or payment behavior. See [test scope](DAY_9_TESTING.md) and the [release gates](PRODUCTION_CHECKLIST.md).

## Changes and remaining boundaries

| Area | Implemented controls | Remaining consideration |
| --- | --- | --- |
| Authentication | Supabase PKCE uses fixed callback destinations. The proxy refreshes claims and distinguishes a stale session from a first visit. The workspace and private routes verify the user on the server. Back/forward cache restores trigger revalidation. | Check hosted session renewal, identity linking, email delivery and recovery with two test accounts. |
| Cookies and credentials | Reject malformed Supabase origins and non-publishable public keys. Secure server cookies follow the app origin. SameSite Lax allows top-level callbacks. GitHub tokens are stripped before session serialization. Logout clears the path-scoped HttpOnly GitHub handle before local sign-out. | The Supabase browser SDK needs access to session cookies. Only the separate GitHub handle is HttpOnly. If the cleanup request fails, the owner-scoped grant expires after an hour. It is process-local. |
| HTTP | Server response headers deny framing, MIME sniffing, object embedding, referrer disclosure, camera, microphone and geolocation access. API responses and Supabase transport use no-store. Same-origin checks compare the configured scheme, host and port. | The CSP intentionally covers framing, objects and base URLs. A future strict script policy needs nonce, hydration and Monaco testing. Enable HTTPS and HSTS at the hosting layer after checking domain ownership. |
| AI | File and insight requests have per-account and global burst budgets. Concurrent duplicate file requests are fingerprinted per user. A second simultaneous insight for an account gets 409. The app stores no review body in its in-flight set. Cancelled requests stop before additional AI work or persistence where possible. | Limits and duplicate guards are per process. Multiple replicas require shared admission control. Cancellation after a provider accepts a call may still incur cost. |
| Validation | Strict schemas, byte limits on streams even without Content-Length, a 15-second read deadline, bounded GitHub and database fetches and safe client errors. Supabase Auth errors pass through a redaction step before SDK logging. Only the HTTP status and recognized session error codes survive. Server errors avoid dumping requests, provider responses or key values. | A provider SDK, upstream proxy or hosting platform may have independent logs. Configure redaction before connecting sensitive data. |
| AI output | Existing structured response, line, severity and citation checks remain active. React renders text. PR publishing formats user and model prose as literal Markdown, requires a preview and manual action, and rechecks the revision. No evaluation of submitted code. | Read proposed fixes and verify them with the project's own tests. Prompt instructions and pattern filters cannot prove correctness or detect every secret. |
| RAG | A service-only status query reads the latest job, active snapshot and pending cleanup without returning manifests. Retrieval excludes low-scoring and target paths before loading private text. The caller's cancellation and retrieval deadline reach embedding and vector requests. | Source authorizations still require live GitHub reads. Large installations can take longer to check. Saved previews remain until their parent reviews are deleted. |
| Stripe | Sandbox keys only. Server-mapped customers, strict checkout and portal actions, bounded reads and writes, server-origin redirects and idempotency keys. Ambiguous open-session pages block new checkout. Mixed, paused, live or incomplete item sets cannot grant Pro. Cancellation clips entitlement to the effective end. | Verify the real sandbox portal settings and retry behavior. No live payment path is enabled. |
| Webhooks and workers | GitHub checks the HMAC over the original bytes. Stripe's SDK checks the signed bytes and timestamp. Unique GitHub delivery and Stripe event IDs remain database-enforced. Worker bearer values use constant-time comparison for equal-length values and reject empty secrets. | Keep independent worker secrets. Monitor missed deliveries, expired leases, failed jobs and pending cleanup. Duplicate deliveries can still require verification and provider reads. |

## Request limits

The same-origin helper rejects cross-site and sibling-site Fetch Metadata. Browser mutations use JSON, a custom insight header or mandatory Origin. Non-browser requests without either browser header still require the existing session, validation and endpoint-specific checks. Signed callbacks and bearer workers use separate authentication.

| Surface | Limit |
| --- | --- |
| File review | 310,000 request bytes, 50,000 source characters, 2,000 lines, 12 starts per user and 60 per process per rolling minute |
| Analytics | Filters only, no body. 30 reads per user per minute including generation. Three generations per user and 30 across the process |
| GitHub browsing / PR actions | 8,192 / 4,096 bytes and 60 requests per identity or account per minute for each handler |
| RAG | 1,024 bytes, 45 reads, 12 writes and three starts per user per minute plus persistent indexing budgets |
| Billing | 512-byte actions, 30 reads and six writes per user per minute |
| GitHub / Stripe deliveries | 2,000,000 / 524,288 bytes, signed raw payloads |

Each limiter bounds stored keys and expires old timestamps. These burst limits are separate from the shared monthly budget in PostgreSQL. Set BILLING_ENABLED=true in a configured sandbox to enforce credits. The default false disables both metering and checkout.

## Database review

- **001** uses owner-based RLS, composite review and finding ownership, cascading deletion and an atomic save_review RPC. The account can change its personal history. A history row is insufficient evidence of a billed provider call.
- **002** uses service-only queue mutations, delivery deduplication, a unique job key per revision, explicit manual retries, bounded lease recovery and owner-only reads. A stale worker must never charge a reclaimed job.
- **003** isolates generations, checkpoints by lease, scopes stored context to an owned file or PR review and retains a cleanup outbox after cascades. A failed refresh keeps the previous ready generation. Cleanup requires the original Pinecone project.
- **004** serializes usage reservations by account, counts unexpired holds, rejects excess work, deduplicates Stripe events and applies the UTC monthly window. Previously a saved review could survive a separate failed usage write.
- **[005](supabase/migrations/005_review_reliability.sql)** closes that write gap. save_metered_review is limited to authenticated users and uses a fixed empty search path. A server-issued UUID must match the authenticated owner, kind, uncompleted state and ten-minute window. The existing save_review derives ownership from auth.uid(). finish_metered_pr requires the service role and locks the current, live PR lease before charging its owner. An unsuccessful insert rolls back the credit update. The server releases failed reservations and skips the second completion call on success. Insight generation has no saved review and still calls finish_billing_usage. Never expose ticket IDs to the client.
- Migration 005 also adds owner and due indexes for cleanup, an owner index for billing events and a stable PR history ordering index. rag_status is service-only. Check index build time and write locks with staging-sized data before applying it elsewhere.

## Reliability and performance

Database fetches have a 12-second bound per request and preserve cancellation. Optional repository context has its own 12-second deadline. Provider timeout, no matching source or a stale commit can yield a standard review with a context status. Context previews are a separate, best-effort write. An interrupted response after commit may leave a saved review. Check History before resubmitting. Confirm publication on GitHub before repeating an ambiguous publishing request.

Workspace history reads ordered pages of 200 summaries. One exact count allows early completion under a lower PostgREST cap. Detailed findings and both code versions are loaded by verified owner and review ID when opening or editing a saved review. The list renders 25 items at a time. The dashboard buckets reports by day in one pass. Recharts is dynamically imported into reserved regions, while Monaco and comparison views retain their existing lazy imports and add loading feedback. All saved summaries still reside in account memory to preserve global search and filters. A very large account would benefit from server-side search and aggregation.

## Coordination with Day 10

Potential overlap includes next.config.ts for response headers, src/proxy.ts for session handling, src/app/global-error.tsx, src/components/auth.tsx, src/components/workspace/shell.tsx, src/demo/provider.tsx, workspace views, playwright.config.ts and the CI workflow. Keep the session cleanup, fixture credential overrides, request guards and lazy data boundary when resolving conflicts. The shared provider changes target signed-in state. Public demo visuals were left intact. Migration 005 must follow 004. Coordinate numbering if another branch adds a migration.
