import {test,expect} from '@playwright/test';
import {randomBytes} from 'node:crypto';
import {createFixture} from '../helpers/qa.ts';

test('Admin selects whether a reset password must be changed at login',async({page,browser})=>{
 const f=await createFixture();const learnerContext=await browser.newContext();
 try{
  await page.goto('/login');await page.locator('#login-username').fill(f.admin.username);await page.locator('#login-password').fill(f.admin.password);await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await expect(page.locator('.ssi-topbar').getByRole('img',{name:'SSI',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Nhân sự & ghi danh',exact:true}).click();
  const row=page.getByRole('row').filter({hasText:f.peer.username});await row.getByRole('button',{name:/^Thao tác /}).click();await page.getByRole('dialog',{name:/^Thao tác/}).getByRole('button',{name:'Đặt lại mật khẩu',exact:true}).click();
  const modal=page.getByRole('dialog',{name:/Đặt lại mật khẩu/});const toggle=modal.getByRole('checkbox',{name:'Yêu cầu học viên đổi mật khẩu sau khi đăng nhập',exact:true});await expect(toggle).toBeChecked();await toggle.uncheck();
  const temporary=randomBytes(18).toString('base64url');await modal.locator('#reset-password').fill(temporary);await modal.locator('input[type="text"]').last().fill('QA hỗ trợ quên mật khẩu');
  const saved=page.waitForResponse(r=>r.url().endsWith(`/api/admin/users/${f.peer.id}/reset-password`)&&r.request().method()==='POST');await modal.getByRole('button',{name:'Xác nhận',exact:true}).click();const response=await saved;expect(response.status()).toBe(200);expect(response.request().postDataJSON().requirePasswordChange).toBe(false);await expect(modal).toHaveCount(0);
  const learner=await learnerContext.newPage();await learner.goto('/login');await learner.locator('#login-username').fill(f.peer.username);await learner.locator('#login-password').fill(temporary);await learner.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(learner.getByRole('button',{name:'Khóa học & thực tập',exact:true})).toBeEnabled();await expect(learner.locator('.ssi-topbar').getByRole('img',{name:'SSI',exact:true})).toBeVisible();
  await page.screenshot({path:'.review/admin-password-reset.png'});
 }finally{await learnerContext.close();await f.cleanup();}
});
