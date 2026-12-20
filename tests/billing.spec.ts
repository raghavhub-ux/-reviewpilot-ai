import { test, expect } from "@playwright/test";
import { login } from "./login";

test("billing requires sign-in and never presents fictitious usage when disabled", async ({
  page,
}) => {
  await page.goto("/billing");
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/billing")).status()).toBe(401);
  expect(
    (
      await page.request.post("/api/billing", { data: { action: "checkout" } })
    ).status(),
  ).toBe(401);
  await login(page);
  await page.getByRole("link", { name: "Billing" }).click();
  await expect(page.getByText("Usage tracking is off")).toBeVisible();
  await expect(page.getByRole("button", { name: /Try Pro/ })).toHaveCount(0);
  expect(
    (
      await page.request.post("/api/billing", { data: { action: "checkout" } })
    ).status(),
  ).toBe(503);
});
test("billing shows real API totals, awaits webhook and manages Pro on mobile", async ({
  page,
}) => {
  const snapshot = {
    limits: { free: 20, pro: 500 },
    usage: {
      plan: "free",
      used: 16,
      limit: 20,
      pending: 1,
      breakdown: { file: 10, pr: 5, insight: 1 },
      periodStart: "2026-12-01T00:00:00Z",
      periodEnd: "2027-01-01T00:00:00Z",
    },
    status: "free",
    price: "₹499",
    portal: false,
    checkout: true,
    cancelAtPeriodEnd: false,
    renewal: "2027-01-10T00:00:00Z",
  };
  const submitted: unknown[] = [];
  await page.route("**/api/billing", (route) => {
    if (route.request().method() === "POST") {
      submitted.push(route.request().postDataJSON());
      return route.fulfill({
        status: 409,
        json: { error: "Already subscribed." },
      });
    }
    return route.fulfill({ json: snapshot });
  });
  await login(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/billing?checkout=returned");
  await expect(page.getByText(/Waiting for subscription/)).toBeVisible();
  await expect(page.getByText(/3 remaining/)).toBeVisible();
  await page.getByRole("button", { name: "Try Pro in test mode" }).click();
  await expect(page.getByText("Already subscribed.")).toBeVisible();
  expect(submitted).toEqual([{ action: "checkout" }]);
  snapshot.status = "active";
  snapshot.usage.plan = "pro";
  snapshot.usage.limit = 500;
  snapshot.portal = true;
  snapshot.checkout = false;
  snapshot.cancelAtPeriodEnd = true;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText(/Pro ends/)).toBeVisible();
  await expect(page.getByText(/Pro is active/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Manage subscription" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});
