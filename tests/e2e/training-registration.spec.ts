import { test, expect, type Page } from '@playwright/test';
import { createFixture, rootDb, row, type QaUser } from '../helpers/qa.ts';
import { getVnNow } from '../../shared/time.ts';

async function login(page: Page, actor: QaUser) {
  await page.goto('/login');
  await page.locator('#login-username').fill(actor.username);
  await page.locator('#login-password').fill(actor.password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.locator('.ssi-shell')).toBeVisible();
  await page.goto('/hoc-vien/lich-hoc');
}
const local = (offset: number) => {
  const date = getVnNow(new Date(Date.now() + offset));
  return date.date + 'T' + date.time;
};

test('mentor opens a talkshow vote, a member without course enrollment registers and staff records attendance', async ({ browser }) => {
  const fixture = await createFixture();
  const learner = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const mentor = await browser.newPage();
  try {
    await row(rootDb.from('course_enrollments').delete().eq('course_id', fixture.courseId).eq('user_id', fixture.peer.id).select('id'));
    await login(mentor, fixture.mentor);
    await mentor.goto('/quan-tri/lich-hoc');
    await mentor.getByRole('button', { name: 'Tạo buổi đăng ký', exact: true }).click();
    const form = mentor.getByRole('dialog', { name: 'Tạo buổi training / talkshow', exact: true });
    await form.getByLabel('Đợt tham gia', { exact: true }).selectOption(fixture.intakeId);
    await form.getByLabel('Loại buổi', { exact: true }).selectOption('talkshow');
    await form.getByLabel('Tên buổi', { exact: true }).fill('QA Talkshow đăng ký và điểm danh');
    await form.getByLabel('Bắt đầu buổi (giờ Việt Nam)', { exact: true }).fill(local(3600000));
    await form.getByLabel('Kết thúc buổi (giờ Việt Nam)', { exact: true }).fill(local(7200000));
    await form.getByLabel('Hạn đăng ký (giờ Việt Nam)', { exact: true }).fill(local(1800000));
    await form.getByLabel('Địa điểm / liên kết', { exact: true }).fill('Phòng training QA');
    const created = mentor.waitForResponse(response => response.url().endsWith('/practice/training-registrations') && response.request().method() === 'POST');
    await form.getByRole('button', { name: 'Mở đăng ký', exact: true }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    const { session } = await response.json();
    await expect(form).toBeHidden();

    await login(learner, fixture.peer);
    const panel = learner.getByRole('article', { name: 'QA Talkshow đăng ký và điểm danh', exact: true });
    await expect(panel).toBeVisible();
    await panel.getByLabel('Ghi chú đăng ký', { exact: true }).fill('QA có mặt tham gia');
    const voted = learner.waitForResponse(result => result.url().endsWith('/vote') && result.request().method() === 'POST');
    await panel.getByRole('button', { name: 'Đăng ký tham gia', exact: true }).click();
    expect((await voted).status()).toBe(200);
    await expect(panel.getByText('Bạn đã đăng ký tham gia', { exact: true })).toBeVisible();
    expect(await learner.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await learner.screenshot({ path: '.review/training-registration-mobile.png', fullPage: true });

    const staffPanel = mentor.getByRole('article', { name: 'QA Talkshow đăng ký và điểm danh', exact: true });
    await mentor.reload();
    await expect(staffPanel.getByText('1 đăng ký tham gia', { exact: true })).toBeVisible();
    await staffPanel.getByRole('button', { name: 'Danh sách & điểm danh', exact: true }).click();
    let roster = mentor.getByRole('dialog', { name: 'Đăng ký & điểm danh · QA Talkshow đăng ký và điểm danh', exact: true });
    await expect(roster.getByLabel('Điểm danh ' + fixture.peer.username, { exact: true })).toBeDisabled();
    await roster.getByRole('button', { name: 'Đóng cửa sổ', exact: true }).click();
    const passed = new Date(Date.now() - 60000).toISOString();
    await row(rootDb.from('training_sessions').update({
      scheduled_start: passed, registration_closes_at: passed, registration_open: false,
    }).eq('id', session.id).select('id'));
    await mentor.reload();
    await staffPanel.getByRole('button', { name: 'Danh sách & điểm danh', exact: true }).click();
    roster = mentor.getByRole('dialog', { name: 'Đăng ký & điểm danh · QA Talkshow đăng ký và điểm danh', exact: true });
    const saved = mentor.waitForResponse(result => result.url().endsWith('/sessions/' + session.id + '/attendance'));
    await roster.getByLabel('Điểm danh ' + fixture.peer.username, { exact: true }).selectOption('Có mặt');
    expect((await saved).status()).toBe(200);
    await learner.reload();
    await expect(panel.getByText('Có mặt', { exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Đăng ký tham gia', exact: true })).toBeDisabled();
    const attendance = await row(rootDb.from('attendance_records').select('id').eq('user_id', fixture.peer.id));
    expect(attendance).toHaveLength(0);
  } finally {
    await learner.close();
    await mentor.close();
    await fixture.cleanup();
  }
});
