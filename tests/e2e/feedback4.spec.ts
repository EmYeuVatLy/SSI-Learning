import { test, expect, type Page } from '@playwright/test';
import { api, createFixture, type QaUser } from '../helpers/qa.ts';
import { openQaCourse, qaCourseCard } from '../helpers/course-ui.ts';
import {getVnNow} from '../../shared/time';

async function login(page: Page, actor: QaUser) {
  await page.goto('/login');
  await expect(page.getByText(/Đăng nhập Google chưa bật/)).toHaveCount(0);
  await page.locator('#login-username').fill(actor.username);
  await page.locator('#login-password').fill(actor.password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.locator('.ssi-shell')).toBeVisible();
}
test('forum list, private star, nested quick reply and advanced reply on phone', async ({ page }) => {
  const f = await createFixture();
  try {
    const r = await api(f.peer, '/reports/discussions', 'POST', {
      courseId: f.courseId,
      title: 'QA thảo luận mới',
      body: 'Nội dung gốc',
    });
    expect(r.status).toBe(201);
    await page.setViewportSize({ width: 390, height: 850 });
    await login(page, f.learner);
    await openQaCourse(page, f);
    const btn = (name: string) => page.getByRole('button', { name, exact: true });
    const enter = async () => {
      await page.getByRole('tab', { name: 'Đào tạo', exact: true }).click();
    };
    await enter();
    const star = btn('Đánh dấu QA thảo luận mới');
    await star.click();
    await expect(star).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Nội dung gốc')).toHaveCount(0);
    await btn('QA thảo luận mới').click();
    await btn('Phản hồi').click();
    await page.getByLabel('Nội dung phản hồi').fill('QA phản hồi nhanh');
    await btn('Gửi phản hồi').click();
    const second = page.locator('article').filter({ hasText: 'QA phản hồi nhanh' });
    await second.getByRole('button', { name: 'Phản hồi', exact: true }).click();
    await page.getByLabel('Nội dung phản hồi').fill('QA trả lời lồng nhau');
    await btn('Nâng cao').click();
    const form = page.getByRole('dialog', { name: 'Nâng cao' });
    await form.getByLabel('Tiêu đề phản hồi').fill('Chi tiết câu trả lời');
    await expect(form.getByLabel('Nội dung diễn đàn')).toHaveText('QA trả lời lồng nhau');
    await form
      .getByLabel('Tài liệu', { exact: true })
      .setInputFiles({ name: 'qa.txt', mimeType: 'text/plain', buffer: Buffer.from('test') });
    await btn('Bỏ tệp đính kèm').click();
    await form.getByRole('button', { name: 'Gửi phản hồi' }).click();
    await expect(form).toHaveCount(0);
    await page.reload();
    await enter();
    await expect(page.getByText('2 phản hồi', { exact: true })).toBeVisible();
    await btn('QA thảo luận mới').click();
    const region = page.getByRole('region', { name: 'Chi tiết thảo luận' });
    await expect(region.locator('article')).toHaveCount(3);
    await expect(region.getByText('Chi tiết câu trả lời')).toBeVisible();
    await expect(region.getByText('QA trả lời lồng nhau')).toBeVisible();
    await expect(region.getByText(/↳ Phản hồi/)).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await region.screenshot({ path: '.review/forum4.png' });
  } finally {
    await f.cleanup();
  }
});

test('calendar note without date, edit, schedule and remove from private card', async ({ page }) => {
  const f = await createFixture();
  try {
    await login(page, f.learner);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/hoc-vien/lich-hoc');
    const btn = (name: string) => page.getByRole('button', { name, exact: true });
    await btn('Ghi chú cá nhân').click();
    const form = page.getByRole('dialog');
    await form.getByText('Tùy chọn nâng cao',{exact:true}).click();
    await form.getByLabel('Khóa học của sự kiện').selectOption(f.courseId);
    await form.getByLabel('Tiêu đề ghi chú').fill('QA cá nhân');
    await form.getByLabel('Nội dung ghi chú').fill('Nội dung riêng tư');
    await form.getByLabel('Đặt lịch cho ghi chú').uncheck();
    await form.getByLabel('Ghim').check();
    await btn('Lưu ghi chú').click();
    await expect(form).toHaveCount(0);
    await page.getByText('QA cá nhân', { exact: true }).click();
    await btn('Chỉnh sửa ghi chú').click();
    await form.getByText('Tùy chọn nâng cao',{exact:true}).click();
    await form.getByLabel('Đặt lịch cho ghi chú').check();
    await form.getByLabel('Ngày',{exact:true}).fill(getVnNow().date);
    await form.getByLabel('Thời gian', { exact: true }).fill('09:00');
    await form.getByLabel('Địa điểm hoặc liên kết').fill('https://example.com/qa');
    await form.getByLabel('Tiêu đề ghi chú').fill('QA đặt lịch');
    await btn('Lưu ghi chú').click();
    await expect(form).toHaveCount(0);
    await page.getByRole('button',{name:'Hôm nay',exact:true}).click();
    await page.locator('[data-calendar-panel="day"]').getByRole('button',{name:/QA đặt lịch/}).click();
    await expect(form.getByText(/· 09:00/)).toBeVisible();
    await expect(form.getByRole('link')).toHaveAttribute('href', 'https://example.com/qa');
    await expect(form.getByText('Nội dung riêng tư', { exact: true })).toBeVisible();
    await page.screenshot({ path: '.review/note4.png' });
    await btn('Xóa ghi chú').click();
    await page.getByRole('dialog',{name:'Xóa ghi chú khỏi lịch?'}).getByRole('button',{name:'Xóa ghi chú'}).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByText('QA đặt lịch', { exact: true })).toHaveCount(0);
    await expect(page.locator('[data-calendar-event-id]').filter({hasText:'QA đặt lịch'})).toHaveCount(0);
  } finally {
    await f.cleanup();
  }
});

