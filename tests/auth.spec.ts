import { test, expect } from "@playwright/test";
import { login } from "./login";
test("guard private pages, login, refresh, profile and sign out", async ({
  page,
}) => {
  for (const path of [
    "/dashboard",
    "/repositories",
    "/repositories/context",
    "/repositories/automation",
    "/pull-requests",
    "/editor",
    "/reviews/x",
    "/settings",
    "/history",
    "/analytics",
    "/billing",
    "/reset-password",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
  await login(page);
  await page.reload();
  await expect(page.getByText("No reviews found.")).toBeVisible();
  await page.goto("/settings");
  await page.getByLabel("Display name").fill("Khush");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Changes saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Display name")).toHaveValue("Khush");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/history");
  await expect(page).toHaveURL(/\/login$/);
});
test("saved reviews stay private across logout and account changes", async ({
  page,
}) => {
  const owner = "owner@example.org";
  const filename = page.getByText("owner-only.py", { exact: true });
  const summary = page.getByText("Saved review for the owner");
  const logout = page.getByRole("button", { name: "Log out" });

  await login(page, owner);
  await page.goto("/history");
  await filename.click();
  await expect(page).toHaveURL(/\/reviews\//);
  await expect(summary).toBeVisible();
  const detail = page.url();

  await logout.click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto(detail);
  await expect(page).toHaveURL(/\/login$/);
  await expect(summary).toHaveCount(0);

  await login(page);
  await page.goto("/history");
  await expect(page.getByText("No reviews found.")).toBeVisible();
  await expect(filename).toHaveCount(0);
  await page.goto(detail);
  await expect(
    page.getByRole("heading", { name: "Review unavailable" }),
  ).toBeVisible();
  await expect(summary).toHaveCount(0);

  await logout.click();
  await expect(page).toHaveURL(/\/login$/);
  await login(page, owner);
  await page.goto("/history");
  await expect(filename).toBeVisible();
  await filename.click();
  await expect(page).toHaveURL(detail);
  await expect(summary).toBeVisible();
});
test("signup confirmation message and recovery callback", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Name", { exact: true }).fill("Reviewer");
  await page.getByLabel("Email", { exact: true }).fill("review@example.org");
  await page.getByLabel("Password", { exact: true }).fill("test-only");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByText(/Check your email/)).toBeVisible();
  await page.goto("/forgot-password");
  await page.getByLabel("Email", { exact: true }).fill("review@example.org");
  await page.getByRole("button", { name: "Email reset link" }).click();
  await expect(page.getByText(/If the account exists/)).toBeVisible();
  await page.goto("/auth/callback?flow=reset&code=mock-code");
  await expect(page).toHaveURL(/reset-password$/);
  const session = (await page.context().cookies()).find((c) =>
    c.name.endsWith("-auth-token"),
  );
  expect(session).toBeDefined();
  const decoded = Buffer.from(
    session!.value.replace(/^base64-/, ""),
    "base64url",
  ).toString();
  expect(decoded).toContain("access_token");
  expect(decoded).not.toContain("discard-fixture");
  await page.getByLabel("Password", { exact: true }).fill("new-password");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByText(/Password updated/)).toBeVisible();
});
test("reload a stored review, filter, delete and recompute dashboard", async ({
  page,
}) => {
  const id = crypto.randomUUID();
  const saved = {
    id,
    filename: "sum.py",
    language: "python",
    created_at: new Date().toISOString(),
    original_code: "x = 3 - 1",
    improved_code: "x = 3 + 1",
    score: 73,
    model: "gemini-test",
    summary: "Addition expected",
    time_complexity: "O(1)",
    space_complexity: "O(1)",
    review_findings: [
      {
        position: 1,
        severity: "High",
        line: 1,
        title: "Operator",
        detail: "Subtracts",
        fix: "Add",
      },
    ],
  };
  let removed = false;
  await page.route("**/rest/v1/code_reviews**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() === "OPTIONS") return route.continue();
    if (req.method() === "DELETE") {
      expect(url.searchParams.get("id")).toBe("eq." + id);
      removed = true;
      return route.fulfill({ json: { id } });
    }
    return route.fulfill({
      json:
        removed || Number(url.searchParams.get("offset")) > 0 ? [] : [saved],
    });
  });
  await login(page);
  await expect(page.getByText("73/100")).toBeVisible();
  await expect(page.getByText("Avg. score").locator("../..")).toContainText(
    "73",
  );
  await page.goto("/history");
  await page.getByLabel("Search reviews").fill("Addition");
  await page.getByLabel("Filter by language").selectOption("java");
  await expect(page.getByText("No reviews found.")).toBeVisible();
  await page.getByLabel("Filter by language").selectOption("python");
  await page.getByLabel("Filter by severity").selectOption("High");
  await page.getByLabel("Review date").fill("2000-01-01");
  await expect(page.getByText("No reviews found.")).toBeVisible();
  await page.getByLabel("Review date").fill("");
  await page.getByText("sum.py", { exact: true }).click();
  await expect(page).toHaveURL("/reviews/" + id);
  await page.reload();
  await expect(page.getByText("Addition expected")).toBeVisible();
  await page.goto("/history");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete sum.py" }).click();
  await expect(page.getByText("Review deleted.")).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByText("No reviews found.")).toBeVisible();
  expect(removed).toBe(true);
});
