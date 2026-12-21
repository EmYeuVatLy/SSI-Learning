import {test,expect} from '@playwright/test';import {createFixture,api} from '../helpers/qa.ts';
test('quiz recovers an uncertain save, submits the latest answer and ignores device wall-clock changes',async({page})=>{
 const f=await createFixture();try{
  const made=await api(f.admin,`/courses/${f.courseId}/quizzes`,'POST',{title:'QA resilient quiz',dueAt:new Date(Date.now()+86400000).toISOString(),durationMinutes:15,maxAttempts:1,questions:[{questionType:'single_choice',prompt:'Chọn B',options:['A','B'],correctIndices:[1],points:1}]});expect(made.status).toBe(201);
  await page.addInitScript(()=>{Date.now=()=>new Date().getTime()+3600000;});
  await page.goto('/login');await page.locator('#login-username').fill(f.learner.username);await page.locator('#login-password').fill(f.learner.password);await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(page.locator('.ssi-shell')).toBeVisible();
  await page.goto(`/hoc-vien/khoa-hoc/${f.courseId}`);await page.getByRole('tab',{name:'Kỳ kiểm tra',exact:true}).click();await page.getByRole('button',{name:'Mở bài kiểm tra',exact:true}).click();await page.getByRole('checkbox',{name:/Tôi đã đọc/}).check();await page.getByRole('button',{name:/Bắt đầu làm bài/}).click();
  const dialog=page.getByRole('dialog');await expect(dialog.getByText('Thời gian còn lại (theo máy chủ):',{exact:true})).toBeVisible();await expect(dialog.getByRole('button',{name:'Nộp bài kiểm tra',exact:true})).toBeEnabled();
  let lose=true;await page.route('**/api/quiz-attempts/*/answer',async route=>{if(lose){lose=false;const response=await route.fetch();expect(response.status()).toBe(200);await route.abort('connectionreset');}else await route.continue();});
  await dialog.getByRole('radio',{name:'A',exact:true}).check();await expect(dialog.locator('.ssi-v4-exam-progress').getByRole('status')).toContainText('Lưu thất bại');
  await dialog.getByRole('radio',{name:'B',exact:true}).check();
  await dialog.getByRole('button',{name:'Nộp bài kiểm tra',exact:true}).click();
  await dialog.getByRole('button',{name:'Xác nhận nộp bài',exact:true}).click();await expect(dialog.getByText("100/100", { exact: true })).toBeVisible();
 }finally{await f.cleanup();}
});
