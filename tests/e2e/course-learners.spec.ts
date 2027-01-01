import {test,expect,type Page} from '@playwright/test';
import {createFixture,api,rootDb,row,type QaUser} from '../helpers/qa.ts';
import {randomUUID} from 'node:crypto';
import {getVnNow} from '../../shared/time.ts';

async function login(page:Page,user:QaUser){
 await page.goto('/login');await page.locator('#login-username').fill(user.username);await page.locator('#login-password').fill(user.password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(page.locator('.ssi-shell')).toBeVisible();
}

for(const mobile of [false,true])test(`admin removes a learner from a course on ${mobile?'mobile':'desktop'} with confirmation and live counts`,async({page})=>{
 const f=await createFixture();
 try{
  await page.setViewportSize({width:mobile?390:1440,height:1000});
  const extraResponse=await api(f.admin,'/courses','POST',{code:'QA-'+randomUUID().slice(0,8),name:'QA Khóa vẫn được học',intakeId:f.intakeId,startDate:getVnNow().date,endDate:'2027-12-31'});
  expect(extraResponse.status).toBe(201);const extra=(await extraResponse.json()).course;
  expect((await api(f.admin,`/courses/${extra.id}/enroll-bulk`,'POST',{userIds:[f.peer.id]})).status).toBe(200);
  await login(page,f.admin);await page.goto('/quan-tri/khoa-hoc');
  if(mobile)await page.locator(`[data-course-id="${f.courseId}"]`).getByRole('button',{name:'Quản lý học viên',exact:true}).click();
  if(!mobile){const course=await row<{code:string}>(rootDb.from('courses').select('code').eq('id',f.courseId).single());const courseRow=page.getByRole('region',{name:'Danh sách khóa học'}).locator('tr').filter({hasText:course.code});await courseRow.locator('summary').click();await courseRow.getByRole('button',{name:'Học viên',exact:true}).click();}
  const dialog=page.getByRole('dialog',{name:'Học viên trong khóa',exact:true});await expect(dialog).toBeVisible();
  await expect(dialog.getByText('2 học viên trong khóa',{exact:true})).toBeVisible();
  const search=dialog.getByRole('searchbox',{name:'Tìm học viên trong khóa'});await search.fill(f.peer.username);
  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  await dialog.locator(`[data-learner-id="${f.peer.id}"]`).getByRole('button').click();
  const confirm=dialog.getByRole('button',{name:'Xác nhận loại khỏi khóa',exact:true});await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Lý do loại khỏi khóa *',{exact:true}).fill('  ');await expect(confirm).toBeDisabled();
  await dialog.getByRole('button',{name:'Quay lại',exact:true}).click();
  expect((await row<{status:string}>(rootDb.from('course_enrollments').select('status').eq('course_id',f.courseId).eq('user_id',f.peer.id).single())).status).toBe('active');
  await dialog.locator(`[data-learner-id="${f.peer.id}"]`).getByRole('button').click();
  await dialog.getByLabel('Lý do loại khỏi khóa *',{exact:true}).fill('QA hoàn tất thử loại khỏi khóa');
  let calls=0;await page.route(`**/api/courses/${f.courseId}/remove-learner`,async route=>{calls++;await new Promise(resolve=>setTimeout(resolve,300));await route.continue();});
  await confirm.click();await expect(dialog.getByRole('button',{name:'Đang loại học viên…',exact:true})).toBeDisabled();
  await page.keyboard.press('Escape');await expect(dialog).toBeVisible();
  await expect(page.getByRole('dialog',{name:'Đóng biểu mẫu và bỏ thay đổi?'})).toHaveCount(0);
  await expect(dialog.getByText('1 học viên trong khóa',{exact:true})).toBeVisible();expect(calls).toBe(1);
  await search.fill('');await expect(dialog.locator(`[data-learner-id="${f.peer.id}"]`)).toHaveCount(0);await expect(dialog.locator(`[data-learner-id="${f.learner.id}"]`)).toBeVisible();
  await dialog.getByRole('button',{name:'Đóng cửa sổ',exact:true}).click();
  const workspace=await (await api(f.peer,'/workspace')).json();expect(workspace.courses.some((c:{id:string})=>c.id===f.courseId)).toBe(false);expect(workspace.courses.some((c:{id:string})=>c.id===extra.id)).toBe(true);
 }finally{await f.cleanup();}
});

test('mentor cannot open course learner removal actions',async({page})=>{
 const f=await createFixture();
 try{await login(page,f.mentor);await page.goto('/quan-tri/khoa-hoc');await expect(page.getByRole('region',{name:'Danh sách khóa học'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Học viên',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Quản lý học viên',exact:true})).toHaveCount(0);
 }finally{await f.cleanup();}
});
