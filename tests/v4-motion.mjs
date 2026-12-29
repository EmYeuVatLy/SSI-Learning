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
    await expect(page.locator('.lp-chart-score')).toContainText('Còn thiếu 8 điểm');
    await point.press('Enter');
    await expect(page.locator('.lp-chart-score')).toContainText('Kết quả gần nhất');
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
    await expect(page.locator('.ap-gap')).toHaveCount(0);
    await expect(page.locator('.ap-strip [data-dim]')).toHaveCount(1);
    await expect(page.locator('.ap-table tbody tr')).toHaveCount(1);
    await unpublished.click();
    await expect(page.locator('.ap-table tbody tr')).toHaveCount(2);
    await expect(page.locator('.ap-gap')).toHaveText('−4 điểm %');
    await page.setViewportSize({width:390,height:844});
    await expect(page.locator('.ap-strip')).toBeVisible();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal page overflow');
    await page.goto(learner+'/hoc-vien/khoa-hoc');
    await expect(page.getByRole('progressbar',{name:'Tiến độ toàn khóa M01-TTS'}))
      .toHaveAttribute('aria-valuetext','13/18 nội dung · 72%');
    for (const route of [learner+'/hoc-vien',admin+'/quan-tri']) {
      await page.goto(route+'/khoa-hoc/m1');
      const tabs=page.getByRole('tablist',{name:'Phân mục khóa học'});
      const tab=name=>tabs.getByRole('tab',{name,exact:true});
      await expect(tabs.getByRole('tab')).toHaveCount(8);
      for (const width of [1440,1060,774,390,320]) {
        await page.setViewportSize({width,height:844});
        assert.ok(await tabs.evaluate(el=>el.scrollWidth<=el.clientWidth+1 &&
          [...el.children].every(t=>t.scrollWidth<=t.clientWidth+1)),route+' tabs overflow at '+width);
      }
      await tab('Tổng quan').press('End');
      await expect(tab('Hiện trạng')).toHaveAttribute('aria-selected','true');
      await expect(page.getByRole('progressbar',{name:'Tiến độ toàn khóa'})).toHaveAttribute('value','72');
      await expect(page.getByRole('progressbar',{name:'Tiến độ học liệu'})).toHaveAttribute('value','75');
      assert.equal(await css('.lc-status progress','animationName'),animated?'ssi-trace':'none');
      await tab('Hiện trạng').press('ArrowUp');
      await expect(tab('Lộ trình')).toBeFocused();
      await tab('Lộ trình').press('Home');
      await expect(tab('Tổng quan')).toHaveAttribute('aria-selected','true');
    }
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('PASS dashboards, filters, account, responsive tabs and course progress:',reducedMotion);
  }
} finally {
  await browser?.close();
  server.kill();
}
