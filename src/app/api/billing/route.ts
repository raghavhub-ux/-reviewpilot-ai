import { z } from "zod";
import { account } from "@/lib/supabase/server";
import type { BillingView } from "@/lib/billing";
import {
  billingDb,
  billingEnabled,
  getUsage,
  usageLimits,
} from "@/services/billing/usage";
import { reply, rawBody, rollingLimit, localRequest } from "@/services/http";
import {
  stripeSetup,
  monthlyPrice,
  openCheckout,
  openPortal,
  HasSubscription,
  type Setup,
} from "@/services/billing/stripe";
export const runtime = "nodejs";

const allow = rollingLimit();
const actionSchema = z.strictObject({ action: z.enum(["checkout", "portal"]) });
async function accountRow(id: string) {
  const { data } = await billingDb()
    .from("billing_accounts")
    .select("stripe_customer_id,status,current_period_end,cancel_at_period_end")
    .eq("user_id", id)
    .maybeSingle()
    .throwOnError();
  return data;
}
function eligible(status: string) {
  return ["free", "canceled", "incomplete_expired"].includes(status);
}
async function ensureCustomer(setup: Setup, id: string, email?: string) {
  const db = billingDb();
  const customer = await setup.sdk.customers.create(
    { email, metadata: { app: "reviewpilot", user_id: id } },
    { idempotencyKey: "rp-customer-" + id },
  );
  await db
    .from("billing_accounts")
    .upsert({ user_id: id }, { onConflict: "user_id", ignoreDuplicates: true })
    .throwOnError();
  // Never replace an existing mapping during concurrent checkout attempts.
  await db
    .from("billing_accounts")
    .update({ stripe_customer_id: customer.id })
    .eq("user_id", id)
    .is("stripe_customer_id", null)
    .throwOnError();
  const mapped = await accountRow(id);
  if (mapped?.stripe_customer_id !== customer.id)
    throw Error("Customer could not be linked");
  return customer.id;
}
const unavailable = () =>
  reply(
    {
      error:
        "Billing is temporarily unavailable. Check the server setup and try again.",
    },
    503,
  );
const denied = () => reply({ error: "Please sign in again." }, 401);

export async function GET() {
  try {
    const auth = await account();
    if (!auth) return denied();
    if (!allow("read:" + auth.user.id, 30))
      return reply({ error: "Wait a minute before refreshing billing." }, 429);
    const limits = usageLimits();
    if (!billingEnabled())
      return reply({
        limits,
        usage: null,
        price: null,
        portal: false,
        checkout: false,
        status: "disabled",
        cancelAtPeriodEnd: false,
        renewal: null,
      } satisfies BillingView);
    const setup = stripeSetup();
    const [usage, row, price] = await Promise.all([
      getUsage(auth.user.id),
      accountRow(auth.user.id),
      setup ? monthlyPrice(setup).catch(() => null) : null,
    ]);
    const status = row?.status ?? "free";
    return reply({
      limits,
      usage,
      price,
      portal: !!(setup && row?.stripe_customer_id),
      checkout: !!price && eligible(status) && usage.plan === "free",
      status,
      cancelAtPeriodEnd: !!row?.cancel_at_period_end,
      renewal: row?.current_period_end ?? null,
    } satisfies BillingView);
  } catch {
    return unavailable();
  }
}

export async function POST(request: Request) {
  try {
    const auth = await account();
    if (!auth) return denied();
    const setup = stripeSetup();
    if (!setup) return unavailable();
    if (!localRequest(request, true))
      return reply({ error: "Start this action from your billing page." }, 403);
    if (
      request.headers.get("content-type")?.split(";")[0] !== "application/json"
    )
      return reply({ error: "Use JSON." }, 415);
    const body = await rawBody(request, 512);
    if (!body)
      return reply({ error: "Missing or oversized billing request." }, 413);
    const parsed = actionSchema.safeParse(JSON.parse(body.toString("utf8")));
    if (!parsed.success)
      return reply({ error: "Invalid billing action." }, 400);
    const input = parsed.data;
    if (!allow("write:" + auth.user.id, 6))
      return reply(
        { error: "Wait a minute before opening another session." },
        429,
      );
    const user = auth.user;
    const row = await accountRow(user.id);
    if (input.action === "portal") {
      if (!row?.stripe_customer_id)
        return reply({ error: "There is no linked billing account yet." }, 409);
      return reply({ url: await openPortal(setup, row.stripe_customer_id) });
    }
    if (!eligible(row?.status ?? "free")) throw new HasSubscription();
    await monthlyPrice(setup);
    const customer =
      row?.stripe_customer_id ??
      (await ensureCustomer(setup, user.id, user.email));
    return reply({ url: await openCheckout(setup, customer, user.id) });
  } catch (error) {
    if (error instanceof SyntaxError)
      return reply({ error: "Invalid billing action." }, 400);
    if (error instanceof HasSubscription)
      return reply(
        {
          error:
            "An existing subscription or checkout is pending. Refresh or manage your subscription.",
        },
        409,
      );
    return unavailable();
  }
}
