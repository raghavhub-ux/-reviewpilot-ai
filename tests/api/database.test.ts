import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { sampleAnalysis, samples } from "./fixtures";
test("Postgres migration: owner policies, statistics, atomic saves and cascading deletes", async () => {
  const db = new PGlite();
  try {
    const a = crypto.randomUUID(),
      b = crypto.randomUUID();
    await db.exec(`create role anon; create role authenticated;
 create schema auth; create table auth.users(id uuid primary key);
 insert into auth.users values ('${a}'),('${b}');
 create function auth.uid() returns uuid language sql as $$ select current_setting('app.uid',true)::uuid $$;
 create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
 grant usage on schema auth to authenticated,anon;`);
    await db.exec(
      readFileSync("supabase/migrations/001_workspace.sql", "utf8"),
    );
    await db.exec("set role anon");
    await assert.rejects(
      db.query("select * from public.code_reviews"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("select public.ensure_workspace()"),
      /permission denied/,
    );
    const login = async (id: string) =>
      db.exec(
        `reset role; set role authenticated; set app.uid='${id}';select public.ensure_workspace();`,
      );
    const tables = [
      "profiles",
      "user_preferences",
      "code_reviews",
      "review_findings",
    ];
    await login(a);
    const sample = samples[0];
    const payload = {
      ...sample,
      ...sampleAnalysis(sample.code),
      file: "sum.py",
      model: "gemini-test",
      user_id: b,
    };
    const save = (value: unknown) =>
      db.query<{ id: string }>("select * from public.save_review($1::jsonb)", [
        JSON.stringify(value),
      ]);
    const id = (await save(payload)).rows[0].id;
    await assert.rejects(
      save({
        ...payload,
        findings: [{ ...payload.findings[0], severity: "bad" }],
      }),
      /check constraint/,
    );
    assert.deepEqual(
      (
        await db.query(
          "select user_id,original_code,improved_code,score from code_reviews",
        )
      ).rows,
      [
        {
          user_id: a,
          original_code: sample.code,
          improved_code: payload.improvedCode,
          score: 62,
        },
      ],
    );
    assert.deepEqual(
      (await db.query("select severity,fix from review_findings")).rows,
      [{ severity: "High", fix: payload.findings[0].fix }],
    );
    await db.exec(
      "update profiles set display_name='Khush';update user_preferences set wrap=false",
    );
    await login(b);
    for (const t of tables) {
      const where = " where user_id='" + a + "'";
      for (const sql of [
        "select * from " + t + where,
        "update " + t + " set updated_at=now()" + where + " returning *",
        "delete from " + t + where + " returning *",
      ])
        assert.deepEqual((await db.query(sql)).rows, []);
    }
    await assert.rejects(
      db.query(
        "insert into review_findings(review_id,position,severity,title,detail,fix) values($1,2,'Low','x','x','x')",
        [id],
      ),
      /foreign key/,
    );
    await assert.rejects(
      db.query("update user_preferences set user_id=$1", [a]),
      /row-level security/,
    );
    await save(payload);
    await login(a);
    assert.deepEqual(
      (
        await db.query(
          "select display_name,wrap from profiles join user_preferences using(user_id)",
        )
      ).rows,
      [{ display_name: "Khush", wrap: false }],
    );
    assert.deepEqual(
      (
        await db.query(
          "select count(*)::int as total,avg(score)::int as average from code_reviews",
        )
      ).rows,
      [{ total: 1, average: 62 }],
    );
    await db.exec("delete from code_reviews");
    assert.deepEqual(
      (await db.query("select * from review_findings")).rows,
      [],
    );
    await login(b);
    assert.equal(
      (await db.query("select * from review_findings")).rows.length,
      1,
    );
  } finally {
    await db.close();
  }
});
