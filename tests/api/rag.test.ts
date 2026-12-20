import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { generateKeyPairSync } from "node:crypto";
import { settings, retry, free } from "../../src/services/rag/config";
import {
  chunkCode,
  safeText,
  sourcePath,
  hash,
} from "../../src/services/rag/chunks";
import {
  namespace,
  pinecone,
  embed,
  vector,
} from "../../src/services/rag/providers";
import { prepareFile } from "../../src/services/rag/indexer";
import { manifest } from "../../src/services/rag/github";
import {
  select,
  retrieve,
  promptSources,
  persist,
} from "../../src/services/rag/retrieve";
import { extract } from "../../src/services/rag/citations";
import { geminiEngine, reviewChanges } from "../../src/services/gemini";
import { sampleAnalysis, samples } from "./fixtures";
import type { Client } from "../../src/services/pr/github";
const env = {
  ...process.env,
  RAG_ENABLED: "true",
  GEMINI_API_KEY: "fixture",
  PINECONE_API_KEY: "fixture",
  PINECONE_INDEX_NAME: "example",
  EMBEDDING_DIMENSION: "128",
  RAG_BATCH_SIZE: "2",
};
const c = settings(env)!;
const sha = "a".repeat(40),
  user = crypto.randomUUID();
const scope = {
  id: crypto.randomUUID(),
  repo_id: 1,
  user_id: user,
  commit_sha: sha,
  model_version: c.version,
};
const path = "src/add.ts",
  code = "export function add(a:number,b:number){ return a+b }";
const chunks = chunkCode(path, code, c.version, 4);
const values = Array.from({ length: 128 }, (_, i) => i / 128);
const match = { id: chunks[0].id, path, score: 0.85 };
const evidence = () =>
  select(c, "test/project", sha, [match], chunks, "add", []);
