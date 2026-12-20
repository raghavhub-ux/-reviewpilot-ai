import { test, expect } from "@playwright/test";
import { login } from "./login";

test("private APIs decline unsigned access and responses carry the browser security policy", async ({
  request,
}) => {
  for (const url of [
    "/api/review",
    "/api/rag",
    "/api/billing",
    "/api/analytics?days=7&source=file&repo=",
  ]) {
    const response = await request.get(url);
    expect(response.status(), url).toBe(401);
    const h = response.headers();
    expect(h["cache-control"]).toContain("no-store");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["x-powered-by"]).toBeUndefined();
  }
  expect(
    (
      await request.delete("/api/github", {
        headers: { origin: "https://other.test" },
      })
    ).status(),
  ).toBe(403);
  const redirect = await request.get(
    "/auth/callback?code=invalid&next=https://other.test",
    { maxRedirects: 0 },
  );
  expect(redirect.headers().location).toBe("/login?error=callback");
  expect(redirect.headers()["referrer-policy"]).toBe("no-referrer");
});

test("OAuth callback keeps the GitHub handle HttpOnly and clears it at logout", async ({
  page,
}) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email", { exact: true }).fill("review@example.org");
  await page.getByRole("button", { name: "Email reset link" }).click();
  await expect(page.getByText(/If the account exists/)).toBeVisible();
  await page.goto("/auth/callback?code=mock-code");
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  const cookies = await page.context().cookies();
  const grant = cookies.find((c) => c.name === "rp-github");
  expect(grant?.httpOnly).toBe(true);
  expect(grant?.sameSite).toBe("Lax");
  expect(grant?.path).toBe("/api/github");
  expect(grant?.value).not.toContain("discard-fixture");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(
    (await page.context().cookies()).some((c) => c.name === "rp-github"),
  ).toBe(false);
  expect((await page.request.get("/api/billing")).status()).toBe(401);
});

test("expired session redirects with a recovery message and no protected page content", async ({
  page,
}) => {
  await login(page);
  const cookie = (await page.context().cookies()).find((c) =>
    c.name.endsWith("-auth-token"),
  )!;
  await page
    .context()
    .addCookies([
      {
        ...cookie,
        value:
          "base64-" +
          Buffer.from(
            JSON.stringify({
              access_token: "expired",
              refresh_token: "expired",
              expires_at: 1,
            }),
          ).toString("base64url"),
      },
    ]);
  await page.goto("/history");
  await expect(page).toHaveURL(/\/login\?error=expired$/);
  await expect(page.getByText(/Your session expired/)).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Review history" }),
  ).toHaveCount(0);
});

test("summary history pages avoid source reads until detail and edit use an owner filter", async ({
  page,
}) => {
  const rows = Array.from({ length: 26 }, (_, i) => ({
    id: crypto.randomUUID(),
    filename: "item-" + i + ".ts",
    created_at: new Date().toISOString(),
    language: "typescript",
    score: 79,
    summary: "Summary " + i,
    review_findings: [],
  }));
  let full = 0;
  await page.route("**/rest/v1/code_reviews**", async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.continue();
    const params = new URL(request.url()).searchParams;
    expect(params.get("user_id")).toBe(
      "eq.50196622-4a5e-4bbc-a34f-21e50c702d9f",
    );
    const fields = params.get("select")!;
    if (params.has("id")) {
      expect(params.get("id")).toBe("eq." + rows[25].id);
      expect(fields).toContain("original_code");
      full++;
      return route.fulfill({
        json: [
          {
            ...rows[25],
            model: "test",
            original_code: "const original = 5",
            improved_code: "const updated = 5",
          },
        ],
      });
    }
    expect(fields).not.toMatch(/original_code|improved_code|detail|fix|\*/);
    return route.fulfill({
      json: Number(params.get("offset")) > 0 ? [] : rows,
    });
  });
  await login(page);
  await page.goto("/history");
  await expect(page.getByText("item-25.ts", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /Show more reviews/ }).click();
  expect(full).toBe(0);
  await page.getByText("item-25.ts", { exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Review results" }),
  ).toBeVisible();
  expect(full).toBe(1);
  await page.getByRole("link", { name: "Edit code" }).click();
  await expect(page.getByLabel("Filename")).toHaveValue("item-25.ts");
  expect(full).toBe(2);
});

test("analytics recovers from network failure and both color themes render on mobile", async ({
  page,
}) => {
  await login(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let down = true;
  await page.route("**/api/analytics?*", (route) =>
    down ? route.abort() : route.continue(),
  );
  await page.goto("/analytics");
  await expect(page.getByText(/Analytics unavailable/)).toBeVisible();
  down = false;
  await page.getByRole("button", { name: "Refresh analytics" }).click();
  await expect(page.getByText("No reviews in this selection")).toBeVisible();
  const html = page.locator("html");
  const toggle = page.getByLabel("Toggle color theme");
  await expect(html).toHaveClass(/dark/);
  await toggle.click();
  await expect(html).toHaveClass(/light/);
  await toggle.click();
  await expect(html).toHaveClass(/dark/);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
