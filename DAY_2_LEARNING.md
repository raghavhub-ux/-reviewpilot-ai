# Day 2 learning guide · From an editor to a Gemini review

## Trace a small bug through the app

Paste the following Python into the editor. The function promises addition but subtracts its arguments.

```python
def add(a, b):
    return a - b
```

Choose Python. If the server has a Gemini key, choose **Gemini AI → Analyze Code**. If it has no key, **Demo → Run review** checks only a few text patterns and will likely miss this bug. That difference is why the report always identifies the review source.

## How the frontend talks to the backend

1. A client component owns the Monaco value, filename, language, mode, busy state and error state. Its initial GET to `/api/review` returns `{"available":true}` when the server has a key. This does not validate the key with Google.
2. When you submit, the editor freezes edits and shows progress. The `analyze` helper uses the browser Fetch API. A relative URL sends the request to the current application. The JSON body contains just the language ID and source. Neither the API key nor repository metadata is part of the body.
3. The App Router turns the exported `POST` function in `route.ts` into an HTTP endpoint. It verifies the request and calls the server-only adapter. The handler returns one JSON response.
4. The browser parses the response, checks its shape again and combines the result with the original snippet, local ID and timestamp. It opens `/reviews/[id]`. The session provider makes the report available after refresh in the same tab.
5. A failure leaves the editor intact. Cancel aborts the request and prevents late responses from adding a report. A provider may already have started processing a cancelled request.

An example HTTP request follows.

```http
POST /api/review HTTP/1.1
Content-Type: application/json

{"language":"python","code":"def add(a, b):\n    return a - b"}
```

## What the Gemini SDK does

The route reads `GEMINI_API_KEY` and selects `GEMINI_MODEL` or the default `gemini-3.1-flash-lite`. The adapter constructs a `GoogleGenAI` client from the official `@google/genai` package. The `server-only` import causes a build error if a client component tries to import that module.

The important parts of the SDK call are shown below. The full version includes timeouts and error handling.

```ts
const response = await ai.models.generateContent({
  model,
  contents: JSON.stringify({ language: languageNames[input.language], code: input.code }),
  config: {
    systemInstruction: instruction,
    responseMimeType: "application/json",
    responseJsonSchema: outputSchema(lineCount(input.code)),
    maxOutputTokens: 32768,
    abortSignal,
  },
});
```

The system instruction defines the task, review categories, severity rubric and output expectations. The user message holds untrusted data. A code comment can look like an instruction, so the model is directed to treat comments as source. No execution tool is available. A model still makes mistakes, so ReviewPilot displays changes for inspection and never automatically applies them.

## Why structured output helps

Free-form text is difficult to sort or chart. An agreed object shape lets the same UI render findings across languages. The Zod schema produces a JSON Schema for Gemini. For a two-line snippet, the schema permits line 1, line 2 or null. The application parses the returned text and checks it against the full Zod rules, including string limits. Missing fields, invalid severities, extra properties and out-of-range lines cause a failure.

This illustrative HTTP 200 response demonstrates the contract. It is a teaching example, not a live model result.

```json
{
  "source": "gemini",
  "model": "gemini-3.1-flash-lite",
  "score": 62,
  "summary": "The function subtracts instead of adding.",
  "findings": [
    {
      "severity": "High",
      "line": 2,
      "title": "Incorrect operator",
      "detail": "add(2, 3) would produce -1 instead of 5.",
      "fix": "Replace subtraction with addition."
    }
  ],
  "timeComplexity": "O(1) for fixed-width numeric inputs",
  "spaceComplexity": "O(1) for fixed-width numeric inputs",
  "improvedCode": "def add(a, b):\n    return a + b"
}
```

The server adds the model and source fields. A null complexity means an estimate is inapplicable. An empty findings array means the review completed without reported issues. A malformed response can never be interpreted as a clean review.

### Errors and retry decisions

| HTTP status | Meaning in this app | Response |
| --- | --- | --- |
| 400, 413, 415 | Invalid input, too much data or wrong content type | Correct the request |
| 403 | Cross-site request rejected | Use the app origin |
| 422 | Blocked generation | Change the input |
| 429 | Local or Gemini quota reached | Wait, then check quota |
| 502 | Incomplete JSON or provider failure | Try a smaller snippet or retry later |
| 503 | Missing key, rejected credentials or model configuration | Check the server configuration |
| 504 | Timeout | Reduce input or retry later |

