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
 const periodLabel='QA nhật ký lưu trữ '+f.courseId;
 const r=await api(f.learner,'/practice/journals','POST',{courseId:f.courseId,periodCode:computeRoadmapWeekInfo(getVnNow().date,getVnNow().date).calendarWeekCode,periodLabel});expect(r.status).toBe(201);
 await login(page,f.admin);await page.getByRole('navigation').getByRole('button',{name:'Nhật ký/KPI chờ duyệt',exact:true}).click();
 const tabs=page.getByRole('group',{name:'Trạng thái hồ sơ'});
 await tabs.getByRole('button',{name:'Tất cả',exact:true}).click();
 const search=page.getByLabel('Tìm hồ sơ',{exact:true});
 await search.fill(periodLabel);
 const card=page.locator('.approval-detail').filter({has:page.getByRole('heading',{name:'Nhật ký tuần / KPI — '+periodLabel,exact:true})});
 await expect(card).toBeVisible();
 await card.getByRole('button',{name:'Lưu trữ',exact:true}).click();await expect(card).toHaveCount(0);
 await tabs.getByRole('button',{name:'Lưu trữ',exact:true}).click();await expect(card).toBeVisible();
 await page.reload();await tabs.getByRole('button',{name:'Lưu trữ',exact:true}).click();await search.fill(periodLabel);await expect(card).toBeVisible();
 await card.getByRole('button',{name:'Xóa khỏi danh sách'}).click();const dialog=page.getByRole('dialog',{name:'Chuyển vào thùng rác'});
 await dialog.getByRole('button',{name:'Chuyển vào thùng rác',exact:true}).click();await expect(card).toHaveCount(0);
 await tabs.getByRole('button',{name:'Thùng rác'}).click();await expect(card).toBeVisible();
 await card.getByRole('button',{name:'Khôi phục'}).click();await expect(card).toHaveCount(0);
 await tabs.getByRole('button',{name:'Tất cả',exact:true}).click();await expect(card).toBeVisible();
 }finally{await f.cleanup()}
});
test('notification archive can be restored on phone',async({page})=>{
 const f=await createFixture();
 try{
 await page.setViewportSize({width:390,height:844});await login(page,f.learner);
 await page.locator('header').getByRole('button',{name:'Thông báo',exact:true}).click();
 const panel=page.getByRole('region',{name:'Thông báo',exact:true}),title='Bạn được ghi danh: Khóa kiểm thử tự động';
 const item=panel.getByRole('article').filter({hasText:title});
 await expect(item).toBeVisible();await item.getByRole('button',{name:'Lưu trữ',exact:true}).click();
 await expect(panel.getByText(title,{exact:true})).toHaveCount(0);
 await panel.getByRole('group',{name:'Thư mục thông báo'}).getByRole('button',{name:'Lưu trữ',exact:true}).click();
 await expect(panel.getByText(title,{exact:true})).toBeVisible();
 await panel.getByRole('button',{name:'Khôi phục',exact:true}).click();await expect(panel.getByText(title,{exact:true})).toHaveCount(0);
 await panel.getByRole('group',{name:'Thư mục thông báo'}).getByRole('button',{name:'Đang hiển thị'}).click();await expect(panel.getByText(title,{exact:true})).toBeVisible();
 }finally{await f.cleanup()}
});
