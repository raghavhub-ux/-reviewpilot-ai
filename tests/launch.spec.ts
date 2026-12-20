import { expect, test } from "@playwright/test";

test("the public comparison and the demo use local checks", async ({
  page,
}) => {
  const calls: string[] = [];
  page.on("request", (r) => {
    if (
      new URL(r.url()).pathname.startsWith("/api/") ||
      r.url().includes("generativelanguage.googleapis.com")
    )
      calls.push(r.url());
  });
  await page.goto("/");
  const preview = page.getByRole("region", {
    name: "Sample pull request review",
  });
  await expect(preview.getByText("Hardcoded credential")).toBeVisible();
  await preview.getByRole("button", { name: "After" }).click();
  await expect(preview.getByText("What changed")).toBeVisible();
  await expect(preview.locator("[aria-live]")).toHaveText("100/100");
  await preview.getByRole("button", { name: "Before" }).click();
  await expect(preview.locator("[aria-live]")).toHaveText("82/100");
  await page.getByRole("link", { name: "Try live demo" }).first().click();
  await page.getByRole("link", { name: /Compare fixes/ }).click();
  await page.getByRole("button", { name: "After" }).click();
  await expect(page.getByText("What changed")).toBeVisible();
  await page.getByRole("link", { name: "Try the editor" }).click();
  await page.getByRole("button", { name: "Run review" }).click();
  await expect(page.getByText("Hardcoded credential")).toBeVisible();
  expect(calls).toEqual([]);
  await page.getByRole("link", { name: "Sign up", exact: true }).click();
  await expect(page).toHaveURL(/\/signup$/);
});
test("mobile menu, theme, prices and footer", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Navigation", exact: true });
  await menu.click();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await menu.click();
  await page
    .getByRole("navigation", { name: "Mobile" })
    .getByText("Pricing")
    .click();
  await expect(page.getByText(/Checkout is unavailable/)).toBeVisible();
  await page.getByLabel("Toggle color theme").click();
  await expect(page.locator("html")).toHaveClass(/light/);
  await page.getByRole("contentinfo").getByText("Privacy policy").click();
  await expect(page.getByText(/Owner review required/)).toBeVisible();
  await menu.click();
  await page
    .getByRole("navigation", { name: "Mobile" })
    .getByText("Log in")
    .click();
  await expect(page).toHaveURL(/\/login$/);
});
test("public pages, social metadata and crawler boundaries", async ({
  page,
  request,
}) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  const paths = [
    "/",
    "/pricing",
    "/about",
    "/contact",
    "/terms",
    "/privacy",
    "/features",
  ];
  expect(xml.match(/<loc>/g)).toHaveLength(paths.length);
  expect(xml).not.toMatch(/dashboard|\/demo|\/reviews/);
  for (const pathname of paths) {
    await page.goto(pathname);
    await expect(page.locator("h1")).toHaveCount(1);
    const canonical = await page
      .locator('link[rel="canonical"]')
      .getAttribute("href");
    expect(new URL(canonical!).pathname).toBe(pathname);
    expect(xml).toContain(canonical);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      /share\.png$/,
    );
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      "content",
      "summary_large_image",
    );
  }
  for (const width of [360, 768, 1280, 1920]) {
    await page.setViewportSize({ width, height: 850 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  for (const url of [
    "/robots.txt",
    "/share.png",
    "/icon.svg",
    "/apple-icon.png",
  ])
    expect((await request.get(url)).ok(), url).toBeTruthy();
  const res = await page.goto("/missing-page");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("link", { name: "Back home" })).toBeVisible();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
    "content",
    /noindex/,
  );
});