Errors return a short identifier such as `{"error":"limited"}`. The UI maps it to a known message. Passing through a raw SDK exception risks exposing sensitive information.

## Code reading map

| File | Start here | What to look for |
| --- | --- | --- |
| `src/app/(workspace)/editor/page.tsx` | `Playground`, `run` | Input state, live vs demo branching and cancellation |
| `src/lib/review-client.ts` | `analyze` | Same-origin POST and response validation |
| `src/app/api/review/route.ts` | `GET`, `POST`, `readInput`, `reserve` | Configuration, bounded streaming body and quota |
| `src/services/gemini.ts` | `geminiEngine`, `outputSchema` | SDK call, safe errors and JSON parsing |
| `src/lib/review-schema.ts` | `requestSchema`, `analysisSchema`, `responseSchema` | Runtime validation at each boundary |
| `src/lib/models.ts` | `ReviewResult`, `Report` | TypeScript narrowing by source |
| `src/components/workspace/review-detail.tsx` | `ReviewDetail` | Filtering and improved code comparison |
| `src/demo/provider.tsx` | `load`, `DemoProvider` | Shared state, old data migration and session storage |
| `tests/api/review.test.ts` | SDK transport mock | Verify the actual request shape without a key |
| `tests/gemini.spec.ts` | Browser tests | Paste, submit, compare, copy, filter, cancel and recover |

## 15 interview questions and answers

1. **Why does the SDK run on the server?** Client bundles and browser requests are inspectable. A server boundary keeps the provider credential private and centralizes policy and quotas.
2. **What is a Next.js Route Handler?** An exported HTTP method in an App Router `route.ts` file. It receives a Web Request and returns a Web Response.
3. **Why use POST for reviewing code?** The operation consumes quota and carries a large, sensitive body. Query strings can appear in history and access logs. HTTPS is still needed for transport privacy.
4. **Why validate twice?** Browser validation gives fast feedback. Server checks enforce limits even when the browser is bypassed. The browser also verifies the returned JSON before using it.
5. **What does TypeScript miss?** Its types disappear at runtime. External JSON still needs runtime validation, which Zod supplies.
6. **What is structured generation?** A model produces data constrained by a JSON Schema. Valid structure alone cannot establish that a finding is correct.
7. **How are invalid source references prevented?** The input line count sets the maximum allowed line. File-wide feedback uses null. Out-of-bounds numbers fail validation.
8. **How is prompt injection addressed?** Keep instructions and untrusted code separate, provide no execution tools, validate outputs and require human review. These reduce impact without guaranteeing the model follows instructions.
9. **How do you avoid executing model output?** Render text through React and a read-only Monaco diff. Avoid raw HTML, dynamic evaluation, subprocesses and automatic patch application.
10. **What is the advantage of a discriminated union?** Checking `report.source` narrows the TypeScript type. Only Gemini reports can access model, summary, complexity and revised code.
11. **What happens on HTTP 429?** The server returns a stable error and retry guidance. The UI keeps the snippet. Repeated immediate retries could worsen quota pressure.
12. **Why cap the raw request before parsing?** A declared content length can be missing. Counting actual bytes bounds memory use before parsing and validating the code.
13. **What does AbortController guarantee?** The client can stop waiting and discard stale results. A request already received by the model provider may still complete and incur cost.
14. **How do you test an AI workflow deterministically?** Mock the SDK transport and browser API with fixed success and failure responses. Check requests, validation and UI behavior. Use a separate opt-in live smoke test to verify credentials and provider compatibility.
15. **What would change for production?** Authenticate users, authorize workspace access, enforce distributed quotas, define retention and deletion, monitor sanitized metrics and evaluate suggestions against a curated test set.

## Practice

Change the fixture score to 101 in a temporary test and observe validation fail. Restore it, change the line to null and check how file-wide guidance renders. Then compare demo and Gemini history filters. Avoid using real secrets in examples.

Further reading includes the [Google GenAI SDK](https://googleapis.github.io/js-genai/), [Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output), [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers) and [Zod JSON Schema](https://zod.dev/json-schema).
