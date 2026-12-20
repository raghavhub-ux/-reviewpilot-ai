# Day 8 · Plans and usage

Open **Billing** in the signed-in workspace. The default setting `BILLING_ENABLED=false` keeps existing reviews available, skips quota enforcement and disables checkout. Previously saved reviews are never charged retroactively. The integration accepts Stripe sandbox keys only.

## Setup in a test environment

1. Use the existing Supabase project setup or a separate test project with test accounts. Check which migrations are already present. Apply missing migrations in numerical order through [004_billing.sql](supabase/migrations/004_billing.sql) once. On the Day 9 branch, also apply [005](supabase/migrations/005_review_reliability.sql) once after 004. Leave any previously applied migrations alone. Day 7 needs no new migration.
2. Configure `NEXT_PUBLIC_SUPABASE_URL`, the publishable key, and the server's `SUPABASE_SERVICE_ROLE_KEY` from that same project. Keep all service and Stripe secrets on the server in ignored local settings or hosting secrets. The application and PR worker need the same usage settings.
3. Set `REVIEWPILOT_URL` to the exact app origin, including its port, for instance `http://localhost:3000`. Set `BILLING_FREE_LIMIT=20` and `BILLING_PRO_LIMIT=500`, or choose positive integers with Pro at least as large as Free. For a quick test use 1 and 3.
4. In a dedicated Stripe sandbox, create a product with a fixed per-unit monthly recurring price. Set `STRIPE_SECRET_KEY` to its test secret and `STRIPE_PRO_PRICE_ID` to the recurring price ID. Enable the customer portal for invoices and cancellation. Keep price and quantity changes disabled. The app reads the amount and currency from Stripe.
5. For a hosted test, register the HTTPS endpoint `/api/billing/webhook` for the five events below and put its signing secret in `STRIPE_WEBHOOK_SECRET`. For local tests use the Stripe CLI in a separate terminal and use the signing secret printed by the listener. Match the port to the app.

```sh
stripe listen --events customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,customer.subscription.paused,customer.subscription.resumed --forward-to http://localhost:3000/api/billing/webhook
```

6. Set `BILLING_ENABLED=true` and restart the app and any workers. Enabling quotas requires a working billing database even if Stripe is unavailable. When the database cannot verify an allowance, metered requests fail with 503. Missing payment configuration leaves checkout unavailable.

## How credits work

One saved file review, one saved PR review or one successful analytics insight consumes one credit. Reading history, printing, browsing and indexing consume no credits. Deleting a review does not restore a credit. The allowance resets at midnight UTC on the first of the month, independently of the Stripe renewal date. Plan changes retain the current month's usage.

The server verifies the session or the PR job owner. Postgres locks that account while reserving a credit before the AI request. Failed or skipped requests release their reservation. Abandoned reservations expire after ten minutes. A request over the monthly limit is rejected with HTTP 429 or a failed PR job. Separate rate limits still apply. The billing tables have row-level security enabled and only the server uses the privileged billing functions.

The redirect after checkout gives no access by itself. The webhook verifies the raw request signature, looks up the subscription in Stripe and checks the customer and account mapping. Postgres records event IDs and rejects stale updates. Active or trialing subscriptions with the configured price and a valid remaining period qualify for Pro. A scheduled cancellation keeps access until its effective end. Other states fall back to Free.

## Verify before launch

- Run `npm ci`, `npm run lint`, `npm run typecheck`, `npx playwright install chromium` and `npm test`. These use simulated providers, PostgreSQL via PGlite and a local browser fixture. The Playwright server builds the production app.
- With the sandbox enabled, sign in as A. Complete one review. Refresh Billing and verify the counter. At a test limit of 1 the next review should be blocked. Verify a separate account B starts with its own allowance and cannot view A's review.
- Cancel checkout once, retry with a Stripe test payment method, wait for the signed event, then refresh Billing. Verify the price, Pro limit and existing usage. Open the portal, schedule cancellation and check the end date. Test duplicate event delivery and an immediate cancellation too.
- Inspect failed webhook deliveries and server errors. On Day 9 metered file and PR saves commit their usage in the same transaction. Insight completion remains a separate RPC. Check ambiguous client timeouts against saved records before retrying. Reconcile failed writes before relying on totals for revenue reporting. Usage and event records stay until the account is removed or a retention policy is applied.
- Keep real payments disabled. Production payments require a separate release with live integration tests, monitoring, reconciliation, a retention policy and a decision on pricing.
