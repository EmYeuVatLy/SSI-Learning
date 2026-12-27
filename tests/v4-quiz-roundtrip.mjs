import JSZip from 'jszip';
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';

// Default runs on its own blank local preview. --demo leaves a zero-weight quiz in a running QA preview.
const demo=process.argv.includes('--demo');
const ports=demo?[4481,4482]:[4381,4382];
const [L,A]=ports.map(p=>'http://127.0.0.1:'+p);
const server=demo?null:spawn(process.execPath,['scripts/v4-preview-server.mjs'],{
  env:{...process.env,V4_LEARNER_PORT:String(ports[0]),V4_ADMIN_PORT:String(ports[1])},windowsHide:true,stdio:'inherit'
});
const title='Ôn tập Module 1 · Đọc bảng giá';
const note='Đúng cách tính, cần ghi thêm đơn vị phần trăm.';
const workspace=async url=>(await fetch(url+'/api/workspace')).json();
const click=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();
const exams=page=>page.getByRole('tab',{name:'Kỳ kiểm tra',exact:true}).click();
const item=page=>page.locator('article.lc-quiz').filter({hasText:title});
const browser=await chromium.launch({channel:'chrome',headless:true});
const errors=[];
async function open(url){
  const page=await browser.newPage({viewport:{width:1440,height:940}});
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url+(url===A?'/quan-tri':'/hoc-vien')+'/khoa-hoc/m1');
  await page.getByRole('tablist',{name:'Phân mục khóa học'}).waitFor();
  return page;
}
const shot=async(page,label)=>page.screenshot({path:'.review/exam-'+label+'.png'});
const mobile=async(page,scope,label)=>{
  await page.setViewportSize({width:390,height:844});
  await scope.scrollIntoViewIfNeeded();
  await shot(page,label+'-mobile');
  assert(await scope.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' mobile overflow');
  await page.setViewportSize({width:1440,height:940});
};
try{
  await mkdir('.review',{recursive:true});
  for(let i=0;i<40;i++){
    try{if((await fetch(A+'/api/health')).ok)break;}catch{}
    await new Promise(resolve=>setTimeout(resolve,150));
  }
  const initial=await workspace(A);
  assert(initial.syncToken.startsWith('qa-admin-'));
  if(demo&&initial.quizzes.some(q=>q.title===title))throw new Error('Đã có đề mẫu, giữ nguyên bài và các lượt đã làm.');
  if(!demo)assert.equal(server.exitCode,null,'Isolated preview failed to start');
  const a=await open(A), dialog=a.getByRole('dialog');
  const tools=a.locator('.course-tools');
  await tools.waitFor();
  assert.equal(await tools.locator('button').count(),10);
  await shot(a,'tools');
  await mobile(a,tools,'tools');
  await click(tools,'Bổ sung điểm');
  await dialog.getByRole('heading',{name:'Bổ sung điểm'}).waitFor();
  assert(!/Điểm danh|Chấm bài tập/.test(await dialog.innerText()));
  await click(dialog,'Đóng cửa sổ');
  await click(tools,'Bài tập');
  await a.getByText('Bài tập nộp trực tuyến',{exact:true}).waitFor();
  assert.equal(await a.getByText('Buổi đào tạo & điểm danh',{exact:true}).isVisible(),false);
  await a.getByRole('button',{name:'Xem bài nộp',exact:true}).first().click();
  await dialog.getByRole('heading',{name:'Bài tập đã nộp'}).waitFor();
  assert(!/Điểm danh|Bổ sung điểm|Kiểm tra \(/.test(await dialog.innerText()));
  await click(dialog,'Đóng cửa sổ');
  await click(a,'Chấm bài tập');
  await dialog.getByRole('heading',{name:'Chấm bài tập'}).waitFor();
  await click(dialog,'Đóng cửa sổ');
  await exams(a);
  await click(a,'Chấm bài kiểm tra');
  await dialog.getByRole('heading',{name:'Chấm bài kiểm tra'}).waitFor();
  await click(dialog,'Đóng cửa sổ');
  {
    await a.getByRole('button',{name:/Tạo kỳ kiểm tra/}).click();
    await dialog.locator('#content-title').fill(title);
    await dialog.locator('#content-desc').fill('Ba câu về giá tham chiếu, khối lượng và cách tính biến động giá.');
    await dialog.getByLabel('Tỷ trọng (%)').fill('0');
    await shot(a,'builder');
    await mobile(a,dialog.locator('.overflow-y-auto'),'builder');
    const zip=new JSZip();
    const lines=['Câu 1. Chọn số một','A. Một','B. Hai','Đáp án: A','Điểm: 2,5'];
    zip.file('word/document.xml','<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+
      lines.map(text=>'<w:p><w:r><w:t>'+text+'</w:t></w:r></w:p>').join('')+'</w:body></w:document>');
    await dialog.locator('.quiz-import summary').click();
    await dialog.getByLabel('Chọn tệp đề Word hoặc Excel').setInputFiles({
      name:'kiem-tra.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer:await zip.generateAsync({type:'nodebuffer'})
    });
    await dialog.getByLabel('Điểm trọng số câu').waitFor();
    assert.equal(await dialog.getByLabel('Điểm trọng số câu').inputValue(),'2.5');
    await click(dialog,'Bỏ câu 1');
    await dialog.locator('.quiz-import summary').click();
    const editor=dialog.locator('.quiz-editor').last();
    async function question(type,points,prompt,opts,correct){
      await editor.locator('select').selectOption(type);
      await editor.getByLabel('Điểm câu mới').fill(String(points));
      await editor.getByPlaceholder('Nhập thêm một câu hỏi...').fill(prompt);
      for(const [i,value] of opts.entries())await editor.getByPlaceholder('Lựa chọn '+String.fromCharCode(65+i)).fill(value);
      for(const letter of correct)await editor.getByLabel('Đáp án đúng '+letter).check();
    }
    await question('single_choice',30,'Giá khớp bằng giá tham chiếu. Mức thay đổi giá là bao nhiêu?',['0%','1%','−1%'],'A');
    await shot(a,'editing');
    await click(dialog,'+ Thêm câu đang nhập');
    await question('multi_choice',30,'Chọn hai thông tin thể hiện trực tiếp trên bảng giá.',['Giá khớp lệnh','Khối lượng khớp lệnh','Lợi nhuận năm sau'],'AB');
    await click(dialog,'+ Thêm câu đang nhập');
    await question('essay',40,'Giá tăng từ 20 lên 21. Trình bày cách tính tỷ lệ tăng.',[],'');
    await editor.getByLabel(/Hướng dẫn chấm/).fill('Nêu chênh lệch, chia cho giá ban đầu, đổi sang phần trăm.');
    await click(dialog,'Lưu vào khóa học');
    await dialog.waitFor({state:'hidden'});
  }
  const quiz=(await workspace(A)).quizzes.find(q=>q.title===title);
  assert.equal(quiz.weight,0);
  const latest=async url=>(await workspace(url)).attempts.find(t=>t.quiz_id===quiz.id);
  const card=item(a);
  await card.locator('summary').click();
  const date=card.getByLabel('Hạn đóng '+title);
  const due=(await date.inputValue()).slice(0,11)+'18:00';
  if(await date.inputValue()!==due){
    await date.fill(due);
    await Promise.all([a.waitForResponse(r=>r.url().endsWith('/schedule')&&r.ok()),click(card,'Lưu thời gian')]);
  }
  assert.equal((await workspace(L)).quizzes.find(q=>q.id===quiz.id).due_at,new Date(due+':00+07:00').toISOString());
  await click(card,'Xem thử đề kiểm tra');
  await a.locator('.ssi-exam-room').getByRole('radio').first().waitFor();
  await click(a,'Đóng xem thử');
  await card.waitFor();
  assert.equal((await workspace(A)).attempts.length,initial.attempts.length);
  const l=await open(L);
  await exams(l);
  const room=l.locator('.ssi-exam-room');
  assert.equal(await latest(A),undefined);
  {
    await click(item(l),'Mở bài kiểm tra');
    await room.getByRole('checkbox',{name:/Tôi đã đọc/}).check();
    await room.getByRole('button',{name:/Bắt đầu làm bài/}).click();
    await room.getByRole('radio').first().check();
    await shot(l,'room');
    await mobile(l,l.locator('html'),'room');
    await click(room,'Câu tiếp →');
    await room.getByRole('checkbox').nth(0).check();
    await room.getByRole('checkbox').nth(1).check();
    await click(room,'Đánh dấu câu 2');
    await click(room,'Câu tiếp →');
    await room.getByRole('textbox',{name:'Câu trả lời tự luận 3'}).fill('Chênh lệch là 1. Lấy (21 − 20) / 20 = 0,05.');
    await click(room,'Rà soát bài');
    await click(room,'Câu 2 · Đã đánh dấu');
    assert.equal(await room.locator('input:checked').count(),2);
    await click(room,'Nộp bài kiểm tra');
    await click(room,'Xác nhận nộp bài');
    await room.getByRole('heading',{name:'Biên nhận bài kiểm tra'}).waitFor();
    assert.equal((await latest(A)).status,'Đã nộp');
    assert.equal((await latest(L)).total_score,null);
    await a.reload();await exams(a);
  }
  {
    await click(card,'Xem lượt nộp');
    await dialog.getByText(title,{exact:true}).waitFor();
    assert(!/Bài kiểm tra 1|Bổ sung điểm|Điểm danh/.test(await dialog.innerText()));
    await click(dialog,'Chấm tự luận');
    assert.equal(await dialog.getByText('Điểm tự động: 30/30',{exact:true}).count(),2);
    await dialog.getByLabel(/Điểm tự luận/).fill('35');
    await dialog.getByLabel(/Nhận xét từng câu/).fill(note);
    await dialog.getByPlaceholder('Nhận xét tổng quát bài kiểm tra').fill('Nắm vững cách đọc bảng giá.');
    await shot(a,'grade');
    await mobile(a,dialog.locator('.overflow-y-auto'),'grade');
    await click(dialog,'Lưu điểm kiểm tra');
    await dialog.getByText('95/100',{exact:true}).waitFor();
    await click(dialog,'Đóng cửa sổ');
    assert.equal((await workspace(L)).quizReviews.length,0);
    await click(card,'Quyền xem lại');
    await dialog.getByLabel(/Cho phép thực tập sinh/).check();
    await dialog.getByLabel('Lượt 1',{exact:true}).check();
    await click(dialog,'Lưu quyền xem lại');
    await dialog.waitFor({state:'hidden'});
  }
  const wa=await workspace(A),wl=await workspace(L);
  const attempt=await latest(L);
  assert.deepEqual(attempt,await latest(A));
  assert.equal(attempt.total_score,95);
  assert.equal(wl.answerKeys.length,0);
  assert.equal(wl.quizReviews.filter(r=>r.attempt_id===attempt.id).length,2);
  assert.deepEqual(wl.answers.filter(r=>r.attempt_id===attempt.id),wa.answers.filter(r=>r.attempt_id===attempt.id));
  await l.goto(L+'/hoc-vien/khoa-hoc/m1');await exams(l);
  await item(l).getByText(/95\/100/).waitFor();
  await click(item(l),'Xem kết quả');
  await room.getByText(/Nắm vững cách đọc bảng giá/).waitFor();
  await click(room,'Xem lại');
  await room.getByText(note,{exact:false}).waitFor();
  await shot(l,'result');
  if(!demo){
    await click(card,'Quyền xem lại');
    await dialog.getByLabel('Lượt 1',{exact:true}).uncheck();
    await click(dialog,'Lưu quyền xem lại');
    await dialog.waitFor({state:'hidden'});
    const revoked=await workspace(L);
    assert(!revoked.quizReviews.some(r=>r.attempt_id===attempt.id));
    assert(!revoked.answers.some(r=>r.attempt_id===attempt.id));
    assert.equal((await latest(L)).total_score,95);
    await a.goto(A+'/quan-tri/khoa-hoc/m2');
    await click(tools,'Bài tập');
    await click(a,'Xem bài nộp');
    await click(dialog,'Chấm điểm');
    await dialog.locator('#assignment-grade-score').fill('0');
    await click(dialog,'Lưu điểm');
    await dialog.getByText('0/100',{exact:true}).waitFor();
    assert.equal((await workspace(L)).submissions.find(s=>s.id==='submission-result-2').score,0);
    await click(dialog,'Chấm điểm');
    await dialog.getByLabel('Yêu cầu học viên nộp lại').check();
    await click(dialog,'Gửi yêu cầu nộp lại');
    await dialog.getByText('Yêu cầu nộp lại',{exact:true}).waitFor();
    assert.equal((await workspace(L)).submissions.find(s=>s.id==='submission-result-2').status,'Yêu cầu nộp lại');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS',title,attempt.id,attempt.status,attempt.total_score);
}catch(error){
  for(const page of browser.contexts().flatMap(c=>c.pages())){
    console.log(page.url(),(await page.locator('body').innerText()).slice(-430));
    await shot(page,'failure-'+(page.url().startsWith(A)?'admin':'learner'));
  }
  throw error;
}finally{await browser.close();server?.kill();}
