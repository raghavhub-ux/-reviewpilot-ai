import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { admin } from "@/lib/supabase/admin";
import { stripeSetup } from "@/services/billing/stripe";
import { getUsage, reserveUsage } from "@/services/billing/usage";
import { POST } from "@/app/api/billing/webhook/route";

export async function subscription(t: TestContext, owner: string) {
  Object.assign(process.env, {
    STRIPE_SECRET_KEY: "sk_test_fixture",
    STRIPE_WEBHOOK_SECRET: "whsec_fixture",
    STRIPE_PRO_PRICE_ID: "price_test",
    REVIEWPILOT_URL: "http://localhost:3000",
  });
  const setup = stripeSetup()!;
  const db = admin();
  const now = Math.floor(Date.now() / 1000);
  const sub = {
    id: "sub_fixture",
    customer: "cus_fixture",
    metadata: { app: "reviewpilot", user_id: owner },
    livemode: false,
    status: "active",
    cancel_at_period_end: false,
    items: {
      data: [
        {
          price: { id: setup.price, livemode: false },
          quantity: 1,
          current_period_end: now + 86400,
        },
      ],
    },
  };
  await db
    .from("billing_accounts")
    .update({ stripe_customer_id: sub.customer })
    .eq("user_id", owner)
    .throwOnError();
  // Only replace the external subscription read. Keep the SDK signature
  // check, the application's webhook handler and the database transaction.
  t.mock.method(
    Object.getPrototypeOf(setup.sdk.subscriptions),
    "retrieve",
    async () => sub,
  );
  async function deliver(seq: number) {
    const payload = JSON.stringify({
      id: "evt_" + seq,
      type: "customer.subscription.updated",
      livemode: false,
      created: now + seq,
      data: { object: sub },
    });
    const signature = setup.sdk.webhooks.generateTestHeaderString({
      payload,
      secret: setup.webhook,
    });
    const result = await POST(
      new Request(setup.origin + "/api/billing/webhook", {
        method: "POST",
        body: payload,
        headers: { "stripe-signature": signature },
      }),
    );
    assert.equal(result.status, 200);
  }
  await deliver(1);
  await deliver(1);
  assert.equal((await getUsage(owner)).limit, 10);
  const ticket = await reserveUsage(owner, "insight");
  await ticket.finish(false);
  sub.cancel_at_period_end = true;
  await deliver(2);
  assert.equal((await getUsage(owner)).plan, "pro");
  sub.status = "canceled";
  await deliver(3);
  const usage = await getUsage(owner);
  assert.equal(usage.plan, "free");
  assert.equal(usage.used, 3);
  assert.equal(usage.pending, 0);
  assert.equal(
    (await db.from("billing_events").select().throwOnError()).data.length,
    3,
  );
}
