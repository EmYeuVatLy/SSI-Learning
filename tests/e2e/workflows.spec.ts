import {test,expect,type Page} from '@playwright/test';
import {createFixture,api,row,rootDb,type QaUser} from '../helpers/qa.ts';
import {getVnNow} from '../../shared/time.ts';
import {qaCourseCard,openQaCourse} from '../helpers/course-ui.ts';
let f:Awaited<ReturnType<typeof createFixture>>;
test.beforeAll(async()=>{f=await createFixture();});
test.afterAll(async()=>{if(f)await f.cleanup();});
async function login(page:Page,u:QaUser){
 await page.goto('/login');await page.locator('#login-username').fill(u.username);await page.locator('#login-password').fill(u.password);
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(page.locator('.ssi-shell')).toBeVisible();
}
test('Admin creates an intake and course, learner opens assigned course in another session',async({browser})=>{
 const a=await browser.newContext(),b=await browser.newContext();const admin=await a.newPage(),learner=await b.newPage();const errors:string[]=[];
 admin.on('pageerror',e=>errors.push(e.message));learner.on('pageerror',e=>errors.push(e.message));
 let createdIntake='';
 try{
 await login(admin,f.admin);await login(learner,f.learner);
 await admin.getByRole('button',{name:'Khóa học & đợt',exact:true}).click();
 await admin.getByRole('button',{name:'Tạo đợt thực tập/học việc',exact:true}).click();
 const code='QA-UI-'+Date.now();await admin.locator('#cohort-code').fill(code);await admin.locator('#cohort-name').fill('Đợt thao tác giao diện QA');
 await admin.locator('#cohort-start').fill(getVnNow().date);await admin.locator('#cohort-end').fill('2027-12-31');await admin.locator('#cohort-program').selectOption(f.versionId);
 const intakeResponse=admin.waitForResponse(r=>r.url().endsWith('/api/intakes')&&r.request().method()==='POST');
 await admin.getByRole('button',{name:'Lưu đợt mới',exact:true}).click();const saved=await intakeResponse;expect(saved.status()).toBe(201);createdIntake=(await saved.json()).intake.id;
 await expect(admin.getByRole('dialog')).toHaveCount(0);
 await admin.getByRole('button',{name:'Tạo khóa học mới',exact:true}).click();await admin.locator('#course-name').fill('Khóa thao tác giao diện QA');await admin.locator('#course-code').fill(code);
 await admin.locator('#course-cohort').selectOption(createdIntake);await admin.locator('#course-start').fill(getVnNow().date);await admin.locator('#course-end').fill('2027-12-31');
 const courseResponse=admin.waitForResponse(r=>r.url().endsWith('/api/courses')&&r.request().method()==='POST');
 await admin.getByRole('button',{name:'Tạo khóa học',exact:true}).click();const course=await courseResponse;expect(course.status()).toBe(201);
 await expect(admin.getByRole('dialog')).toHaveCount(0);await expect(admin.getByRole('region',{name:'Danh sách khóa học'}).getByRole('button',{name:'Khóa thao tác giao diện QA',exact:true})).toBeVisible();
 await learner.getByRole('button',{name:'Khóa học & thực tập',exact:true}).click();await openQaCourse(learner,f);
 await expect(learner.getByRole('heading',{name:'Khóa kiểm thử tự động',exact:true})).toBeVisible();
 await learner.reload();await expect(learner.getByRole('heading',{name:'Khóa kiểm thử tự động',exact:true})).toBeVisible();
 await admin.screenshot({path:'.review/admin-courses.png',fullPage:true});await learner.screenshot({path:'.review/learner-course.png',fullPage:true});expect(errors).toEqual([]);
 }finally{if(createdIntake){await rootDb.from('courses').delete().eq('intake_id',createdIntake);await rootDb.from('intakes').delete().eq('id',createdIntake);}await a.close();await b.close();}
});
test('Admin configures assignment checklist and assigns mentor work from the course screen',async({browser})=>{
 const context=await browser.newContext();const admin=await context.newPage();
 try{
  await login(admin,f.admin);
  const newTabPromise=context.waitForEvent('page');
  await admin.getByRole('navigation',{name:'Điều hướng chính'}).getByRole('button',{name:'Khóa học & đợt',exact:true}).click({modifiers:['Control']});
  const second=await newTabPromise;await second.waitForLoadState();await expect(second).toHaveURL(/quan-tri/);await second.close();
  await admin.getByRole('button',{name:'Khóa học & đợt',exact:true}).click();
  await (await qaCourseCard(admin,f)).getByRole('button',{name:'Sửa cấu hình',exact:true}).click();
  const form=admin.getByRole('dialog',{name:/Sửa khóa học/});await form.getByLabel('Kiểu checklist').selectOption('assignment_count');await form.getByLabel('Số bài cần hoàn thành').fill('2');
  await form.getByRole('button',{name:'Lưu thay đổi',exact:true}).click();await expect(form).toHaveCount(0);
  await openQaCourse(admin,f,true);await admin.getByRole('tab',{name:'Checklist',exact:true}).click();await expect(admin.getByText('Checklist theo bài tập được chấm')).toBeVisible();
  await admin.getByRole('tab',{name:'Kèm cặp',exact:true}).click();
  await admin.getByLabel('Mentor nhận việc').selectOption(f.mentor.id);await admin.getByLabel('Tên việc mentor').fill('Đối chiếu nhật ký QA');await admin.getByLabel('Mô tả việc mentor').fill('Phản hồi nhật ký thực tập');await admin.getByLabel('Hạn việc mentor').fill('2027-12-01T10:00');
  const taskResponse=admin.waitForResponse(r=>r.url().endsWith('/api/practice/mentoring/mentor-work')&&r.request().method()==='POST');await admin.getByRole('button',{name:'Giao nhiệm vụ',exact:true}).click();expect((await taskResponse).status()).toBe(201);await expect(admin.getByText('Đối chiếu nhật ký QA',{exact:true})).toBeVisible();
 }finally{await context.close();}
});
test('Clock-in notifies admin, checkout persists after reload without approving itself',async({browser})=>{
 const a=await browser.newContext(),b=await browser.newContext();const admin=await a.newPage(),learner=await b.newPage();
 try{
 await login(admin,f.admin);await login(learner,f.learner);
 await learner.getByRole('navigation',{name:'Điều hướng chính'}).getByRole('button',{name:'Chấm công',exact:true}).click();await learner.getByRole('button',{name:'Bắt đầu ca',exact:true}).click();
 await expect(learner.getByRole('button',{name:'Bắt đầu ca',exact:true})).toHaveCount(0);
 const checkoutSaved=learner.waitForResponse(r=>r.url().endsWith('/api/attendance/clock-out')&&r.request().method()==='POST');
 await learner.getByRole('button',{name:'Kết thúc ca',exact:true}).click();expect((await checkoutSaved).status()).toBe(200);
 await expect(learner.getByRole('button',{name:'Kết thúc ca',exact:true})).toHaveCount(0);
 await learner.reload();await expect(learner.getByRole('button',{name:'Kết thúc ca',exact:true})).toHaveCount(0);
 await admin.getByRole('button',{name:'Bảng công & xác nhận',exact:true}).click();
 await expect(admin.getByRole('row').filter({hasText:f.learner.username})).toBeVisible();
 const rec=await row<{id:string;check_in_status:string;check_out_status:string}>(rootDb.from('attendance_records').select('id,check_in_status,check_out_status').eq('user_id',f.learner.id).eq('archived',false).single());
 expect(rec.check_in_status).toBe('Chờ duyệt');expect(rec.check_out_status).toBe('Chờ duyệt');
 const noti=await row(rootDb.from('notifications').select('id').eq('recipient_id',f.admin.id).eq('event_key','clock-in:'+rec.id));expect(noti).toHaveLength(1);
 await admin.getByRole('row').filter({hasText:f.learner.username}).getByRole('button',{name:'Xác nhận giờ công',exact:true}).click();
 await admin.locator('#v-out-status').selectOption('Đã xác nhận');await admin.locator('#v-evidence').fill('Đối chiếu trực tiếp người học ở chi nhánh QA');await admin.locator('#v-reason').fill('Kiểm thử duyệt vào và ra bằng giao diện');
 await admin.getByRole('button',{name:'Lưu xác nhận',exact:true}).click();await admin.getByRole('button',{name:'Xác nhận lưu',exact:true}).click();await expect(admin.getByRole('dialog')).toHaveCount(0);
 const verified=await row<{check_in_status:string;check_out_status:string}>(rootDb.from('attendance_records').select('check_in_status,check_out_status').eq('id',rec.id).single());expect(verified.check_in_status).toBe('Đã xác nhận');expect(verified.check_out_status).toBe('Đã xác nhận');
 await admin.screenshot({path:'.review/admin-clock.png',fullPage:true});
 }finally{await a.close();await b.close();}
});

