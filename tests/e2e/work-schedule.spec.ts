import { test, expect, type Page } from "@playwright/test";
import { createFixture, type QaUser } from "../helpers/qa.ts";
import { getVnNow } from "../../shared/time.ts";
import { WORK_DAY_OPTIONS, workDaysLabel } from "../../shared/work-schedule.ts";
test("learner votes a weekly schedule; admin approves, mentor rejects a change and learner can withdraw", async ({
  browser,
}) => {
  const f = await createFixture({ withWorkSchedule: false }),
    contexts = await Promise.all([
      browser.newContext(),
      browser.newContext(),
      browser.newContext(),
    ]);
  const [learner, admin, mentor] = await Promise.all(
    contexts.map((c) => c.newPage()),
  );
  async function login(page: Page, u: QaUser) {
    await page.goto("/login");
    await page.locator("#login-username").fill(u.username);
    await page.locator("#login-password").fill(u.password);
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(page.locator(".ssi-shell")).toBeVisible();
  }
  const today = getVnNow().date,
    weekday = new Date(today + "T00:00:00Z").getUTCDay() || 7;
  async function selectDays(days: number[]) {
    for (const d of WORK_DAY_OPTIONS)
      await learner
        .getByRole("checkbox", { name: d.label, exact: true })
        .setChecked(days.includes(d.value));
  }
  try {
    await login(learner, f.learner);
    await learner.getByRole("navigation",{name:"Điều hướng chính"})
      .getByRole("button", { name: "Chấm công", exact: true })
      .click();
    await expect(
      learner.getByText(
        "Thứ 2 – Thứ 6",
        { exact: true },
      ),
    ).toBeVisible();
    if (weekday > 5)
      await expect(
        learner.getByRole("button", { name: "Bắt đầu ca", exact: true }),
      ).toBeDisabled();
    await learner.getByRole("button", { name: "Đăng ký lịch", exact: true }).click();
    await selectDays([weekday]);
    await learner.getByLabel("Ngày bắt đầu áp dụng").fill(today);
    await learner
      .getByLabel("Ghi chú lịch đi làm")
      .fill("Đi làm theo lịch học đã thống nhất");
    await learner
      .getByRole("button", { name: "Gửi đề xuất", exact: true })
      .click();
    await expect(
      learner.getByText("Đề xuất lịch đang chờ duyệt", { exact: true }),
    ).toBeVisible();
    await learner.screenshot({
      path: ".review/work-schedule-pending.png",
      fullPage: true,
    });
    await login(admin, f.admin);
    await admin
      .getByRole("button", { name: "Bảng công & xác nhận", exact: true })
      .click();
    await admin.getByRole("button",{name:"Lịch đi làm",exact:true}).click();
    const adminRow = admin
      .getByRole("row")
      .filter({ hasText: f.learner.username });
    await adminRow
      .getByRole("button", { name: "Xem xét lịch", exact: true })
      .click();
    let dialog = admin.getByRole("dialog", {
      name: "Duyệt đề xuất lịch đi làm",
      exact: true,
    });
    await dialog.getByLabel("Phản hồi lịch đi làm").fill("Đồng ý lịch cá nhân");
    await dialog
      .getByRole("button", { name: "Lưu quyết định lịch", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    await learner.reload();
    await expect(
      learner.getByRole("heading", {name:workDaysLabel([weekday]),
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      learner.getByRole("button", { name: "Bắt đầu ca", exact: true }),
    ).toBeEnabled();
    await learner
      .getByRole("button", { name: "Bắt đầu ca", exact: true })
      .click();
    await expect(
      learner.getByRole("button", { name: "Bắt đầu ca", exact: true }),
    ).toHaveCount(0);
    await learner
      .getByRole("button", { name: "Kết thúc ca", exact: true })
      .click();
    await learner.getByRole("button", { name: "Đăng ký lịch", exact: true }).click();
    await selectDays([weekday === 7 ? 1 : weekday + 1]);
    await learner
      .getByRole("button", { name: "Gửi đề xuất", exact: true })
      .click();
    await expect(
      learner.getByText("Đề xuất lịch đang chờ duyệt", { exact: true }),
    ).toBeVisible();
    await login(mentor, f.mentor);
    await mentor
      .getByRole("button", { name: "Bảng công & xác nhận", exact: true })
      .click();
    await mentor.getByRole("button",{name:"Lịch đi làm",exact:true}).click();
    await mentor
      .getByRole("row")
      .filter({ hasText: f.learner.username })
      .getByRole("button", { name: "Xem xét lịch", exact: true })
      .click();
    dialog = mentor.getByRole("dialog", {
      name: "Duyệt đề xuất lịch đi làm",
      exact: true,
    });
    await dialog.getByLabel("Quyết định lịch").selectOption("rejected");
    await dialog
      .getByLabel("Phản hồi lịch đi làm")
      .fill("Cần giữ lịch đã thống nhất tại chi nhánh");
    await dialog
      .getByRole("button", { name: "Lưu quyết định lịch", exact: true })
      .click();
    await expect(dialog).toHaveCount(0);
    await learner.reload();
    await expect(
      learner.getByText("Cần giữ lịch đã thống nhất tại chi nhánh", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      learner.getByRole("heading", {name:workDaysLabel([weekday]),
        exact: true,
      }),
    ).toBeVisible();
    await learner.getByRole("button", { name: "Đăng ký lịch", exact: true }).click();
    await learner
      .getByRole("button", { name: "Gửi đề xuất", exact: true })
      .click();
    await learner
      .getByRole("button", { name: "Rút đề xuất lịch", exact: true })
      .click();
    await expect(learner.locator("#v4-work-schedule")
      .getByText("Đã rút", { exact: true })).toBeVisible();
    await expect(
      learner.getByRole("button", { name: "Đăng ký lịch", exact: true }),
    ).toBeEnabled();
    await learner.screenshot({
      path: ".review/work-schedule-learner.png",
      fullPage: true,
    });
    await admin.reload();
    await admin.getByRole("group", { name: "Phân mục bảng công" })
      .getByRole("button", { name: "Lịch đi làm", exact: true }).click();
    await admin
      .getByLabel("Trạng thái lịch", { exact: true })
      .selectOption("all");
    await expect(admin.getByRole("row").filter({hasText:f.learner.username})
      .filter({hasText:"Đã rút"})).toBeVisible();
    await admin.screenshot({
      path: ".review/work-schedule-admin.png",
      fullPage: true,
    });
  } finally {
    for (const c of contexts) await c.close();
    await f.cleanup();
  }
});
