import { test, expect } from "@playwright/test";
import { login } from "./login";

// Regression guard for intermittent "model is disposed" style Monaco failures.
// It mounts and unmounts the diff editor quickly, including while it is still
// loading, and fails on any uncaught page error or console error.
test("diff editor survives rapid toggling and navigation while loading", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) =>
    errors.push("pageerror: " + (error.stack ?? error.message)),
  );
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push("console: " + msg.text());
  });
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
  await page.route("**/rest/v1/code_reviews**", async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.continue();
    const offset = Number(new URL(req.url()).searchParams.get("offset"));
    return route.fulfill({ json: offset > 0 ? [] : [saved] });
  });
  await login(page);
  await page.goto("/reviews/" + id);
  await expect(page.getByText("Addition expected")).toBeVisible();
  const toggle = page.getByRole("button", {
    name: /Compare changes|Show improved/,
  });
  for (const pause of [0, 30, 120, 600, 0, 30, 120, 600, 0, 30]) {
    await toggle.click();
    await page.waitForTimeout(pause);
  }
  await toggle.click();
  const diff = page.locator(".monaco-diff-editor");
  const originalPane = diff.getByRole("textbox", { name: /^Original code/ });
  const improvedPane = diff.getByRole("textbox", { name: /^Improved code/ });
  await expect(diff).toBeVisible();
  await expect(originalPane).toHaveCount(1);
  await expect(improvedPane).toHaveCount(1);
  await expect(diff.locator(".line-insert").first()).toBeVisible();
  await expect(diff.locator(".line-delete").first()).toBeVisible();
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(diff).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBe(width);
  }
  await expect(originalPane).toHaveCount(1);
  await expect(improvedPane).toHaveCount(1);
  for (const wait of [20, 700, 20, 700]) {
    await page.getByRole("link", { name: "Dashboard", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Dashboard" }),
    ).toBeVisible();
    await page.goto("/reviews/" + id);
    await toggle.click();
    await page.waitForTimeout(wait);
  }
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await page.waitForTimeout(400);
  expect(errors).toEqual([]);
});
