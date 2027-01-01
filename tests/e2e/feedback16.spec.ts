import { test, expect, type Page } from '@playwright/test';
import { api, createFixture, type QaUser } from '../helpers/qa.ts';
import { openQaCourse } from '../helpers/course-ui.ts';

async function login(page: Page, actor: QaUser) {
  await page.goto('/login');
  await expect(page.getByText(/Đăng nhập Google chưa bật/)).toHaveCount(0);
  await page.locator('#login-username').fill(actor.username);
  await page.locator('#login-password').fill(actor.password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.locator('.ssi-shell')).toBeVisible();
}
test('mobile downloads and installation can be opened and dismissed without a forced update', async ({ page }) => {
  const f = await createFixture();
  try {
    await page.goto('/login');
    const artwork = page.locator('.login-story .login-art');
    await expect(artwork).toBeVisible();
    await expect(page.locator('#login-username')).toHaveCSS('font-family', /^["']?Be Vietnam Pro/);
    for (const width of [768, 414, 390, 360]) {
      await page.setViewportSize({ width, height: 790 });
      await expect(artwork).toBeHidden();
      const logo = page.getByRole('img', { name: 'SSI', exact: true });
      await expect(logo).toBeVisible();
      const mark = (await logo.boundingBox())!;
      const title = (await page.getByRole('heading', { name: 'Chào mừng trở lại' }).boundingBox())!;
      expect(mark.y + mark.height).toBeLessThan(title.y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
    await page.getByRole('button', { name: 'Tải ứng dụng' }).click();
    const guide = page.getByRole('dialog', { name: 'Hướng dẫn cài đặt' });
    await expect(guide.getByRole('tab')).toHaveCount(2);
    await expect(guide.getByRole('link', {name:/Tải APK cho Android/})).toHaveAttribute('href', /^\/downloads\/SSI-Training-[\d.]+-android\.apk$/);
    await expect(guide.getByRole('link', {name:/Tải dự phòng/})).toHaveAttribute('href', /releases\/download\/android-v[\d.]+\/SSI-Training-[\d.]+-android\.apk$/);
    await guide.getByRole('tab', {name:'Máy tính'}).click();
    await expect(guide.getByRole('link', {name:/Tải cho Windows/})).toHaveAttribute('href', /^\/downloads\/SSI-Training-[\d.]+-win-x64\.exe$/);
    await expect(guide.getByRole('link', {name:/Tải dự phòng/})).toHaveAttribute('href', /\.exe$/);
    await page.keyboard.press('Escape');
    await expect(guide).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new Event('beforeinstallprompt')));
    await expect(page.getByText('Cài SSI Training trên thiết bị')).toHaveCount(0);
    await page.locator('#login-username').fill(f.learner.username);
    await page.locator('#login-password').fill(f.learner.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.getByText('Cài SSI Training trên thiết bị')).toBeVisible();
    await page.getByRole('button', { name: 'Đóng gợi ý cài đặt' }).click();
    await expect(page.getByText('Cài SSI Training trên thiết bị')).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new Event('ssi:pwa-update')));
    await expect(page.getByRole('status', { name: 'Cập nhật ứng dụng' })).toHaveCount(0);
    await expect(page.getByText(/Có phiên bản mới/)).toHaveCount(0);
    await expect(page.locator('.ssi-shell')).toBeVisible();
  } finally {
    await f.cleanup();
  }
});

