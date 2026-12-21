import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { context, sensitive, validate } from "../../src/services/pr/patch";
import { geminiEngine, reviewChanges } from "../../src/services/gemini";
import { buildQuery, select } from "../../src/services/rag/retrieve";
import { hash, safeText } from "../../src/services/rag/chunks";

const change = (path: string, patch: string) => ({
  path,
  patch,
  additions: 2,
  deletions: 0,
});
const files = context([change("src/a.ts", "@@ -0,0 +1,2 @@\n+a\n+b")]);
const finding = {
  path: "src/a.ts",
  line: 1,
  severity: "Low" as const,
  title: "t",
  explanation: "e",
  suggestion: "s",
  snippet: null,
};
const report = {
  score: 50,
  summary: "s",
  recommendation: "r",
  improvements: [],
  findings: [finding],
};
const input = {
  file: "a.py",
  language: "python" as const,
  code: "x = 1",
};
const reply = (text: string, finishReason = "STOP") =>
  Response.json({
    candidates: [{ finishReason, content: { parts: [{ text }] } }],
  });
function provider(t: TestContext, response: () => Response) {
  t.mock.method(globalThis, "fetch", async () => response());
}
const signal = () => new AbortController().signal;

const cases: [string, () => Response, string][] = [
  ["rate limit", () => new Response("{}", { status: 429 }), "limited"],
  ["gateway timeout", () => new Response("{}", { status: 504 }), "timeout"],
  ["rejected key", () => new Response("{}", { status: 403 }), "credentials"],
  ["unknown model", () => new Response("{}", { status: 404 }), "model"],
  ["outage", () => new Response("{}", { status: 500 }), "upstream"],
  ["safety block", () => reply("", "SAFETY"), "blocked"],
  ["prohibited content", () => reply("", "PROHIBITED_CONTENT"), "blocked"],
  ["truncated", () => reply("{", "MAX_TOKENS"), "malformed"],
  ["bad JSON", () => reply("nope"), "malformed"],
  ["bad body", () => new Response("<html>"), "malformed"],
];
for (const [name, response, code] of cases)
  test("Gemini failure classification: " + name, async (t) => {
    provider(t, response);
    await assert.rejects(reviewChanges(files, "dummy", "test"), { code });
    await assert.rejects(
      geminiEngine("dummy", "test").review(input, signal()),
      { code },
    );
  });

test("a cancelled PR review stops with a stable timeout code", async (t) => {
  provider(t, () => reply(JSON.stringify(report)));
  await assert.rejects(
    reviewChanges(files, "dummy", "test", undefined, AbortSignal.abort()),
    { code: "timeout" },
  );
});

test("null improvedCode restores the original source", async (t) => {
  provider(t, () =>
    reply(
      JSON.stringify({
        score: 90,
        summary: "Fine",
        findings: [],
        timeComplexity: null,
        spaceComplexity: null,
        improvedCode: null,
      }),
    ),
  );
  const result = await geminiEngine("dummy", "test").review(input, signal());
  assert.equal(result.improvedCode, input.code);
});

test("findings are sorted and only misplaced ones are dropped", () => {
  const result = validate(
    {
      ...report,
      findings: [
        finding,
        { ...finding, line: 9, severity: "Critical" },
        { ...finding, line: 2, severity: "High" },
      ],
    },
    files,
  );
  assert.deepEqual(
    result.findings.map((f) => f.severity),
    ["High", "Low"],
  );
  assert.throws(() =>
    validate({ ...report, findings: [{ ...finding, line: 9 }] }, files),
  );
  assert.throws(() =>
    validate(
      { ...report, findings: [finding, { ...finding, line: 0 }] },
      files,
    ),
  );
});

