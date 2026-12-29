import {chromium,expect} from '@playwright/test';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {setTimeout as pause} from 'node:timers/promises';

// Run after npm run build. Only use this script's disposable, loopback preview.
const learner='http://127.0.0.1:4575', admin='http://127.0.0.1:4576';
const ready=origin=>fetch(origin+'/api/health').then(r=>r.ok,()=>false);
for (const origin of [learner,admin]) assert.equal(await ready(origin),false,'Preview port in use');
const server=spawn(process.execPath,['scripts/v4-preview-server.mjs'],{windowsHide:true,stdio:'inherit',
  env:{...process.env,V4_LEARNER_PORT:'4575',V4_ADMIN_PORT:'4576'}});
let browser;
try {
  for(let n=0;n<50 && !await ready(admin);n++) await pause(100);
  assert.equal(server.exitCode,null);
  browser=await chromium.launch({channel:'chrome'});
  for(const reducedMotion of ['no-preference','reduce']){
    const page=await browser.newPage({reducedMotion,viewport:{width:1440,height:900}});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const button=name=>page.getByRole('button',{name,exact:true});
    const animated=reducedMotion==='no-preference';
    const css=(selector,property)=>page.locator(selector).first().evaluate((el,prop)=>getComputedStyle(el)[prop],property);
    await page.goto(learner+'/hoc-vien/hieu-suat');
    assert.equal(await css('.ssi-trace','animationName'),animated?'ssi-trace':'none');
    const point=page.getByRole('button',{name:/Tuần 1: 82%/});
    await point.press('Enter');
    await expect(button('Tuần 1')).toHaveAttribute('aria-pressed','true');
    await button('Tuần 2').click();
    await expect(page.locator('tr[data-linked]')).toContainText('86/100');
    const body=page.getByRole('region',{name:'Bảng hoạt động học tập'}).locator('tbody');
    await button('Hạn nộp').click();
    await expect(body.locator('tr').first()).toContainText('18/12');
    await button('Hạn nộp').click();
    await expect(body.locator('tr').first()).toContainText('25/12');
    await button('Cần hoàn thành 1').click();
    await expect(body.locator('tr')).toHaveCount(1);
    await button('Tài khoản').click();
    assert.equal(await css('.account-sheet > div:last-child','animationName'),animated?'ssi-fade':'none');
    await button('Hồ sơ cá nhân').click();
    await button('Quay lại').click();
    await expect(button('Hồ sơ cá nhân')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(button('Tài khoản')).toBeFocused();
    await page.goto(admin+'/quan-tri/hieu-suat');
    const unpublished=button('Chưa công bố 1 (50%)');
    await unpublished.click();
    await expect(page.locator('.ap-group [data-missing] b')).toHaveText('—');
    await expect(page.locator('.ap-strip [data-dim]')).toHaveCount(1);
    await expect(page.locator('.ap-table tbody tr')).toHaveCount(1);
    await unpublished.click();
    await expect(page.locator('.ap-table tbody tr')).toHaveCount(2);
    await page.setViewportSize({width:390,height:844});
    await expect(page.locator('.ap-strip')).toBeVisible();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal page overflow');
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS dashboard, sort, account, filters, narrow viewport:',reducedMotion);
  }
} finally {
  await browser?.close();
  server.kill();
}