test('course content appends in creation order and history stays out of navigation', async ({ page }) => {
  const f = await createFixture();
  try {
    const dueAt = new Date(Date.now() + 86400000).toISOString();
    for (const suffix of ['Z', 'A']) {
      expect(
        (await api(f.admin, '/courses/' + f.courseId + '/materials', 'POST', { title: 'QA tài liệu ' + suffix }))
          .status,
      ).toBe(201);
      expect(
        (
          await api(f.admin, '/assignments', 'POST', {
            courseId: f.courseId,
            title: 'QA bài tập ' + suffix,
            dueAt,
            passThreshold: 70,
            maxScore: 100,
          })
        ).status,
      ).toBe(201);
      expect(
        (
          await api(f.admin, '/courses/' + f.courseId + '/quizzes', 'POST', {
            title: 'QA đề ' + suffix,
            dueAt,
            questions: [{ questionType: 'essay', prompt: 'Giải thích', points: 2 }],
          })
        ).status,
      ).toBe(201);
    }
    await login(page, f.learner);
    await openQaCourse(page, f);
    await expect(page.getByRole('tab', { name: 'Lịch sử' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Đào tạo', exact: true }).click();
    const filters = page.getByRole('group', { name: 'Lọc nội dung đào tạo' });
    for (const [title, category] of [['QA tài liệu', 'Học liệu'], ['QA bài tập', 'Bài tập'], ['QA đề', 'Kỳ kiểm tra']]) {
      if (category === 'Kỳ kiểm tra') {
        await page.getByRole('tab', { name: category, exact: true }).click();
      } else {
        const filter = filters.getByRole('button', { name: category, exact: true });
        await filter.click();
        await expect(filter).toHaveAttribute('aria-pressed', 'true');
        const other = page.getByText(category === 'Học liệu' ? 'QA bài tập Z' : 'QA tài liệu Z', { exact: true });
        await expect(other).toBeHidden();
      }
      const a = page.getByText(title + ' Z', { exact: true }),
        b = page.getByText(title + ' A', { exact: true });
      await expect(a).toBeVisible();
      await expect(b).toBeVisible();
      expect((await a.boundingBox())!.y).toBeLessThan((await b.boundingBox())!.y);
      if (category !== 'Kỳ kiểm tra') {
        const filter = filters.getByRole('button', { name: category, exact: true });
        await filter.click();
        await expect(filter).toHaveAttribute('aria-pressed', 'false');
        await expect(page.getByRole('heading', { name: 'Học liệu & bài giảng' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Bài tập nộp trực tuyến' })).toBeVisible();
      }
    }
  } finally {
    await f.cleanup();
  }
});

test('forum selection toggles, alignment, background, symbols, emoji and math survive publication', async ({
  page,
}) => {
  const f = await createFixture();
  try {
    await login(page, f.learner);
    await openQaCourse(page, f);
    await page.getByRole('tab', { name: 'Đào tạo', exact: true }).click();
    await page.getByRole('button', { name: 'Tạo diễn đàn', exact: true }).click();
    const form = page.getByRole('dialog'),
      editor = form.getByLabel('Nội dung diễn đàn');
    const click = async (name: string) => form.getByRole('button', { name, exact: true }).click();
    await form.getByPlaceholder('Tiêu đề câu hỏi hoặc chủ đề thảo luận...').fill('QA định dạng và ký hiệu');
    await editor.click();
    await click('Định dạng đoạn');
    await click('Tiêu đề lớn');
    await page.keyboard.type('SSI');
    await expect(editor.locator('h1')).toHaveText('SSI');
    await editor.press('Control+a');
    for (const [name, tag] of [
      ['Chỉ số trên', 'sup'],
      ['Chỉ số dưới', 'sub'],
    ]) {
      await click(name);
      await expect(editor.locator(tag)).toHaveText('SSI');
      await click(name);
      await expect(editor.locator(tag)).toHaveCount(0);
    }
    await click('Định dạng đoạn');
    await click('Tiêu đề nhỏ');
    await click('Căn giữa');
    await editor.press('Control+a');
    await click('Tô sáng');
    await click('Nền vàng');
    await editor.press('End');
    await page.keyboard.press('Enter');
    await page.setViewportSize({ width: 390, height: 844 });
    await click('Ký tự đặc biệt');
    await click('€');
    await click('Biểu tượng cảm xúc');
    await click('😀');
    await click('Chèn công thức');
    await form.getByLabel('Công thức TeX').fill('\\frac{');
    await expect(form.getByRole('button', { name: 'Lưu công thức' })).toBeDisabled();
    await form.getByLabel('Công thức TeX').clear();
    await click('Nâng cao');
    await click('a/b');
    await expect(form.locator('math mfrac')).toHaveCount(1);
    expect(
      await form.getByRole('group', { name: 'Soạn công thức' }).evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    await click('Lưu công thức');
    await expect(editor.locator('math mfrac')).toHaveCount(1);
    await click('Gửi bài viết lên diễn đàn');
    await expect(form).toHaveCount(0);
    await page.reload();
    await page.getByRole('tab', { name: 'Đào tạo', exact: true }).click();
  await page.getByRole('button',{name:'QA định dạng và ký hiệu',exact:true}).click();
    const post = page.locator('.ssi-rich').filter({ hasText: 'SSI' });
    await expect(post.locator('h3').first()).toHaveCSS('text-align', 'center');
    await expect(post.locator('[style*="background-color"]').first()).toHaveCSS(
      'background-color',
      'rgb(254, 240, 138)',
    );
    await expect(post).toContainText('€😀');
    await expect(post.locator('math mfrac')).toHaveCount(1);
    await expect(post.locator('script,iframe,img,object')).toHaveCount(0);
  } finally {
    await f.cleanup();
  }
});
