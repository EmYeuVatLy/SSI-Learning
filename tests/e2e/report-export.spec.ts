import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createFixture } from '../helpers/qa.ts';

test('filtered CSV exports renew the session, preserve Vietnamese and reject HTML', async ({page}) => {
  const f=await createFixture();
  try {
    await page.goto('/login');
    await page.locator('#login-username').fill(f.admin.username);
    await page.locator('#login-password').fill(f.admin.password);
    await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
    await expect(page.locator('.ssi-shell')).toBeVisible();
    await page.goto('/quan-tri/hieu-suat');
    await expect(page.locator('.performance-dashboard')).toBeVisible();
    await page.evaluate(()=>{
      history.pushState({}, '', '/quan-tri/bao-cao');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await page.locator('#report-cohort-filter').selectOption(f.intakeId);
    const button=page.getByRole('button',{name:/Xuất CSV tổng hợp/});
    await expect(button).toBeEnabled();
    await page.emulateMedia({media:'print'});
    await expect(page.locator('.ssi-summary-report h1')).toBeVisible();
    await expect(page.locator('.ssi-summary-report table').first()).toBeVisible();
    await expect(page.locator('.ssi-sidebar')).toBeHidden();
    await expect(button).toBeHidden();
    await page.emulateMedia({media:'screen'});
    let attempts=0;
    await page.route('**/api/reports/export.csv*', route=>{
      expect(new URL(route.request().url()).searchParams.get('intakeId')).toBe(f.intakeId);
      if (++attempts===1) return route.fulfill({status:401,json:{error:'EXPIRED'}});
      if (attempts===2) return route.continue();
      return route.fulfill({status:200,contentType:'text/html',body:'<html></html>'});
    });
    const [download]=await Promise.all([page.waitForEvent('download',{timeout:25000}),button.click()]);
    expect(attempts).toBe(2);
    expect(download.suggestedFilename()).toMatch(/^SSI_Training_BaoCaoTongHop_.*\.csv$/);
    const text=await readFile(await download.path(),'utf8');
    expect(text.startsWith('\uFEFF"Mã đợt"')).toBe(true);
    expect(text).toContain('KPI công bố TB');
    expect(text).not.toContain(f.learner.username);
    await button.click();
    await expect(page.getByText('Không thể tải báo cáo CSV.',{exact:true})).toBeVisible();
  } finally {
    await f.cleanup();
  }
});