test("secret detection allows references and catches literals", () => {
  for (const text of [
    "const token = process.env.API_TOKEN;",
    "password: string;",
    "const token = await getToken();",
    "import x from './task-management-system';",
    "npm_config_registry_url",
  ])
    assert.equal(sensitive(text), false, text);
  // Built from parts so repository secret scanners do not flag the fixtures.
  for (const text of [
    'token = process.env.T || "fallback-value"',
    "password: hunter2",
    "const password = 'string'",
    "sk_" + "live_" + "a".repeat(24),
    "whsec_" + "a".repeat(32),
    "npm_" + "a".repeat(36),
  ])
    assert.equal(sensitive(text), true, text);
});

test("PR context excludes unsafe paths and secret patches", () => {
  const patch = "@@ -0,0 +1 @@\n+x";
  assert.deepEqual(
    context([
      change(".env.local", patch),
      change("dist/a.js", patch),
      change("src/b.ts", "@@ -0,0 +1 @@\n+password = 'sample-only'"),
      change("src/c.ts", patch),
    ]).map((f) => f.path),
    ["src/c.ts"],
  );
});

test("large queries keep late declarations from every file", () => {
  const filler = "import x from 'y';\n".repeat(200);
  const query = buildQuery([
    "a.ts\n" + filler + "export function alpha() {}",
    "b.ts\n" + filler + "export function beta() {}",
  ]);
  assert.ok(query.length <= 1800);
  assert.match(query, /alpha/);
  assert.match(query, /beta/);
  assert.equal(buildQuery([query]), query);
});

test("ranking matches any declared symbol and whole file stems only", () => {
  const chunk = (path: string, text: string) => ({
    id: path,
    path,
    language: "typescript",
    start: 1,
    end: text.split("\n").length,
    hash: hash(text),
    text,
  });
  const config = {
    RAG_THRESHOLD: 0.5,
    RAG_TOP_K: 3,
    RAG_CONTEXT_BYTES: 10000,
  } as Parameters<typeof select>[0];
  const rank = (chunks: ReturnType<typeof chunk>[], query: string) =>
    select(
      config,
      "a/b",
      "sha",
      chunks.map((c, i) => ({ id: c.id, path: c.path, score: 0.7 - i / 100 })),
      chunks,
      query,
      [],
    ).sources.map((s) => s.path);
  assert.deepEqual(
    rank(
      [
        chunk("x.ts", "const other = 1;"),
        chunk("y.ts", "const first = 1;\nfunction add() {}"),
      ],
      "add(1)",
    ),
    ["y.ts", "x.ts"],
  );
  assert.deepEqual(
    rank(
      [chunk("x.ts", "const other = 1;"), chunk("api.ts", "const z = 1;")],
      "apiKey",
    ),
    ["x.ts", "api.ts"],
  );
});

test("RAG filtering keeps types, digests and long names but not secrets", () => {
  for (const text of [
    "interface Session { token: string; password: string; }",
    'const digest = "' + "a1b2c3d4".repeat(8) + '";',
    "function " + "handleVeryLongDescriptiveName".repeat(3) + "() {}",
  ])
    assert.equal(safeText(text), true, text);
  for (const text of [
    'const api_key = "' + "sk-" + '1234567890abcdef"',
    'const privateKey = "0x' + "ab12".repeat(16) + '"',
    'const blob = "' + "aB3dE6gH".repeat(8) + '"',
  ])
    assert.equal(safeText(text), false, text);
});

test("queries include calls and methods from the end of a large file", () => {
  const source =
    "A.java\n" +
    "import java.util.List;\n".repeat(300) +
    "  public void reconcileLedger() { postEntries(); }";
  const query = buildQuery([source]);
  assert.match(query, /reconcileLedger/);
  assert.match(query, /postEntries/);
});

test("rejected model output is logged by rule, without its text", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  provider(t, () =>
    reply(
      JSON.stringify({
        ...report,
        findings: [{ ...finding, title: "private-marker".repeat(30) }],
      }),
    ),
  );
  await assert.rejects(reviewChanges(files, "dummy", "test"), {
    code: "malformed",
  });
  const logged = JSON.stringify(warn.mock.calls.map((c) => c.arguments));
  assert.match(logged, /too_big findings\.0\.title/);
  assert.doesNotMatch(logged, /private-marker/);
});
