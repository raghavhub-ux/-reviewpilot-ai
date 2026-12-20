import { login } from "./login";
import { test, expect } from "@playwright/test";
import { samples, sampleAnalysis } from "./api/fixtures";

for (const sample of samples)
  test(
    "analyze " + sample.language + " through the editor",
    async ({ page, context }) => {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      let submitted: unknown;
      const analysis = sampleAnalysis(sample.code);
      const report = {
        id: crypto.randomUUID(),
        created: Date.now(),
        source: "gemini",
        model: "gemini-test",
        ...analysis,
        findings: [
          ...analysis.findings,
          {
            ...analysis.findings[0],
            severity: "Critical",
            line: null,
            title: "Example file-wide finding",
          },
        ],
      };
      await page.route("**/api/review", async (route) => {
        if (route.request().method() === "GET")
          return route.fulfill({ json: { available: true } });
        submitted = route.request().postDataJSON();
        await route.fulfill({ json: report });
      });
      await login(page);
      await page.goto("/editor");
      await page
        .getByLabel("Language", { exact: true })
        .selectOption(sample.language);
      const lines = page.locator(".monaco-editor .view-lines").first();
      await lines.click();
      await page.keyboard.press("Control+a");
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.evaluate(
        (code) => navigator.clipboard.writeText(code),
        sample.code,
      );
      await page.keyboard.press("Control+v");
      await expect(
        page.getByText(sample.code.length + " characters", { exact: false }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Analyze Code" }).click();
      await expect(page.getByText(analysis.summary)).toBeVisible();
      expect(submitted).toMatchObject(sample);
      await expect(page.getByText("Gemini AI · gemini-test")).toBeVisible();
      await expect(page.getByText("O(1)", { exact: true })).toHaveCount(2);
      await page.getByLabel("Issue severity").selectOption("Critical");
      await expect(page.getByText("Incorrect operator")).toHaveCount(0);
      await expect(page.getByText(/File-wide ·/)).toBeVisible();
      if (sample.language === "python") {
        await page.getByLabel("Copy improved code").click();
        // The Windows clipboard converts line endings to CRLF.
        const copied = await page.evaluate(() =>
          navigator.clipboard.readText(),
        );
        expect(copied.replaceAll("\r\n", "\n")).toBe(analysis.improvedCode);
        await page.getByRole("button", { name: "Compare changes" }).click();
        await expect(page.locator(".monaco-diff-editor")).toBeVisible();
        await page.getByRole("button", { name: "Show improved" }).click();
        await expect(page.locator(".monaco-diff-editor")).toHaveCount(0);
        await page.getByRole("button", { name: "Compare changes" }).click();
        await expect(page.locator(".monaco-diff-editor")).toBeVisible();
        await page.setViewportSize({ width: 360, height: 800 });
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
          .toBe(360);
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.getByRole("link", { name: "Dashboard" }).click();
        await expect(page.getByLabel("Review source")).toHaveCount(0);
        await expect(page.getByText("62/100")).toBeVisible();
        await expect(page.getByText("Demo · acme/web")).toHaveCount(0);
      }
      expect(errors).toEqual([]);
    },
  );
test("failed and cancelled analysis stays in the editor and never creates a demo result", async ({
  page,
}) => {
  let count = 0;
  // Keep the final response in flight until the browser actually clicks Cancel.
  let release!: () => void;
  const cancelled = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/review", async (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { available: true } });
    count++;
    if (count === 1)
      return route.fulfill({ status: 429, json: { error: "limited" } });
    if (count === 2) return route.fulfill({ json: { score: 150 } });
    if (count === 3)
      return route.fulfill({ status: 503, json: { error: "credentials" } });
    await cancelled;
    await route.fulfill({
      json: {
        source: "gemini",
        model: "gemini-test",
        ...sampleAnalysis("line one"),
      },
    });
  });
  await login(page);
  await page.goto("/editor");
  const button = page.getByRole("button", { name: "Analyze Code" });
  for (const message of [
    /limit reached/,
    /invalid review/,
    /rejected the server credentials/,
  ]) {
    await button.click();
    await expect(page.getByText(message)).toBeVisible();
    await expect(page).toHaveURL(/editor$/);
  }
  await button.click();
  await expect.poll(() => count).toBe(4);
  await page.getByRole("button", { name: "Cancel" }).click();
  release();
  await expect(button).toBeEnabled();
  await page.getByRole("link", { name: "Open local demo" }).click();
  await page.getByRole("button", { name: "Run review" }).click();
  await expect(page.getByText("Demo review · Local checks")).toBeVisible();
  await expect(page.getByText("Improved code")).toHaveCount(0);
  expect(count).toEqual(4);
});
test("unconfigured server, invalid bodies and empty editor", async ({
  request,
  page,
}) => {
  expect((await request.get("/api/review")).status()).toBe(401);
  expect(
    (await request.post("/api/review", { data: samples[0] })).status(),
  ).toBe(401);
  await login(page);
  expect(await (await page.request.get("/api/review")).json()).toEqual({
    available: false,
  });
  expect(
    (
      await page.request.post("/api/review", {
        data: { ...samples[0], file: "test.py" },
      })
    ).status(),
  ).toBe(503);
  expect(
    (
      await page.request.post("/api/review", {
        data: { code: "", language: "python" },
      })
    ).status(),
  ).toBe(400);
  await page.goto("/editor");
  await expect(page.getByText(/Gemini unavailable/)).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(
    page.getByRole("button", { name: "Analyze Code" }),
  ).toBeDisabled();
});
