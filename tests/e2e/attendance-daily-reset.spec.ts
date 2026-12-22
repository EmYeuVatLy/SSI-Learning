import { test, expect } from '@playwright/test';
import { createFixture, api, rootDb, row } from '../helpers/qa.ts';
import { getVnNow } from '../../shared/time.ts';

test('a forgotten checkout keeps its history and permits a new daily shift with clear button colors', async ({ page }) => {
  const fixture = await createFixture();
  try {
    const previous = new Date(Date.parse(getVnNow().date + 'T00:00:00Z') - 7 * 86400000).toISOString().slice(0, 10);
    await row(rootDb.from('intakes').update({ start_date: previous }).eq('id', fixture.intakeId).select('id'));
    await row(rootDb.from('intake_memberships').update({ internship_start_date: previous })
      .eq('user_id', fixture.learner.id).eq('intake_id', fixture.intakeId).select('id'));
    await row(rootDb.from('work_schedule_requests').update({ effective_from: previous, approved_from: previous })
      .eq('learner_id', fixture.learner.id).eq('intake_id', fixture.intakeId).select('id'));
    const oldResponse = await api(fixture.admin, '/attendance/manual', 'POST', {
      userId: fixture.learner.id, workDate: previous, clockIn: '08:00', clockOut: null,
      evidence: 'QA mô phỏng ca cũ thiếu giờ ra', reason: 'Kiểm tra mở ca theo từng ngày',
    });
    expect(oldResponse.status).toBe(201);
    const old = (await oldResponse.json()).record;

    await page.goto('/login');
    await page.locator('#login-username').fill(fixture.learner.username);
    await page.locator('#login-password').fill(fixture.learner.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.locator('.ssi-shell')).toBeVisible();
    await page.goto('/hoc-vien/cham-cong');
    const start = page.getByRole('button', { name: 'Bắt đầu ca', exact: true });
    await expect(start).toBeEnabled();
    await expect(start).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(start).toHaveCSS('background-color', 'rgb(200, 16, 46)');
    const submitted = page.waitForResponse(response => response.url().endsWith('/attendance/clock-in'));
    await start.click();
    expect((await submitted).status()).toBe(200);
    await expect(start).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Kết thúc ca', exact: true })).toBeEnabled();
    const retries = await Promise.all([1, 2].map(() => api(fixture.learner, '/attendance/clock-in', 'POST')));
    expect(retries.map(response => response.status)).toEqual([200, 200]);
    const ids = await Promise.all(retries.map(async response => (await response.json()).record.id));
    expect(new Set(ids).size).toBe(1);
    const preserved = await row<{ self_clock_out: string | null; check_out_status: string; revision: number }>(
      rootDb.from('attendance_records').select('self_clock_out,check_out_status,revision').eq('id', old.id).single(),
    );
    expect(preserved).toEqual({ self_clock_out: null, check_out_status: 'Chưa bấm', revision: old.revision });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: '.review/attendance-reset-mobile.png', fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  } finally {
    await fixture.cleanup();
  }
});

test('attendance resets at Vietnamese midnight while the page remains open', async ({ page }) => {
  const fixture = await createFixture();
  try {
    expect((await api(fixture.learner, '/attendance/clock-in', 'POST')).status).toBe(200);
    await page.goto('/login');
    await page.locator('#login-username').fill(fixture.learner.username);
    await page.locator('#login-password').fill(fixture.learner.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.locator('.ssi-shell')).toBeVisible();
    await page.goto('/hoc-vien/cham-cong');
    const start = page.getByRole('button', { name: 'Bắt đầu ca', exact: true });
    await expect(page.getByRole('button', { name: 'Kết thúc ca', exact: true })).toBeVisible();
    await expect(start).toHaveCount(0);
    await page.bringToFront();
    const midnight = new Date(getVnNow().date + 'T23:59:59.500+07:00');
    const offset = midnight.getTime() - Date.now();
    // Focus also triggers the session/workspace probes. All mocked server clocks
    // must advance together so a parallel response cannot restore the real day.
    await page.route('**/api/**', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, headers: {
        ...response.headers(), 'x-server-time': new Date(Date.now() + offset).toISOString(),
      } });
    });
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith('/api/time') && response.ok()),
      page.evaluate(() => window.dispatchEvent(new Event('focus'))),
    ]);
    await expect(start).toBeEnabled();
    const nextDay = getVnNow(new Date(midnight.getTime() + 1000)).date.split('-').reverse().join('/');
    await expect(page.locator('.v4-clock-row')).toContainText(nextDay);
    await expect(page.getByRole('button', { name: 'Kết thúc ca', exact: true })).toHaveCount(0);
    await expect(page.locator('.ssi-main')).toContainText('Chưa bắt đầu');
  } finally {
    await fixture.cleanup();
  }
});
