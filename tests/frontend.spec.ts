import { expect, test } from "@playwright/test";
import { source as axeSource } from "axe-core";
import { login } from "./login";

test("account theme is shared, saved and independent of the browser theme", async ({
  page,
}) => {
  let dark = true;
  let failWrite = true;
  const writes: unknown[] = [];
  await page.route("**/rest/v1/user_preferences?*", async (route) => {
    const request = route.request();
    if (request.method() === "GET")
      return route.fulfill({
        json: { language: "typescript", wrap: true, dark },
      });
    if (request.method() !== "PATCH") return route.fallback();
    const patch = request.postDataJSON();
    writes.push(patch);
    if (failWrite)
      return route.fulfill({
        status: 400,
        json: { message: "Fixture failure" },
      });
    dark = patch.dark;
    return route.fulfill({
      json: { user_id: "50196622-4a5e-4bbc-a34f-21e50c702d9f" },
    });
  });

  const toggle = page.getByRole("button", { name: "Toggle color theme" });
  const saveError = page.getByRole("alert").filter({
    hasText: "Could not save your color theme.",
  });
  const html = page.locator("html");
  await page.goto("/");
  await toggle.click();
  await expect(html).toHaveClass(/\blight\b/);
  await login(page);
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("switch", { name: "Dark mode" });
  await expect(html).toHaveClass(/\bdark\b/);
  await expect(settings).toBeChecked();

  await toggle.click();
  await expect(saveError).toBeVisible();
  await expect(settings).toBeChecked();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(html).toHaveClass(/\bdark\b/);

  failWrite = false;
  await toggle.click();
  await expect(saveError).toHaveCount(0);
  await expect(settings).not.toBeChecked();
  await expect(html).toHaveClass(/\blight\b/);
  await page.reload();
  await expect(settings).not.toBeChecked();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(html).toHaveClass(/\blight\b/);

  await settings.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(html).toHaveClass(/\bdark\b/);
  await page.reload();
  await expect(settings).toBeChecked();
  await expect(html).toHaveClass(/\bdark\b/);
  expect(writes).toEqual([{ dark: false }, { dark: false }, { dark: true }]);

  // The brand link is a client navigation, so this also checks layout cleanup.
  await page.getByRole("link", { name: "ReviewPilot AI home" }).click();
  await expect(html).toHaveClass(/\blight\b/);
  await page.goto("/demo/settings");
  await expect(settings).not.toBeChecked();
  await settings.press("Space");
  await expect(html).toHaveClass(/\bdark\b/);
  await toggle.click();
  await expect(settings).not.toBeChecked();
  await page.goto("/dashboard");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(html).toHaveClass(/\bdark\b/);
  expect(writes).toHaveLength(3);
});

test("mobile keyboard can skip, dismiss navigation and operate the comparison", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/demo/compare");
  const preview = page.getByRole("region", {
    name: "Sample pull request review",
  });
  await expect(preview).toBeVisible();
  const badge = preview.getByText("Medium", { exact: true });
  await expect(badge).toHaveCSS("white-space", "nowrap");
  await expect(badge).toHaveCSS("flex-shrink", "0");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();

  const navigation = page.getByRole("button", { name: "Open navigation" });
  await navigation.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Navigation" });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    await expect(dialog.locator(":focus")).toHaveCount(1);
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(navigation).toBeFocused();

  const after = preview.getByRole("button", { name: "After" });
  await after.press("Enter");
  await expect(after).toBeFocused();
  await expect(after).toHaveCSS("outline-style", "solid");
  await expect(after).toHaveAttribute("aria-pressed", "true");
  await expect(preview.getByText("What changed")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(
    preview.getByRole("region", { name: "Reviewed source" }),
  ).toBeFocused();
});

for (const theme of ["light", "dark"]) {
  test(`preview and demo header meet automated WCAG checks in ${theme} mode`, async ({
    page,
  }) => {
    await page.addInitScript(
      (value) => localStorage.setItem("theme", value),
      theme,
    );
    await page.goto("/demo/compare");
    const preview = page.getByRole("region", {
      name: "Sample pull request review",
    });
    await expect(preview.getByText("Hardcoded credential")).toBeVisible();
    await expect(page.locator("html")).toHaveClass(
      new RegExp(`\\b${theme}\\b`),
    );
    await page.addScriptTag({ content: axeSource });

    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const violations = await page.evaluate(async () => {
        const { axe } = window as typeof window & {
          axe: typeof import("axe-core");
        };
        const { violations } = await axe.run(
          ["header", 'section[aria-label="Sample pull request review"]'],
          {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
            },
          },
        );
        return violations.map(({ id, nodes }) => ({
          id,
          nodes: nodes.map(({ target, failureSummary }) => ({
            target,
            failureSummary,
          })),
        }));
      });
      expect(violations, `${theme} at ${width}px`).toEqual([]);
    }
  });
}