test('admin can send a course to trash and restore by verified ID', async ({ page }) => {
  const f = await createFixture();
  try {
    await login(page, f.admin);
    await page.getByRole('button', { name: 'Khóa học & đợt', exact: true }).click();
    const card = await qaCourseCard(page, f);
    await card.getByRole('button', { name: /^Xóa khóa học/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Chuyển vào thùng rác' }).click();
    await expect(card).toHaveCount(0);
    await page.getByRole('button', { name: /^Thùng rác/ }).click();
    const row = page.locator('[data-shelf-id="' + f.courseId + '"]');
    await row.getByRole('button', { name: 'Khôi phục' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Khôi phục' }).click();
    await page.getByRole('group',{name:'Danh mục khóa học và đợt'}).getByRole('button',{name:/^Khóa học/}).click();
    await expect(await qaCourseCard(page,f)).toBeVisible();
  } finally {
    await f.cleanup();
  }
});

test('logout preserves the session on failure and can be retried from the notice', async ({ page }) => {
  const f = await createFixture();
  try {
    await login(page, f.learner);
    let resume!: () => void;
    const pending = new Promise<void>((r) => (resume = r));
    let attempts = 0;
    await page.route('**/api/auth/logout', async (r) => {
      await pending;
      if (++attempts === 1) return r.fulfill({status:503,json:{error:'UNAVAILABLE'}});
      await r.continue();
    });
    await page.getByRole('button',{name:'Tài khoản',exact:true}).click();
    await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    try {
      await expect(page.getByText('Đang đăng xuất…')).toBeVisible();
      await expect(page.getByText('Đã đăng xuất')).toHaveCount(0);
    } finally {
      resume();
    }
    await expect(page.getByRole('alert')).toContainText('Chưa thể đăng xuất');
    await expect(page.locator('.ssi-shell')).toBeVisible();
    await page.getByRole('button',{name:'Thử đăng xuất lại'}).click();
    await expect(page.locator('#login-username')).toBeVisible();
    await expect(page.getByRole('status')).toContainText('Đã đăng xuất');
    expect(attempts).toBe(2);
  } finally {
    await f.cleanup();
  }
});

test('returning to the dashboard checks the live revision without downloading the same report twice', async ({
  page,
}) => {
  const f = await createFixture();
  try {
    let reports = 0,
      probes = 0;
    page.on('request', (r) => {
      if (r.url().includes('/api/performance?')) reports++;
      if (r.url().includes('/workspace/updates?')) probes++;
    });
    await login(page, f.learner);
    const nav = page.getByRole('navigation', { name: 'Điều hướng chính' });
    await nav.getByRole('button', { name: 'Dashboard hiệu suất' }).click();
    const rings = page.getByRole('heading', { name: 'Tiến độ thực tập', exact: true });
    await expect(rings).toBeVisible();
    await page.screenshot({ path: '.review/dashboard4.png' });
    const before = reports;
    await nav.getByRole('button', { name: 'Lịch học', exact: true }).click();
    await expect(rings).toHaveCount(0);
    const count = probes;
    await nav.getByRole('button', { name: 'Dashboard hiệu suất' }).click();
    await expect(rings).toBeVisible();
    expect(probes).toBeGreaterThan(count);
    expect(reports).toBe(before);
    await page.getByRole('button', { name: 'Tải lại', exact: true }).click();
    await expect.poll(() => reports).toBe(before + 1);
  } finally {
    await f.cleanup();
  }
});
