import { expect, test } from "@playwright/test";
import { login } from "./login";
import { aggregate, type Activity } from "../src/lib/analytics";

test("analytics rejects anonymous, cross-site and invalid insight requests", async ({
  request,
}) => {
  const url = "/api/analytics?days=7&repo=&source=all";
  expect((await request.get(url)).status()).toBe(401);
  expect(
    (
      await request.post(url, {
        headers: {
          origin: "https://other.test",
          "X-ReviewPilot-Action": "insight",
        },
      })
    ).status(),
  ).toBe(403);
  expect((await request.post(url)).status()).toBe(400);
  expect((await request.get(url + "&user_id=other")).status()).toBe(400);
});

test("signed-in analytics has an empty state and sends no automatic Gemini calls", async ({
  page,
}) => {
  await login(page);
  await page.goto("/analytics");
  await expect(page.getByText("No reviews in this selection")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Print / Save PDF" }),
  ).toBeDisabled();
});

test("analytics filters, explicit insight and print report work on a narrow screen", async ({
  page,
}) => {
  await login(page);
  const now = Date.now();
  const record: Activity = {
    source: "file",
    score: 71,
    repo: "example/app",
    href: "/reviews/abc",
    created: now,
    findings: [{ severity: "High", title: "Missing validation" }],
  };
  let calls = 0;
  await page.route("**/api/analytics?**", async (route) => {
    const request = route.request();
    const isPost = request.method() === "POST";
    const pr = new URL(request.url()).searchParams.get("source") === "pr";
    const data = aggregate(
      pr ? [] : [record, record],
      { days: 7, source: "all", repo: "" },
      now,
    );
    if (isPost) {
      calls++;
      expect(request.headers()["x-reviewpilot-action"]).toBe("insight");
      expect(request.postData()).toBeNull();
    }
    await route.fulfill({
      json: {
        data: { ...data, prUnavailable: false },
        enabled: true,
        advice: isPost
          ? {
              observation: "Consider sample size.",
              action: "Add validation tests.",
              measure: "Repeat next week.",
            }
          : undefined,
      },
    });
  });
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/analytics");
  await expect(
    page.getByText("Missing validation", { exact: false }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    375,
  );
  expect(calls).toBe(0);
  await page.getByRole("button", { name: "Generate insight" }).click();
  await expect(page.getByText("Add validation tests.")).toBeVisible();
  expect(calls).toBe(1);
  await page.emulateMedia({ media: "print" });
  await expect(
    page.getByRole("button", { name: "Generate again" }),
  ).toHaveCount(0);
  await expect(page.getByText("Repository health")).toBeVisible();
  await page.emulateMedia({ media: "screen" });
  await page.getByLabel("Review source").selectOption("pr");
  await expect(page.getByText("No reviews in this selection")).toBeVisible();
  await expect(page.getByText("Add validation tests.")).toHaveCount(0);
});
