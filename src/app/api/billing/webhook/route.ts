import { billingDb } from "@/services/billing/usage";
import { eventUpdate, stripeSetup } from "@/services/billing/stripe";
import { rawBody, reply } from "@/services/http";
export const runtime = "nodejs";

export async function POST(request: Request) {
  let setup;
  try {
    setup = stripeSetup();
  } catch {
    return reply({ error: "Billing is unavailable." }, 503);
  }
  if (!setup) return reply({ error: "Billing is unavailable." }, 503);
  const signature = request.headers.get("stripe-signature");
  if (!signature) return reply({ error: "Missing signature." }, 400);
  const raw = await rawBody(request, 512 * 1024);
  if (!raw) return reply({ error: "Invalid payload." }, 400);
  let event;
  try {
    event = setup.sdk.webhooks.constructEvent(raw, signature, setup.webhook);
  } catch {
    return reply({ error: "Invalid event signature." }, 400);
  }
  try {
    const entry = await eventUpdate(event, setup);
    if (!entry) return reply({ received: true });
    const db = billingDb();
    const { data } = await db
      .from("billing_accounts")
      .select("user_id")
      .eq("stripe_customer_id", entry.update.p_customer_id)
      .maybeSingle()
      .throwOnError();
    if (!data || data.user_id !== entry.userId)
      return reply({ error: "Customer mapping unavailable." }, 503);
    await db.rpc("apply_billing_event", entry.update).throwOnError();
    return reply({ received: true });
  } catch {
    return reply(
      { error: "Subscription update failed. Retry this event." },
      503,
    );
  }
}
