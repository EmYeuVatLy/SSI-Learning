import {test,expect} from '@playwright/test';
import {createFixture} from '../helpers/qa.ts';
test('signed-out entry avoids workspace calls; a new authenticated tab loads workspace once',async({browser})=>{
 const f=await createFixture(),context=await browser.newContext();
 try{
  const page=await context.newPage(),anonymous:string[]=[];
  page.on('request',r=>{if(r.url().includes('/api/'))anonymous.push(new URL(r.url()).pathname);});
  await page.goto('/login');await expect(page.locator('#login-username')).toBeEnabled();
  expect(anonymous).toEqual(['/api/health']);
  await page.locator('#login-username').fill(f.learner.username);await page.locator('#login-password').fill(f.learner.password);await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(page.locator('.ssi-shell')).toBeVisible();
  const tab=await context.newPage(),requests:string[]=[];
  tab.on('request',r=>{if(r.url().includes('/api/'))requests.push(new URL(r.url()).pathname);});
  await tab.goto(`/hoc-vien/khoa-hoc/${f.courseId}`);await expect(tab.getByRole('heading',{name:'Khóa kiểm thử tự động',exact:true})).toBeVisible();await tab.waitForTimeout(500);
  expect(requests).toEqual(['/api/workspace']);
  await tab.getByRole('button',{name:'Đóng menu điều hướng',exact:true}).click();await expect(tab.getByRole('button',{name:'Mở menu điều hướng',exact:true})).toBeVisible();
  expect(await tab.evaluate(()=>Object.keys(localStorage))).toEqual(['ssi-sidebar-collapsed']);
 }finally{await context.close();await f.cleanup();}
});
