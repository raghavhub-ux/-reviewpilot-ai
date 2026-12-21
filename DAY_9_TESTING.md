# Day 9 · Verification report

## Reproduce the checks

Use Node 24, npm and a clean checkout with no local secrets. Leave ports 3200 and 3201 available. The production build and the Playwright server use separate directories. Chromium uses a single worker.

```sh
npm ci
npm run lint
npm run typecheck
npm run build
node scripts/route-sizes.mjs
npx playwright install chromium
npm test
```

The standalone API command is `npm run test:api`. For focused browser coverage use `npx playwright test tests/hardening.spec.ts`. The optional test:live script submits synthetic examples to a real Gemini project when a key exists. It was excluded to keep this verification independent of live accounts and charges. No deployment script is needed.

## Local verification

Linux, Node 24.22.3 and npm 11.19.1. Base commit 911baa7 was built before changes for comparison. Test inputs use disposable roles and generated fixture identifiers. No previous SQL was applied to a hosted database.

| Check | Observed outcome |
| --- | --- |
| npm ci | Passed with 546 packages installed. npm reported deprecation and install-script notices. |
| npm run lint | Passed with a zero-warning policy |
| npm run typecheck | Passed |
| npm run build | Passed, generated 36 static pages and registered the API routes |
| npx playwright install chromium | Passed |
| Node API and SQL suite | 58 passed, zero skipped, zero failures |
| Chromium suite | 31 passed including five new browser regressions |

The first browser pass exposed a Supabase SDK log containing a fixture error message during session expiry. The shared transport now redacts provider messages while retaining recognized session codes. The regression test also checks that ordinary database errors remain available for server-side handling. The installed SDK inferred a single result for the RAG status RPC. The handler checks for an array before iterating the returned rows.

## Coverage and evidence

| Behavior | Automated evidence | Boundary |
| --- | --- | --- |
| Registration, email confirmation, password login, recovery, session refresh and logout | tests/auth.spec.ts and tests/hardening.spec.ts verify form results, callback redirects, expired sessions, profile reload and sign-out | Local Supabase HTTP fixture. Email delivery remains manual. |
| GitHub sign-in and protected routes | OAuth code exchange fixture, provider-token stripping, HttpOnly grant cleanup, fixed callback destinations, authentication and origin checks | No hosted GitHub consent screen or real token exchange |
| Gemini generation, persistence, history, editing and deletion | tests/api/review.test.ts, tests/gemini.spec.ts and auth tests verify model schema, saved IDs, rejection paths, history search and deletion | Mock Gemini SDK transport and browser fixtures |
| Two-account isolation, RLS and rollback | PGlite policy suites and tests/api/reliability.test.ts exercise migrations 001–005, denial of foreign ticket use, private tables, lease checks, rollback, retry and duplicate completion | Local auth.uid and auth.jwt stand-ins |
| GitHub browsing, PR analysis and delivery replay | tests/api/github.test.ts, tests/api/pulls.test.ts and browser specs cover directory pagination, owner checks, changed-line validation, signatures, queue deduplication, manual publication guards and revoked access | GitHub responses are fixtures. No comments posted. |
| Indexing and RAG | tests/api/rag.test.ts, tests/rag.spec.ts and status SQL assertions cover chunking, ignored content, embedding and Pinecone requests, index replacement, stale revisions, citations, selection limits, access failure and preview links | SDK requests intercepted. No real repository indexed or semantic quality benchmarked. |
| Analytics, insights and quota failures | tests/api/analytics.test.ts and tests/analytics.spec.ts check UTC windows, scoped metadata, aggregate-only AI input, invalid responses, filters, print output, empty states and explicit generation | Mock advice and local reports |
| Monthly credit enforcement, sandbox checkout, cancellation and duplicate webhooks | tests/api/usage.test.ts, tests/api/billing.test.ts and tests/billing.spec.ts verify reservation expiry and ownership, customer mappings, price checks, scheduled end, duplicate events, stale updates, checkout and portal redirects | Real Stripe SDK signature verification with fixture signing secrets. Provider calls simulated. |
| HTTP security and failures | tests/api/hardening.test.ts checks byte limits, cancellation, redaction, no duplicate AI request, worker credentials, raw webhook verification, expired signatures and burst limits | Test requests and mocked providers |
| Responsive layout, themes and recovery | Chromium checks phone widths, theme toggling, network retry, lazy history, Monaco, charts and navigation | One browser engine. No real-device or accessibility certification. |

## Bundle measurement

Run `node scripts/route-sizes.mjs` immediately after each production build in the same environment. For the baseline, use the same script from Day 9 against a checkout at 911baa7. It sums the unique entryJSFiles listed by the Next client-reference manifest for each route, then runs gzip separately on each file. Shared chunks count once per route. Do not add route totals together.

| Route | Base JS bytes | Day 9 JS bytes | Base gzip bytes | Day 9 gzip bytes | Gzip change |
| --- | ---: | ---: | ---: | ---: | ---: |
| /analytics | 933,755 | 436,340 | 273,651 | 127,675 | -53.3% |
| /dashboard | 879,085 | 423,700 | 256,164 | 124,334 | -51.5% |
| /editor | 529,234 | 532,606 | 155,318 | 156,914 | +1.0% |
| /history | 404,710 | 407,744 | 117,959 | 119,369 | +1.2% |

The bulk of the decrease comes from deferring Recharts. A rendered chart still downloads its asynchronous chunks. Editor and History gained small amounts of initial code. These figures measure output structure and local gzip compression. They exclude asynchronous scripts, worker assets, CSS, navigation requests and real-world network or render timings. The history browser test separately verifies the absence of both code columns on list reads and the owner filter on detail reads.

## CI and manual release gates

[The workflow](.github/workflows/ci.yml) runs on pull requests, main, feature branches and the Day 5 integration branch with contents read access only. It splits npm test into API and Playwright steps to avoid executing the API tests twice. Chromium dependencies are installed on the runner. Credentials are never passed to a test job. Check the current commit on the [Actions page](https://github.com/raghavhub-ux/-reviewpilot-ai/actions) when reviewing the PR.

No hosted migrations, live GitHub App events, production user changes, real Gemini or Pinecone requests, real Stripe checkout, purchases or deployments were part of the test suite. Use the [staging checklist](PRODUCTION_CHECKLIST.md) for those provider checks. Keep payments in sandbox mode.

## Final integration QA notes

- `tests/monaco.spec.ts` toggles the diff editor quickly and navigates away while it loads. It fails on any page or console error. The intermittent disposal errors could not be reproduced with it or in about 155 manual navigation cycles.
- `tests/mock-supabase.mjs` now closes its listener on SIGINT, SIGTERM, SIGBREAK and SIGHUP, and Playwright requests a graceful shutdown. An interrupted run should no longer leave port 3201 bound.
- If a run is killed abruptly on Windows and ports 3200 or 3201 stay busy, find the owner with `netstat -ano | findstr :3200` and stop it with `taskkill /PID <pid> /T /F`. Repeat for 3201.
- The shutdown change was verified on Linux only.

