import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol.startsWith("http") && url.hostname !== "127.0.0.1")
      errors.push("Unexpected external request to " + url.hostname);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("crash", () => errors.push("Page crashed"));
  checks.set(page, errors);
});
const checks = new WeakMap<object, string[]>();
test.afterEach(async ({ page }) => {
  expect(checks.get(page)).toEqual([]);
});

test("run, edit, export and revisit a review", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Start reviewing" }).click();
  await expect(page.locator(".monaco-editor").first()).toBeVisible();
  await page.getByLabel("Filename").fill("review-test.ts");
  await page.getByRole("button", { name: "Run review" }).click();
  await expect(page.getByText("Hardcoded credential")).toBeVisible();
  await expect(page.getByText("82", { exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export" }).click();
  expect((await download).suggestedFilename()).toBe("reviewpilot-demo.txt");
  await page.getByText("Edit code").click();
  await page.locator(".monaco-editor .view-lines").first().click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("const number = 42");
  await expect(page.getByText(/17 characters/)).toBeVisible();
  await page.getByRole("button", { name: "Run review" }).click();
  await expect(page.getByText("100", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/No sample checks/)).toBeVisible();
  await page.getByRole("link", { name: "Review history" }).click();
  await page.getByLabel("Search reviews").fill("review-test.ts");
  await expect(page.getByText("review-test.ts")).toHaveCount(2);
  await page.getByLabel("Filter by severity").selectOption("High");
  await expect(page.getByText("review-test.ts")).toHaveCount(1);
});
test("manage repositories and filter PRs", async ({ page }) => {
  await page.goto("/repositories");
  await page.getByText("Add repository").click();
  await page.getByLabel("Repository name").fill("demo/test-app");
  await page.getByLabel("Primary language").selectOption("rust");
  await page.getByText("Add to workspace").click();
  await expect(page.getByText("demo/test-app", { exact: true })).toBeVisible();
  await page.getByLabel("Track acme/platform").click();
  await page.getByRole("link", { name: "Pull requests" }).click();
  await expect(page.getByText(/Fetch orders/)).toBeVisible();
  await expect(page.getByText(/Add token-based/)).toHaveCount(0);
  await page.getByLabel("Status", { exact: true }).selectOption("Merged");
  await page.getByText("Review change").click();
  await expect(page.getByLabel("Filename")).toHaveValue("main.go");
});
test("form validation, chart filters and preferences", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Name", { exact: true }).fill("Test User");
  await page.getByLabel("Email").fill("demo@example.org");
  await page.getByLabel("Sample password").fill("test-only");
  await page.getByText("Sign up to demo").click();
  await expect(page.locator(".recharts-area-curve")).toBeVisible();
  await page.getByRole("link", { name: "Analytics" }).click();
  await page.getByLabel("Date range").selectOption("30");
  await page.getByLabel("Repository", { exact: true }).selectOption("acme/web");
  await expect(
    page.getByText("acme/web", { exact: true }).last(),
  ).toBeVisible();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByLabel("Default language").selectOption("python");
  await page.getByRole("switch", { name: "Dark mode" }).click();
  await page.getByRole("link", { name: "Code editor" }).click();
  await expect(page.getByLabel("Language", { exact: true })).toHaveValue(
    "python",
  );
  await expect(page.locator("html")).toHaveClass(/light/);
});
test("phone navigation and page widths", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const path of [
    "/",
    "/login",
    "/signup",
    "/dashboard",
    "/repositories",
    "/pull-requests",
    "/editor",
    "/history",
    "/reviews/demo-0",
    "/settings",
    "/analytics",
  ]) {
    await page.goto(path);
    await expect(page.locator("h1")).toBeVisible();
    if (path === "/editor")
      await expect(page.locator(".monaco-editor").first()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      path,
    ).toBeLessThanOrEqual(360);
  }
  await page.getByLabel("Open navigation").click();
  await page
    .getByRole("dialog")
    .getByRole("link", { name: "Dashboard" })
    .click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
});
