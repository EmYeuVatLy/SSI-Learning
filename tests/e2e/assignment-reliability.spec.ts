import { test, expect } from '@playwright/test';
import { api, createFixture } from '../helpers/qa.ts';
import { openQaCourse } from '../helpers/course-ui.ts';
test('failed assignment uploads report errors without losing text, draft writes cannot overlap or discard the form', async ({
  page,
}) => {
  const f = await createFixture();
  try {
    const made = await api(f.admin, '/assignments', 'POST', {
      courseId: f.courseId,
      title: 'QA lưu bài an toàn',
      dueAt: new Date(Date.now() + 86400000).toISOString(),
      maxScore: 10,
      passThreshold: 5,
    });
    expect(made.status).toBe(201);
    await page.goto('/login');
    await page.locator('#login-username').fill(f.learner.username);
    await page.locator('#login-password').fill(f.learner.password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page.locator('.ssi-shell')).toBeVisible();
    await openQaCourse(page, f);
    await page.getByRole('tab', { name: 'Đào tạo', exact: true }).click();
    await page.getByRole('button', { name: /Mở & nộp bài|Xem bài nộp & phản hồi/ }).click();
    const d = page.getByRole('dialog', { name: 'QA lưu bài an toàn' });
    await d.locator('#asg-submission-text').fill('Bản nháp cần giữ khi tải tệp lỗi');
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await d
      .locator('input[type=file]')
      .setInputFiles({ name: 'invalid.exe', mimeType: 'application/x-msdownload', buffer: Buffer.from('QA') });
    await expect(page.getByRole('alert')).toContainText('Định dạng tệp không được phép');
    await expect(d.locator('#asg-submission-text')).toHaveValue('Bản nháp cần giữ khi tải tệp lỗi');
    expect(errors).toHaveLength(0);
    await page.route('**/storage/v1/object/upload/sign/**', (route) => route.abort('internetdisconnected'));
    await d
      .locator('input[type=file]')
      .setInputFiles({ name: 'network-failure.txt', mimeType: 'text/plain', buffer: Buffer.from('QA') });
    await expect(page.getByRole('alert')).toContainText('Tải tệp bị gián đoạn');
    await expect(d.getByRole('button', { name: 'network-failure.txt', exact: true })).toHaveCount(0);
    await expect(d.locator('#asg-submission-text')).toHaveValue('Bản nháp cần giữ khi tải tệp lỗi');
    await page.unroute('**/storage/v1/object/upload/sign/**');
    let release!: () => void;
    const wait = new Promise<void>((r) => (release = r));
    let writes = 0;
    await page.route('**/api/assignments/*/submit', async (route) => {
      writes++;
      await wait;
      await route.continue();
    });
    try {
      await d.getByRole('button', { name: 'Lưu nháp', exact: true }).click();
      await expect(d.getByRole('button', { name: 'Lưu nháp', exact: true })).toBeDisabled();
      await expect(d.getByRole('button', { name: 'Nộp bài', exact: true })).toBeDisabled();
      await expect(d.getByRole('button', { name: 'Đóng', exact: true })).toBeDisabled();
      await page.keyboard.press('Escape');
      await expect(d).toBeVisible();
      expect(writes).toBe(1);
    } finally {
      release();
    }
    await expect(d).toHaveCount(0);
    await page.reload();
    await page.getByRole('tab', { name: 'Đào tạo', exact: true }).click();
    await page.getByRole('button', { name: /Mở & nộp bài|Xem bài nộp & phản hồi/ }).click();
    await expect(d.locator('#asg-submission-text')).toHaveValue('Bản nháp cần giữ khi tải tệp lỗi');
    const intent = page.waitForResponse((r) => r.url().endsWith('/api/files/upload-url'));
    await d
      .locator('input[type=file]')
      .setInputFiles({
        name: 'android-generic.txt',
        mimeType: 'application/octet-stream',
        buffer: Buffer.from('QA generic Android MIME'),
      });
    const i = await (await intent).json();
    f.storagePaths.push(i.file.storage_path);
    await expect(d.getByRole('button', { name: 'android-generic.txt', exact: true })).toBeVisible();
    await d.locator('#asg-submission-text').fill('Bản nháp cần giữ khi tải tệp lỗi.');
    await d.locator('#asg-submission-text').fill('Bản nháp cần giữ khi tải tệp lỗi');
    let downloadRefreshes=0;
    await page.route('**/api/workspace',async route=>{downloadRefreshes++;await route.continue()});
    const downloaded=page.waitForResponse(r=>r.url().endsWith('/download-url'));
    page.once('popup',p=>void p.close());
    await d.getByRole('button',{name:'android-generic.txt',exact:true}).click();
    expect((await downloaded).status()).toBe(200);
    await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    expect(downloadRefreshes).toBe(0);
    expect(await page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented})).toBe(true);
    await page.unroute('**/api/workspace');
    await page.unroute('**/api/assignments/*/submit');
    await page.route('**/api/assignments/*/submit',route=>route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>Incomplete response</title>'}));
    await d.getByRole('button',{name:'Nộp bài',exact:true}).click();
    await expect(d.getByRole('button',{name:'Kiểm tra trạng thái bài nộp',exact:true})).toBeVisible();
    await expect(d).toBeVisible();
    await expect(d.locator('#asg-submission-text')).toHaveValue('Bản nháp cần giữ khi tải tệp lỗi');
    await page.unroute('**/api/assignments/*/submit');
    await d.getByRole('button',{name:'Kiểm tra trạng thái bài nộp',exact:true}).click();
    await expect(d.getByRole('button',{name:'Nộp bài',exact:true})).toBeEnabled();
    let posts = 0;
    await page.route('**/api/assignments/*/submit', async (route) => {
      posts++;
      const result = await route.fetch({ maxRetries: 0 });
      expect(result.status()).toBe(200);
      await route.abort('failed');
    });
    await d.getByRole('button', { name: 'Nộp bài', exact: true }).click();
    await expect(d.getByRole('button', { name: 'Kiểm tra trạng thái bài nộp', exact: true })).toBeVisible();
    await expect(d.getByRole('button', { name: 'Nộp bài', exact: true })).toBeDisabled();
    expect(posts).toBe(1);
    await d.getByRole('button', { name: 'Kiểm tra trạng thái bài nộp', exact: true }).click();
    await expect(d.getByRole('button', { name: 'Kiểm tra trạng thái bài nộp', exact: true })).toHaveCount(0);
    await expect(d.getByText('Chờ chấm bài', { exact: true })).toBeVisible();
    await expect(d.getByRole('button', { name: 'Nộp bài', exact: true })).toBeDisabled();
    await expect(d.locator('#asg-submission-text')).toHaveValue('Bản nháp cần giữ khi tải tệp lỗi');
    expect(posts).toBe(1);
    await d.getByRole('button', { name: 'Đóng', exact: true }).click();
  } finally {
    await f.cleanup();
  }
});
