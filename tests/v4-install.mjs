import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';

// Exercise the production bundle with local, in-memory role fixtures only.
const learner = 'http://127.0.0.1:4675',
  admin = 'http://127.0.0.1:4676';
const ready = (origin) =>
  fetch(origin + '/api/health').then(
    (r) => r.ok,
    () => false,
  );
for (const origin of [learner, admin]) assert.equal(await ready(origin), false, 'Preview port in use');
const server = spawn(process.execPath, ['scripts/v4-preview-server.mjs'], {
  windowsHide: true,
  stdio: 'inherit',
  env: { ...process.env, V4_LEARNER_PORT: '4675', V4_ADMIN_PORT: '4676' },
});
let browser;
try {
  for (let n = 0; n < 50 && !(await ready(admin)); n++) await pause(100);
  assert.equal(server.exitCode, null);
  browser = await chromium.launch({ channel: 'chrome' });
  for (const [origin, width, height] of [
    [learner, 1366, 830],
    [admin, 1440, 900],
    [admin, 390, 844],
    [learner, 320, 640],
    [learner, 768, 900],
    [admin, 1024, 768],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: width === 320 ? 'reduce' : 'no-preference',
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(origin + (origin === learner ? '/hoc-vien/hieu-suat' : '/quan-tri/hieu-suat'));
    const trigger = page.locator('.ssi-download');
    await expect(trigger).toBeVisible();
    const dialog = page.locator('dialog.ssi-installer');
    const press = (name) => dialog.getByRole('button', { name, exact: true }).click();
    const check = async (name) => {
      await expect(dialog).toBeVisible();
      const sizes = await dialog.evaluate((el) => [
        el.scrollWidth - el.clientWidth,
        document.documentElement.scrollWidth - innerWidth,
      ]);
      assert.ok(
        sizes.every((n) => n <= 1),
        name + ' ' + width + ' ' + sizes,
      );
      if (process.env.SSI_DIALOG_SHOTS) {
        await page.waitForTimeout(450);
        await page.screenshot({ path: process.env.SSI_DIALOG_SHOTS + '/' + width + '-' + name + '.png' });
      }
    };
    await page.evaluate(() => {
      window.dispatchEvent(
        Object.assign(new Event('beforeinstallprompt'), {
          prompt: async () => {
            window.prompted = true;
          },
        }),
      );
    });
    await check('invite');
    if (width === 320)
      assert.equal(await dialog.evaluate((el) => getComputedStyle(el).animationName), 'none');
    await press('Tải ứng dụng');
    await check('guide');
    const apk = await dialog.locator('a.primary').getAttribute('href');
    const version = apk.match(/android-v([\d.]+)\//)[1];
    assert.ok(apk.endsWith('/SSI-Training-' + version + '-android.apk'));
    await expect(dialog.locator('.backup a')).toHaveAttribute(
      'href',
      'https://github.com/EmYeuVatLy/SSI-Learning/releases/tag/android-v' + version,
    );
    await press('Bước tiếp theo');
    await expect(dialog.locator('.step[aria-pressed=true]')).toContainText(version);
    await press('Bước trước');
    await dialog.locator('.step').last().click();
    await expect(dialog.locator('.next')).toBeDisabled();
    if (width > 630) {
      await press('Hiện mã QR trên màn hình');
      await expect(dialog.locator('img')).toHaveJSProperty('complete', true);
      assert.ok(await dialog.locator('img').evaluate((el) => el.naturalWidth > 0));
      await press('Trở lại hình hướng dẫn');
    }
    await dialog.getByRole('tab', { name: 'iPhone / iPad' }).click();
    await expect(dialog.locator('a.primary')).toHaveAttribute(
      'href',
      'https://ssi-learning-portal.vercel.app/login',
    );
    await expect(dialog.locator('.backup a')).toHaveAttribute('href', /^https:\/\/support.apple.com\//);
    await check('ios');
    await dialog.getByRole('tab', { name: 'iPhone / iPad' }).press('ArrowRight');
    await expect(dialog.getByRole('tab', { name: 'Máy tính' })).toBeFocused();
    await expect(dialog.locator('.backup a')).toHaveAttribute('href', /^https:\/\/support.google.com\//);
    await check('desktop');
    await press('Cài bản web trên thiết bị');
    assert.ok(await page.evaluate(() => window.prompted));
    await press('Quay lại gợi ý');
    await press('Để sau');
    await expect(dialog).toHaveCount(0);
    await trigger.click();
    await expect(dialog.getByRole('heading')).toHaveText('Hướng dẫn cài đặt');
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await press('Đóng cửa sổ');
    await expect(dialog).toHaveCount(0);
    await trigger.click();
    await page.mouse.click(2, 2);
    await expect(dialog).toHaveCount(0);
    assert.deepEqual(errors, []);
    console.log(origin, width, 'passed');
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}
