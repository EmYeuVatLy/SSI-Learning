import { test, expect, chromium, webkit, type Page } from "@playwright/test";
import { createFixture, api } from "../helpers/qa.ts";
async function fits(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(2);
}
test.use({ channel: undefined });
for (const engine of ["chromium", "webkit"] as const) {
  test(`${engine} phone upload, rotate and resume quiz with delayed responses`, async () => {
    const browser = await (engine === "webkit"
      ? webkit.launch({ channel: undefined })
      : chromium.launch({ channel: "chrome" }));
    let f: Awaited<ReturnType<typeof createFixture>> | undefined;
    try {
      f = await createFixture();
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      const page = await context.newPage();
      // Delay API replies deterministically. This tests pending UI without relying
      // on a fast local network; real radio loss and hardware still need device QA.
      await context.route("**/api/**", async (route) => {
        await new Promise((r) => setTimeout(r, 120));
        await route.continue();
      });
      const created = await api(f.admin, "/assignments", "POST", {
        courseId: f.courseId,
        title: "QA mobile upload",
        dueAt: new Date(Date.now() + 86400000).toISOString(),
      });
      expect(created.status).toBe(201);
      await page.goto("http://localhost:3000/login");
      await page.locator("#login-username").fill(f.learner.username);
      await page.locator("#login-password").fill(f.learner.password);
      await page
        .getByRole("button", { name: "Đăng nhập", exact: true })
        .click();
      await expect(page.locator(".ssi-shell")).toBeVisible();
      await page.goto(`http://localhost:3000/hoc-vien/khoa-hoc/${f.courseId}`);
      await page.getByRole("tab", { name: "Đào tạo", exact: true }).click();
      await page
        .getByRole("button", { name: "Mở & nộp bài", exact: true })
        .click();
      let modal = page.getByRole("dialog");
      await modal
        .locator("#asg-submission-text")
        .fill("Bài làm trên giao diện điện thoại QA");
      const intent = page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/files/upload-url") &&
          r.request().method() === "POST",
      );
      await modal
        .locator("input[type=file]")
        .setInputFiles({
          name: "mobile-proof.txt",
          mimeType: "text/plain",
          buffer: Buffer.from("Mobile upload proof"),
        });
      const payload = await (await intent).json();
      f.storagePaths.push(payload.file.storage_path);
      await expect(
        modal.getByRole("button", { name: "mobile-proof.txt", exact: true }),
      ).toBeVisible();
      await fits(page);
      await modal.getByRole("button", { name: "Nộp bài", exact: true }).click();
      await expect(modal).toHaveCount(0);
      const quiz = await api(
        f.admin,
        `/courses/${f.courseId}/quizzes`,
        "POST",
        {
          title: "QA mobile resume",
          dueAt: new Date(Date.now() + 86400000).toISOString(),
          durationMinutes: 15,
          maxAttempts: 1,
          questions: [
            {
              questionType: "single_choice",
              prompt: "Chọn đáp án 2",
              options: ["2", "3"],
              correctIndices: [0],
              points: 1,
            },
          ],
        },
      );
      expect(quiz.status).toBe(201);
      await page.reload();
      await page.getByRole("tab", { name: "Kỳ kiểm tra", exact: true }).click();
      await page
        .getByRole("button", { name: "Mở bài kiểm tra", exact: true })
        .click();
      await page.getByRole('checkbox',{name:/Tôi đã đọc/}).check();await page.getByRole("button", { name: /Bắt đầu làm bài/ }).click();
      modal = page.getByRole("dialog");
      await expect(
        modal.getByText("Thời gian còn lại (theo máy chủ):", { exact: true }),
      ).toBeVisible();
      const saved = page.waitForResponse(
        (r) => r.url().endsWith("/answer") && r.request().method() === "POST",
      );
      await modal.getByRole("radio", { name: "2", exact: true }).check();
      expect((await saved).status()).toBe(200);
      await page.reload();
      await expect(page).toHaveURL(/\/kiem-tra\//);
      modal = page.getByRole("dialog");
      await expect(
        modal.getByRole("radio", { name: "2", exact: true }),
      ).toBeChecked();
      await page.setViewportSize({ width: 844, height: 390 });
      await fits(page);
      await modal
        .getByRole("button", { name: "Nộp bài kiểm tra", exact: true })
        .click();
    await modal.getByRole("button", { name: "Xác nhận nộp bài", exact: true }).click();
      await expect(modal.getByText("100/100", { exact: true })).toBeVisible();
    } finally {
      await browser.close();
      if (f) await f.cleanup();
    }
  });
}
