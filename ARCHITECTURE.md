# ReviewPilot AI architecture

Next.js App Router hosts the existing Day 1 interface and a Node.js Gemini endpoint. The root theme provider, Tailwind tokens, Geist fonts, shadcn/ui components, Lucide icons, mobile navigation and animated landing page remain shared.

## Review flow

```text
Monaco editor
  ├─ Demo      → checkSnippet in the browser → demo report
  └─ Gemini AI → POST /api/review
                   → transport and input checks
                   → process quota
                   → Google GenAI SDK → Gemini
                   → validate JSON and lines
                   → browser response check → Gemini report

Successful report → tab provider → results, export, history, filtered metrics
Failed request    → editor error → retry, cancel or explicitly select Demo
```

The editor checks GET `/api/review` at runtime. The response contains only a boolean indicating whether a key is configured. It makes no inference request. A missing key enables only the local path. Opening a previous demo review keeps demo selected. Users must choose Gemini and submit before code can leave the browser.

POST accepts exactly `code` and `language` as JSON. Names, repository details, account data and previous reviews stay in the browser. The route chooses the model and credentials. It sends a fixed system instruction and a separate JSON-encoded user message without tools or execution capabilities. No application database, server-side history, remote context search or third-party analytics is involved.

## Files and boundaries

| Module | Responsibility |
| --- | --- |
| `src/app/(workspace)/editor/page.tsx` | Snippet selection, explicit mode, request lifecycle and successful report creation |
| `src/components/workspace/monaco.tsx` | Lazy editor and read-only diff using local assets copied by `scripts/monaco.mjs` |
| `src/lib/review-client.ts` | Same-origin request, error mapping and browser response validation |
| `src/app/api/review/route.ts` | Availability, bounded body reader, model selection, rate limit and no-store responses |
| `src/services/contracts.ts` | ReviewEngine interface and reserved persistence, source and retrieval interfaces |
| `src/services/gemini.ts` | Server-only Google GenAI client, instructions, schema conversion, provider errors and parsing |
| `src/lib/models.ts`, `src/lib/review-schema.ts` | Discriminated review types, language allowlist, strict Zod checks and bounds |
| `src/lib/review-errors.ts` | Public allowlist of actionable error messages |
| `src/demo` | Example data, pattern checks, shared tab provider and Day 1 migration |
| `src/components/review.tsx`, `src/components/workspace/review-detail.tsx` | Escaped source, severity filters, findings, complexity, copy and diff |
| `src/components/workspace/overview.tsx` | Recharts charts derived separately for each source |

## Response contract

An AI report contains an integer score from 0 through 100, nonblank summary, up to 30 findings, nullable time and space complexity estimates, and nonblank improved source. Each finding requires a title, severity, detail, fix, and a line between 1 and the original line count or null for file-wide issues. Severity order is Critical, High, Medium, Low. The adapter converts the validator to the supported JSON Schema subset. Local validation also enforces text limits. Unexpected properties, incomplete generations, invalid JSON and out-of-range lines fail the request.

The server adds `source: "gemini"` and the configured model after validation. Only the browser demo path creates `source: "demo"`. The session provider labels legacy unmarked records as demo. Browser state is untrusted and cannot prove provenance to another user or server.

## Safety and operations

- Reject cross-site browser submissions, invalid JSON, unsupported languages, blank code, raw payloads over 310,000 bytes, inputs above 50,000 UTF-16 units and files over 2,000 lines.
- Cap attempts at 12 per rolling minute per server process. This protects a private prototype. It is shared across users, resets on restart and does not coordinate across replicas. Origin checks do not authenticate callers. Require real identity and shared quota enforcement before public keyed deployment.
- Limit generation to 32,768 tokens and one SDK attempt. The server deadline is 60 seconds and the browser deadline is 70 seconds. Abort signals are best effort. Some hosts impose shorter function timeouts.
- Return stable error codes for request errors, provider authentication, quota, timeout, blocked content, invalid output and upstream failures. Avoid logging provider messages, source, model output or secrets. Never put keys in client props, exported reports or URLs. Review application and hosting logs before production use.
- Treat source and model output as text. No evaluator, compiler, shell, HTML rendering or model tools are wired to this flow. Prompt separation reduces instruction injection risk but cannot guarantee that suggestions are correct.
- The browser retains up to 20 submitted reviews plus demo fixtures in session storage. A quota failure shows a warning and leaves current state in memory. Reset clears submissions and restores examples. Theme selection uses local storage. Google’s own processing and retention terms apply separately.

## Future boundaries

Real authentication, persistent storage, GitHub synchronization, Pinecone and retrieval remain outside Day 2. Before making the service public, derive identity and workspace membership on the server, apply tenant-scoped authorization and quotas, and define source consent and retention rules. Keep the demo engine independent.
