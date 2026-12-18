import {test,expect} from '@playwright/test';import {createFixture} from '../helpers/qa.ts';
test('expired access can refresh through the scoped cookie and a temporary refresh outage does not log the user out',async({page,context})=>{
 const f=await createFixture();try{
 await page.goto('/login');await page.locator('#login-username').fill(f.learner.username);await page.locator('#login-password').fill(f.learner.password);await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(page.locator('.ssi-shell')).toBeVisible();
 const cookie=(await context.cookies()).find(c=>c.name==='ssi_access')!;await context.addCookies([{...cookie,value:'invalid-or-expired-access'}]);
 let refreshes=0;page.on('request',r=>{if(r.url().endsWith('/api/auth/refresh'))refreshes++;});
 const refreshedProbe=page.waitForResponse(r=>r.url().includes('/api/workspace/updates')&&r.status()===200);
 await page.getByRole('navigation',{name:'Điều hướng chính'}).getByRole('button',{name:'Khóa học & thực tập',exact:true}).click();await refreshedProbe;await expect.poll(()=>refreshes).toBe(1);await expect(page.locator('.ssi-shell')).toBeVisible();const newAccess=(await context.cookies()).find(c=>c.name==='ssi_access')?.value;expect(newAccess).toBeTruthy();expect(newAccess).not.toBe('invalid-or-expired-access');
 await context.addCookies([{...cookie,value:'invalid-or-expired-access'}]);await page.route('**/api/auth/refresh',route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":"TEMPORARY_OUTAGE"}'}));
 await page.getByRole('navigation',{name:'Điều hướng chính'}).getByRole('button',{name:'Chấm công',exact:true}).click();await expect.poll(()=>refreshes).toBe(2);await expect(page.locator('.ssi-shell')).toBeVisible();await expect(page).not.toHaveURL(/login/);expect((await context.cookies()).some(c=>c.name==='ssi_refresh')).toBe(true);
 }finally{await f.cleanup();}
});
