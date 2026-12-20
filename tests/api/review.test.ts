import { test } from "node:test";
import assert from "node:assert/strict";
import { reviewHandlers } from "../../src/services/review-handler";
const stored = {
  id: crypto.randomUUID(),
  created_at: new Date().toISOString(),
};
const reservations: boolean[] = [];
const { GET, POST } = reviewHandlers(
  async () => ({ userId: "test", save: async () => stored }),
  async (userId, kind) => {
    assert.equal(userId, "test");
    assert.equal(kind, "file");
    return {
      finish: async (success: boolean) => {
        reservations.push(success);
      },
    };
  },
);
import { geminiEngine, ReviewFailure } from "../../src/services/gemini";
import { languageNames } from "../../src/lib/models";
import { samples, sampleAnalysis } from "./fixtures";
const key = "server-side-test-token";
process.env.GEMINI_API_KEY = key;
process.env.GEMINI_MODEL = "gemini-mock";
const input = samples[0];
function post(value: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://localhost/api/review", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body:
        typeof value === "string"
          ? value
          : JSON.stringify({ file: "snippet.ts", ...(value as object) }),
    }),
  );
}
function candidate(text: string, finishReason = "STOP") {
  return Response.json({
    candidates: [
      { content: { role: "model", parts: [{ text }] }, finishReason },
    ],
  });
}
// Intercept the SDK transport. No Google account or outbound network is used.
let transport: typeof fetch = async () => {
  throw Error("Unexpected request");
};
globalThis.fetch = (...args) => transport(...args);
test("invalid, unsupported, cross-site and oversized requests stop before Gemini", async () => {
  for (const value of [
    "{",
    null,
    {},
    { ...input, language: "shell" },
    { ...input, code: " " },
    { ...input, userId: "spoof" },
    { ...input, file: " " },
    { ...input, apiKey: "injected" },
  ]) {
    assert.equal((await post(value)).status, 400);
  }
  for (const code of [
    "a".repeat(50001),
    "a\r".repeat(2001),
    "x".repeat(310001),
  ])
    assert.equal((await post({ ...input, code })).status, 413);
  assert.equal(
    (await post(input, { "Content-Type": "text/plain" })).status,
    415,
  );
  assert.equal(
    (await post(input, { origin: "https://other.example" })).status,
    403,
  );
});
test("missing key gives explicit demo availability, no mock success", async () => {
  delete process.env.GEMINI_API_KEY;
  assert.deepEqual(await (await GET()).json(), { available: false });
  assert.equal((await post(input)).status, 503);
  process.env.GEMINI_API_KEY = key;
  assert.deepEqual(await (await GET()).json(), { available: true });
});
for (const sample of samples)
  test("SDK request and validated response: " + sample.language, async () => {
    const analysis = sampleAnalysis(sample.code);
    let body = "",
      url = "";
    transport = async (target, init) => {
      const req = new Request(target, init);
      url = req.url;
      body = await req.text();
      return candidate(JSON.stringify(analysis));
    };
    const response = await post(sample);
    assert.equal(response.status, 200);
    assert.match(url, /gemini-mock:generateContent/);
    assert.ok(!body.includes(key));
    const payload = JSON.parse(body);
    assert.equal(payload.generationConfig.responseMimeType, "application/json");
    assert.equal(
      payload.generationConfig.responseJsonSchema.properties.score.maximum,
      100,
    );
    assert.deepEqual(JSON.parse(payload.contents[0].parts[0].text), {
      language: languageNames[sample.language],
      code: sample.code,
    });
    assert.ok(!payload.tools);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await response.json(), {
      ...analysis,
      id: stored.id,
      created: Date.parse(stored.created_at),
      model: "gemini-mock",
      source: "gemini",
    });
  });
test("malformed, truncated, empty and out-of-range model responses are rejected", async () => {
  const analysis = sampleAnalysis(input.code);
  const issue = analysis.findings[0];
  for (const bad of [
    { score: 101 },
    { score: 2.5 },
    { improvedCode: " " },
    { timeComplexity: 1 },
    { findings: [{ ...issue, line: 3 }] },
    { findings: [{ ...issue, severity: "other" }] },
    { source: "demo" },
  ]) {
    transport = async () => candidate(JSON.stringify({ ...analysis, ...bad }));
    await assert.rejects(
      geminiEngine(key, "gemini-mock").review(
        input,
        new AbortController().signal,
      ),
      { code: "malformed" },
    );
  }
  for (const [text, reason, code] of [
    ["", "STOP", "malformed"],
    ["invalid", "STOP", "malformed"],
    ["{}", "MAX_TOKENS", "malformed"],
    ["", "SAFETY", "blocked"],
  ]) {
    transport = async () => candidate(text, reason);
    await assert.rejects(
      geminiEngine(key, "gemini-mock").review(
        input,
        new AbortController().signal,
      ),
      (err) => err instanceof ReviewFailure && err.code === code,
    );
  }
});
test("no sensitive diagnostics on invalid key, quota or service errors", async () => {
  for (const [status, error] of [
    [400, "credentials"],
    [403, "credentials"],
    [429, "limited"],
    [503, "upstream"],
    [504, "timeout"],
  ] as const) {
    transport = async () =>
      Response.json(
        {
          error: {
            code: status,
            message: "API_KEY_INVALID " + key + " " + input.code,
          },
        },
        { status },
      );
    const result = await post(input);
    assert.deepEqual(await result.json(), { error });
    if (status === 429) assert.equal(result.headers.get("Retry-After"), "60");
  }
});
test("process budget caps SDK calls", async () => {
  let calls = 0;
  transport = async () => {
    calls++;
    return candidate(JSON.stringify(sampleAnalysis(input.code)));
  };
  for (let i = 0; i < 13; i++) {
    const response = await post(input);
    if (response.status === 429) {
      assert.ok(calls <= 12);
      return;
    }
    assert.equal(response.status, 200);
  }
  assert.fail("No rate limit");
});

test("unauthenticated calls never reach Gemini or storage", async () => {
  const service = reviewHandlers(async () => null);
  assert.equal((await service.GET()).status, 401);
  assert.equal(
    (
      await service.POST(
        new Request("http://localhost/api/review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }),
      )
    ).status,
    401,
  );
});

test("failed storage returns no code and never fakes success", async () => {
  // The existing test process intentionally exhausts its quota. Advance its clock for a new window.
  const now = Date.now;
  try {
    Date.now = () => now() + 61000;
    transport = async () =>
      candidate(JSON.stringify(sampleAnalysis(input.code)));
    let attempted = false;
    let finished: boolean | undefined;
    const service = reviewHandlers(
      async () => ({
        userId: "test",
        save: async (payload) => {
          assert.equal(payload.code, input.code);
          assert.equal(payload.file, "test.py");
          assert.equal(payload.score, 62);
          assert.equal(payload.findings[0].severity, "High");
          attempted = true;
          return null;
        },
      }),
      async () => ({
        finish: async (success) => {
          finished = success;
        },
      }),
    );
    const response = await service.POST(
      new Request("http://localhost/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...input, file: "test.py" }),
      }),
    );
    assert.ok(attempted);
    assert.equal(finished, false);
    assert.ok(reservations.includes(true));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: "storage" });
  } finally {
    Date.now = now;
  }
});
