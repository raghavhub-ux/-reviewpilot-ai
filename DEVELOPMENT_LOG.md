# Day 1 · Frontend foundation

Started with an empty GitHub repository. Used the Next.js App Router, strict TypeScript, Tailwind CSS, shadcn/ui, Lucide, Monaco, and Recharts. No live service integrations were added.

## Work completed

- Established theme tokens, a paper-plane mark, responsive navigation, and locally served fonts and editor assets.
- Built the landing page and linked its example to the workspace report. Reviewed the public catalogs at [React Bits](https://reactbits.dev/), [Motion Sites](https://motionsites.ai/) and [21st.dev](https://21st.dev/) for motion, dashboard and preview ideas. The canvas wave effect and brand artwork are original. Users who prefer reduced motion see a static background.
- Created demo sign-up, login, profile, editor preferences and session reset flows.
- Added a shared set of fixtures, review checks, export, history, repository management, PR samples, dashboard and analytics.
- Defined service contracts and documented integration boundaries. The example environment file has no secrets.

## Verification and fixes

- Fixed a TypeScript worker error found on the mobile editor. Monaco now resolves worker modules using the full same-origin URL.
- Named the PostCSS configuration export to meet the zero-warning lint threshold.
- Narrowed the export test selector to the accessible link because the code sample also contains the export keyword.
- Production compilation, strict TypeScript checks and lint passed.
- Four Playwright tests passed in Chromium against the production server. The tests cover editing and rerunning a review, a text download, reload persistence, repository tracking and PR filters, signup, analytics, preferences and navigation. The width check visits all 11 application screens at 360 pixels. The suite also checks for browser errors and third-party HTTP requests.

## Limits

Demo results are illustrative. No real account, GitHub installation, repository sync, background job or AI model is active. Data belongs to one browser tab. Chromium desktop and a phone-sized viewport were tested. Physical devices, Firefox and Safari remain unverified.

## Proposed Day 2

1. Add Supabase Auth and protected routes while preserving the standalone demo.
2. Create migrations for workspaces, memberships, repositories, reviews and findings. Add row-level security and tests proving isolation.
3. Implement a server-side review store and validate the request and response types. Define code retention and deletion policies.
4. Test sign-in, sign-out, session renewal, authorized history reads and denial of cross-workspace access before planning GitHub and Gemini integration.

# Day 2 · Gemini code reviews

Day 2 prioritized Gemini over the tentative Day 1 roadmap. The original UI, local fixtures, navigation, editor, themes, export and history remain in place. No Supabase, GitHub API, Pinecone or retrieval work was started.

## Delivered

- Added the official Google GenAI SDK, server-only adapter and App Router endpoint. The default model is configurable with `GEMINI_MODEL`. The server is the only place that reads `GEMINI_API_KEY`.
- Defined strict request, model and browser response validators. Checks cover syntax, logic, security, performance, practices, readability and maintainability. Results include a score, summary, severity, source locations, suggested fixes, improved source and complexity estimates.
- Added explicit Gemini and Demo choices, C and C++ examples, progress, cancellation, error feedback, copy controls, a read-only comparison and issue filtering. History labels every source. Analytics keeps demo and AI metrics separate.
- Documented configuration, data handling, deployment constraints, the request lifecycle and 15 interview questions in the README, architecture notes and [Day 2 learning guide](DAY_2_LEARNING.md).

## Fixes and verification

- Separated Node API tests from Playwright discovery so the server-only SDK stays out of the browser runner.
- Switched multiline browser tests to real clipboard paste. Simulated typing added indentation to Python input.
- Fixed a Monaco cleanup error triggered by navigating away from a diff. Regression coverage closes, reopens, resizes and leaves the comparison.
- Production build, lint with zero warnings, and strict TypeScript passed. All 11 Node tests and 12 Chromium tests passed. The API suite exercised the real SDK with intercepted HTTP requests. Browser checks used the production Next.js server, mocked AI responses and the real unconfigured endpoint.
- The live test detected no Gemini credentials and skipped. No real Google inference or model-quality verification was performed. To run a small paid or quota-consuming smoke check, configure the key locally and use `npm run test:live`.

## Day 3 preparation

Verify the chosen model and quota against the target Google account using synthetic snippets. Decide who may submit code, what may be retained and how deletion should work. Plan authenticated sessions, tenant isolation and distributed request limits before exposing a keyed service to the public. The current server budget is per process. The existing login and signup forms are still simulations.

# Day 3 · Accounts and review history

Started from corrected main d53aa765a7f565a6170ed776b453257c18306e7c with 17 commits. Verified author and committer before each local commit. The old history was never merged.

- Added Supabase SSR clients, Next.js 16 proxy, email and GitHub flows, a recovery callback and account-aware sidebar. The public sample workspace now lives under /demo.
- Added one transactional migration for profiles, preferences, reviews and findings. The owner is set by the authenticated database context. Policies cover all four operations.
- Joined the existing Gemini service to atomic storage. Account history includes code, timestamps, filters, confirmed deletion and derived analytics. No private environment file was imported.
- Checked a normal production build, strict TypeScript and ESLint. All passed. The Node suite passed 14 tests including the migration under PGlite, rollback and cross-account attempts. Chromium passed 15 tests against a separate production test build and local fixtures. A reload assertion originally raced client navigation. Waiting for the specific report URL fixed that test.
- These checks use simulated Auth and Gemini transports, plus embedded PostgreSQL with stubbed auth functions. Hosted Supabase, actual delivery, OAuth approval, live token renewal and live Gemini billing were not exercised. No hosted database changes or production deployment took place.

Next, follow SUPABASE_SETUP.md, complete a two-account test and review the recovery and deletion cases before Day 4.

# Day 6 · Repository-aware reviews

Started in an independent worktree from day-5-pr-reviews commit 1bab050d4b6f358b849f18a86297c5af177bf521, which includes Day 4. Development stayed on feature/day6-pinecone-rag. Earlier migrations and webhook delivery handling were left intact.

- Added opt-in GitHub App indexing with durable PostgreSQL jobs, file checkpoints, explicit quotas, incremental vector reuse and a cleanup queue. A successful refresh replaces the ready generation only after its record count is visible.
- Integrated the official Pinecone and Google SDKs. Search requires a verified account, repository, revision and compatible embedding version. Optional context serves both file and PR reviews. Source IDs map to database-backed line ranges and commit links.
- Added repository management and evidence previews. RAG stays disabled until the project owner completes [setup](DAY_6_SETUP.md). The [learning guide](DAY_6_LEARNING.md) covers the design and interview practice.
- All requested local checks passed, including 37 Node tests and 21 Chromium tests. [Verification details](DAY_6_TESTING.md) distinguish mocked transports, local PostgreSQL and browser checks from outstanding live verification. No hosted migration, real repository indexing or deployment took place.
