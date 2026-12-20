import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aggregate,
  dayMs,
  insightInput,
  type Activity,
  type Filters,
} from "../../src/lib/analytics";
import { loadAnalytics, askGemini } from "../../src/services/analytics";

const now = Date.parse("2026-12-20T08:30:00Z");
const defaults: Filters = { days: 7, repo: "", source: "all" };
const file: Activity = {
  score: 85,
  href: "/reviews/abc",
  repo: "private/project",
  source: "file",
  created: now,
  findings: [
    { title: "Internal project name", severity: "Medium" },
    { title: "Internal project name", severity: "Medium" },
  ],
};
const pr: Activity = {
  ...file,
  score: 66,
  href: "/pull-requests/2/1",
  source: "pr",
  created: now - dayMs,
  findings: [{ title: "  internal   project name ", severity: "Critical" }],
};
const data = aggregate(
  [
    file,
    pr,
    { ...file, score: 70, created: now - 7 * dayMs },
    { ...file, created: now + 1 },
    { ...file, created: now - 14 * dayMs },
  ],
  defaults,
  now,
);
test("analytics separates UTC periods and includes missing days without assigning zeros to scores", () => {
  assert.equal(data.start, "2026-12-14");
  assert.equal(data.prior.reviews, 1);
  assert.equal(data.prior.score, 70);
  assert.equal(data.current.reviews, 2);
  assert.equal(data.current.score, 76);
  assert.equal(data.current.activeDays, 2);
  assert.equal(data.current.findings, 3);
  assert.equal(data.current.urgent, 1);
  assert.equal(data.history.length, 7);
  assert.equal(data.history[0].score, null);
  assert.equal(data.history[6].score, 85);
  assert.equal(data.health.length, 1);
  assert.equal(data.health[0].pullReviews, 1);
  assert.equal(data.repeated[0].reviews, 2);
  assert.equal(data.repeated[0].href, pr.href);
});
test("analytics scopes repeated findings to distinct reviews, repository and source", () => {
  const f = { ...defaults, source: "file" as const, repo: file.repo };
  const report = aggregate(
    [file, pr, { ...file, repo: "other/other" }],
    f,
    now,
  );
  assert.equal(report.repeatCount, 0);
  assert.equal(report.current.score, 85);
  assert.equal(report.current.findings, 2);
  assert.equal(aggregate([], defaults, now).current.score, null);
});
test("analytics reads narrow columns, filters both sources by authenticated user and reports missing PR table", async () => {
  const reads: string[] = [];
  const query = {
    select(cols: string) {
      assert.doesNotMatch(cols, /original_code|improved_code|summary|snippet/);
      return this;
    },
    eq(key: string, value: string) {
      assert.equal(key, "user_id");
      assert.equal(value, "owner");
      return this;
    },
    gte() {
      return this;
    },
    lte() {
      return this;
    },
    order() {
      return this;
    },
    range() {
      return this;
    },
    returns() {
      return this;
    },
    throwOnError() {
      return Promise.resolve({ data: [] });
    },
  };
  const session = {
    db: {
      from(table: string) {
        reads.push(table);
        return table === "pr_reviews"
          ? { ...query, throwOnError: () => Promise.reject(Error()) }
          : query;
      },
    },
    user: { id: "owner" },
  } as unknown as Parameters<typeof loadAnalytics>[0];
  const report = await loadAnalytics(session, defaults);
  assert.deepEqual(reads, ["code_reviews", "pr_reviews"]);
  assert.equal(report.prUnavailable, true);
  assert.equal(report.current.reviews, 0);
});
test("Gemini receives only aggregates and malformed advice is rejected", async () => {
  const report = { ...data, prUnavailable: false };
  const saved = globalThis.fetch;
  const advice = {
    observation: "Small sample.",
    action: "Add a test.",
    measure: "Track findings.",
  };
  let response: unknown = advice;
  let input = "";
  globalThis.fetch = async (url, init) => {
    input = await new Request(url, init).text();
    return Response.json({
      candidates: [
        {
          content: {
            role: "model",
            parts: [{ text: JSON.stringify(response) }],
          },
          finishReason: "STOP",
        },
      ],
    });
  };
  try {
    const generate = () =>
      askGemini(
        report,
        "fake-key",
        "gemini-test",
        new AbortController().signal,
      );
    assert.deepEqual(await generate(), advice);
    assert.doesNotMatch(
      input,
      /private\/project|internal project name|\/reviews\/abc/i,
    );
    assert.deepEqual(
      JSON.parse(JSON.parse(input).contents[0].parts[0].text),
      insightInput(report),
    );
    response = { ...advice, action: " " };
    await assert.rejects(generate());
  } finally {
    globalThis.fetch = saved;
  }
});
