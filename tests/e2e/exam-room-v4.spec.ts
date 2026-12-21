import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { api, createFixture } from '../helpers/qa.ts';

async function openRoom(page:Page, f:Awaited<ReturnType<typeof createFixture>>) {
  const made = await api(f.admin,`/courses/${f.courseId}/quizzes`,'POST',{
    title:'QA phòng thi V4', dueAt:new Date(Date.now()+86400000).toISOString(),
    durationMinutes:15, maxAttempts:1,
    questions:[{questionType:'single_choice',prompt:'Chọn A',options:['A','B'],correctIndices:[0],points:1}],
  });
  expect(made.status).toBe(201);
  await page.goto('/login');
  await page.locator('#login-username').fill(f.learner.username);
  await page.locator('#login-password').fill(f.learner.password);
  await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await expect(page.locator('.ssi-shell')).toBeVisible();
  await page.goto(`/hoc-vien/khoa-hoc/${f.courseId}`);
  await page.getByRole('tab',{name:'Kỳ kiểm tra',exact:true}).click();
  await page.getByRole('button',{name:'Mở bài kiểm tra',exact:true}).click();
  const room=page.getByRole('dialog',{name:'QA phòng thi V4'});
  await expect(room).toBeVisible();
  await expect(page.locator('.ssi-topbar')).toBeHidden();
  await room.getByRole('checkbox',{name:/Tôi đã đọc/}).check();await room.getByRole('button',{name:/Bắt đầu làm bài/}).click();
  await expect(room.getByRole('radio',{name:'A',exact:true})).toBeEnabled();
  return room;
}

test('real browser fullscreen counts three warnings, retries by the same ID and produces a receipt on exit four',async({page})=>{
  const f=await createFixture();
  try{
    const room=await openRoom(page,f);
    const isFullscreen=()=>page.evaluate(()=>!!document.fullscreenElement);
    await expect.poll(isFullscreen).toBe(true);
    await room.getByRole('radio',{name:'A',exact:true}).check();
    await expect(room.getByText('Đã lưu đáp án trên máy chủ.',{exact:true})).toBeVisible();
    await page.screenshot({ path: '.review/v4-exam-1440.png' });
    const ids:string[]=[];
    await page.route('**/api/quiz-attempts/*/fullscreen-exit',async route=>{
      ids.push(route.request().postDataJSON().eventId);
      if(ids.length===1){const result=await route.fetch();expect(result.status()).toBe(200);await route.abort('connectionreset');}
      else await route.continue();
    });
    for(let count=1;count<=4;count++){
      await page.evaluate(()=>document.exitFullscreen());
      if(count===1){
        await expect(room.getByText(/Chưa xác nhận được lần thoát/)).toBeVisible();
        await expect(room.getByRole('radio',{name:'A',exact:true})).toBeDisabled();
        await room.getByRole('button',{name:'Đồng bộ lại',exact:true}).click();
      }
      if(count===4)break;
      await expect(room.getByRole('heading',{name:`Cảnh báo ${count}/3`,exact:true})).toBeVisible();
      await expect(room.getByRole('radio',{name:'A',exact:true})).toBeDisabled();
      await room.getByRole('button',{name:'Bật lại toàn màn hình',exact:true}).click();
      await expect.poll(isFullscreen).toBe(true);
      await expect(room.getByRole('radio',{name:'A',exact:true})).toBeEnabled();
    }
    await expect(room.getByRole('heading',{name:'Biên nhận bài kiểm tra'})).toBeVisible();
    await expect(room.getByText('100/100',{exact:true})).toBeVisible();
    await expect(room.getByText(/được đánh dấu để người phụ trách xem xét/)).toBeVisible();
    await expect(page).toHaveURL(/\/luot\/[^/]+\/bien-nhan$/);
    expect(ids).toHaveLength(5);expect(ids[0]).toBe(ids[1]);expect(new Set(ids).size).toBe(4);
    await page.reload();
    await expect(room.getByRole('heading',{name:'Biên nhận bài kiểm tra'})).toBeVisible();
    await expect(room.getByRole('button',{name:'Nộp bài kiểm tra',exact:true})).toHaveCount(0);
    await page.goto(page.url().replace(/\/luot\/[^/]+/, '/luot/' + randomUUID()));
    await expect(room.getByText('Không tìm thấy lượt thi trong tài khoản này.')).toBeVisible();
    await expect(room.getByRole('heading',{name:'Biên nhận bài kiểm tra'})).toHaveCount(0);
  }finally{await f.cleanup();}
});

test('a refused fullscreen request still permits submitting through review with no exit warning',async({page})=>{
  const f=await createFixture();
  try{
    await page.addInitScript(()=>{Element.prototype.requestFullscreen=()=>Promise.reject(new DOMException('Unavailable','NotAllowedError'))});
    const room=await openRoom(page,f);
    await expect(room.getByText(/Thiết bị chưa bật được/)).toBeVisible();
    await expect(room.getByRole('heading',{name:/Cảnh báo/})).toHaveCount(0);
    await expect(room.getByText('Chưa có đáp án để lưu.',{exact:true})).toBeVisible();
    await room.getByRole('button',{name:'Đánh dấu câu 1',exact:true}).click();
    await room.getByRole('button',{name:'Nộp bài kiểm tra',exact:true}).click();
    await expect(room.getByText('Còn 1 câu chưa trả lời.',{exact:true})).toBeVisible();
    await expect(room.getByText('Đã đánh dấu 1 câu để xem lại.',{exact:true})).toBeVisible();
    await room.getByRole('button',{name:'Đến câu 1, đã đánh dấu',exact:true}).click();
    await expect(room.locator('[data-quiz-answer]').first()).toBeFocused();
    await room.getByRole('radio',{name:'A',exact:true}).check();
    await room.getByRole('button',{name:'Nộp bài kiểm tra',exact:true}).click();
    await room.getByRole('button',{name:'Xác nhận nộp bài',exact:true}).click();
    await expect(room.getByRole('heading',{name:'Biên nhận bài kiểm tra'})).toBeVisible();
    await expect(room.getByText(/được đánh dấu để người phụ trách xem xét/)).toHaveCount(0);
  }finally{await f.cleanup();}
});
