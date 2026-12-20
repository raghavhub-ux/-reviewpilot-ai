# Day 6 · Verification report

## Reproduce locally

Use Node.js 24 and npm in a clean checkout without live provider credentials. Stop any other server on ports 3200 and 3201. Run from the directory containing package.json.

```powershell
npm ci
npm run lint
npm run typecheck
npm run build
npx playwright install chromium
npm test
```

Run `npm run dev` for interactive use. Visit [the demo editor](http://localhost:3000/demo/editor) without keys. Follow [setup](DAY_6_SETUP.md) to test signed-in retrieval. Avoid npm run test:live for these checks because it can submit billable requests.

## Executed results

Linux, Node 24.22.3, npm 11.19.1, Next.js 16.5.3. The final npm test process exited successfully with **58 passed** across both suites, including 13 new Day 6 tests.

| Check | Observed result |
| --- | --- |
| npm ci | Passed, 545 packages added. npm printed package deprecation and install-script notices. |
| npm run lint | Passed with ESLint's zero-warning policy |
| npm run typecheck | Passed with tsc --noEmit |
| npm run build | Passed, production build generated 32 static pages and registered both new API endpoints |
| npx playwright install chromium | Passed |
| npm test, Node phase | 37 passed, 0 failed, 0 skipped. Includes 11 new RAG tests. |
| npm test, Chromium phase | 21 passed, 0 failed. Includes 2 new RAG tests. |

The first Pinecone fixture used a legacy flat index description. The installed SDK uses the schema's dense vector field. The compatibility check and fixture now agree on that representation. The full run above includes the corrected test and a subsequent integrated retrieval test.

## What ran

- [RAG service tests](tests/api/rag.test.ts) exercise line preservation and overlap across eight language extensions, deterministic IDs, ignored and sensitive files, size limits, key and dimension checks, embedding batching and validation, and bounded 429 retries.
- Real SDK serialization runs against intercepted HTTP responses. Tests cover scoped Pinecone writes, fetch, filtered query, foreign result rejection, namespace deletion, unchanged-vector reuse, edits and renames. The integrated test exercises GitHub identity, stale PR base, repository mismatch, authorized search, scoped source lookup and snapshot insertion. It checks that database text wins over untrusted vector metadata.
- Selection tests cover low scores, excluded paths, duplicates and a budget one byte too small. Gemini tests verify file and PR schema compatibility and citation mapping. Unknown IDs are rejected. Disabled retrieval and revoked or foreign access fall back before embedding.
- Disposable PGlite databases run migrations with test roles and stubbed Supabase auth functions. Tests cover partial uniqueness, leases, call budgets, checkpoint ownership, cancelled and failed builds, preservation of the last ready generation, cleanup scheduling, RLS and service-only functions.
- [Browser tests](tests/rag.spec.ts) check unsigned access against local routes. The UI flow intercepts provider-backed responses to test confirmation and dismissal, status, desktop and 390px mobile layouts, editor opt-in, selected repository ID, expandable preview and commit link. Existing suites cover authentication, history, GitHub, file reviews, PRs and the demo.

For a focused service rerun use `node --conditions=react-server --import tsx --test tests/api/rag.test.ts`. For browser tests use `npx playwright test tests/rag.spec.ts`.

## Separate manual checks

No real repository was indexed. No hosted migration, paid call, deployment or PR publication from the app was performed. Git branch delivery is independent of these runtime tests. The following checks remain for a permitted test project.

1. Follow the two-file example in setup. Confirm the actual Google project accepts the embedding and generation models, then compare results with the toggle on and off. Check the source path, line numbers and exact commit. Model relevance is not measured by fixture tests.
2. Change, rename and delete files across commits. Check active counts, unchanged-file reuse and eventual cleanup in the Pinecone console. Check the owner cannot see another test account's data.
3. Interrupt the worker during a larger test, resume after the lease expires and cancel a subsequent refresh. Verify the last complete snapshot survives and stale commits are never used for current reviews.
4. Try a PR with the indexed base, then move the base. Check the changed file list and the source panel. Keep publication off. Remove App access and confirm new retrieval is blocked.
5. Confirm the original Pinecone project's cleanup queue drains before removing keys. Deleting a file review should cascade its context snapshot.
