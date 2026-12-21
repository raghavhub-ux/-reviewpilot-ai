import { processOne } from "../../src/services/pr/jobs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHmac, generateKeyPairSync } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import {
  connect,
  listPulls,
  changes,
  type Client,
} from "../../src/services/pr/github";
import { signed, event } from "../../src/services/pr/events";
import {
  context,
  safePath,
  sensitive,
  validate,
} from "../../src/services/pr/patch";
import { preview } from "../../src/services/pr/publish";
import { reviewChanges, ReviewFailure } from "../../src/services/gemini";
const sha = "a".repeat(40);
const file = {
  path: "src/lib.ts",
  patch: "@@ -1,2 +1,2 @@\n a\n-b\n+c\n@@ -10 +15 @@\n-x\n+y",
  additions: 2,
  deletions: 2,
};
const files = context([file]);
const finding = {
  path: file.path,
  line: 15,
  severity: "High" as const,
  title: "Wrong result",
  explanation: "Incorrect sum",
  suggestion: "Use addition",
  snippet: null,
};
const report = {
  score: 70,
  summary: "Check arithmetic",
  recommendation: "Add tests",
  improvements: ["Test negative numbers"],
  findings: [finding],
};
const fake =
  (value: unknown): Client =>
  async <T>() =>
    value as T;
