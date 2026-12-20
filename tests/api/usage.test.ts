import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import {
  billingEnabled,
  getUsage,
  reserveUsage,
  usageLimits,
  UsageError,
  type Usage,
} from "../../src/services/billing/usage";

test("billing SQL restricts access, serializes reservations and handles replay and expiration", async () => {
  const db = new PGlite();
  const a = crypto.randomUUID(),
    b = crypto.randomUUID();
  const one = async <T>(expr: string, params: unknown[] = []) =>
    (await db.query<{ value: T }>("select " + expr + " as value", params))
      .rows[0].value;
  const reserve = (user: string, kind: string) =>
    one<string | null>("reserve_billing_usage($1,$2,2,4)", [user, kind]);
  const finish = (user: string, ticket: string | null, success: boolean) =>
    one<boolean>("finish_billing_usage($1,$2,$3)", [user, ticket, success]);
  const snapshot = (user: string) =>
    one<Usage>("billing_snapshot($1,2,4)", [user]);
  const update = (
    event: string,
    time: number,
    status: string,
    sub = "sub_a",
    customer = "cus_a",
    days = 1,
    cancel = false,
  ) =>
    one<string>(
      "apply_billing_event($1,$2,$3,$4,$5,now()+make_interval(days=>$6),$7)",
      [event, time, customer, sub, status, days, cancel],
    );
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
      create schema auth;create table auth.users(id uuid primary key);
      insert into auth.users values ('${a}'),('${b}');
      set timezone to 'Asia/Kolkata';`);
    await db.exec(readFileSync("supabase/migrations/004_billing.sql", "utf8"));
    for (const role of ["anon", "authenticated"]) {
      await db.exec("reset role;set role " + role);
      for (const table of [
        "billing_accounts",
        "billing_usage",
        "billing_events",
      ]) {
        await assert.rejects(
          db.query("select * from " + table),
          /permission denied/,
        );
        await assert.rejects(
          db.query("delete from " + table),
          /permission denied/,
        );
      }
      await assert.rejects(snapshot(a), /permission denied/);
      await assert.rejects(reserve(a, "file"), /permission denied/);
      await assert.rejects(
        finish(a, crypto.randomUUID(), true),
        /permission denied/,
      );
      await assert.rejects(update("x", 1, "active"), /permission denied/);
    }
    await db.exec("reset role;set role service_role");
    const first = await snapshot(a);
    assert.equal(first.plan, "free");
    assert.equal(first.used, 0);
    assert.ok(
      new Date(first.periodStart).toISOString().endsWith("-01T00:00:00.000Z"),
    );
    assert.ok(
      new Date(first.periodEnd).toISOString().endsWith("-01T00:00:00.000Z"),
    );
    const [file, pr, insight] = await Promise.all([
      reserve(a, "file"),
      reserve(a, "pr"),
      reserve(a, "insight"),
    ]);
    assert.ok(file && pr);
    assert.equal(insight, null);
    assert.equal((await snapshot(a)).pending, 2);
    assert.equal(await finish(b, file, true), false);
    assert.equal(await finish(a, file, true), true);
    assert.equal(await finish(a, file, true), true);
    await finish(a, file, false);
    await finish(a, pr, false);
    const stale = await reserve(a, "insight");
    await db.query(
      "update billing_usage set started_at=now()-interval '11 minutes' where ticket=$1",
      [stale],
    );
    assert.equal((await snapshot(a)).pending, 0);
    assert.equal(await finish(a, stale, true), false);
    const final = await reserve(a, "insight");
    assert.ok(final);
    await finish(a, final, true);
    assert.equal(await reserve(a, "pr"), null);
    assert.deepEqual((await snapshot(a)).breakdown, {
      file: 1,
      pr: 0,
      insight: 1,
    });
    const second = await reserve(b, "pr");
    assert.ok(second);
    await finish(b, second, true);
    assert.deepEqual((await snapshot(b)).breakdown, {
      file: 0,
      pr: 1,
      insight: 0,
    });
    await db.query(
      "update billing_usage set started_at=now()-interval '2 months' where user_id=$1",
      [b],
    );
    assert.equal((await snapshot(b)).used, 0);
    assert.equal((await snapshot(a)).used, 2);
    await assert.rejects(
      update("e1", 10, "active"),
      /Unknown billing customer/,
    );
    await db.query(
      "update billing_accounts set stripe_customer_id='cus_a' where user_id=$1",
      [a],
    );
    assert.equal(await update("e1", 10, "active"), "applied");
    assert.equal(await update("e1", 10, "past_due"), "duplicate");
    assert.equal(await update("e0", 9, "canceled"), "stale");
    assert.equal(
      await update("old", 11, "canceled", "sub_previous"),
      "ignored",
    );
    assert.equal((await snapshot(a)).plan, "pro");
    assert.equal((await snapshot(a)).limit, 4);
    assert.equal((await snapshot(b)).plan, "free");
    assert.equal(
      await update("e2", 11, "trialing", "sub_a", "cus_a", 1, true),
      "applied",
    );
    assert.equal((await snapshot(a)).plan, "pro");
    const pro = await reserve(a, "pr");
    assert.ok(pro);
    await finish(a, pro, true);
    assert.equal((await snapshot(a)).used, 3);
    await update("expired", 12, "active", "sub_a", "cus_a", -1);
    assert.equal((await snapshot(a)).plan, "free");
    for (const status of [
      "past_due",
      "unpaid",
      "paused",
      "incomplete",
      "canceled",
    ]) {
      assert.equal(await update(status, 13, status), "applied");
      assert.equal((await snapshot(a)).plan, "free");
      assert.equal(await reserve(a, "file"), null);
    }
    assert.equal(await update("late", 13, "active"), "ignored");
    assert.equal(await update("new", 14, "active", "sub_b"), "applied");
    assert.equal((await snapshot(a)).plan, "pro");
    assert.equal(
      await update("out_of_order", 15, "canceled", "sub_a"),
      "ignored",
    );
    assert.equal((await snapshot(a)).plan, "pro");
  } finally {
    await db.close();
  }
});

test("metering is opt-in, validates limits and blocks unconfirmed reservations", async (t) => {
  const prior = { ...process.env };
  const user = crypto.randomUUID(),
    ticket = crypto.randomUUID();
  const unavailable = (e: unknown) =>
    e instanceof UsageError && e.status === 503;
  try {
    delete process.env.BILLING_ENABLED;
    delete process.env.BILLING_FREE_LIMIT;
    delete process.env.BILLING_PRO_LIMIT;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    assert.equal(billingEnabled(), false);
    assert.deepEqual(usageLimits(), { free: 20, pro: 500 });
    await (await reserveUsage(user, "pr")).finish(true);
    process.env.BILLING_ENABLED = "typo";
    await assert.rejects(reserveUsage(user, "pr"), unavailable);
    process.env.BILLING_ENABLED = "true";
    await assert.rejects(reserveUsage(user, "file"), unavailable);
    process.env.BILLING_FREE_LIMIT = "0";
    assert.throws(usageLimits, unavailable);
    process.env.BILLING_FREE_LIMIT = "21";
    process.env.BILLING_PRO_LIMIT = "20";
    assert.throws(usageLimits, unavailable);
    process.env.BILLING_PRO_LIMIT = "500";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-only";
    process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:3201";
    let reply: unknown = null;
    const requests: { url: string; args: Record<string, unknown> }[] = [];
    t.mock.method(
      globalThis,
      "fetch",
      async (input: RequestInfo | URL, init?: RequestInit) => {
        requests.push({
          url: String(input),
          args: JSON.parse(String(init?.body)),
        });
        return Response.json(reply);
      },
    );
    await assert.rejects(
      reserveUsage(user, "file"),
      (e) => e instanceof UsageError && e.status === 429,
    );
    reply = "invalid ticket";
    await assert.rejects(reserveUsage(user, "file"), unavailable);
    reply = ticket;
    const reservation = await reserveUsage(user, "insight");
    assert.deepEqual(requests.at(-1)?.args, {
      p_user_id: user,
      p_kind: "insight",
      p_free_limit: 21,
      p_pro_limit: 500,
    });
    reply = true;
    await reservation.finish(false);
    assert.deepEqual(requests.at(-1)?.args, {
      p_user_id: user,
      p_ticket: ticket,
      p_success: false,
    });
    assert.ok(requests.at(-1)?.url.endsWith("/rpc/finish_billing_usage"));
    await assert.rejects(getUsage(user), unavailable);
    reply = {
      plan: "free",
      limit: 21,
      used: 1,
      pending: 1,
      breakdown: { pr: 1, file: 0, insight: 0 },
      periodStart: "2026-01-01T05:30:00+05:30",
      periodEnd: "2026-02-01T05:30:00+05:30",
    };
    assert.deepEqual(await getUsage(user), reply);
  } finally {
    process.env = prior;
  }
});
