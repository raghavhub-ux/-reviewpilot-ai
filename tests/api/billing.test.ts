import { test } from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import {
  stripeSetup,
  openCheckout,
  openPortal,
  eventUpdate,
  monthlyPrice,
  HasSubscription,
  type Setup,
} from "../../src/services/billing/stripe";
import { POST } from "../../src/app/api/billing/webhook/route";
import { reviewHandlers } from "../../src/services/review-handler";
import { UsageError } from "../../src/services/billing/usage";

const customer = "cus_test";
const user = "user-001";
const plan = {
  id: "price_test",
  unit_amount: 49900,
  currency: "inr",
  recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
  billing_scheme: "per_unit",
  active: true,
  livemode: false,
};
const sub = {
  id: "sub_test",
  customer,
  metadata: { app: "reviewpilot", user_id: user },
  livemode: false,
  status: "active",
  cancel_at_period_end: false,
  items: {
    data: [{ price: plan, current_period_end: 2051222400, quantity: 1 }],
  },
};
const event = {
  type: "customer.subscription.updated",
  id: "evt_test",
  created: 1700000000,
  livemode: false,
  data: { object: sub },
} as unknown as Stripe.Event;
function fixture() {
  const calls: Record<string, unknown>[] = [];
  const create = async (params: Record<string, unknown>) => {
    calls.push(params);
    return { url: "https://checkout.stripe.com/example" };
  };
  const active: { status: string }[] = [];
  const sdk = {
    prices: { retrieve: async () => plan },
    subscriptions: {
      list: async () => ({ data: active }),
      retrieve: async () => sub,
    },
    checkout: { sessions: { create, list: async () => ({ data: [] }) } },
    billingPortal: { sessions: { create } },
  } as unknown as Stripe;
  const setup: Setup = {
    sdk,
    price: plan.id,
    webhook: "whsec_test",
    origin: "https://example.org",
  };
  return { setup, calls, active };
}

test("hosted checkout uses the verified account, configured price and fixed redirect, blocks duplicate subscriptions", async () => {
  const { setup, calls, active } = fixture();
  assert.match(await monthlyPrice(setup), /499/);
  await openCheckout(setup, customer, user);
  assert.equal(calls[0].customer, customer);
  assert.equal(calls[0].client_reference_id, user);
  assert.equal(
    calls[0].success_url,
    "https://example.org/billing?checkout=returned",
  );
  assert.deepEqual(calls[0].line_items, [{ price: plan.id, quantity: 1 }]);
  active.push({ status: "past_due" });
  await assert.rejects(openCheckout(setup, customer, user), HasSubscription);
  await openPortal(setup, customer);
  assert.deepEqual(calls[1], {
    customer,
    return_url: "https://example.org/billing",
  });
});
test("subscription event sync uses current test state and never grants Pro for a different price or customer", async () => {
  const { setup } = fixture();
  const change = await eventUpdate(event, setup);
  assert.equal(change?.userId, user);
  assert.equal(change?.update.p_status, "active");
  assert.equal(change?.update.p_period_end, "2035-01-01T00:00:00.000Z");
  assert.equal(
    (await eventUpdate(event, { ...setup, price: "price_other" }))?.update
      .p_status,
    "paused",
  );
  assert.equal(await eventUpdate({ ...event, livemode: true }, setup), null);
  assert.equal(
    await eventUpdate(
      { ...event, type: "customer.created" } as unknown as Stripe.Event,
      setup,
    ),
    null,
  );
  const forged = {
    ...event,
    data: { object: { ...sub, customer: "cus_other" } },
  } as unknown as Stripe.Event;
  await assert.rejects(eventUpdate(forged, setup));
});
test("test-only setup and real Stripe SDK validation reject unsigned or tampered webhooks", async () => {
  Object.assign(process.env, {
    BILLING_ENABLED: "true",
    STRIPE_PRO_PRICE_ID: "price_test",
    STRIPE_WEBHOOK_SECRET: "whsec_fixture",
    REVIEWPILOT_URL: "https://example.org",
    STRIPE_SECRET_KEY: "sk_live_invalid",
  });
  assert.equal(stripeSetup(), null);
  process.env.STRIPE_SECRET_KEY = "sk_test_fixture";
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
  });
  const request = (body: string, header: string) =>
    new Request("https://example.org/api/billing/webhook", {
      method: "POST",
      body,
      headers: { "stripe-signature": header },
    });
  assert.equal((await POST(request(payload, ""))).status, 400);
  assert.equal((await POST(request(payload + " ", signature))).status, 400);
  assert.equal((await POST(request(payload, signature))).status, 200);
  process.env.BILLING_ENABLED = "false";
  assert.equal((await POST(request(payload, signature))).status, 503);
});
test("monthly quota check runs before any model call, after validation and authentication", async () => {
  process.env.GEMINI_API_KEY = "fixture";
  let reserved = 0;
  const service = reviewHandlers(
    async () => ({
      userId: user,
      save: async () => {
        throw Error("Unexpected save");
      },
    }),
    async (uid, kind) => {
      reserved++;
      assert.equal(uid, user);
      assert.equal(kind, "file");
      throw new UsageError(429);
    },
  );
  const post = (code: string) =>
    service.POST(
      new Request("http://localhost/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, language: "python", file: "test.py" }),
      }),
    );
  assert.equal((await post("")).status, 400);
  assert.equal(reserved, 0);
  const res = await post("print(1)");
  assert.equal(res.status, 429);
  assert.equal((await res.json()).error, "monthly_quota");
  assert.equal(res.headers.get("Retry-After"), null);
  assert.equal(reserved, 1);
});

test("scheduled Stripe cancellation clamps the end date and unsupported mixed subscriptions lose access", async () => {
  const { setup } = fixture();
  const cancel_at = 2000000000;
  const recent = { ...sub, cancel_at };
  setup.sdk.subscriptions.retrieve = (async () =>
    recent) as unknown as typeof setup.sdk.subscriptions.retrieve;
  const next = await eventUpdate(event, setup);
  assert.equal(next?.update.p_cancel_at_period_end, true);
  assert.equal(
    next?.update.p_period_end,
    new Date(cancel_at * 1000).toISOString(),
  );
  const mixed = {
    ...sub,
    items: { data: [...sub.items.data, ...sub.items.data] },
  };
  setup.sdk.subscriptions.retrieve = (async () =>
    mixed) as unknown as typeof setup.sdk.subscriptions.retrieve;
  assert.equal((await eventUpdate(event, setup))?.update.p_status, "paused");
});
