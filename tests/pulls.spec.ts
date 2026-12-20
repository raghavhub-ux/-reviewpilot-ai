import { test, expect } from "@playwright/test";
import { login } from "./login";

test("private repository and PR pages require login, and webhook and worker fail closed", async ({
  page,
  request,
}) => {
  for (const path of [
    "/pull-requests",
    "/repositories",
    "/pull-requests/1/2",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
  for (const path of ["worker", "webhook"]) {
    const response = await request.post("/api/github/" + path, { data: {} });
    expect(response.status()).toBe(401);
  }
});
test("mobile PR navigation and private comment preview with fixture data", async ({
  page,
}) => {
  await login(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const pull = {
    title: "Fix totals",
    number: 2,
    sha: "a".repeat(40),
    body: "Count all items",
    head: "fix",
    base: "main",
    author: "tester",
    state: "open",
    files: 1,
    additions: 1,
    deletions: 1,
    created: "2026-01-01",
    updated: "2026-01-02",
    score: 82,
    status: "done",
  };
  const name = "demo/project";
  const responses: Record<string, unknown> = {
    repositories: { repos: [{ id: 1, full_name: name }] },
    list: { pulls: [pull], total: 1 },
    detail: {
      name,
      pull,
      changes: [
        {
          path: "sum.ts",
          patch: "@@ -1 +1 @@\n-a\n+b",
          additions: 1,
          deletions: 1,
        },
      ],
      review: {
        id: "fixture",
        files: ["sum.ts"],
        score: 82,
        summary: "Check tests",
        findings: [],
        improvements: [],
        publication: "private",
      },
    },
    preview: { body: "Fixture summary", comments: [] },
  };
  const actions: string[] = [];
  await page.route("**/api/github/pr", (route) => {
    const action = route.request().postDataJSON().action;
    actions.push(action);
    return route.fulfill({ json: responses[action] ?? {} });
  });
  await page.goto("/pull-requests");
  await page.getByText("Fix totals").click();
  await expect(page.getByText("Count all items")).toBeVisible();
  await expect(page.getByText("+b", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: /Preview/ }).click();
  await expect(page.getByText("Fixture summary")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Publish comments" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(actions).not.toContain("publish");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
