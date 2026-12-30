import { expect, test } from '@playwright/test';
import { createFixture } from '../helpers/qa.ts';

const learnerPaths = [
  '/hoc-vien/hieu-suat', '/hoc-vien', '/hoc-vien/khoa-hoc', '/hoc-vien/cham-cong',
  '/hoc-vien/lich-hoc', '/hoc-vien/ket-qua', '/hoc-vien/ho-tro',
];
const adminPaths = [
  '/quan-tri/hieu-suat', '/quan-tri', '/quan-tri/khoa-hoc', '/quan-tri/nhan-su',
  '/quan-tri/lich-hoc', '/quan-tri/cham-cong', '/quan-tri/duyet',
  '/quan-tri/chuong-trinh', '/quan-tri/bao-cao', '/quan-tri/cau-hinh',
];

test('V4 preserves all learner and admin menu destinations across desktop, tablet and phone', async ({ browser }) => {
  const fixture = await createFixture();
  try {
    for (const [role, paths] of [['learner', learnerPaths], ['admin', adminPaths]] as const) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      try {
        const page = await context.newPage();
        await page.goto('/login');
        await page.locator('#login-username').fill(fixture[role].username);
        await page.locator('#login-password').fill(fixture[role].password);
        await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
        const links = page.locator('#ssi-primary-sidebar nav a');
        await expect(links).toHaveCount(paths.length);
        expect(await links.evaluateAll(items => items.map(item => item.getAttribute('href')))).toEqual(paths);
        const toggle = page.locator('.ssi-rail-toggle');
        const glyph = toggle.locator('svg');
        const original = await glyph.boundingBox();
        const menu = page.getByRole('navigation', { name: 'Điều hướng chính' });
        await links.first().hover();
        await expect(page.getByRole('tooltip')).toHaveText('Dashboard hiệu suất');
        await toggle.click();
        await expect(menu).toBeHidden();
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        expect(await glyph.boundingBox()).toEqual(original);
        await toggle.click();
        await expect(menu).toBeVisible();
        await toggle.press('Tab');
        await expect(links.first()).toBeFocused();
        await expect(page.getByRole('tooltip')).toHaveText('Dashboard hiệu suất');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('tooltip')).toBeHidden();
        for (const path of paths) {
          await page.setViewportSize({ width: 1440, height: 1000 });
          await page.locator(`#ssi-primary-sidebar nav a[href="${path}"]`).click();
          await expect(page).toHaveURL(new RegExp(path + '$'));
          await expect(page.locator(`#ssi-primary-sidebar a[href="${path}"]`)).toHaveAttribute('aria-current', 'page');
          await expect(page.locator('.ssi-v4 main')).not.toBeEmpty();
          if (path.endsWith('/hieu-suat')) {
            await page.getByText('Xuất báo cáo',{exact:true}).click();
            await expect(page.getByRole('button', { name: 'CSV trang này' })).toBeEnabled();
            await page.getByText('Xuất báo cáo',{exact:true}).click();
          }
          for (const width of [1440, 768, 390]) {
            await page.setViewportSize({ width, height: 1000 });
            await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
              { message: `Page overflow at ${width}px on ${path}` }).toBeLessThanOrEqual(1);
            if (width !== 768) {
              await page.screenshot({ path: `.review/v4-${role}-${path.split('/' ).filter(Boolean).join('-')}-${width}.png` });
            }
          }
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await fixture.cleanup();
  }
});
