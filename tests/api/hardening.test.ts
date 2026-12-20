import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  localRequest,
  rawBody,
  rollingLimit,
  workerAuthorized,
} from "../../src/services/http";
import { config } from "../../src/lib/supabase/config";
import { reviewHandlers } from "../../src/services/review-handler";
import { POST as webhook } from "../../src/app/api/github/webhook/route";
import { samples, sampleAnalysis } from "./fixtures";
import { stripeSetup } from "../../src/services/billing/stripe";
import { POST as stripeHook } from "../../src/app/api/billing/webhook/route";
import { githubHandler } from "../../src/services/github";
const root = "https://workspace.example";
const post = (
  body: string,
  headers: Record<string, string> = {},
  signal?: AbortSignal,
) =>
  new Request(root + "/api/review", {
    method: "POST",
    headers: { "content-type": "application/json", origin: root, ...headers },
    body,
    signal,
  });
test("origin validation pins the configured scheme and denies sibling sites and absent worker credentials", () => {
  process.env.REVIEWPILOT_URL = root;
  assert.ok(localRequest(post("{}")));
  assert.equal(
    localRequest(post("{}", { origin: "http://workspace.example" })),
    false,
  );
  assert.equal(
    localRequest(post("{}", { "sec-fetch-site": "same-site" })),
    false,
  );
  assert.equal(localRequest(new Request(root), true), false);
  assert.equal(workerAuthorized(post("{}"), undefined), false);
  assert.equal(
    workerAuthorized(post("{}", { authorization: "Bearer nope" }), "test"),
    false,
  );
  assert.ok(
    workerAuthorized(post("{}", { authorization: "Bearer test" }), "test"),
  );
});
test("Supabase rejects non-origin URLs and server keys and secures cookies using the app origin", () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example/auth";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_fixture";
  process.env.REVIEWPILOT_URL = root;
  assert.equal(config(), null);
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example";
  assert.equal(config()?.cookieOptions.secure, true);
  assert.equal(config()?.cookieOptions.sameSite, "lax");
  process.env.REVIEWPILOT_URL = "http://localhost:3000";
  assert.equal(config()?.cookieOptions.secure, false);
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "server-only";
  assert.equal(config(), null);
  process.env.REVIEWPILOT_URL = root;
});
test("stream limits cover missing lengths, interrupted bodies and GitHub JSON before provider access", async () => {
  const request = post("1234567");
  assert.equal(request.headers.has("content-length"), false);
  assert.equal(await rawBody(request, 6), null);
  assert.equal(request.body?.locked, false);
  const controller = new AbortController();
  controller.abort();
  assert.equal(await rawBody(post("abc", {}, controller.signal), 3), null);
  const github = githubHandler(async () => {
    throw Error("Unexpected callback");
  });
  assert.equal((await github(post("x".repeat(8193)))).status, 413);
});
test("rolling limits isolate accounts, expire entries and bound memory", (t) => {
  let now = 100000;
  t.mock.method(Date, "now", () => now);
  const allow = rollingLimit(2);
  assert.ok(allow("A", 1));
  assert.ok(!allow("A", 1));
  assert.ok(allow("B", 1));
  assert.ok(!allow("C", 1));
  now += 60000;
  assert.ok(allow("C", 1));
  assert.ok(allow("A", 1));
});
test("in-flight duplicates do not spend credits and aborted calls release the reservation", async (t) => {
  process.env.GEMINI_API_KEY = "fixture";
  const sample = samples[0],
    body = JSON.stringify({ ...sample, file: "fixture.py" });
  const started = Promise.withResolvers<void>(),
    finish = Promise.withResolvers<void>();
  let calls = 0,
    saves = 0;
  const settled: boolean[] = [];
  const api = reviewHandlers(
    async () => ({
      userId: "example",
      save: async () => {
        saves++;
        return {
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
        };
      },
    }),
    async () => ({
      finish: async (success) => {
        settled.push(success);
      },
    }),
  );
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    started.resolve();
    await finish.promise;
    return Response.json({
      candidates: [
        {
          content: {
            role: "model",
            parts: [{ text: JSON.stringify(sampleAnalysis(sample.code)) }],
          },
          finishReason: "STOP",
        },
      ],
    });
  });
  const controller = new AbortController();
  const first = api.POST(post(body, {}, controller.signal));
  await started.promise;
  assert.equal((await api.POST(post(body))).status, 409);
  controller.abort();
  finish.resolve();
  assert.ok([408, 504].includes((await first).status));
  assert.equal(saves, 0);
  assert.equal(calls, 1);
  assert.equal((await api.POST(post(body))).status, 200);
  assert.deepEqual(settled, [false, true]);
});
test("GitHub webhook validates the original bytes before parsing and acknowledges a signed ping", async () => {
  const raw = JSON.stringify({ zen: "test" });
  const key = "unit-fixture";
  process.env.GITHUB_WEBHOOK_SECRET = key;
  const headers = {
    "x-github-event": "ping",
    "x-hub-signature-256":
      "sha256=" + createHmac("sha256", key).update(raw).digest("hex"),
  };
  assert.equal((await webhook(post(raw + " ", headers))).status, 401);
  assert.equal((await webhook(post(raw, headers))).status, 204);
});
test("Stripe rejects expired signatures and fails safely when the feature flag is invalid", async () => {
  Object.assign(process.env, {
    BILLING_ENABLED: "true",
    STRIPE_SECRET_KEY: "sk_test_fixture",
    STRIPE_WEBHOOK_SECRET: "whsec_fixture",
    STRIPE_PRO_PRICE_ID: "price_test",
    REVIEWPILOT_URL: root,
  });
  const setup = stripeSetup()!;
  const payload = JSON.stringify({
    id: "evt_test",
    type: "customer.created",
    livemode: false,
    data: { object: {} },
  });
  const signature = setup.sdk.webhooks.generateTestHeaderString({
    payload,
    secret: setup.webhook,
    timestamp: 1,
  });
  const res = await stripeHook(
    post(payload, { "stripe-signature": signature }),
  );
  assert.equal(res.status, 400);
  assert.doesNotMatch(await res.text(), /whsec|fixture/);
  process.env.BILLING_ENABLED = "invalid";
  assert.equal((await stripeHook(post(payload))).status, 503);
});

