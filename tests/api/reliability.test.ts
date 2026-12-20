import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { sampleAnalysis, samples } from "./fixtures";

test("metered saves validate owner, kind, lease and expiry, then commit results and usage together", async () => {
  const db = new PGlite();
  const a = crypto.randomUUID(),
    b = crypto.randomUUID();
  const scalar = async <T = string>(sql: string, params: unknown[] = []) =>
    (await db.query<{ value: T }>("select " + sql + " as value", params))
      .rows[0].value;
  const reserve = async (kind: string) =>
    scalar("reserve_billing_usage($1,$2,10,20)", [a, kind]);
  const complete = (ticket: string) =>
    scalar<boolean>(
      "(select completed_at is not null from billing_usage where ticket=$1)",
      [ticket],
    );
  const login = (user: string) =>
    db.exec("reset role;set role authenticated;set app.uid='" + user + "'");
  const server = () => db.exec("reset role;set role service_role");
  const payload = {
    ...samples[0],
    ...sampleAnalysis(samples[0].code),
    model: "fixture",
    file: "example.py",
  };
  const save = (ticket: string, score = 83) =>
    db.query("select * from save_metered_review($1,$2)", [
      JSON.stringify({ ...payload, score }),
      ticket,
    ]);
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;create table auth.users(id uuid primary key);
 insert into auth.users values ('${a}'),('${b}');
 create function auth.uid() returns uuid language sql as $$select current_setting('app.uid',true)::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
 grant usage on schema auth to authenticated,service_role;`);
    for (const migration of [
      "001_workspace",
      "002_pull_requests",
      "003_repository_rag",
      "004_billing",
      "005_review_reliability",
    ])
      await db.exec(
        readFileSync("supabase/migrations/" + migration + ".sql", "utf8"),
      );
    await server();
    const file = await reserve("file"),
      pr = await reserve("pr"),
      expired = await reserve("file");
    await db.query(
      "update billing_usage set started_at=now()-interval '11 minutes' where ticket=$1",
      [expired],
    );
    await login(b);
    await assert.rejects(save(file), /reservation/);
    await assert.rejects(
      db.query("select * from rag_status($1)", [a]),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select finish_metered_pr(null,null,null,null)"),
      /permission denied/,
    );
    await login(a);
    await assert.rejects(save(pr), /reservation/);
    await assert.rejects(save(expired), /reservation/);
    await assert.rejects(save(file, 200), /constraint/);
    await server();
    assert.equal(await complete(file), false);
    await login(a);
    await save(file);
    await assert.rejects(save(file), /reservation/);
    assert.equal(
      (await db.query("select id from code_reviews")).rows.length,
      1,
    );
    await server();
    assert.equal(await complete(file), true);
    await db.query(
      "insert into github_repositories(user_id,id,owner_id,installation_id,full_name) values($1,1,23,45,'a/b')",
      [a],
    );
    await db.query(
      "insert into rag_jobs(user_id,repo_id,index_name,model_version,status,manifest) values($1,1,'test','v1','ready','[]')",
      [a],
    );
    const status = (
      await db.query<{ ready: Record<string, unknown> }>(
        "select * from rag_status($1)",
        [a],
      )
    ).rows[0];
    assert.equal(status.ready.status, "ready");
    assert.ok(!("manifest" in status.ready));
    assert.equal(
      (await db.query("select * from rag_status($1)", [b])).rows.length,
      0,
    );
    const job = await scalar("enqueue_pr(1,7,$1,'test')", ["a".repeat(40)]);
    const lease = (
      await db.query<{ lease: string }>("select lease from claim_pr($1)", [job])
    ).rows[0].lease;
    const finish = (l: string, ticket: string, score = 78) =>
      scalar("finish_metered_pr($1,$2,$3,$4)", [
        job,
        l,
        JSON.stringify({
          model: "test",
          summary: "review",
          score,
          base_sha: "b".repeat(40),
          recommendation: "test",
          findings: [],
          files: [],
          improvements: [],
        }),
        ticket,
      ]);
    assert.equal(await finish(crypto.randomUUID(), pr), null);
    await assert.rejects(finish(lease, file), /reservation/);
    await assert.rejects(finish(lease, pr, 105), /constraint/);
    assert.equal(await complete(pr), false);
    assert.ok(await finish(lease, pr));
    assert.equal(await complete(pr), true);
    assert.equal(await finish(lease, pr), null);
    await login(b);
    for (const table of [
      "code_reviews",
      "review_findings",
      "github_repositories",
      "pr_reviews",
      "review_jobs",
      "pull_requests",
    ])
      assert.equal((await db.query("select * from " + table)).rows.length, 0);
    await assert.rejects(
      db.query("select * from billing_usage"),
      /permission denied/,
    );
    await db.exec("reset role;set role anon");
    await assert.rejects(save(file), /permission denied/);
  } finally {
    await db.close();
  }
});