test('Learner uploads and submits a real file; admin grades zero and learner sees it after reload',async({browser})=>{
 const created=await api(f.admin,'/assignments','POST',{courseId:f.courseId,title:'Bài tập giao diện QA',dueAt:new Date(Date.now()+86400000).toISOString(),maxScore:10,passThreshold:5});expect(created.status).toBe(201);
 const a=await browser.newContext(),b=await browser.newContext();const admin=await a.newPage(),learner=await b.newPage();
 try{
  await login(admin,f.admin);await login(learner,f.learner);
  await learner.getByRole('button',{name:'Khóa học & thực tập',exact:true}).click();await learner.getByRole('button',{name:'Vào học',exact:true}).click();await learner.getByRole('tab',{name:'Đào tạo',exact:true}).click();await learner.getByRole('button',{name:'Mở & nộp bài',exact:true}).click();
  const modal=learner.getByRole('dialog',{name:'Bài tập giao diện QA',exact:true});await modal.locator('#asg-submission-text').fill('Bài nộp từ giao diện thực tế QA');
  const intent=learner.waitForResponse(r=>r.url().endsWith('/api/files/upload-url')&&r.request().method()==='POST');await modal.locator('input[type=file]').setInputFiles({name:'evidence-ui.txt',mimeType:'text/plain',buffer:Buffer.from('UI evidence')});
  const upload=await (await intent).json();f.storagePaths.push(upload.file.storage_path);await expect(modal.getByRole('button',{name:'evidence-ui.txt',exact:true})).toBeVisible();
  await modal.getByRole('button',{name:'Nộp bài',exact:true}).click();await expect(modal).toHaveCount(0);
  await admin.getByRole('button',{name:'Khóa học & đợt',exact:true}).click();await (await qaCourseCard(admin,f)).getByRole('button',{name:/^Chấm bài & Điểm danh/}).click();await admin.getByRole('button',{name:'Chấm điểm',exact:true}).click();
  await admin.locator('#assignment-grade-score').fill('0');await admin.locator('#assignment-grade-feedback').fill('Phản hồi được lưu từ admin QA');await admin.getByRole('button',{name:'Lưu điểm',exact:true}).click();
  await expect(admin.locator('#assignment-grade-score')).toHaveCount(0);
  await learner.reload();await learner.getByRole('tab',{name:'Đào tạo',exact:true}).click();await learner.getByRole('button',{name:'Xem bài nộp & phản hồi',exact:true}).click();
  await expect(learner.getByRole('dialog').getByText('0/10',{exact:true})).toBeVisible();await expect(learner.getByText('Phản hồi được lưu từ admin QA',{exact:false})).toBeVisible();await learner.screenshot({path:'.review/learner-submission.png',fullPage:true});
 }finally{await a.close();await b.close();}
});

