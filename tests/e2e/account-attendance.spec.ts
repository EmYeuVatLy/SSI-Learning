import { test, expect } from '@playwright/test';
import { api, createFixture } from '../helpers/qa.ts';
import { getVnNow } from '../../shared/time.ts';

test('learner with no course or intake can use daily attendance and request a personal schedule', async ({ page }) => {
  const fixture = await createFixture();
  try {
    const learner = await fixture.addLearner();
    await page.goto('/login');
    await page.locator('#login-username').fill(learner.username);
    await page.locator('#login-password').fill(learner.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.locator('.ssi-shell')).toBeVisible();
    await page.goto('/hoc-vien/cham-cong');
    await expect(page.getByText(/chưa có hồ sơ thực tập chính/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Đăng ký lịch', exact: true }).click();
    const request = page.waitForResponse(response => response.url().endsWith('/attendance/work-schedules'));
    await page.getByRole('button', { name: 'Gửi đề xuất', exact: true }).click();
    const requested = await request;
    expect(requested.status()).toBe(201);
    expect(requested.request().postDataJSON().membershipId).toBeUndefined();
    const { schedule } = await requested.json();
    expect((await api(fixture.admin, `/attendance/work-schedules/${schedule.id}/review`, 'POST', {
      expectedRevision: 1, decision: 'approved', reviewNote: 'QA không cần khóa học',
    })).status).toBe(200);
    // Use a day exception so this assertion remains valid when run on weekends.
    const exception = await api(learner, '/attendance/work-exceptions', 'POST', {
      date: getVnNow().date, reason: 'QA ca làm của tài khoản độc lập',
    });
    expect(exception.status).toBe(201);
    const decision = await api(fixture.admin, `/attendance/work-exceptions/${(await exception.json()).exception.id}/decision`, 'POST', {
      expectedRevision: 1, status: 'approved', note: 'QA đồng ý ngày làm',
    });
    expect(decision.status).toBe(200);
    await page.reload();
    const start = page.getByRole('button', { name: 'Bắt đầu ca', exact: true });
    await expect(start).toBeEnabled();
    const started = page.waitForResponse(response => response.url().endsWith('/attendance/clock-in'));
    await start.click();
    const startedResponse = await started;
    expect(startedResponse.status()).toBe(200);
    expect((await startedResponse.json()).record.intake_id).toBeNull();
    await expect(start).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Kết thúc ca', exact: true })).toBeEnabled();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  } finally {
    await fixture.cleanup();
  }
});