test("all eight languages preserve lines, stable IDs and overlap under bounded fallback", () => {
  for (const ext of ["ts", "js", "java", "py", "c", "cpp", "rs", "go"]) {
    const lines = Array.from({ length: 151 }, (_, i) =>
      i === 16 ? "class Widget {" : "line " + i,
    );
    const args = ["lib." + ext, lines.join("\r\n"), c.version, 4] as const;
    const split = chunkCode(...args);
    assert.deepEqual(split, chunkCode(...args));
    assert.equal(split[1].start, 17);
    assert.equal(split[2].start, split[1].end - 3);
    assert.equal(split.at(-1)?.end, 151);
    for (const chunk of split)
      assert.equal(
        chunk.text,
        lines.slice(chunk.start - 1, chunk.end).join("\n"),
      );
  }
});
test("source filter, nested ignore rules, symlinks and byte limits", async () => {
  for (const p of [
    ".env",
    "a.key",
    "generated.ts",
    "dist/pack.ts",
    "node_modules/a/a.ts",
    "src/.git/foo.js",
    "auth.min.js",
    "secret.py",
    "fixtures/test.pem",
  ])
    assert.equal(sourcePath(p), false);
  for (const text of [
    "foo\0bar",
    "password = 'sample-only'",
    "// auto-generated",
  ])
    assert.equal(safeText(text), false);
  const rules = "ignore.ts";
  const git: Client = async <T>(p: string) =>
    (p.startsWith("/commits")
      ? [{ sha, commit: { tree: { sha } } }]
      : p.startsWith("/git/trees")
        ? {
            truncated: false,
            tree: [
              "src/.gitignore",
              "src/ignore.ts",
              "src/keep.ts",
              "link.py",
              "huge.ts",
            ].map((path) => ({
              sha,
              path,
              mode: path === "link.py" ? "120000" : "100644",
              size: path === "huge.ts" ? 50000 : rules.length,
              type: "blob",
            })),
          }
        : {
            sha,
            encoding: "base64",
            content: Buffer.from(rules).toString("base64"),
          }) as T;
  assert.deepEqual(
    (await manifest(git, c)).manifest.map((x) => x.path),
    ["src/keep.ts"],
  );
  await assert.rejects(manifest(git, { ...c, RAG_MAX_BYTES: 1 }), /exceeds/);
});
test("model keys, dimensions, version, bounded backoff and vector checks", async () => {
  assert.equal(settings({ ...env, PINECONE_API_KEY: "" }), null);
  assert.equal(settings({ ...env, EMBEDDING_DIMENSION: "10" }), null);
  assert.notEqual(
    settings({ ...env, EMBEDDING_DIMENSION: "768" })?.version,
    c.version,
  );
  for (const x of [[0, 0], [1], [1, NaN]]) assert.throws(() => vector(x, 2));
  let tries = 0;
  await assert.rejects(
    retry(
      async () => {
        tries++;
        throw { status: 429 };
      },
      async () => {},
    ),
  );
  assert.equal(tries, 3);
});
test("Gemini SDK batches independent embeddings and enforces input bounds", async (t) => {
  const sizes: number[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const r = new Request(input, init);
      assert.match(r.url, /gemini-embedding-2:batchEmbedContents/);
      const req = await r.json();
      sizes.push(req.requests.length);
      assert.equal(req.requests[0].outputDimensionality, 128);
      return Response.json({
        embeddings: req.requests.map(() => ({ values })),
      });
    },
  );
  assert.deepEqual(await embed(c, ["a", "b", "c"]), [values, values, values]);
  assert.deepEqual(sizes, [2, 1]);
  await assert.rejects(embed(c, ["x".repeat(6001)]), /byte limit/);
});
test("Pinecone SDK enforces dimension, namespace, metadata and scoped deletion", async (t) => {
  const ns = namespace(scope);
  assert.notEqual(ns, namespace({ ...scope, user_id: "different" }));
  assert.notEqual(ns, namespace({ ...scope, repo_id: 2 }));
  let metadata: Record<string, string> = {},
    deleted = false,
    dim = 128;
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init),
        url = new URL(req.url);
      if (url.pathname === "/indexes/example")
        return Response.json({
          name: "example",
          host: "test.svc.pinecone.io",
          schema: {
            fields: {
              _values: {
                type: "dense_vector",
                dimension: dim,
                metric: "cosine",
              },
            },
          },
          status: { ready: true, state: "Ready" },
          spec: { serverless: { cloud: "aws", region: "us-east-1" } },
        });
      if (url.pathname.endsWith("/fetch")) {
        assert.equal(url.searchParams.get("namespace"), ns);
        return Response.json({
          namespace: ns,
          vectors: { [match.id]: { id: match.id, values } },
        });
      }
      const body = await req.json();
      assert.equal(body.namespace, ns);
      if (url.pathname.endsWith("/upsert")) {
        metadata = body.vectors[0].metadata;
        assert.equal(metadata.commit, sha);
        assert.ok(!Object.hasOwn(metadata, "text"));
        return Response.json({ upsertedCount: 1 });
      }
      if (url.pathname.endsWith("/query")) {
        assert.equal(body.filter.repo.$eq, "1");
        return Response.json({
          matches: [
            { ...match, metadata },
            { ...match, metadata: { ...metadata, repo: "2" } },
          ],
          namespace: ns,
        });
      }
      if (url.pathname.endsWith("/delete")) {
        deleted = body.deleteAll;
        return Response.json({});
      }
      throw Error(url.pathname);
    },
  );
  const provider = pinecone(c),
    store = await provider.open();
  await store.write(scope, chunks, [values]);
  assert.deepEqual(await store.read(scope, [match.id]), [values]);
  assert.deepEqual(await store.search(scope, values), [match]);
  await provider.clear(scope);
  assert.equal(deleted, true);
  dim = 256;
  await assert.rejects(provider.open(), /cosine/);
});
test("incremental refresh copies unchanged vectors and embeds edited and renamed files", async (t) => {
  let reads = 0,
    writes = 0,
    loads = 0;
  const store = {
    read: async () => {
      reads++;
      return [values];
    },
    write: async () => {
      writes++;
    },
    search: async () => [],
  };
  const stored = { chunks, blob_sha: sha, content_hash: hash(code) };
  const load = async () => {
    loads++;
    return code + " // update";
  };
  const file = { sha, path, size: 100 };
  const next = { ...scope, id: crypto.randomUUID() };
  const reused = await prepareFile(
    c,
    next,
    file,
    scope,
    stored,
    load,
    store,
    free,
  );
  assert.equal(reused.reused, 1);
  assert.equal(loads, 0);
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ embeddings: [{ values }] }),
  );
  const updated = await prepareFile(
    c,
    next,
    { ...file, sha: "b".repeat(40) },
    scope,
    stored,
    load,
    store,
    free,
  );
  const renamed = await prepareFile(
    c,
    next,
    { ...file, path: "src/other.ts" },
    scope,
    null,
    load,
    store,
    free,
  );
  assert.notEqual(updated.chunks[0].id, renamed.chunks[0].id);
  assert.equal(reads, 1);
  assert.equal(writes, 3);
  assert.equal(loads, 2);
});
test("budget, threshold, excluded files, rejected fake citations and duplicates", () => {
  assert.equal(
    select(c, "a/b", sha, [match, match], chunks, "add", []).sources.length,
    1,
  );
  assert.equal(
    select(c, "a/b", sha, [match], chunks, "add", [path]).status,
    "empty",
  );
  assert.equal(
    select(c, "a/b", sha, [{ ...match, score: 0.1 }], chunks, "add", []).sources
      .length,
    0,
  );
  const bytes = Buffer.byteLength(JSON.stringify(promptSources(evidence())));
  assert.equal(
    select(
      { ...c, RAG_CONTEXT_BYTES: bytes - 1 },
      "a/b",
      sha,
      [match],
      chunks,
      "add",
      [],
    ).status,
    "empty",
  );
  assert.throws(
    () =>
      extract(
        { findings: [{ title: "invented", sourceIds: ["S2"] }] },
        evidence(),
      ),
    /Unknown/,
  );
});
test("Gemini file and PR adapters bind real citations without changing review contracts", async (t) => {
  const e = evidence(),
    local = sampleAnalysis(samples[0].code);
  const pr = {
    score: 85,
    summary: "Test",
    improvements: [],
    recommendation: "Check math",
    findings: [
      {
        line: 3,
        path: "main.py",
        title: "PR math",
        severity: "High",
        suggestion: "Fix it",
        explanation: "Math",
        snippet: null,
      },
    ],
  };
  let attempt = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = await new Request(input, init).json();
      assert.match(req.contents[0].parts[0].text, /repositoryContext/);
      assert.match(JSON.stringify(req.generationConfig), /sourceIds/);
      const data = attempt++ ? pr : local;
      const result = {
        ...data,
        findings: data.findings.map((f) => ({ ...f, sourceIds: ["S1"] })),
      };
      return Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              role: "model",
              parts: [{ text: JSON.stringify(result) }],
            },
          },
        ],
      });
    },
  );
  assert.deepEqual(
    await geminiEngine("fixture", "model", e).review(
      samples[0],
      new AbortController().signal,
    ),
    local,
  );
  assert.deepEqual(
    await reviewChanges(
      [{ path: "main.py", lines: [{ text: "+x", right: 3, added: true }] }],
      "fixture",
      "model",
      e,
    ),
    pr,
  );
  assert.deepEqual(e.sources[0].findings, ["Incorrect operator", "PR math"]);
});
test("revoked or foreign GitHub ownership and disabled retrieval fall back before embedding", async (t) => {
  const before = { ...process.env };
  t.after(() => {
    process.env = before;
  });
  process.env.RAG_ENABLED = "false";
  assert.equal((await retrieve(user, 1, "add", [])).status, "unavailable");
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  Object.assign(process.env, env, {
    SUPABASE_SERVICE_ROLE_KEY: "fixture",
    NEXT_PUBLIC_SUPABASE_URL: "https://db.example.org",
    GITHUB_APP_ID: "4",
    GITHUB_APP_PRIVATE_KEY: privateKey
      .export({ type: "pkcs8", format: "pem" })
      .toString(),
  });
  const calls: string[] = [];
  let owner = 100;
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(new Request(input, init).url);
      calls.push(url.pathname);
      if (url.pathname.endsWith("/github_repositories")) {
        assert.equal(url.searchParams.get("user_id"), "eq." + user);
        return Response.json({
          id: 1,
          owner_id: 101,
          installation_id: 3,
          full_name: "a/b",
        });
      }
      if (url.pathname.includes("/admin/users/"))
        return Response.json({
          id: user,
          identities: [{ provider: "github", id: String(owner) }],
        });
      if (url.pathname.endsWith("/rag_jobs")) return Response.json(scope);
      return Response.json({}, { status: 403 });
    },
  );
  assert.equal((await retrieve(user, 1, "add", [])).status, "unavailable");
  assert.equal(calls.length, 2);
  owner = 101;
  assert.equal((await retrieve(user, 1, "add", [])).status, "unavailable");
  assert.equal(calls.at(-1), "/app/installations/3/access_tokens");
});
test("Postgres leases, budgets, last-good generation, cleanup outbox and RLS", async () => {
  const db = new PGlite();
  const other = crypto.randomUUID();
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 insert into auth.users values ('${user}'),('${other}');
 create function auth.uid() returns uuid language sql as $$select current_setting('app.uid',true)::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
 grant usage on schema auth to authenticated,anon;`);
    for (const name of [
      "001_workspace",
      "002_pull_requests",
      "003_repository_rag",
    ])
      await db.exec(
        readFileSync("supabase/migrations/" + name + ".sql", "utf8"),
      );
    await db.exec(
      `set role service_role;insert into github_repositories(id,user_id,full_name,installation_id,owner_id) values(1,'${user}','demo/project',2,3)`,
    );
    const queue = () =>
      db.query(
        "insert into rag_jobs(user_id,repo_id,index_name,model_version) values($1,1,'example','v1')",
        [user],
      );
    const claim = async () =>
      (
        await db.query<{ id: string; lease: string }>(
          "select id,lease from rag_claim()",
        )
      ).rows[0];
    const checkpoint = async (job: { id: string; lease: string }, p: unknown) =>
      (
        await db.query<{ ok: boolean }>("select rag_checkpoint($1,$2,$3) ok", [
          job.id,
          job.lease,
          JSON.stringify(p),
        ])
      ).rows[0].ok;
    const build = async () => {
      await queue();
      await assert.rejects(queue(), /unique/);
      const first = await claim();
      assert.equal(await claim(), undefined);
      const charge = async () =>
        (
          await db.query<{ ok: boolean }>("select rag_charge($1,$2,1,2,1) ok", [
            first.id,
            first.lease,
          ])
        ).rows[0].ok;
      assert.equal(await charge(), true);
      assert.equal(await charge(), false);
      assert.ok(await checkpoint(first, { manifest: [{ path }], sha }));
      assert.ok(!(await checkpoint(first, { finish: true })));
      assert.ok(
        await checkpoint(await claim(), {
          path,
          blob: sha,
          hash: hash(code),
          chunks,
          reused: 0,
        }),
      );
      assert.ok(await checkpoint(await claim(), { finish: true }));
      return first.id;
    };
    const first = await build();
    await queue();
    const failed = await claim();
    await db.query("update rag_jobs set status='failed' where id=$1", [
      failed.id,
    ]);
    assert.equal(
      (
        await db.query<{ id: string }>(
          "select id from rag_jobs where status='ready'",
        )
      ).rows[0].id,
      first,
    );
    const second = await build();
    assert.notEqual(first, second);
    assert.equal((await db.query("select * from rag_cleanup")).rows.length, 2);
    await queue();
    const cancelled = await claim();
    await db.query("select rag_stop($1,1,false)", [user]);
    assert.equal(await checkpoint(cancelled, { finish: true }), false);
    const rid = crypto.randomUUID();
    await db.exec(`reset role;insert into code_reviews(id,user_id,filename,language,original_code,improved_code,model,summary,score) values('${rid}','${user}','a.ts','typescript','a','b','demo','review',5);
 insert into review_context(user_id,review_id,status) values('${user}','${rid}','empty');
 set role authenticated;set app.uid='${user}'`);
    assert.equal(
      (await db.query("select * from review_context")).rows.length,
      1,
    );
    await db.exec("set app.uid='" + other + "'");
    assert.equal(
      (await db.query("select * from review_context")).rows.length,
      0,
    );
    for (const name of ["rag_files", "rag_jobs", "rag_cleanup"])
      await assert.rejects(
        db.query("select * from " + name),
        /permission denied/,
      );
    await assert.rejects(claim(), /permission denied/);
    await db.exec("reset role;set role service_role");
    await db.query("select rag_stop($1,1,true)", [user]);
    assert.equal((await db.query("select * from rag_files")).rows.length, 0);
    assert.equal((await db.query("select * from rag_cleanup")).rows.length, 4);
  } finally {
    await db.close();
  }
});
test("authorized retrieval pins GitHub revision, hydrates owned chunks and persists the review snapshot", async (t) => {
  const before = { ...process.env };
  t.after(() => {
    process.env = before;
  });
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  Object.assign(process.env, env, {
    SUPABASE_SERVICE_ROLE_KEY: "fixture",
    NEXT_PUBLIC_SUPABASE_URL: "https://db.example.org",
    GITHUB_APP_ID: "4",
    GITHUB_APP_PRIVATE_KEY: privateKey
      .export({ type: "pkcs8", format: "pem" })
      .toString(),
  });
  const review = crypto.randomUUID();
  let saved,
    searches = 0;
  const repo = {
    id: 1,
    owner_id: 22,
    installation_id: 3,
    full_name: "test/project",
    rag_pr_enabled: true,
  };
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url),
        path = url.pathname,
        param = (key: string) => url.searchParams.get(key);
      if (path.endsWith("/github_repositories")) return Response.json(repo);
      if (path.includes("/admin/users/"))
        return Response.json({
          id: user,
          identities: [{ provider: "github", id: "22" }],
        });
      if (path.endsWith("/rag_jobs"))
        return Response.json(param("id") ? [{ id: scope.id }] : scope);
      if (path.endsWith("/access_tokens"))
        return Response.json({ token: "unit-test" });
      if (path.endsWith("/test/project"))
        return Response.json({ id: 1, owner: { id: 22 } });
      if (path.endsWith("/commits")) return Response.json([{ sha }]);
      if (path.endsWith("/indexes/example"))
        return Response.json({
          name: "example",
          host: "test.svc.pinecone.io",
          schema: {
            fields: {
              _values: {
                type: "dense_vector",
                dimension: 128,
                metric: "cosine",
              },
            },
          },
          status: { ready: true, state: "Ready" },
          spec: { serverless: { cloud: "aws", region: "us-east-1" } },
        });
      if (path.endsWith(":batchEmbedContents"))
        return Response.json({ embeddings: [{ values }] });
      if (path.endsWith("/query")) {
        searches++;
        const body = await request.json();
        assert.equal(body.namespace, namespace(scope));
        const metadata = {
          tenant: hash(user),
          repo: "1",
          generation: scope.id,
          commit: sha,
          version: c.version,
          path: match.path,
          text: "wrong content",
        };
        return Response.json({
          matches: [{ ...match, metadata }],
          namespace: namespace(scope),
        });
      }
      if (path.endsWith("/rag_files")) {
        assert.equal(param("job_id"), "eq." + scope.id);
        assert.equal(param("user_id"), "eq." + user);
        assert.equal(param("repo_id"), "eq.1");
        return Response.json([{ chunks }]);
      }
      if (path.endsWith("/review_context")) {
        saved = await request.json();
        return new Response(null, { status: 201 });
      }
      throw Error(path);
    },
  );
  const query = "add(1,2)";
  assert.equal(
    (await retrieve(user, 1, query, [], "b".repeat(40))).status,
    "outdated",
  );
  assert.equal(
    (await retrieve(user, 1, query, [], undefined, "github:other/repo/main.ts"))
      .status,
    "unavailable",
  );
  assert.equal(searches, 0);
  const e = await retrieve(
    user,
    1,
    query,
    [],
    undefined,
    "github:test/project/main.ts",
  );
  assert.deepEqual(e, evidence());
  assert.deepEqual(await retrieve(user, 1, query, ["main.ts"], sha), e);
  assert.equal(searches, 2);
  await persist(user, review, e);
  assert.deepEqual(saved, { user_id: user, review_id: review, ...e });
});