test('Admin adds and edits a training session; learner calendar uses the saved schedule',async({browser})=>{
 const a=await browser.newContext(),b=await browser.newContext();const admin=await a.newPage(),learner=await b.newPage();
 try{
  await login(admin,f.admin);await login(learner,f.learner);
  await admin.getByRole('button',{name:'Khóa học & đợt',exact:true}).click();await (await qaCourseCard(admin,f)).getByRole('button',{name:/^Chấm bài & Điểm danh/}).click();await admin.getByRole('button',{name:/^Điểm danh buổi học/}).click();await admin.getByRole('button',{name:'Thêm buổi đào tạo',exact:true}).click();
  const modal=admin.getByRole('dialog',{name:'Thêm buổi đào tạo',exact:true});await modal.getByRole('textbox',{name:'Tên buổi học',exact:true}).fill('Buổi UI đào tạo QA');
  const today=getVnNow().date;await modal.getByLabel('Bắt đầu',{exact:true}).fill(today+'T09:00');await modal.getByLabel('Kết thúc',{exact:true}).fill(today+'T10:30');await modal.getByLabel('Lý do thay đổi lịch',{exact:true}).fill('Kiểm thử tạo lịch qua giao diện');
  const response=admin.waitForResponse(r=>r.url().endsWith('/api/practice/sessions')&&r.request().method()==='POST');await modal.getByRole('button',{name:'Lưu lịch đào tạo',exact:true}).click();const saved=await response;expect(saved.status()).toBe(201);const session=(await saved.json()).session;await expect(modal).toHaveCount(0);
  await admin.getByRole('button',{name:`Sửa lịch buổi ${session.session_order}`,exact:true}).click();const editor=admin.getByRole('dialog',{name:'Sửa lịch đào tạo',exact:true});await editor.getByLabel('Địa điểm hoặc liên kết',{exact:true}).fill('Phòng đào tạo QA đã cập nhật');await editor.getByLabel('Lý do thay đổi lịch',{exact:true}).fill('Kiểm thử sửa địa điểm đã lưu');await editor.getByRole('button',{name:'Lưu lịch đào tạo',exact:true}).click();await expect(editor).toHaveCount(0);
  await learner.getByRole('navigation',{name:'Điều hướng chính'}).getByRole('button',{name:'Lịch học',exact:true}).click();await expect(learner.getByText('Buổi UI đào tạo QA',{exact:false}).first()).toBeVisible();
  const stored=await row<{revision:number;location_or_link:string}>(rootDb.from('training_sessions').select('revision,location_or_link').eq('id',session.id).single());expect(stored.revision).toBe(2);expect(stored.location_or_link).toBe('Phòng đào tạo QA đã cập nhật');
  await admin.screenshot({path:'.review/admin-training-schedule.png',fullPage:true});
 }finally{await a.close();await b.close();}
});

