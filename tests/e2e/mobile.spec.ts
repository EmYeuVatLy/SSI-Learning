import { test, expect, type Page } from "@playwright/test";
import { createFixture, type QaUser } from "../helpers/qa.ts";
let f: Awaited<ReturnType<typeof createFixture>>;
test.beforeAll(async () => {
  f = await createFixture();
});
test.afterAll(async () => {
  if (f) await f.cleanup();
});
async function login(page: Page, u: QaUser) {
  await page.goto("/login");
  await page.locator("#login-username").fill(u.username);
  await page.locator("#login-password").fill(u.password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.locator(".ssi-shell")).toBeVisible();
}
async function fits(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(() =>
      page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    )
    .toBeLessThanOrEqual(2);
}
for (const width of [360, 390, 414, 768, 1440]) {
  test(`learner core pages fit ${width}px and menu/search remain usable`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page, f.learner);
    for (const path of [
      "/hoc-vien",
      "/hoc-vien/cham-cong",
      "/hoc-vien/lich-hoc",
      `/hoc-vien/khoa-hoc/${f.courseId}`,
    ]) {
      await page.goto(path);
      await expect(page.locator(".ssi-shell main h1")).toBeVisible();
      await fits(page);
    }
    if (width < 1024) {
      await page
        .getByRole("button", { name: "Mở menu điều hướng", exact: true })
        .click();
      await expect(
        page.getByRole("navigation", { name: "Điều hướng chính" }),
      ).toBeVisible();
      await page
        .getByRole("navigation", { name: "Điều hướng chính" })
        .getByRole("button", { name: "Chấm công", exact: true })
        .click();
      await expect(page.locator(".ssi-shell main h1")).toContainText(
        "Chấm công",
      );
      await page
        .getByRole("button", { name: "Tìm kiếm trên điện thoại", exact: true })
        .click();
      await expect(page.getByRole("searchbox")).toBeVisible();
      await fits(page);
    }
  });
  test(`admin core pages and course form fit ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page, f.admin);
    for (const path of [
      "/quan-tri",
      "/quan-tri/cham-cong",
      "/quan-tri/nhan-su",
      "/quan-tri/khoa-hoc",
    ]) {
      await page.goto(path);
      await expect(page.locator(".ssi-shell main h1")).toBeVisible();
      await fits(page);
    }
    await page
      .getByRole("button", { name: "Tạo khóa học mới", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await fits(page);
    await dialog.locator("#course-name").fill("QA form mobile chưa lưu");
    await page.keyboard.press("Escape");
    const prompt = page.getByRole("dialog",{name:"Đóng biểu mẫu và bỏ thay đổi?"});
    await prompt.getByRole("button",{name:"Tiếp tục sửa"}).click();
    await expect(prompt).toHaveCount(0);
    await expect(dialog.locator("#course-name")).toHaveValue("QA form mobile chưa lưu");
    await page.keyboard.press("Escape");
    await prompt.getByRole("button",{name:"Bỏ thay đổi"}).click();
    await expect(dialog).toHaveCount(0);
  });
}
