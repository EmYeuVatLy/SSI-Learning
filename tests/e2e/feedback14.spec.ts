import {test,expect,type Page} from '@playwright/test';
import {api,createFixture,rootDb,row,type QaUser} from '../helpers/qa.ts';
import {qaCourseCard,openQaCourse} from '../helpers/course-ui.ts';

async function login(page:Page,actor:QaUser){
 await page.goto('/login');
 await expect(page.getByText(/Đăng nhập Google chưa bật/)).toHaveCount(0);
 await page.locator('#login-username').fill(actor.username);
 await page.locator('#login-password').fill(actor.password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await expect(page.locator('.ssi-shell')).toBeVisible();
}
test('notification bounds, menu, responsive grades, month picker and logout',async({page})=>{
 const f=await createFixture();
 try{
  expect((await api(f.admin,'/assignments','POST',{courseId:f.courseId,title:'QA kiểm tra hiển thị',dueAt:new Date(Date.now()+86400000).toISOString(),passThreshold:70,maxScore:100})).status).toBe(201);
  await login(page,f.learner);
  await page.goto('/hoc-vien/ket-qua');
  for (const width of [360,390,414,768,1440]){
   await page.setViewportSize({width,height:850});
   if(width<1024){
    const open=page.getByRole('button',{name:'Mở menu điều hướng',exact:true});
    await open.click();await page.getByRole('button',{name:'Thu gọn thanh bên'}).click();
    await expect(open).toHaveAttribute('aria-expanded','false');
   }
   const bell=page.getByRole('button',{name:'Thông báo',exact:true});
   await bell.click();
   const pop=page.getByRole('region',{name:'Thông báo',exact:true});
   await expect(pop).toBeVisible();
   const bounds=await pop.boundingBox();
   expect(bounds!.x).toBeGreaterThanOrEqual(0);expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(width);
   await bell.click();
   const score=page.locator('td[data-label="Ngưỡng đạt"]').filter({hasText:'70/100'});
   await expect(score).toBeVisible();
   expect(await score.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);return new Set(Array.from(r.getClientRects(),rect=>rect.top)).size})).toBe(1);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   if(width===390)await page.screenshot({path:'.review/dec14-grades.png',fullPage:true});
  }
  await page.goto('/hoc-vien/lich-hoc');
  await page.getByRole('button',{name:'Chọn tháng và năm',exact:true}).click();
  await page.getByLabel('Chọn năm',{exact:true}).selectOption('2027');
  await page.getByLabel('Chọn tháng',{exact:true}).selectOption('0');
  await page.getByRole('button',{name:'Xong',exact:true}).click();
  const day=page.getByRole('button',{name:'01/01/2027 · Tết dương lịch',exact:true});
  await expect(day).toBeVisible();
  await day.click();
  const agenda = page.locator('[data-calendar-panel="day"]');
  await expect(agenda.getByRole('heading', { name: 'Ngày 01/01/2027', exact: true })).toBeVisible();
  await expect(agenda.getByRole('button', { name: /Tết dương lịch/ })).toBeVisible();
  const expand = agenda.getByRole('button', { name: /^Xem thêm .* sự kiện$/ });
  if (await expand.isVisible()) await expand.click();
  const dayCell=page.locator('[data-date="2027-01-01"]');
  await expect(dayCell).toHaveAttribute('data-holiday','true');
  const scheduled=await agenda.locator('.v4-calendar-side-row').count();
  const holidayRows=await agenda.getByRole('button',{name:/Tết dương lịch/}).count();
  // Holidays are rendered separately from timed event chips.
  if(scheduled===holidayRows) await expect(dayCell.locator('.v4-calendar-event-chip')).toHaveCount(0);
  else await expect(dayCell.locator('.v4-calendar-event-chip').first()).toBeVisible();
  await expect(page.getByText(/^(Đi làm|Nghỉ theo lịch)$/)).toHaveCount(0);
  await page.getByRole('button',{name:'Tài khoản',exact:true}).click();
  await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
  await expect(page.getByRole('alert')).toHaveText(/Tài khoản đã được đăng xuất/);
 }finally{await f.cleanup()}
});
test('quiz shows separate scores and opens details only when the mentor enables each attempt',async({browser})=>{
 const f=await createFixture(),learner=await browser.newPage(),staff=await browser.newPage(),mentor=await browser.newPage();
 try{
  const made=await api(f.admin,'/courses/'+f.courseId+'/quizzes','POST',{title:'Đề hỗn hợp QA',dueAt:new Date(Date.now()+86400000).toISOString(),durationMinutes:10,maxAttempts:2,reviewAttempts:[1],allowReviewAnswers:true,
   questions:[{questionType:'single_choice',prompt:'Một cộng một?',options:['Hai','Ba'],correctIndices:[0],points:1},{questionType:'essay',prompt:'Giải thích',points:4}]});
  expect(made.status).toBe(201);
  const {quiz} = await made.json();
  await login(learner,f.learner);await openQaCourse(learner,f);
  await learner.getByRole('tab',{name:'Kỳ kiểm tra',exact:true}).click();
  await learner.getByRole('button',{name:'Mở bài kiểm tra',exact:true}).click();
  const exam=learner.getByRole('dialog',{name:'Đề hỗn hợp QA'});
  await expect(exam).toBeVisible();
  await expect(learner).toHaveURL(/\/kiem-tra\//);
  await expect(learner.locator('.ssi-topbar')).toBeHidden();
  const panel=exam.locator(':scope > div').first();
  expect((await panel.boundingBox())!.width).toBeLessThan(learner.viewportSize()!.width);
  await learner.setViewportSize({width:360,height:760});
  expect(await panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  await exam.getByRole('checkbox',{name:/Tôi đã đọc/}).check();await exam.getByRole('button',{name:/Bắt đầu làm bài/}).click();
  await exam.getByRole('radio',{name:'Hai'}).check();
   await exam.getByRole('button',{name:/Đến câu 2/}).click();
  await exam.getByLabel('Câu trả lời tự luận 2').fill('Nội dung lượt một');
  await exam.getByRole('button',{name:'Nộp bài kiểm tra'}).click();
  await exam.getByRole('button',{name:'Xác nhận nộp bài',exact:true}).click();
  await expect(exam.getByText('Chờ chấm bài',{exact:true})).toBeVisible();
  await expect(exam.getByText('Không được xem lại',{exact:true})).toBeVisible();
  await expect(exam.getByLabel('Câu trả lời tự luận 2')).toHaveCount(0);
  await expect(exam.getByText('Đáp án đúng')).toHaveCount(0);
  await login(staff,f.admin);
  await staff.getByRole('button',{name:'Khóa học & đợt',exact:true}).click();
  await (await qaCourseCard(staff,f)).getByRole('button',{name:'Chấm bài & Điểm danh'}).click();
  const grade=staff.getByRole('dialog');
  await grade.getByRole('button',{name:/^Kiểm tra/}).click();
  await grade.getByRole('button',{name:/Chấm tự luận/}).click();
  await expect(grade.getByText('Đã chọn: A. Hai')).toBeVisible();
  const save=grade.getByRole('button',{name:'Lưu điểm kiểm tra'});
  await expect(save).toBeDisabled();await grade.getByLabel('Điểm tự luận Giải thích').fill('4');
  const response=staff.waitForResponse(r=>r.url().endsWith('/grade-essay'));
  await save.click();const result=await response;expect(result.status()).toBe(200);expect(result.request().postDataJSON().questionGrades).toHaveLength(1);
  await learner.reload();await expect(exam).toBeVisible();
  const initialResult = exam.getByRole('article', { name: 'Lượt 1', exact: true });
  await expect(initialResult.getByText('100/100',{exact:true})).toBeVisible();
  await expect(exam.getByText('Đáp án đúng')).toHaveCount(0);
  await initialResult.getByRole('button',{name:'Xem lại',exact:true}).click();
  await expect(exam.getByText('Đáp án đúng')).toBeVisible();
  await exam.getByRole('button',{name:'Làm lượt mới'}).click();
   await exam.getByRole('radio',{name:'Ba'}).check();await exam.getByRole('button',{name:/Đến câu 2/}).click();await exam.getByLabel('Câu trả lời tự luận 2').fill('Nội dung lượt hai');
  await exam.getByRole('button',{name:'Nộp bài kiểm tra'}).click();
  const submitted = learner.waitForResponse(response => response.url().endsWith('/submit') &&
    response.request().method() === 'POST');
  await exam.getByRole('button',{name:'Xác nhận nộp bài',exact:true}).click();
  expect((await submitted).status()).toBe(200);
  await expect(exam.getByRole('article',{name:'Lượt 2',exact:true})).toBeVisible();
  const secondAttempt = await row<{id:string}>(rootDb.from('quiz_attempts').select('id')
    .eq('quiz_id',quiz.id).eq('learner_id',f.learner.id).eq('attempt_number',2).single());
  const essay = await row<{id:string}>(rootDb.from('quiz_questions').select('id').eq('quiz_id',quiz.id)
    .eq('question_type','essay').single());
  const answer = await row<{id:string}>(rootDb.from('quiz_answers').select('id').eq('attempt_id',secondAttempt.id)
    .eq('question_id',essay.id).single());
  expect((await api(f.mentor,`/quiz-attempts/${secondAttempt.id}/grade-essay`,'POST',{
    questionGrades:[{answerId:answer.id,awardedPoints:0}],
  })).status).toBe(200);
  await learner.reload();
  const first = exam.getByRole('article',{name:'Lượt 1',exact:true});
  const second = exam.getByRole('article',{name:'Lượt 2',exact:true});
  await expect(first.getByText('100/100',{exact:true})).toBeVisible();
  await expect(second.getByText('0/100',{exact:true})).toBeVisible();
  await expect(second.getByText('Không được xem lại',{exact:true})).toBeVisible();
  await expect(second.getByRole('button',{name:'Xem lại',exact:true})).toHaveCount(0);
  await expect(exam.getByLabel('Câu trả lời tự luận 2')).toHaveCount(0);
  expect(await learner.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await learner.screenshot({path:'.review/quiz-attempt-receipts-mobile.png',fullPage:true});
  await first.getByRole('button',{name:'Xem lại',exact:true}).click();
  await expect(exam.getByLabel('Câu trả lời tự luận 2')).toHaveValue('Nội dung lượt một');

  await login(mentor,f.mentor);
  await mentor.goto(`/quan-tri/khoa-hoc/${f.courseId}`);
  await mentor.getByRole('tab',{name:'Kỳ kiểm tra',exact:true}).click();
  await mentor.getByRole('button',{name:'Quyền xem lại',exact:true}).click();
  const policy = mentor.getByRole('dialog',{name:/Quyền xem lại/});
  await policy.getByLabel('Lượt 1',{exact:true}).uncheck();
  await policy.getByLabel('Lượt 2',{exact:true}).check();
  await policy.getByRole('button',{name:'Lưu quyền xem lại',exact:true}).click();
  await expect(policy).toBeHidden();
  await learner.reload();
  await expect(first.getByText('Không được xem lại',{exact:true})).toBeVisible();
  await second.getByRole('button',{name:'Xem lại',exact:true}).click();
  await expect(exam.getByLabel('Câu trả lời tự luận 2')).toHaveValue('Nội dung lượt hai');
 }finally{await learner.close();await staff.close();await mentor.close();await f.cleanup()}
});

test('choice D, integer spin and per-attempt publication settings persist',async({page})=>{
 const f=await createFixture();
 try {
  await login(page,f.admin);await page.getByRole('button',{name:'Khóa học & đợt',exact:true}).click();
  await (await qaCourseCard(page,f)).getByRole('button',{name:'Tạo kỳ kiểm tra / tự luận'}).click();
  const form=page.getByRole('dialog');
  await form.getByRole('button',{name:'Lưu vào khóa học'}).click();
  await expect(form.getByRole('alert')).toHaveText(/Hãy nhập tiêu đề bài kiểm tra\./);
  await expect(form.locator('#content-title')).toBeFocused();
  await form.locator('#content-title').fill('QA thêm đáp án');
  for(const [name,value] of [['Thời lượng (phút)','15'],['Số lượt tối đa','2']]){
    const field=form.getByLabel(name,{exact:true});
    await field.clear();await expect(field).toHaveValue('');await field.fill(value);
  }
  await expect(form.getByLabel('Ẩn điểm bài này')).toBeVisible();
  await form.getByPlaceholder('Nhập thêm một câu hỏi...').fill('Chọn số 4');
  await form.getByRole('button',{name:'+ Thêm lựa chọn',exact:true}).click();
  for(const [i,c] of Array.from('ABCD').entries())await form.getByPlaceholder('Lựa chọn '+c,{exact:true}).fill(String(i+1));
  await form.getByLabel('Đáp án đúng của câu đang nhập').fill('D');
  await form.getByRole('button',{name:/Thêm câu đang nhập/}).click();
  const points=form.getByLabel('Điểm trọng số câu');
  await points.clear();await expect(points).toHaveValue('');
  await points.fill('4');await points.press('ArrowUp');await expect(points).toHaveValue('5');await points.fill('4.5');
  const reviewToggle = form.getByLabel('Cho phép thực tập sinh xem lại bài',{exact:true});
  await expect(reviewToggle).not.toBeChecked();
  await reviewToggle.check();
  const req=page.waitForResponse(r=>r.url().endsWith('/'+f.courseId+'/quizzes'));
  await form.getByRole('button',{name:'Lưu vào khóa học'}).click();
  const res=await req;expect(res.status()).toBe(201);expect(res.request().postDataJSON().questions[0]).toMatchObject({points:4.5,correctIndices:[3]});
  expect((await res.json()).quiz.review_attempts).toEqual([2]);
 }finally{await f.cleanup()}
});
test('format while typing, continue a list and create a safe discussion link',async({page})=>{
 const f=await createFixture();
 try{
  await login(page,f.learner);await openQaCourse(page,f);
  await page.getByRole('tab',{name:'Đào tạo',exact:true}).click();await page.getByRole('button',{name:'Tạo diễn đàn',exact:true}).click();
  const form=page.getByRole('dialog'),editor=form.getByLabel('Nội dung diễn đàn');
  await form.getByPlaceholder('Tiêu đề câu hỏi hoặc chủ đề thảo luận...').fill('QA soạn thảo');
  await editor.click();await form.getByRole('button',{name:'In đậm',exact:true}).click();
  await page.keyboard.type('ABC');await form.getByRole('button',{name:'In đậm',exact:true}).click();
  await page.keyboard.type(' def');
  await expect(editor.locator('b,strong')).toHaveText('ABC');
  await page.keyboard.press('Enter');await form.getByRole('button',{name:'Danh sách đánh số'}).click();
  await page.keyboard.type('A');await page.keyboard.press('Enter');await page.keyboard.type('B');
  await expect(editor.locator('ol li')).toHaveCount(2);
  const rowHeights=await editor.locator('ol li').evaluateAll(items=>items.map(item=>item.getBoundingClientRect().height));
  expect(rowHeights[0]).toBe(rowHeights[1]);
  await form.getByRole('button',{name:'Chèn liên kết'}).click();
  await form.getByLabel('Văn bản hiển thị').fill('Trang SSI');await form.getByLabel('Địa chỉ HTTPS').fill('javascript:alert(1)');
  await expect(form.getByRole('button',{name:'Tạo liên kết'})).toBeDisabled();
  await form.getByLabel('Địa chỉ HTTPS').fill('https://www.ssi.com.vn/');
  await form.getByRole('button',{name:'Tạo liên kết'}).click();
  await form.getByRole('button',{name:'Gửi bài viết lên diễn đàn'}).click();
  await expect(form).toHaveCount(0);
  await page.getByRole('button',{name:'QA soạn thảo',exact:true}).click();
  await expect(page.locator('.ssi-rich strong')).toHaveText('ABC');
  await expect(page.locator('.ssi-rich ol li')).toHaveCount(2);
  await expect(page.getByRole('link',{name:'Trang SSI'})).toHaveAttribute('href','https://www.ssi.com.vn/');
 }finally{await f.cleanup()}
});
