import "server-only";
import Stripe from "stripe";
import { billingEnabled } from "./usage";

export function stripeSetup() {
  const secret = process.env.STRIPE_SECRET_KEY?.trim();
  const webhook = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const price = process.env.STRIPE_PRO_PRICE_ID?.trim();
  const url = process.env.REVIEWPILOT_URL?.trim();
  // This build deliberately accepts sandbox keys only.
  if (
    !billingEnabled() ||
    !secret?.startsWith("sk_test_") ||
    !webhook?.startsWith("whsec_") ||
    !price ||
    !/^price_[A-Za-z0-9]+$/.test(price) ||
    !url ||
    !URL.canParse(url)
  )
    return null;
  const target = new URL(url);
  if (
    target.username ||
    target.password ||
    target.pathname !== "/" ||
    target.search ||
    target.hash
  )
    return null;
  if (
    target.protocol !== "https:" &&
    !(
      target.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(target.hostname)
    )
  )
    return null;
  return {
    sdk: new Stripe(secret, { maxNetworkRetries: 1, timeout: 10000 }),
    price,
    webhook,
    origin: target.origin,
  };
}
export type Setup = NonNullable<ReturnType<typeof stripeSetup>>;

export async function monthlyPrice({ sdk, price }: Setup) {
  const p = await sdk.prices.retrieve(price);
  if (
    p.livemode ||
    !p.active ||
    p.recurring?.interval !== "month" ||
    p.recurring.interval_count !== 1 ||
    p.recurring.usage_type !== "licensed" ||
    p.billing_scheme !== "per_unit" ||
    !p.unit_amount ||
    p.transform_quantity
  )
    throw Error("Expected a test monthly price");
  const currency = p.currency.toUpperCase();
  const format = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
  });
  const decimals = format.resolvedOptions().maximumFractionDigits ?? 2;
  return format.format(p.unit_amount / 10 ** decimals);
}

export class HasSubscription extends Error {}
export async function openCheckout(
  setup: Setup,
  customer: string,
  userId: string,
) {
  const { sdk, price, origin } = setup;
  const [subscriptions, open] = await Promise.all([
    sdk.subscriptions.list({ customer, status: "all", limit: 100 }),
    sdk.checkout.sessions.list({ customer, status: "open", limit: 100 }),
  ]);
  // A return from Checkout can arrive before the webhook. Check Stripe too.
  if (
    open.has_more ||
    subscriptions.has_more ||
    subscriptions.data.some(
      (s) => !["canceled", "incomplete_expired"].includes(s.status),
    )
  )
    throw new HasSubscription();
  const existing = open.data.find(
    (s) => s.mode === "subscription" && s.metadata?.app === "reviewpilot",
  );
  if (existing) {
    if (
      existing.url &&
      existing.metadata?.price === price &&
      existing.client_reference_id === userId
    )
      return existing.url;
    throw new HasSubscription();
  }
  const session = await sdk.checkout.sessions.create(
    {
      mode: "subscription",
      customer,
      client_reference_id: userId,
      line_items: [{ price, quantity: 1 }],
      success_url: origin + "/billing?checkout=returned",
      cancel_url: origin + "/billing?checkout=cancelled",
      metadata: { app: "reviewpilot", price },
      subscription_data: { metadata: { app: "reviewpilot", user_id: userId } },
    },
    {
      idempotencyKey:
        "rp-checkout-" +
        customer +
        "-" +
        price +
        "-" +
        Math.floor(Date.now() / 300000),
    },
  );
  if (!session.url) throw Error("Missing hosted checkout");
  return session.url;
}

export async function openPortal({ sdk, origin }: Setup, customer: string) {
  const session = await sdk.billingPortal.sessions.create({
    customer,
    return_url: origin + "/billing",
  });
  return session.url;
}

export const supportedEvents = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

// Retrieve the current subscription for out-of-order deliveries. Only our configured
// price grants access. A plan switched away in the portal loses its entitlement.
export async function eventUpdate(event: Stripe.Event, setup: Setup) {
  if (event.livemode || !supportedEvents.has(event.type)) return null;
  const initial = event.data.object as Stripe.Subscription;
  if (initial.metadata?.app !== "reviewpilot") return null;
  const sub = await setup.sdk.subscriptions.retrieve(initial.id);
  if (
    sub.livemode ||
    sub.id !== initial.id ||
    sub.metadata?.app !== "reviewpilot" ||
    typeof sub.customer !== "string" ||
    sub.customer !== initial.customer ||
    !sub.metadata.user_id
  )
    throw Error("Invalid Stripe account");
  const item = sub.items.data.find((line) => line.price.id === setup.price);
  const end = item?.current_period_end;
  const valid =
    !!item &&
    !!end &&
    item.quantity === 1 &&
    !sub.pause_collection &&
    !item.price.livemode &&
    !sub.items.has_more &&
    sub.items.data.length === 1;
  return {
    userId: sub.metadata.user_id,
    update: {
      p_event_id: event.id,
      p_created: event.created,
      p_customer_id: sub.customer,
      p_subscription_id: sub.id,
      p_status:
        !valid && ["active", "trialing"].includes(sub.status)
          ? "paused"
          : sub.status,
      p_period_end: end
        ? new Date(Math.min(end, sub.cancel_at ?? end) * 1000).toISOString()
        : null,
      p_cancel_at_period_end: sub.cancel_at_period_end || !!sub.cancel_at,
    },
  };
}
