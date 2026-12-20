import { test, expect } from "@playwright/test";
import { sampleAnalysis } from "./api/fixtures";
import { login } from "./login";

test("private indexing and worker endpoints deny unsigned requests", async ({
  request,
  page,
}) => {
  await page.goto("/repositories/context");
  await expect(page).toHaveURL(/\/login$/);
  expect((await request.get("/api/rag")).status()).toBe(401);
  expect((await request.post("/api/rag/worker")).status()).toBe(401);
  expect([401, 403]).toContain(
    (
      await request.post("/api/rag", { data: { repo: 1, action: "index" } })
    ).status(),
  );
});

test("desktop and mobile indexing controls, explicit sharing, editor opt-in and source previews", async ({
  page,
}) => {
  await login(page);
  let indexed = false;
  const sha = "a".repeat(40);
  const actions: string[] = [];
  const ready = {
    status: "ready",
    files: 3,
    chunks: 7,
    reused: 1,
    updated_at: "2026-01-02T12:00:00Z",
    commit_sha: sha,
  };
  await page.route("**/api/rag**", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      const body = request.postDataJSON();
      actions.push(body.action);
      if (body.action === "index") {
        expect(body.confirm).toBe(true);
        indexed = true;
      }
      return route.fulfill({ json: { ok: true } });
    }
    if (request.url().includes("review="))
      return route.fulfill({
        json: {
          status: "used",
          sources: [
            {
              id: "S1",
              sha,
              repo: "unit/demo",
              path: "a b.ts",
              start: 2,
              end: 4,
              text: "export const preview = 1",
              findings: ["Example"],
            },
          ],
        },
      });
    return route.fulfill({
      json: {
        enabled: true,
        indexes: [
          {
            repo: 1,
            name: "unit/demo",
            usable: indexed,
            access: true,
            latest: indexed ? ready : null,
            ready: indexed ? ready : null,
          },
        ],
      },
    });
  });
  await page.goto("/repositories/context");
  await expect(page.getByText("Not indexed", { exact: true })).toBeVisible();
  expect(actions).toEqual([]);
  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("button", { name: "Index repository" }).click();
  expect(actions).toEqual([]);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Index repository" }).click();
  await expect(page.getByText("Active files")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("button", { name: "Refresh index" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.route("**/api/review", (route) => {
    const req = route.request();
    if (req.method() === "GET")
      return route.fulfill({ json: { available: true } });
    const body = req.postDataJSON();
    expect(body.contextRepo).toBe(1);
    return route.fulfill({
      json: {
        ...sampleAnalysis(body.code),
        id: crypto.randomUUID(),
        source: "gemini",
        created: Date.now(),
        model: "fixture",
        contextStatus: "used",
      },
    });
  });
  await page.goto("/editor");
  const toggle = page.getByRole("checkbox", { name: "Use repository context" });
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(page.getByText(/Pinecone receives/)).toBeVisible();
  await page.getByRole("button", { name: "Analyze Code" }).click();
  await page.getByText(/S1 · a b.ts/).click();
  await expect(page.getByText("export const preview = 1")).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Open aaaaaaa/ }),
  ).toHaveAttribute(
    "href",
    "https://github.com/unit/demo/blob/" + sha + "/a%20b.ts#L2-L4",
  );
  expect(actions).toEqual(["index"]);
});
