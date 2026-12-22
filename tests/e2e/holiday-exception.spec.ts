import { test, expect } from "@playwright/test";
import { createFixture, api } from "../helpers/qa.ts";
import { getVnNow } from "../../shared/time.ts";
test("phone learner requests a holiday exception and assigned mentor approves through the UI", async ({
  browser,
}) => {
  const f = await createFixture(),
    lc = await browser.newContext({ viewport: { width: 390, height: 844 } }),
    mc = await browser.newContext();
  try {
    const today = getVnNow().date;
    expect(
      (
        await api(f.admin, "/calendar-holidays", "POST", {
          title: "QA ngày nghỉ kiểm tra ngoại lệ",
          startsOn: today,
          endsOn: today,
          note: "QA calendar holiday",
        })
      ).status,
    ).toBe(201);
    const learner = await lc.newPage(),
      mentor = await mc.newPage();
    for (const [page, user] of [
      [learner, f.learner],
      [mentor, f.mentor],
    ] as const) {
      await page.goto("/login");
      await page.locator("#login-username").fill(user.username);
      await page.locator("#login-password").fill(user.password);
      await page
        .getByRole("button", { name: "Đăng nhập", exact: true })
        .click();
      await expect(page.locator(".ssi-shell")).toBeVisible();
    }
    await learner.goto("/hoc-vien/cham-cong");
    await expect(
      learner.getByRole("button", { name: "Bắt đầu ca", exact: true }),
    ).toBeDisabled();
    await learner.getByRole("button", { name: "Đề xuất ngoại lệ", exact: true }).click();
    await learner
      .getByLabel("Ngày đi làm ngoại lệ", { exact: true })
      .fill(today);
    await learner
      .getByLabel("Lý do đi làm ngoại lệ", { exact: true })
      .fill("QA hỗ trợ sự kiện ngày nghỉ tại chi nhánh");
    await learner
      .getByRole("button", { name: "Gửi đề xuất", exact: true })
      .click();
    await expect(
      learner.getByRole("button", { name: "Rút ngoại lệ", exact: true }),
    ).toBeVisible();
    await expect(
      learner.getByRole("button", { name: "Bắt đầu ca", exact: true }),
    ).toBeDisabled();
    await mentor.goto("/quan-tri/cham-cong");
    await mentor.getByRole("group",{name:"Phân mục bảng công"}).getByRole("button",{name:"Ngoại lệ",exact:true}).click();
    await mentor
      .getByRole("row")
      .filter({ hasText: f.learner.username })
      .getByRole("button", { name: "Xem xét ngoại lệ", exact: true })
      .click();
    const dialog = mentor.getByRole("dialog", {
      name: "Duyệt ngoại lệ đi làm",
      exact: true,
    });
    await dialog
      .getByLabel("Phản hồi ngoại lệ", { exact: true })
      .fill("Đồng ý theo phạm vi phụ trách QA");
    await dialog
      .getByRole("button", { name: "Lưu quyết định ngoại lệ", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    await learner.reload();
    await expect(
      learner.getByRole("button", { name: "Bắt đầu ca", exact: true }),
    ).toBeEnabled();
    await learner
      .getByRole("button", { name: "Bắt đầu ca", exact: true })
      .click();
    await expect(
      learner.getByRole("button", { name: "Bắt đầu ca", exact: true }),
    ).toHaveCount(0);
  } finally {
    await lc.close();
    await mc.close();
    await f.cleanup();
  }
});
