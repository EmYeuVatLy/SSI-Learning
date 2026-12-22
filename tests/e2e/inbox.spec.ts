import {getVnNow,computeRoadmapWeekInfo} from '../../shared/time';
import {test,expect,type Page} from '@playwright/test';
import {createFixture,api,type QaUser} from '../helpers/qa.ts';
async function login(page:Page,u:QaUser){
 await page.goto('/login');await page.locator('#login-username').fill(u.username);await page.locator('#login-password').fill(u.password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(page.locator('.ssi-shell')).toBeVisible();
}
test('reviewer archives, trashes and restores a journal while dashboard data remains available',async({page})=>{
 const f=await createFixture();
 try{
 const r=await api(f.learner,'/practice/journals','POST',{courseId:f.courseId,periodCode:computeRoadmapWeekInfo(getVnNow().date,getVnNow().date).calendarWeekCode,periodLabel:'QA nhật ký lưu trữ'});expect(r.status).toBe(201);
 await login(page,f.admin);await page.getByRole('navigation').getByRole('button',{name:'Nhật ký/KPI chờ duyệt',exact:true}).click();
 const card=page.locator('div.rounded-2xl').filter({has:page.getByRole('heading',{name:'Nhật ký KPI · QA nhật ký lưu trữ',exact:true})}).last();
 await expect(card).toBeVisible();
 await card.getByRole('button',{name:'Lưu trữ',exact:true}).click();await expect(card).toHaveCount(0);
 await page.getByRole('group',{name:'Trạng thái hồ sơ'}).getByRole('button',{name:'Lưu trữ',exact:true}).click();await expect(card).toBeVisible();
 await page.reload();await page.getByRole('group',{name:'Trạng thái hồ sơ'}).getByRole('button',{name:'Lưu trữ',exact:true}).click();await expect(card).toBeVisible();
 await card.getByRole('button',{name:'Xóa khỏi danh sách'}).click();const dialog=page.getByRole('dialog',{name:'Chuyển vào thùng rác'});
 await dialog.getByRole('button',{name:'Chuyển vào thùng rác',exact:true}).click();await expect(card).toHaveCount(0);
 await page.getByRole('group',{name:'Trạng thái hồ sơ'}).getByRole('button',{name:'Thùng rác'}).click();await expect(card).toBeVisible();
 await card.getByRole('button',{name:'Khôi phục'}).click();await expect(card).toHaveCount(0);
 await page.getByRole('group',{name:'Trạng thái hồ sơ'}).getByRole('button',{name:'Tất cả',exact:true}).click();await expect(card).toBeVisible();
 }finally{await f.cleanup()}
});
test('notification archive can be restored on phone',async({page})=>{
 const f=await createFixture();
 try{
 await page.setViewportSize({width:390,height:844});await login(page,f.learner);
 await page.locator('header').getByRole('button',{name:'Thông báo',exact:true}).click();
 const panel=page.locator('.ssi-popover'),title='Bạn được ghi danh: Khóa kiểm thử tự động';
 const item=panel.locator('div').filter({has:page.getByRole('button').filter({hasText:title})}).filter({has:page.getByRole('button',{name:'Lưu trữ',exact:true})}).last();
 await expect(item).toBeVisible();await item.getByRole('button',{name:'Lưu trữ',exact:true}).click();
 await expect(panel.getByText(title,{exact:true})).toHaveCount(0);
 await panel.getByRole('group',{name:'Lọc lưu trữ'}).getByRole('button',{name:'Lưu trữ',exact:true}).click();
 await expect(panel.getByText(title,{exact:true})).toBeVisible();
 await panel.getByRole('button',{name:'Khôi phục',exact:true}).click();await expect(panel.getByText(title,{exact:true})).toHaveCount(0);
 await panel.getByRole('group',{name:'Lọc lưu trữ'}).getByRole('button',{name:'Đang hiển thị'}).click();await expect(panel.getByText(title,{exact:true})).toBeVisible();
 }finally{await f.cleanup()}
});
