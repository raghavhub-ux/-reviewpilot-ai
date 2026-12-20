import { test, expect } from "@playwright/test";
import { login } from "./login";
import { sampleAnalysis } from "./api/fixtures";

test("repository access requires authentication and prompts for GitHub after email login", async ({
  page,
}) => {
  const result = await page.request.post("/api/github", {
    data: { action: "repos", page: 1 },
  });
  expect(result.status()).toBe(401);
  await login(page);
  await page.getByRole("link", { name: "Repositories" }).click();
  await expect(
    page.getByRole("button", { name: "Continue with GitHub" }),
  ).toBeVisible();
});
test("browse folders and review only after confirmation, then load history on mobile", async ({
  page,
}) => {
  const repo = "octo/example";
  const code = "def add(a,b):\n    return a - b";
  const id = crypto.randomUUID();
  const result = sampleAnalysis(code);
  const created = Date.now();
  let submitted = 0;
  await page.route("**/api/github", (route) => {
    const input = route.request().postDataJSON();
    if (input.action === "repos")
      return route.fulfill({
        json: {
          login: "octo",
          repos: [
            { name: repo, branch: "main", language: "Python", private: true },
          ],
          more: false,
        },
      });
    if (input.action === "directory")
      return route.fulfill({
        json: {
          limited: false,
          entries: input.path
            ? [
                { name: ".env", size: 23, folder: false },
                {
                  name: "math.py",
                  size: code.length,
                  folder: false,
                  sha: "a".repeat(40),
                },
              ]
            : [{ name: "src", folder: true }],
        },
      });
    expect(input.path).toBe("src/math.py");
    return route.fulfill({
      json: { repo, code, language: "python", file: "src/math.py" },
    });
  });
  await page.route("**/api/review", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { available: true } });
    submitted++;
    expect(route.request().postDataJSON()).toEqual({
      file: "github:octo/example/src/math.py",
      code,
      language: "python",
    });
    return route.fulfill({
      json: { ...result, source: "gemini", model: "gemini-test", id, created },
    });
  });
  await login(page);
  await page.goto("/repositories");
  await page.getByRole("button", { name: /octo\/example/ }).click();
  await page.getByRole("button", { name: "src", exact: true }).click();
  await expect(page.getByRole("button", { name: /\.env/ })).toBeDisabled();
  await page.getByRole("button", { name: /math.py/ }).click();
  await expect(page.getByLabel("Filename")).toHaveValue("src/math.py");
  await expect(page.getByLabel("Language", { exact: true })).toHaveValue(
    "python",
  );
  expect(submitted).toBe(0);
  await page.getByRole("button", { name: "Analyze Code" }).click();
  await expect(page).toHaveURL("/reviews/" + id);
  expect(submitted).toBe(1);
  await page.route("**/rest/v1/code_reviews**", (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === "OPTIONS") return route.continue();
    return route.fulfill({
      json:
        Number(url.searchParams.get("offset")) > 0
          ? []
          : [
              {
                id,
                filename: "github:octo/example/src/math.py",
                language: "python",
                original_code: code,
                improved_code: result.improvedCode,
                score: 62,
                created_at: new Date(created).toISOString(),
                review_findings: [],
                summary: result.summary,
                model: "gemini-test",
              },
            ],
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/history");
  await page.getByLabel("Search reviews").fill("octo/example");
  await expect(page.getByText("src/math.py", { exact: true })).toBeVisible();
  await page.goto("/repositories");
  await expect(
    page.getByRole("button", { name: /octo\/example/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
