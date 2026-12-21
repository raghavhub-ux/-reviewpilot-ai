import { subscription } from "./subscription";
import { providers } from "./providers";
import { work, cleanup } from "@/services/rag/indexer";
import { settings } from "@/services/rag/config";
import { retrieve, persist } from "@/services/rag/retrieve";
import { askGemini, loadAnalytics } from "@/services/analytics";
import { samples, sampleAnalysis } from "../api/fixtures";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { admin } from "@/lib/supabase/admin";
import { start } from "./stack";
import { getUsage, reserveUsage, UsageError } from "@/services/billing/usage";

test("Days 6–8 with Supabase Auth, PostgREST and PostgreSQL", async (t) => {
  const stack = await start(t);
  Object.assign(process.env, {
    BILLING_ENABLED: "true",
    BILLING_FREE_LIMIT: "3",
    BILLING_PRO_LIMIT: "10",
  });
  const { state, transport } = providers(stack);
  t.mock.method(globalThis, "fetch", transport);
  const service = admin();
  async function login() {
    const credentials = {
      email: crypto.randomUUID() + "@example.com",
      password: crypto.randomUUID(),
    };
    const created = await service.auth.admin.createUser({
      ...credentials,
      email_confirm: true,
    });
    assert.ifError(created.error);
    const db = createClient(stack.rest, "local", {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await db.auth.signInWithPassword(credentials);
    assert.ifError(error);
    assert.ok(data.user);
    return { db, user: data.user };
  }
  const a = await login(),
    b = await login();
  assert.equal((await getUsage(a.user.id)).used, 0);
  assert.equal((await getUsage(b.user.id)).used, 0);
  const owner = a.user.id,
    config = settings()!;
  stack.sql(`insert into auth.identities (user_id,provider,provider_id,identity_data,created_at,updated_at)
    values ('${owner}','github','22','{"sub":"22"}',now(),now())`);
  await service
    .from("github_repositories")
    .insert({
      id: 1,
      user_id: owner,
      full_name: "test/project",
      owner_id: 22,
      installation_id: 3,
      rag_pr_enabled: true,
    })
    .throwOnError();
  async function enqueue() {
    const { data: job } = await service
      .from("rag_jobs")
      .insert({
        user_id: owner,
        repo_id: 1,
        index_name: config.PINECONE_INDEX_NAME,
        model_version: config.version,
      })
      .select("id")
      .single()
      .throwOnError();
    return job.id;
  }
  async function index() {
    await work(await enqueue());
    const { data: status } = await service
      .rpc("rag_status", { p_owner: owner })
      .single<{
        latest: { status: string; message: string };
        ready: { chunks: number; reused: number };
      }>()
      .throwOnError();
    assert.equal(
      status.latest.status,
      "ready",
      status.latest.message ?? "Index did not finish",
    );
    return status.ready;
  }
  assert.equal((await index()).chunks, 2);
  assert.equal((await retrieve(b.user.id, 1, "add", [])).status, "unavailable");
  const old = state.sha;
  state.sha = "b".repeat(40);
  state.files.delete("src/old.ts");
  assert.equal((await retrieve(owner, 1, "add", [])).status, "outdated");
  assert.equal((await index()).reused, 1);
  assert.equal(state.embeddings, 2);
  assert.equal(state.namespaces.size, 1);
  assert.equal((await retrieve(owner, 1, "add", [], old)).status, "outdated");
  // Simulate a worker that died after claiming a refresh. An expired lease
  // must be reclaimable and a cancelled refresh must retain the last index.
  const target = await enqueue();
  const claim = () =>
    service
      .rpc("rag_claim", { target })
      .single<{ lease: string }>()
      .throwOnError();
  const initial = await claim();
  await service
    .from("rag_jobs")
    .update({ due: "2000-01-01T00:00:00Z" })
    .eq("id", target)
    .throwOnError();
  const resumed = await claim();
  assert.notEqual(initial.data.lease, resumed.data.lease);
  await service
    .rpc("rag_stop", { u: owner, r: 1, remove_all: false })
    .throwOnError();
  assert.equal(
    (
      await service
        .rpc("rag_checkpoint", {
          j: target,
          l: resumed.data.lease,
          p: { finish: true },
        })
        .throwOnError()
    ).data,
    false,
  );
  const evidence = await retrieve(owner, 1, "add", [], state.sha);
  assert.equal(evidence.status, "used");
  assert.equal(evidence.sources[0].path, "src/add.ts");
  assert.equal(evidence.sources[0].sha, state.sha);
  assert.equal((await getUsage(owner)).used, 0);

  const file = await reserveUsage(owner, "file");
  const payload = {
    ...samples[0],
    ...sampleAnalysis(samples[0].code),
    model: "test",
    file: "github:test/project/main.py",
  };
  const { data: saved } = await a.db
    .rpc("save_metered_review", { payload, p_ticket: file.id })
    .single<{ id: string }>()
    .throwOnError();
  await persist(owner, saved.id, evidence);
  const { data: j } = await service
    .rpc("enqueue_pr", { r: 1, n: 7, s: "c".repeat(40), t: "Test" })
    .throwOnError();
  const { data: job } = await service
    .rpc("claim_pr", { target: j })
    .single<{ lease: string }>()
    .throwOnError();
  const pr = await reserveUsage(owner, "pr");
  const { data: review } = await service
    .rpc("finish_metered_pr", {
      j,
      l: job.lease,
      p_ticket: pr.id,
      p: {
        model: "test",
        base_sha: state.sha,
        score: 78,
        summary: "Review",
        recommendation: "Fix",
        improvements: [],
        files: ["main.py"],
        findings: [
          {
            path: "main.py",
            line: 2,
            title: "Incorrect operator",
            severity: "High",
            explanation: "Subtracts",
            suggestion: "Add",
          },
        ],
      },
    })
    .throwOnError();
  await persist(owner, review, evidence, true);
  const filters = { days: 7, source: "all", repo: "test/project" } as const;
  const report = await loadAnalytics(a, filters);
  assert.equal(report.prUnavailable, false);
  assert.equal(report.current.reviews, 2);
  assert.equal(report.current.score, 70);
  assert.equal(report.current.urgent, 2);
  assert.equal(report.repeatCount, 1);
  assert.equal((await loadAnalytics(b, filters)).current.reviews, 0);
  assert.equal(
    (await b.db.from("review_context").select().throwOnError()).data.length,
    0,
  );
  assert.equal(
    (await a.db.from("review_context").select().throwOnError()).data.length,
    2,
  );
  assert.ok((await b.db.rpc("rag_status", { p_owner: owner })).error);
  assert.ok((await b.db.from("billing_usage").select()).error);
  const tickets = await Promise.allSettled([
    reserveUsage(owner, "insight"),
    reserveUsage(owner, "insight"),
  ]);
  assert.equal(
    tickets.filter((ticket) => ticket.status === "fulfilled").length,
    1,
  );
  for (const ticket of tickets) {
    if (ticket.status === "fulfilled") {
      const advice = await askGemini(
        report,
        "fixture",
        "gemini-test",
        new AbortController().signal,
      );
      assert.equal(advice.observation, "Two reviews.");
      await ticket.value.finish(true);
    } else
      assert.ok(
        ticket.reason instanceof UsageError && ticket.reason.status === 429,
      );
  }
  assert.deepEqual((await getUsage(owner)).breakdown, {
    file: 1,
    pr: 1,
    insight: 1,
  });
  assert.equal((await getUsage(b.user.id)).used, 0);
  await subscription(t, owner);
  await service
    .rpc("rag_stop", { u: owner, r: 1, remove_all: true })
    .throwOnError();
  await cleanup(config);
  assert.equal(state.namespaces.size, 0);
  assert.equal(
    (await a.db.from("review_context").select().throwOnError()).data.length,
    2,
  );
});