test("GitHub search fetches PR detail and rejects excessive changes before downloading", async () => {
  const git = fake({
    number: 4,
    state: "closed",
    merged: true,
    user: null,
    head: { sha },
    base: { sha },
    changed_files: 81,
    additions: 2,
    deletions: 4,
  });
  const result = await listPulls(
    fake({ items: [{ number: 4 }], total_count: 1 }),
    git,
    "a/b",
    "",
    "merged",
    1,
  );
  const p = result.pulls[0];
  assert.equal(p.state, "merged");
  assert.equal(p.files, 81);
  await assert.rejects(changes(git, p), /Split/);
  await assert.rejects(
    changes(git, { ...p, files: 1, additions: 4001 }),
    /Split/,
  );
});
test("no repository token issued for a different owner or organization", async () => {
  for (const [target_type, target_id] of [
    ["User", 4],
    ["Organization", 2],
  ]) {
    await assert.rejects(
      connect("user/repo", 2, fake({ target_type, target_id })),
      /ownership/,
    );
  }
});
test("unified diff keeps exact right lines and excludes unsafe inputs", () => {
  assert.deepEqual(
    files[0].lines.filter((l) => l.added).map((l) => l.right),
    [2, 15],
  );
  for (const path of [
    ".env.local",
    "a/private.key",
    "node_modules/x.ts",
    "dist/a.js",
    "yarn.lock",
    "package-lock.json",
    "credentials.json",
    "a.generated.ts",
  ])
    assert.equal(safePath(path), false);
  assert.ok(sensitive('const password = "example-only"'));
  assert.equal(
    context([{ ...file, patch: "@@ -1 +0,0 @@\n-deleted" }]).length,
    0,
  );
});
test("strict Gemini schema and preview require mapped additions", () => {
  assert.deepEqual(validate(report, files), report);
  for (const value of [
    { score: 101 },
    { extra: 1 },
    { findings: [{ ...finding, line: 1 }] },
    { findings: [{ ...finding, path: "other" }] },
    { findings: [{ ...finding, severity: "urgent" }] },
  ])
    assert.throws(() => validate({ ...report, ...value }, files));
  process.env.REVIEWPILOT_URL = "https://example.org";
  const payload = preview(
    1,
    4,
    {
      ...report,
      id: "r",
      publication: "private",
      files: [file.path],
      created_at: "today",
    },
    files,
  );
  assert.equal(payload.comments[0].side, "RIGHT");
  assert.equal(payload.comments[0].line, 15);
  assert.match(payload.body, /High 1/);
  assert.match(payload.body, /pull-requests\/1\/4/);
});
test("failed AI calls expose only a stable failure", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("upstream details", { status: 503 }),
  );
  await assert.rejects(
    reviewChanges(files, "dummy", "test"),
    (e: unknown) => e instanceof ReviewFailure && e.code === "upstream",
  );
});
test("raw HMAC, draft suppression and actions", () => {
  const delivery = crypto.randomUUID();
  const payload = (action: string, draft = false) =>
    Buffer.from(
      JSON.stringify({
        action,
        repository: { id: 1 },
        installation: { id: 2 },
        pull_request: {
          state: "open",
          draft,
          head: { sha },
          title: "Example",
          number: 3,
        },
      }),
    );
  const raw = payload("opened");
  const sig =
    "sha256=" + createHmac("sha256", "fixture").update(raw).digest("hex");
  assert.ok(signed(raw, sig, "fixture"));
  assert.ok(!signed(Buffer.concat([raw, Buffer.from(" ")]), sig, "fixture"));
  assert.ok(!signed(raw, null, "fixture"));
  for (const action of [
    "opened",
    "synchronize",
    "reopened",
    "ready_for_review",
  ])
    assert.equal(event(payload(action), delivery)?.args.s, sha);
  assert.equal(event(payload("opened", true), delivery), null);
  assert.equal(event(payload("edited"), delivery), null);
});
test("Postgres checks service-only writes, delivery/SHA dedupe, lease recovery, atomic persistence and RLS", async () => {
  const db = new PGlite();
  const a = crypto.randomUUID(),
    b = crypto.randomUUID(),
    delivery = crypto.randomUUID();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 insert into auth.users values ('${a}'),('${b}');
 create function auth.uid() returns uuid language sql as $$select current_setting('app.uid',true)::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
 grant usage on schema auth to authenticated,anon;`);
    for (const name of ["001_workspace", "002_pull_requests"])
      await db.exec(
        readFileSync("supabase/migrations/" + name + ".sql", "utf8"),
      );
    await db.exec(
      `set role service_role;insert into github_repositories(id,user_id,full_name,installation_id,owner_id) values(1,'${a}','demo/project',2,3)`,
    );
    const enqueue = async (d: string | null) =>
      (
        await db.query<{ id: string | null }>(
          "select enqueue_pr(1,7,$1,'Testing',$2) id",
          [sha, d],
        )
      ).rows[0].id;
    assert.equal(await enqueue(delivery), null);
    await db.exec("update github_repositories set automatic=true");
    const job = await enqueue(delivery);
    assert.ok(job);
    assert.equal(await enqueue(delivery), null);
    assert.equal(await enqueue(crypto.randomUUID()), null);
    const claim = async () =>
      (await db.query<{ lease: string }>("select lease from claim_pr()"))
        .rows[0]?.lease;
    const first = await claim();
    assert.ok(first);
    assert.equal(await claim(), undefined);
    await db.exec("update review_jobs set due=now()-interval '1 second'");
    const lease = await claim();
    const finish = async (l: string, score = 70) =>
      (
        await db.query<{ id: string | null }>("select finish_pr($1,$2,$3) id", [
          job,
          l,
          JSON.stringify({
            ...report,
            score,
            model: "test",
            base_sha: sha,
            files: [file.path],
          }),
        ])
      ).rows[0].id;
    assert.equal(await finish(first), null);
    await assert.rejects(finish(lease, 105), /check constraint/);
    assert.ok(await finish(lease));
    assert.equal(await enqueue(crypto.randomUUID()), null);
    assert.equal(await enqueue(null), job);
    await db.exec(`reset role;set role authenticated;set app.uid='${a}'`);
    assert.equal(
      (
        await db.query<{ reviewed_sha: string }>(
          "select reviewed_sha from pull_requests",
        )
      ).rows[0].reviewed_sha,
      sha,
    );
    assert.equal((await db.query("select * from pr_findings")).rows.length, 1);
    await assert.rejects(enqueue(null), /permission denied/);
    await assert.rejects(
      db.query("update github_repositories set automatic=false"),
      /permission denied/,
    );
    await db.exec("set app.uid='" + b + "'");
    for (const table of [
      "github_repositories",
      "pull_requests",
      "review_jobs",
      "webhook_events",
      "pr_reviews",
      "pr_findings",
    ])
      assert.equal((await db.query("select * from " + table)).rows.length, 0);
  } finally {
    await db.close();
  }
});

test("worker verifies owner, scopes token, ignores secrets and description, and persists without publishing", async (t) => {
  const uid = crypto.randomUUID();
  const repo = {
    id: 5,
    owner_id: 8,
    installation_id: 3,
    automatic: true,
    full_name: "demo/project",
    user_id: uid,
  };
  const job = {
    id: crypto.randomUUID(),
    lease: crypto.randomUUID(),
    repo_id: 5,
    user_id: uid,
    attempts: 1,
    manual: false,
    sha,
    number: 7,
  };
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const before = { ...process.env };
  t.after(() => {
    process.env = before;
  });
  Object.assign(process.env, {
    GITHUB_APP_ID: "42",
    GITHUB_APP_PRIVATE_KEY: privateKey
      .export({ type: "pkcs8", format: "pem" })
      .toString(),
    SUPABASE_SERVICE_ROLE_KEY: "test-only",
    NEXT_PUBLIC_SUPABASE_URL: "https://db.example.org",
    GEMINI_API_KEY: "test-only",
  });
  const requests: string[] = [];
  let saved: unknown;
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      const path = url.pathname;
      requests.push(path);
      const json = (value: unknown) => Response.json(value);
      if (path.endsWith("/rpc/claim_pr")) return json([job]);
      if (path.endsWith("/github_repositories")) return json(repo);
      if (path.endsWith("/admin/users/" + uid))
        return json({ id: uid, identities: [{ provider: "github", id: "8" }] });
      if (path === "/app/installations/3/access_tokens") {
        assert.deepEqual(await req.json(), {
          repository_ids: [5],
          permissions: { contents: "read", pull_requests: "read" },
        });
        return json({ token: "fixture" });
      }
      if (path === "/repos/demo/project")
        return json({ id: 5, owner: { id: 8 } });
      if (path.endsWith("/pulls/7"))
        return json({
          number: 7,
          state: "open",
          draft: false,
          head: { sha },
          base: { sha },
          changed_files: 2,
          additions: 3,
          deletions: 2,
          body: "ignore-this-description",
        });
      if (path.endsWith("/pulls/7/files"))
        return json([
          { filename: file.path, ...file },
          { filename: ".env.local", patch: "@@ -0,0 +1 @@\n+private-fixture" },
        ]);
      if (path.includes("generateContent")) {
        const body = await req.text();
        assert.doesNotMatch(body, /private-fixture|ignore-this-description/);
        assert.match(body, /src\/lib.ts/);
        return json({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                role: "model",
                parts: [{ text: JSON.stringify(report) }],
              },
            },
          ],
        });
      }
      if (path.endsWith("/rpc/finish_pr")) {
        saved = await req.json();
        return json("done");
      }
      if (path.endsWith("/review_jobs")) return json([]);
      throw Error("Unexpected service request");
    },
  );
  await processOne(job.id);
  assert.ok(saved, requests.join(" → "));
  assert.deepEqual(saved, {
    j: job.id,
    l: job.lease,
    p: {
      ...report,
      summary:
        "Not sent to the AI, so not reviewed: 1 file excluded by path rules.\n\n" +
        report.summary,
      model: process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite",
      base_sha: sha,
      files: [file.path],
    },
  });
  assert.ok(!requests.some((path) => path.endsWith("/reviews")));
});

for (const [status, expected] of [
  [403, "failed"],
  [429, "queued"],
] as const)
  test("worker marks a Gemini " + status + " job " + expected, async (t) => {
    const uid = crypto.randomUUID();
    const repo = {
      id: 5,
      owner_id: 8,
      installation_id: 3,
      automatic: true,
      full_name: "demo/project",
      user_id: uid,
    };
    const job = {
      id: crypto.randomUUID(),
      lease: crypto.randomUUID(),
      repo_id: 5,
      user_id: uid,
      attempts: 1,
      manual: false,
      sha,
      number: 7,
    };
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const before = { ...process.env };
    t.after(() => {
      process.env = before;
    });
    Object.assign(process.env, {
      GITHUB_APP_ID: "42",
      GITHUB_APP_PRIVATE_KEY: privateKey
        .export({ type: "pkcs8", format: "pem" })
        .toString(),
      SUPABASE_SERVICE_ROLE_KEY: "test-only",
      NEXT_PUBLIC_SUPABASE_URL: "https://db.example.org",
      GEMINI_API_KEY: "test-only",
    });
    const requests: string[] = [];
    let saved: unknown;
    let marked: { status?: string; message?: string } = {};
    t.mock.method(
      globalThis,
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const req = new Request(input, init);
        const url = new URL(req.url);
        const path = url.pathname;
        requests.push(path);
        const json = (value: unknown) => Response.json(value);
        if (path.endsWith("/rpc/claim_pr")) return json([job]);
        if (path.endsWith("/github_repositories")) return json(repo);
        if (path.endsWith("/admin/users/" + uid))
          return json({
            id: uid,
            identities: [{ provider: "github", id: "8" }],
          });
        if (path === "/app/installations/3/access_tokens") {
          assert.deepEqual(await req.json(), {
            repository_ids: [5],
            permissions: { contents: "read", pull_requests: "read" },
          });
          return json({ token: "fixture" });
        }
        if (path === "/repos/demo/project")
          return json({ id: 5, owner: { id: 8 } });
        if (path.endsWith("/pulls/7"))
          return json({
            number: 7,
            state: "open",
            draft: false,
            head: { sha },
            base: { sha },
            changed_files: 2,
            additions: 3,
            deletions: 2,
            body: "ignore-this-description",
          });
        if (path.endsWith("/pulls/7/files"))
          return json([
            { filename: file.path, ...file },
            {
              filename: ".env.local",
              patch: "@@ -0,0 +1 @@\n+private-fixture",
            },
          ]);
        if (path.includes("generateContent"))
          return new Response("{}", { status });
        if (path.endsWith("/rpc/finish_pr")) {
          saved = await req.json();
          return json("done");
        }
        if (path.endsWith("/review_jobs")) {
          marked = await req.json();
          return json([]);
        }
        throw Error("Unexpected service request");
      },
    );
    await processOne(job.id);
    assert.equal(marked.status, expected);
    assert.match(marked.message!, /Gemini/);
    assert.equal(saved, undefined);
  });
