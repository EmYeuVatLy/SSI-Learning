import { test, expect, type Page } from "@playwright/test";
import { createFixture, api, type QaUser } from "../helpers/qa.ts";
import {qaCourseCard,openQaCourse} from '../helpers/course-ui.ts';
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
async function course(page: Page, staff = false) {
  await openQaCourse(page,f,staff);
}
test("assignment upload and timed exam use separate working creation forms", async ({
  page,
}) => {
  await login(page, f.admin);
  await page
    .getByRole("button", { name: "Khóa học & đợt", exact: true })
    .click();
  await (await qaCourseCard(page,f))
    .getByRole("button", { name: "Tạo bài nộp tệp", exact: true })
    .click();
  let form = page.getByRole("dialog");
  await expect(form.getByPlaceholder("Nhập thêm một câu hỏi...")).toHaveCount(
    0,
  );
  await form.locator("#content-title").fill("Bài nộp tệp riêng QA");
  const assignment = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/assignments") && r.request().method() === "POST",
  );
  await form
    .getByRole("button", { name: "Lưu vào khóa học", exact: true })
    .click();
  expect((await assignment).status()).toBe(201);
  await expect(form).toHaveCount(0);
  await (await qaCourseCard(page,f))
    .getByRole("button", { name: "Tạo kỳ kiểm tra / tự luận", exact: true })
    .click();
  form = page.getByRole("dialog");
  await form.locator("#content-title").fill("Kỳ kiểm tra riêng QA");
  await form.getByPlaceholder("Nhập thêm một câu hỏi...").fill("1+1 bằng mấy?");
  await form.getByPlaceholder("Lựa chọn A", { exact: true }).fill("2");
  await form.getByPlaceholder("Lựa chọn B", { exact: true }).fill("3");
  await form.getByLabel('Đáp án đúng A câu 1').check();
  const exam = page.waitForResponse(
    (r) =>
      r.url().endsWith(`/api/courses/${f.courseId}/quizzes`) &&
      r.request().method() === "POST",
  );
  await form
    .getByRole("button", { name: "Lưu vào khóa học", exact: true })
    .click();
  expect((await exam).status()).toBe(201);
  await expect(form).toHaveCount(0);
});
test("staff preview is interactive and learner starts, answers and submits an actual quiz", async ({
  browser,
}) => {
  const created = await api(f.admin, `/courses/${f.courseId}/quizzes`, "POST", {
    title: "Đề thao tác QA",
    dueAt: new Date(Date.now() + 86400000).toISOString(),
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
  expect(created.status).toBe(201);
  const ac = await browser.newContext(),
    lc = await browser.newContext();
  const admin = await ac.newPage(),
    learner = await lc.newPage();
  try {
    await login(admin, f.admin);
    await course(admin, true);
    await admin.getByRole("tab", { name: "Kỳ kiểm tra", exact: true }).click();
    await admin
      .getByText("Đề thao tác QA", { exact: true })
      .locator("..")
      .locator("..")
      .getByRole("button", { name: "Xem thử đề kiểm tra", exact: true })
      .click();
    const preview = admin.getByRole("dialog");
    await preview.getByRole("radio", { name: "2", exact: true }).check();
    await expect(
      preview.getByRole("radio", { name: "2", exact: true }),
    ).toBeChecked();
    await preview.getByRole("button", { name: "Đóng xem thử", exact: true }).click();
    await login(learner, f.learner);
    await course(learner);
    await learner
      .getByRole("tab", { name: "Kỳ kiểm tra", exact: true })
      .click();
    await learner
      .getByText("Đề thao tác QA", { exact: true })
      .locator("..")
      .locator("..")
      .getByRole("button", { name: "Mở bài kiểm tra", exact: true })
      .click();
    await learner.getByRole('checkbox',{name:/Tôi đã đọc/}).check();await learner.getByRole("button", { name: /Bắt đầu làm bài/ }).click();
    const modal = learner.getByRole("dialog");
    await expect(
      modal.getByText("Thời gian còn lại (theo máy chủ):"),
    ).toBeVisible();
    const saved = learner.waitForResponse(
      (r) => r.url().endsWith("/answer") && r.request().method() === "POST",
    );
    await modal.getByRole("radio", { name: "2", exact: true }).check();
    expect((await saved).status()).toBe(200);
    await modal
      .getByRole("button", { name: "Nộp bài kiểm tra", exact: true })
      .click();
    await modal.getByRole("button", { name: "Xác nhận nộp bài", exact: true }).click();
    await expect(modal.getByText("100/100", { exact: true })).toBeVisible();
  } finally {
    await ac.close();
    await lc.close();
  }
});
test("admin edits course roadmap and learner submits text plus an arbitrary file", async ({
  browser,
}) => {
  const ac = await browser.newContext(),
    lc = await browser.newContext();
  const admin = await ac.newPage(),
    learner = await lc.newPage();
  try {
    await login(admin, f.admin);
    await course(admin, true);
    await admin.getByRole("tab", { name: "Lộ trình", exact: true }).click();
    await admin
      .getByRole("button", { name: "Chỉnh lộ trình khóa", exact: true })
      .click();
    await admin
      .getByLabel("Yêu cầu giai đoạn 1", { exact: true })
      .fill("Nộp kế hoạch xây kênh QA");
    await admin
      .getByRole("button", { name: "Lưu lộ trình", exact: true })
      .click();
    await admin.locator("summary").filter({hasText:"Xây kênh"}).click();
    await expect(
      admin.getByText("Nộp kế hoạch xây kênh QA", { exact: true }),
    ).toBeVisible();
    await login(learner, f.learner);
    await course(learner);
    await learner.getByRole("tab", { name: "Lộ trình", exact: true }).click();
    await learner.locator("summary").filter({hasText:"Xây kênh"}).click();
    await learner
      .getByLabel("Bài nộp Xây kênh", { exact: true })
      .fill("Kế hoạch thực hiện của học viên QA");
    await learner
      .getByLabel("Tệp bài nộp Xây kênh", { exact: true })
      .setInputFiles({
        name: "ke-hoach.custom",
        mimeType: "application/octet-stream",
        buffer: Buffer.from("QA attachment"),
      });
    await expect(
      learner.getByText("ke-hoach.custom", { exact: false }),
    ).toBeVisible();
    await learner
      .getByRole("button", { name: "Nộp bài giai đoạn", exact: true })
      .first()
      .click();
    await expect(
      learner.getByText("Kế hoạch thực hiện của học viên QA", { exact: true }),
    ).toBeVisible();
    await learner.reload();
    await learner.getByRole("tab", { name: "Lộ trình", exact: true }).click();
    await learner.locator("summary").filter({hasText:"Xây kênh"}).click();
    await expect(
      learner.getByText("Kế hoạch thực hiện của học viên QA", { exact: true }),
    ).toBeVisible();
    await learner.getByRole("tab", { name: "Checklist", exact: true }).click();
    const group = learner
      .locator("details")
      .filter({
        has: learner.locator("summary").filter({ hasText: "Xây kênh" }),
      });
    await expect(group).toHaveCount(1);
    const toggle = group.locator("summary");
    await expect(group).toHaveJSProperty("open", true);
    await toggle.click();
    await expect(group).toHaveJSProperty("open", false);
    await toggle.click();
    await expect(group).toHaveJSProperty("open", true);
    await expect(
      group.getByRole("button", { name: "Nộp minh chứng", exact: true }),
    ).toHaveCount(6);
  } finally {
    await ac.close();
    await lc.close();
  }
});
test("admin publishes an activity and learner adds a personal calendar note", async ({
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
      .getByRole("button", { name: "Thêm lịch / hoạt động", exact: true })
      .click();
    const form = admin.getByRole("dialog");
    await form.getByLabel("Khóa học của sự kiện").selectOption(f.courseId);
    await form.getByLabel("Loại sự kiện").selectOption("Hoạt động");
    // A future activity also appears under upcoming events until its start time.
    const dayActivity = (page: Page) => page.locator('[data-calendar-panel="day"]')
      .getByText("Tham quan chi nhánh QA", { exact: true });
    await form.getByLabel("Tên sự kiện").fill("Tham quan chi nhánh QA");
    await form
      .getByRole("button", { name: "Lưu sự kiện", exact: true })
      .click();
    await expect(form).toHaveCount(0);
    await expect(dayActivity(admin)).toBeVisible();
    await login(learner, f.learner);
    await learner
      .getByRole("navigation", { name: "Điều hướng chính" })
      .getByRole("button", { name: "Lịch học", exact: true })
      .click();
    await expect(dayActivity(learner)).toBeVisible();
    await learner
      .getByRole("button", { name: "Ghi chú cá nhân", exact: true })
      .click();
    const note = learner.getByRole("dialog");
    await note.getByLabel("Tiêu đề ghi chú").fill("Chuẩn bị sổ tay QA");
    await note
      .getByRole("button", { name: "Lưu ghi chú", exact: true })
      .click();
    await expect(note).toHaveCount(0);
    await expect(
      learner.locator('[data-calendar-panel="day"]').getByText("Chuẩn bị sổ tay QA", { exact: true }),
    ).toBeVisible();
    await admin.reload();
    await expect(dayActivity(admin)).toBeVisible();
    await expect(
      admin.getByText("Chuẩn bị sổ tay QA", { exact: true }),
    ).toHaveCount(0);
    await admin.screenshot({ path: ".review/feedback5-calendar.png" });
  } finally {
    await ac.close();
    await lc.close();
  }
});