test("metered review forwards the ticket only to storage and avoids a second completion request", async (t) => {
  const id = crypto.randomUUID();
  process.env.GEMINI_API_KEY = "fixture-only";
  const sample = samples[0];
  const seen: string[] = [];
  let finalized = 0;
  const service = reviewHandlers(
    async () => ({
      userId: "metered",
      save: async (_p, _e, ticket) => {
        seen.push(ticket ?? "");
        return {
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
        };
      },
    }),
    async () => ({
      id,
      finish: async () => {
        finalized++;
      },
    }),
  );
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      assert.equal((await request.text()).includes(id), false);
      return Response.json({
        candidates: [
          {
            content: {
              role: "model",
              parts: [{ text: JSON.stringify(sampleAnalysis(sample.code)) }],
            },
            finishReason: "STOP",
          },
        ],
      });
    },
  );
  const result = await service.POST(
    post(JSON.stringify({ ...sample, file: "a.py" })),
  );
  assert.equal(result.status, 200);
  assert.equal((await result.text()).includes(id), false);
  assert.deepEqual(seen, [id]);
  assert.equal(finalized, 0);
});

test("Auth refresh errors preserve session status without forwarding provider diagnostics", async (t) => {
  const { databaseFetch } = await import("../../src/lib/supabase/transport");
  let code = "session_not_found";
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: RequestInfo | URL, init?: RequestInit) => {
      assert.equal(init?.cache, "no-store");
      assert.ok(init?.signal);
      return Response.json(
        { code, message: "private diagnostic", details: "private content" },
        { status: 401 },
      );
    },
  );
  const auth = "https://db.example/auth/v1/token?grant_type=refresh_token";
  const failure = await databaseFetch(auth);
  assert.equal(failure.status, 401);
  assert.deepEqual(await failure.json(), {
    message: "Authentication request failed.",
    error_code: code,
  });
  code = "private diagnostic";
  assert.doesNotMatch(await (await databaseFetch(auth)).text(), /private/);
  assert.equal(
    (
      await (
        await databaseFetch("https://db.example/rest/v1/code_reviews")
      ).json()
    ).details,
    "private content",
  );
});