async function openJournal(page:Page){
 await page.getByRole('button',{name:/^Nhật ký KPI · /}).click();
 const preview=page.getByRole('dialog',{name:/^Nhật ký · /});
 for(const field of ['Tuần báo cáo','Hạn nộp','Điểm KPI']) await expect(preview.getByText(field,{exact:true})).toBeVisible();
 await preview.getByRole('button',{name:'Mở nhật ký trong khóa',exact:true}).click();
 await expect(preview).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'11 chỉ số KPI thực hành'})).toBeVisible();
}
test('Admin enters and reviews a learner journal; learner sees the saved result',async({browser})=>{
 const a=await browser.newContext(),b=await browser.newContext();const admin=await a.newPage(),learner=await b.newPage();
 try{
  await login(admin,f.admin);await login(learner,f.learner);
  await admin.getByRole('button',{name:'Khóa học & đợt',exact:true}).click();
  await openQaCourse(admin,f,true);
  await admin.getByRole('tab',{name:'Nhật ký & KPI',exact:true}).click();
  await expect(admin.getByRole('heading',{name:'Chưa có nhật ký KPI trong khóa này'})).toBeVisible();
  await admin.getByRole('button',{name:'Tạo nhật ký đầu tiên',exact:true}).click();
  const create=admin.getByRole('dialog',{name:'Tạo / Mở nhật ký tuần thực tập'});
  await create.locator('#nj-learner').selectOption(f.learner.id);
  const createResponse=admin.waitForResponse(r=>r.url().endsWith('/api/practice/journals')&&r.request().method()==='POST');
  await create.getByRole('button',{name:'Khởi tạo nhật ký',exact:true}).click();
  const created=await createResponse;expect(created.status(),JSON.stringify(await created.json())).toBe(201);
  await expect(create).toHaveCount(0);
  await expect(admin.getByRole('button',{name:'Tạo / Mở nhật ký tuần',exact:true})).toBeVisible();
  await openJournal(admin);
  await admin.getByRole('button',{name:'Nhập/chỉnh cho học viên',exact:true}).click();
  const edit=admin.getByRole('dialog',{name:/Nhật ký & 11 Chỉ số KPI/});
  await edit.locator('#j-work').fill('Admin nhập nhật ký qua giao diện QA');
  await edit.locator('#j-reason').fill('Nhập thay theo minh chứng QA');
  await edit.getByRole('button',{name:'Lưu và gửi duyệt',exact:true}).click();
  await expect(edit).toHaveCount(0);
  await admin.getByRole('button',{name:'Nhận xét / Duyệt',exact:true}).click();
  const review=admin.getByRole('dialog',{name:/Nhận xét \/ Duyệt nhật ký/});
  await review.locator('#journal-review-reason').fill('Đã đối chiếu minh chứng QA');
  await review.getByRole('button',{name:'Lưu nhận xét',exact:true}).click();
  await expect(review).toHaveCount(0);
  await learner.getByRole('button',{name:'Khóa học & thực tập',exact:true}).click();
  await openQaCourse(learner,f);
  await learner.getByRole('tab',{name:'Nhật ký & KPI',exact:true}).click();
  await openJournal(learner);
  await expect(learner.getByText('Admin nhập nhật ký qua giao diện QA',{exact:true})).toBeVisible();
  await expect(learner.getByText('Đã duyệt',{exact:true}).first()).toBeVisible();
  await expect(learner.getByRole('button',{name:'Nhập liệu / Gửi duyệt'})).toHaveCount(0);
 }finally{await a.close();await b.close();}
});
