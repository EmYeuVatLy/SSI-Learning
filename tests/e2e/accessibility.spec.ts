import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createFixture } from "../helpers/qa.ts";
test("core desktop and phone screens pass the automated WCAG AA checks", async ({
  browser,
}) => {
  const f = await createFixture(),
    context = await browser.newContext();
  const page = await context.newPage();
  const scan = async () => {
    await page.evaluate(() => document.fonts.ready);
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(
      result.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target),
      })),
    ).toEqual([]);
  };
  try {
    await page.goto("/login");
    await expect(page.locator("#login-username")).toBeEnabled();
    await scan();
    await page.locator("#login-username").fill(f.learner.username);
    await page.locator("#login-password").fill(f.learner.password);
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(page.locator(".ssi-shell")).toBeVisible();
    await scan();
    await page.goto("/hoc-vien/cham-cong");
    await expect(page.locator(".ssi-shell main h1")).toBeVisible();
    await scan();
    await page.setViewportSize({ width: 390, height: 844 });
    await scan();
  } finally {
    await context.close();
    await f.cleanup();
  }
});
