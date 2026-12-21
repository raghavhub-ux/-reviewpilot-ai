import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

type Check = {
  migration: string;
  object_type: string;
  object_name: string;
  status: "OK" | "MISSING" | "CHECK";
  detail: string;
};

test("schema verification reports missing objects and detects permission drift", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated;
      create role service_role bypassrls;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$select null::uuid$$;
      create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
      grant usage on schema auth to anon, authenticated, service_role;`);

    const sql = readFileSync("supabase/verify_schema.sql", "utf8");
    const inventory = async () => (await db.query<Check>(sql)).rows;
    const empty = await inventory();
    assert.ok(empty.length > 0);
    assert.ok(empty.every((row) => row.status === "MISSING"));

    const migrations = readdirSync("supabase/migrations")
      .filter((file) => /^00[1-5]_.*\.sql$/.test(file))
      .sort();

    for (const file of migrations) {
      await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
      const applied = file.slice(0, 3);
      const rows = await inventory();
      assert.equal(rows.length, empty.length);
      for (const row of rows) {
        assert.equal(
          row.status,
          row.migration <= applied ? "OK" : "MISSING",
          `${file}: ${row.object_name}: ${row.detail}`,
        );
      }
    }

    await db.exec(`alter table public.profiles disable row level security;
      grant execute on function public.claim_pr(uuid) to anon;
      grant select on public.billing_usage to authenticated;
      revoke select on public.rag_jobs from service_role;
      grant update on public.pull_requests to authenticated;
      grant select on public.code_reviews to anon;
      drop policy own_rows on public.user_preferences;
      drop policy own_read on public.pr_reviews;
      create policy own_read on public.pr_reviews for select to authenticated;
      create policy public_override on public.review_context for select to public using (true);`);
    const mismatches = (await inventory()).filter((row) => row.status === "CHECK");
    assert.deepEqual(mismatches.map((row) => row.object_name), [
      "code_reviews",
      "profiles",
      "user_preferences",
      "claim_pr(uuid)",
      "pr_reviews",
      "pull_requests",
      "rag_jobs",
      "review_context",
      "billing_usage",
    ]);

    await db.exec(`drop index if exists public.rag_cleanup_owner;
      create index rag_cleanup_owner on public.rag_cleanup(repo_id, user_id);`);
    const index = async () =>
      (await inventory()).find((row) => row.object_name === "rag_cleanup_owner");
    assert.equal((await index())?.status, "CHECK");
    await db.exec(`drop index public.rag_cleanup_owner;
      create index rag_cleanup_owner on public.rag_cleanup(user_id, repo_id);`);
    assert.equal((await index())?.status, "OK");

    await db.exec(`drop index if exists public.pr_history_page;
      create index pr_history_page on public.pr_reviews(user_id, created_at, id);`);
    const historyIndex = async () =>
      (await inventory()).find((row) => row.object_name === "pr_history_page");
    assert.equal((await historyIndex())?.status, "CHECK");
    await db.exec(`drop index public.pr_history_page;
      create index pr_history_page on public.pr_reviews(user_id, created_at desc, id);`);
    assert.equal((await historyIndex())?.status, "OK");

    const retireTrigger = async () =>
      (await inventory()).find((row) => row.object_name === "rag_jobs.retire");
    assert.equal((await retireTrigger())?.status, "OK");
    await db.exec("alter table public.rag_jobs disable trigger retire");
    assert.equal((await retireTrigger())?.status, "CHECK");
    await db.exec("drop trigger retire on public.rag_jobs");
    assert.equal((await retireTrigger())?.status, "MISSING");
  } finally {
    await db.close();
  }
});
