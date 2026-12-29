import { test, expect, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { createFixture, api, rootDb, type QaUser } from "../helpers/qa.ts";
import {openQaCourse} from '../helpers/course-ui.ts';
let f: Awaited<ReturnType<typeof createFixture>>;
test.beforeAll(async () => {
  f = await createFixture();
});
test.afterAll(async () => {
  if (f) await f.cleanup();
});
async function login(page: Page, user: QaUser) {
  await page.goto("/login");
  await page.locator("#login-username").fill(user.username);
  await page.locator("#login-password").fill(user.password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.locator(".ssi-shell")).toBeVisible();
}
async function course(page: Page) {
  await openQaCourse(page,f);
  await page.getByRole("tab", { name: "Đào tạo", exact: true }).click();
}
test("icon rail toggles, submission validates both fields and pending status is yellow", async ({
  page,
}) => {
  const created = await api(f.admin, "/assignments", "POST", {
    courseId: f.courseId,
    title: "Bài bắt buộc cả hai QA",
    dueAt: new Date(Date.now() + 86400000).toISOString(),
  });
  expect(created.status).toBe(201);
  await login(page, f.learner);
  expect(
    await page.locator("html").evaluate((e) => getComputedStyle(e).fontFamily),
  ).toContain("Segoe UI");
  await page
    .getByRole("button", { name: "Đóng menu điều hướng", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Mở menu điều hướng", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Mở menu điều hướng", exact: true })
    .click();
  await course(page);
  await page
    .getByRole("button", { name: "Mở & nộp bài", exact: true })
    .first()
    .click();
  const form = page.getByRole("dialog");
  await expect(
    form.getByText("Tệp đính kèm riêng tư (lưu trên kho bảo mật)"),
  ).toHaveCount(0);
  await form.getByRole("button", { name: "Nộp bài", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Hãy bổ sung Nội dung bài làm/Ghi chú nộp bài.",
  );
  await form.locator("#asg-submission-text").fill("Nội dung bài làm QA");
  await form.getByRole("button", { name: "Nộp bài", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Hãy bổ sung Tệp đính kèm.",
  );
  await form.getByRole("button", { name: "Lưu nháp", exact: true }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByText("Đang lưu nháp", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Xem bài nộp & phản hồi", exact: true })
    .first()
    .click();
  await page
    .getByRole("dialog")
    .locator("input[type=file]")
    .setInputFiles({
      name: "bai-qa.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Bai nop QA"),
    });
  await expect(
    page.getByRole("dialog").getByText("bai-qa.txt", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Nộp bài", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText(
    "Bạn đã nộp bài thành công!",
  );
  const status = page.getByText("Chờ chấm bài", { exact: true });
  await expect(status).toBeVisible();
  await expect(status).toHaveAttribute("data-tone", "warning");
  await expect(status).toHaveCSS("background-color", "rgb(255, 244, 219)");
  await page.screenshot({ path: ".review/feedback13-submission.png" });
});
test("forum creation uses a modal editor and safely renders formatting", async ({
  page,
}) => {
  await login(page, f.learner);
  await course(page);
  await expect(
    page.getByPlaceholder("Tiêu đề câu hỏi hoặc chủ đề thảo luận..."),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Tạo diễn đàn", exact: true }).click();
  const form = page.getByRole("dialog", { name: "Tạo diễn đàn", exact: true });
  await form
    .getByPlaceholder("Tiêu đề câu hỏi hoặc chủ đề thảo luận...")
    .fill("Diễn đàn định dạng QA");
  await form
    .getByLabel("Nội dung diễn đàn")
    .fill("Một nội dung cần thảo luận QA");
  await form.getByLabel("Nội dung diễn đàn").press("Control+a");
  await form.getByRole("button", { name: "In đậm", exact: true }).click();
  await form
    .getByRole("button", { name: "Gửi bài viết lên diễn đàn", exact: true })
    .click();
  await expect(form).toHaveCount(0);
  await expect(
    page.getByText("Diễn đàn định dạng QA", { exact: true }),
  ).toBeVisible();
  await page.getByRole('button',{name:'Diễn đàn định dạng QA',exact:true}).click();
  await expect(
    page.locator("strong").filter({ hasText: "Một nội dung cần thảo luận QA" }),
  ).toBeVisible();
});
test("account dialog shows the signed-in staff profile and returns to the same course", async ({ page }) => {
  await login(page, f.admin);
  await openQaCourse(page, f, true);
  const url = page.url();
  const account = page.getByRole("button", { name: "Tài khoản", exact: true });
  const dialog = page.getByRole("dialog");
  await account.click();
  await dialog.getByRole("button", { name: "Hồ sơ cá nhân" }).click();
  await expect(dialog).toContainText(f.admin.username);
  await expect(dialog).toContainText("Tất cả đợt đào tạo");
  await expect(dialog).not.toContainText("Ngày nhận việc");
  await dialog.getByRole("button", { name: "Quay lại" }).click();
  await expect(dialog).toHaveAccessibleName("Tài khoản");
  await dialog.getByRole("button", { name: "Đổi mật khẩu" }).click();
  await expect(dialog).toHaveAccessibleName("Đổi mật khẩu");
  await dialog.locator("#pwd-current").fill("qa-draft");
  await dialog.getByRole("button", { name: "Quay lại" }).click();
  await dialog.getByRole("button", { name: "Đổi mật khẩu" }).click();
  await expect(dialog.locator("#pwd-current")).toHaveValue("");
  await dialog.getByRole("button", { name: "Đóng cửa sổ" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(url);
  await expect(account).toBeFocused();
});

test("password mismatch and successful change show timed messages before leaving the profile", async ({
  page,
}) => {
  await login(page, f.peer);
  await page.goto("/hoc-vien/ho-so");
  const profile = page.getByRole("dialog", { name: "Hồ sơ cá nhân" });
  await expect(profile.getByText(f.peer.username, { exact: true })).toBeVisible();
  await profile.getByRole("button", { name: "Quay lại" }).click();
  await page.getByRole("dialog", { name: "Tài khoản" }).getByRole("button", { name: "Đổi mật khẩu" }).click();
  await expect(page.locator("#pwd-current")).toBeVisible();
  const next = randomBytes(18).toString("base64url");
  await page.locator("#pwd-current").fill(f.peer.password);
  await page.locator("#pwd-new").fill(next);
  await page.locator("#pwd-confirm").fill(next + "x");
  await page
    .getByRole("button", { name: "Lưu thay đổi", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Mật khẩu nhập lại phải giống nhau!",
  );
  await expect(page).toHaveURL(/ho-so/);
  await page.locator("#pwd-confirm").fill(next);
  const start = Date.now();
  await page
    .getByRole("button", { name: "Lưu thay đổi", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Mật khẩu đã được thay đổi thành công!",
  );
  await expect(page).toHaveURL(/ho-so/);
  await expect(page.getByRole("alert")).toContainText(
    "Phiên đăng nhập kết thúc, hãy đăng nhập lại!",
    { timeout: 7500 },
  );
  await expect(page).toHaveURL(/ho-so/);
  await expect(page).toHaveURL(/login/, { timeout: 7500 });
  expect(Date.now() - start).toBeGreaterThanOrEqual(9800);
});
test("admin publishes a holiday range and learners see every date in pale red", async ({
  browser,
}) => {
  const ac = await browser.newContext(),
    lc = await browser.newContext();
  const admin = await ac.newPage(),
    learner = await lc.newPage();
  try {
    await login(admin, f.admin);
    await admin
      .getByRole("button", { name: "Lịch học & hoạt động", exact: true })
      .click();
    await admin
      .getByRole("button", { name: "Thêm ngày nghỉ", exact: true })
      .click();
    const form = admin.getByRole("dialog", {
      name: "Thêm ngày nghỉ",
      exact: true,
    });
    await form.getByLabel("Tên ngày nghỉ").fill("Tết thử nghiệm QA");
    await form.getByLabel("Ngày bắt đầu nghỉ").fill("2027-02-04");
    await form.getByLabel("Ngày kết thúc nghỉ").fill("2027-02-10");
    await form
      .getByRole("button", { name: "Lưu ngày nghỉ", exact: true })
      .click();
    await expect(form).toHaveCount(0);
    await login(learner, f.learner);
    await learner
      .getByRole("navigation", { name: "Điều hướng chính" })
      .getByRole("button", { name: "Lịch học", exact: true })
      .click();
    await learner.getByRole("button", { name: "Chọn tháng và năm", exact: true }).click();
    await learner.getByLabel("Chọn năm", {exact:true}).selectOption("2027");
    await learner.getByLabel("Chọn tháng", {exact:true}).selectOption("1");
    await learner.getByRole("button", { name: "Xong", exact: true }).click();
    for (let day=4;day<=10;day++) {
      const cell=learner.locator('[data-date="2027-02-'+String(day).padStart(2,"0")+'"]');
      await expect(cell).toHaveAttribute("data-holiday", "true");
      await expect(cell).toHaveCSS("background-color", "rgb(253, 245, 246)");
      await expect(cell.getByRole("button",{name:new RegExp(String(day).padStart(2,"0")+"/02/2027 · .*Tết thử nghiệm QA")})).toBeVisible();
    }
    await learner.screenshot({ path: ".review/feedback13-holidays.png" });
  } finally {
    await ac.close();
    await lc.close();
  }
});
test("revoked sessions display the ending notice before redirecting", async ({
  page,
}) => {
  await login(page, f.learner);
  await rootDb.rpc("rpc_revoke_user_sessions", { p_user_id: f.learner.id });
  await page
    .getByRole("button", { name: "Khóa học & thực tập", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Phiên đăng nhập kết thúc, hãy đăng nhập lại!",
  );
  await expect(page).not.toHaveURL(/login/);
  await expect(page).toHaveURL(/login/, { timeout: 7500 });
});
test("quiz displays its opening window and starts fullscreen after opening", async ({
  page,
}) => {
  const dueAt = new Date(Date.now() + 86400000).toISOString();
  const created = await api(f.admin, `/courses/${f.courseId}/quizzes`, "POST", {
    title: "Kiểm tra theo lịch QA",
    opensAt: new Date(Date.now() + 3600000).toISOString(),
    dueAt,
    durationMinutes: 15,
    maxAttempts: 2,
    maxScore: 100,
    passThreshold: 70,
    weight: 20,
    questions: [
      {
        questionType: "single_choice",
        prompt: "1+1 bằng mấy?",
        options: ["2", "3"],
        correctIndices: [0],
        points: 1,
      },
    ],
  });
  const q = await created.json();
  expect(created.status).toBe(201);
  await login(page, f.learner);
  await course(page);
  await page.getByRole("tab", { name: "Kỳ kiểm tra", exact: true }).click();
  const quiz = page.getByRole("article").filter({ hasText: "Kiểm tra theo lịch QA" });
  await expect(quiz.getByText("Chưa mở", { exact: true })).toBeVisible();
  await expect(quiz.getByText(/^Mở bài \d/)).toBeVisible();
  await expect(quiz.getByText(/^Đóng bài \d/)).toBeVisible();
  await page
    .getByRole("button", { name: "Mở bài kiểm tra", exact: true })
    .click();
  let modal = page.getByRole("dialog");
  await expect(modal.getByText(/Kỳ kiểm tra mở lúc/)).toBeVisible();
  await expect(
    modal.getByRole("button", { name: /Bắt đầu làm bài/ }),
  ).toBeDisabled();
  const opened = await api(f.admin, `/quizzes/${q.quiz.id}/schedule`, "PATCH", {
    opensAt: new Date(Date.now() - 60000).toISOString(),
    dueAt,
  });
  expect(opened.status).toBe(200);
  await page.reload();
  modal = page.getByRole("dialog");
  await modal.getByRole('checkbox',{name:/Tôi đã đọc/}).check();await modal.getByRole("button", { name: /Bắt đầu làm bài/ }).click();
  await expect(
    modal.getByText("Thời gian còn lại (theo máy chủ):"),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
    .toBe(true);
});
