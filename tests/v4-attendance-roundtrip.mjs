import {chromium, expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir} from 'node:fs/promises';

// Never mutate the user's running preview. This process owns both test sessions.
const L = 'http://127.0.0.1:4465', A = 'http://127.0.0.1:4466';
const ws = async origin => (await fetch(origin + '/api/workspace')).json();
for (const origin of [L,A]) assert.equal(await fetch(origin).then(()=>true,()=>false),false,'QA port in use');
const server = spawn(process.execPath,['scripts/v4-preview-server.mjs'],{
  env:{...process.env,V4_LEARNER_PORT:'4465',V4_ADMIN_PORT:'4466'}, windowsHide:true, stdio:'inherit'
});
const click = (scope,name) => scope.getByRole('button',{name,exact:true}).click();
const errors = [];
let browser, admin, learner;
async function open(origin, path) {
  const page = await browser.newPage({viewport:{width:1500,height:900}});
  page.setDefaultTimeout(5000);
  page.on('pageerror',e => errors.push(e.message));
  page.on('response',r => {if(r.status() >= 500) errors.push(r.url());});
  await page.goto(origin+path);
  await page.locator('main h1').first().waitFor();
  return page;
}
const shot = (page,name) => page.screenshot({path:'.review/att-'+name+'.png'});
try {
  await mkdir('.review',{recursive:true});
  for(let i=0;i<50;i++){
    try {if((await ws(A)).syncToken.startsWith('qa-admin-')) break;}catch{}
    await new Promise(done => setTimeout(done,100));
  }
  assert.equal(server.exitCode,null);
  const initial = await ws(A);
  const originals = initial.attendanceRecords;
  assert.deepEqual((await ws(L)).attendanceRecords, originals);
  const today = initial.serverVnNow.date;
  const sampleDate = new Date(Date.parse(today)-86400000);
  while(originals.some(r => r.work_date===sampleDate.toISOString().slice(0,10))) sampleDate.setUTCDate(sampleDate.getUTCDate()-1);
  const date = sampleDate.toISOString().slice(0,10);
  const label = date.split('-').reverse().join('/');
  const future = new Date(Date.parse(today)+86400000*5).toISOString().slice(0,10);
  browser = await chromium.launch({channel:'chrome',headless:true});
  admin = await open(A,'/quan-tri/cham-cong');
  learner = await open(L,'/hoc-vien/cham-cong');
  const root = admin.locator('.att-admin');
  const tab = name => click(root.getByRole('group',{name:'Phân mục bảng công'}),name);
  const row = root.getByRole('row').filter({hasText:label});
  const dialog = admin.getByRole('dialog');
  const studentDialog = learner.getByRole('dialog');
  const metrics = root.locator('.v4-metric strong');
  const query = root.getByRole('searchbox');
  await expect(metrics).toHaveCount(4);
  await shot(admin,'initial');
  const currentLearnerStats = learner.locator('.v4-attendance-stat strong');
  await expect(currentLearnerStats).toHaveCount(4);
  const [confirmed,,late,pending] = (await currentLearnerStats.allTextContents()).map(s => s.split(' ')[0]);
  await expect(metrics).toHaveText([pending,confirmed,late,'0']);
  await root.locator('#att-from-date').fill('2026-12-01');
  await root.locator('#att-to-date').fill('2026-12-17');
  await expect(metrics).toHaveText(['2','1','1','0']);
  await tab('Chờ xác nhận');
  await expect(root.locator('tbody tr')).toHaveCount(2);
  await query.fill('nguyen minh an');
  await expect(root.locator('tbody tr')).toHaveCount(2);
  await query.fill('SSI-TTS-02');
  await expect(root.locator('.att-empty')).toBeVisible();
  await click(root,'Đặt lại');
  await tab('Bảng công');
  await root.locator('#att-from-date').fill(future);
  await expect(root.getByRole('alert')).toBeVisible();
  await click(root,'Đặt lại');
  await click(root,'Bổ sung quên bấm công');
  await dialog.locator('#m-user').selectOption('learner-1');
  await dialog.locator('#m-date').fill(date);
  await dialog.locator('#m-in').fill('08:15');
  await shot(admin,'manual');
  await dialog.locator('#m-out').fill('07:30');
  await dialog.locator('#m-evidence').fill('QA đối chiếu thẻ');
  await dialog.locator('#m-reason').fill('QA quên bấm công');
  await click(dialog,'Lưu');
  await expect(dialog.getByRole('alert')).toContainText('trước');
  await dialog.locator('#m-out').fill('');
  await click(dialog,'Lưu');
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText('Chưa bấm');
  const sample = async origin => (await ws(origin)).attendanceRecords.find(r => r.work_date===date && r.user_id==='learner-1');
  assert.deepEqual(await sample(A),await sample(L));
  await click(root,'Bổ sung quên bấm công');
  await dialog.locator('#m-date').fill(date);
  await dialog.locator('#m-evidence').fill('QA log');
  await dialog.locator('#m-reason').fill('QA trùng');
  await click(dialog,'Lưu');
  await expect(dialog.getByRole('alert')).toContainText('đã có công');
  await click(dialog,'Hủy');
  const more = async name => {await click(row,'Thao tác khác');await click(row,name);};
  await more('Sửa bản khai');
  await dialog.getByLabel('Giờ ra tự khai').fill('17:01');
  await dialog.getByLabel('Lý do điều chỉnh').fill('QA bổ sung giờ ra');
  await click(dialog,'Lưu bản khai');
  await expect(row).toContainText('17:01');
  await learner.reload();
  await click(learner,'Điều chỉnh chấm công ngày '+label);
  await studentDialog.locator('#req-clock-in').fill('08:12');
  await studentDialog.locator('#req-reason').fill('QA kiểm tra lại giờ vào');
  await click(studentDialog,'Gửi đề nghị');
  await expect(studentDialog).toHaveCount(0);
  await admin.reload();
  await root.locator('#att-from-date').fill(date);
  await tab('Chờ xác nhận');
  await expect(row).toContainText('08:12');
  await click(row,'Xác nhận / Sửa');
  await expect(dialog.locator('#v-in-time')).toHaveValue('08:12');
  await dialog.locator('#v-evidence').fill('QA đối chiếu log vào ra');
  await dialog.locator('#v-reason').fill('QA xác nhận công thực tế');
  await click(dialog,'Lưu xác nhận');
  await click(admin,'Xác nhận lưu');
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await tab('Bảng công');
  await expect(row).toContainText('Trễ 7 phút');
  await more('Chi tiết & lịch sử');
  await expect(dialog).toContainText('QA bổ sung giờ ra');
  await click(dialog,'Đóng cửa sổ');
  await learner.reload();
  const studentRow = learner.getByRole('row').filter({hasText:label});
  await expect(studentRow).toContainText('Trễ 7 phút');
  await expect(studentRow).toContainText('Đã xử lý');
  assert.equal((await sample(L)).self_clock_in,'08:15');
  assert.equal((await sample(L)).verified_clock_in,'08:12');
  await more('Lưu trữ');
  await dialog.locator('#archive-reason').fill('QA chuyển lưu trữ');
  await click(dialog,'Chuyển vào lưu trữ');
  await expect(row).toHaveCount(0);
  await learner.reload();
  await expect(learner.locator('.v4-attendance-history')).toBeVisible();
  await expect(studentRow).toHaveCount(0);
  await tab('Lưu trữ');
  await click(row,'Khôi phục');
  await click(dialog,'Xác nhận khôi phục');
  await expect(root.locator('.att-empty')).toBeVisible();
  assert.equal((await sample(L)).check_in_status,'Chờ duyệt');
  assert.equal((await sample(L)).verified_clock_in,null);
  console.log('PASS filters, existing records, manual, missing hours, duplicate, correction, verify, history, archive, restore');
  for(const schedule of [true,false]){
    const reason=schedule?'QA lịch tuần':'QA ngoại lệ ngày nghỉ';
    await click(learner,schedule?'Đăng ký lịch':'Đề xuất ngoại lệ');
    await studentDialog.getByLabel(schedule?'Ngày bắt đầu áp dụng':'Ngày đi làm ngoại lệ').fill(future);
    await studentDialog.getByLabel(schedule?'Ghi chú lịch đi làm':'Lý do đi làm ngoại lệ').fill(reason);
    await click(studentDialog,'Gửi đề xuất');
    await expect(studentDialog).toHaveCount(0);
    await admin.reload();
    await tab(schedule?'Lịch đi làm':'Ngoại lệ');
    const request = root.getByRole('row').filter({hasText:reason});
    await expect(request).toContainText('Chờ duyệt');
    await shot(admin,schedule?'schedule':'exception');
    await click(request,'Xử lý');
    if(!schedule) await dialog.locator('select').selectOption('rejected');
    const note = schedule?'QA đồng ý lịch':'QA cần đổi ngày';
    await dialog.locator('textarea').fill(note);
    await click(dialog,schedule?'Lưu quyết định lịch':'Lưu quyết định ngoại lệ');
    await expect(request).toContainText(note);
    await learner.reload();
    await expect(learner.locator('.v4-attendance-request-row').filter({hasText:reason})).toContainText(note);
    await root.locator('#work-schedule-status').selectOption('pending');
    await expect(request).toHaveCount(0);
    await click(root,'Đặt lại');
    await expect(request).toBeVisible();
  }
  await tab('Bảng công');
  await admin.setViewportSize({width:390,height:844});
  await admin.screenshot({path:'.review/att-mobile.png',fullPage:true});
  for(const section of ['Bảng công','Chờ xác nhận','Lịch đi làm','Ngoại lệ','Lưu trữ']){
    await tab(section);
    assert(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),section);
    assert(await root.locator('.att-scroll').evaluate(el=>el.scrollWidth<=el.clientWidth),section+' fits on the phone');
  }
  await click(root,'Bổ sung quên bấm công');
  await shot(admin,'manual-mobile');
  await click(dialog,'Đóng cửa sổ');
  await admin.setViewportSize({width:1440,height:900});
  const post = (origin,path,data) => fetch(origin+'/api/attendance/'+path,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  });
  if(!originals.some(r => r.work_date === today)){
    if(await learner.getByRole('button',{name:'Bắt đầu ca'}).isDisabled()){
      const extra = await post(L,'work-exceptions',{date:today,reason:'QA lịch ngày nghỉ'});
      const {exception} = await extra.json();
      assert((await post(A,'work-exceptions/'+exception.id+'/decision',{expectedRevision:1,status:'approved'})).ok);
      await learner.reload();
    }
    await click(learner,'Bắt đầu ca');
    await click(learner,'Kết thúc ca');
    await expect(learner.getByRole('button',{name:'Kết thúc ca'})).toHaveCount(0);
    const shift = (await ws(L)).attendanceRecords.find(r=>r.work_date===today);
    assert(shift.self_clock_in && shift.self_clock_out);
    await admin.reload();
    await tab('Chờ xác nhận');
    const shiftRow = root.getByRole('row').filter({hasText:today.split('-').reverse().join('/')});
    await expect(shiftRow).toContainText(shift.self_clock_in + ' → ' + shift.self_clock_out);
  }
  const payload = {userId:'learner-2',clockIn:'08:00',clockOut:'17:00',evidence:'QA log',reason:'QA phân trang'};
  assert.equal((await post(L,'manual',{...payload,workDate:date})).status,403);
  for(let i=1; i<=16; i++){
    const workDate = new Date(Date.parse(today)-i*86400000).toISOString().slice(0,10);
    assert.equal((await post(A,'manual',{...payload,workDate})).status,201);
  }
  assert(!(await ws(L)).attendanceRecords.some(r=>r.user_id==='learner-2'));
  await admin.reload();
  await root.locator('#att-from-date').fill(new Date(Date.parse(today)-16*86400000).toISOString().slice(0,10));
  await root.locator('#att-person-filter').selectOption('learner-2');
  await expect(root.locator('tbody tr')).toHaveCount(15);
  await click(root,'Trang sau');
  await expect(root.locator('tbody tr')).toHaveCount(1);
  await click(root,'Trang trước');
  await expect(root.locator('tbody tr')).toHaveCount(15);
  console.log('PASS clock-in/out, staff filter, pagination, learner privacy');
  const end = await ws(A);
  assert.deepEqual(end.attendanceRecords.filter(r=>originals.some(x=>x.id===r.id)),originals);
  assert.deepEqual(await sample(L),await sample(A));
  assert.deepEqual(errors,[]);
  console.log('PASS weekly approval, exception rejection, feedback, mobile, original data intact');
} catch(err) {
  if (admin) await shot(admin,'error');
  if (learner) await shot(learner,'learner-error');
  throw err;
} finally {
  await browser?.close();
  server.kill();
}
