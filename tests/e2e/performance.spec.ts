import{test,expect,type Page}from'@playwright/test';import AxeBuilder from'@axe-core/playwright';import{readFile}from'node:fs/promises';
import{createFixture,type QaUser,rootDb,row,api}from'../helpers/qa.ts';
import{getVnNow,computeRoadmapWeekInfo}from'../../shared/time.ts';
let f:Awaited<ReturnType<typeof createFixture>>,other:Awaited<ReturnType<typeof createFixture>>;
test.beforeAll(async()=>{f=await createFixture();other=await createFixture()});test.afterAll(async()=>{if(other)await other.cleanup();if(f)await f.cleanup()});
async function login(p:Page,u:QaUser){await p.goto('/login');await p.locator('#login-username').fill(u.username);await p.locator('#login-password').fill(u.password);await p.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(p.locator('.ssi-shell')).toBeVisible();await p.goto(u===f.learner?'/hoc-vien/hieu-suat':'/quan-tri/hieu-suat');await expect(p.getByRole('heading',{name:u===f.learner?'Hiệu suất cá nhân':'Dashboard hiệu suất',exact:true})).toBeVisible();await expect(p.getByRole('status').filter({hasText:'Đang tải số liệu'})).toHaveCount(0)}
test('admin filters, drills into learner and mentor, exports the displayed snapshot and keeps privacy',async({page})=>{
 await login(page,f.admin);await page.getByLabel('Đợt',{exact:true}).selectOption(f.intakeId);await expect(page.getByRole('button',{name:'Xem dashboard '+f.learner.username,exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Xem dashboard '+other.learner.username,exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Xem dashboard '+f.learner.username,exact:true}).click();const dialog=page.getByRole('dialog');await expect(dialog.getByRole('heading',{name:'KPI thực hành · 11 chỉ số'})).toBeVisible();await expect(dialog.getByRole('status').filter({hasText:'Chưa có KPI công bố trong kỳ đã chọn'})).toBeVisible();await expect(dialog.getByText(/Tạo và gửi nhật ký/).first()).toBeVisible();await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
 await page.getByText('Xuất báo cáo',{exact:true}).click();const download=page.waitForEvent('download');await page.getByRole('button',{name:'CSV trang này',exact:true}).click();const path=await(await download).path();expect(path).not.toBeNull();const csv=await readFile(path!,'utf8');expect(csv).toContain(f.learner.username);expect(csv).not.toContain(other.learner.username);expect(csv).toContain('Độ phủ KPI');
 await page.getByRole('button',{name:'Hiệu suất mentor',exact:true}).click();await expect(page.getByRole('button',{name:'Xem mentor '+f.mentor.username,exact:true})).toBeVisible();await page.getByRole('button',{name:'Xem mentor '+f.mentor.username,exact:true}).click();await expect(page.getByRole('dialog').getByText('Nhiệm vụ đã giao / đến hạn')).toBeVisible();await page.keyboard.press('Escape');
 await page.getByRole('region',{name:'Bảng hiệu suất mentor'}).getByRole('button',{name:'2 TTS',exact:true}).click();await expect(page.getByText('Bỏ lọc mentor',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Xem dashboard '+f.peer.username,exact:true})).toBeVisible();
 const axe=await new AxeBuilder({page}).include('.performance-dashboard').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(axe.violations).toEqual([]);
});

test('populated default dashboard and staff modal show current-week KPI, pending essay, source name and mobile meters',async({page})=>{
 const demo=await createFixture();try{
 const today=getVnNow().date,periodCode=computeRoadmapWeekInfo(today,today).calendarWeekCode;
 const made=await api(demo.learner,'/practice/journals','POST',{courseId:demo.courseId,periodCode,periodLabel:'QA kỳ đã có dữ liệu'});const {journal}=await made.json();expect(made.status).toBe(201);
 await row(rootDb.from('weekly_journals').update({due_at:new Date(Date.now()+5*86400000).toISOString(),status:'Đã duyệt',kpi_published:true}).eq('id',journal.id).select());
 await row(rootDb.from('kpi_snapshots').insert({journal_id:journal.id,program_version_id:demo.versionId,learner_id:demo.learner.id,period_code:periodCode,overall_percent:78.89,classification:'Cần cải thiện',breakdown:{overallPercent:78.89,classification:'Cần cải thiện',metrics:[{key:'video',label:'Video',unit:'video',target:5,rawValue:4,rawPercent:80,status:'Hợp lệ'}],missingKeys:[],demo:true},published:true}).select());
 const q:any=await row(rootDb.from('quizzes').insert({course_id:demo.courseId,title:'QA tự luận đã nộp',due_at:new Date(Date.now()+86400000).toISOString()}).select().single());
 await row(rootDb.from('quiz_attempts').insert({quiz_id:q.id,learner_id:demo.learner.id,attempt_number:1,started_at:new Date().toISOString(),expires_at:new Date(Date.now()+600000).toISOString(),submitted_at:new Date().toISOString(),status:'Đã nộp'}).select());
 for(const actor of [demo.admin,demo.mentor,demo.learner]){
  await page.goto('/login');await page.locator('#login-username').fill(actor.username);await page.locator('#login-password').fill(actor.password);await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(page.locator('.ssi-shell')).toBeVisible();await page.goto(actor===demo.learner?'/hoc-vien/hieu-suat':'/quan-tri/hieu-suat');
  let scope=page.locator('.performance-dashboard');
  if(actor!==demo.learner){await page.getByLabel('Đợt',{exact:true}).selectOption(demo.intakeId);await page.getByRole('button',{name:'Xem dashboard '+demo.learner.username,exact:true}).click();scope=page.getByRole('dialog');}
  const personal=actor===demo.learner;
  if(personal){
   await expect(scope.locator('.lp-stats .lp-stat').filter({hasText:'KPI cá nhân'}).locator('.lp-value')).toHaveText(/78,9\s*\/100/);
   await expect(scope.getByRole('row').filter({hasText:'QA tự luận đã nộp'})).toContainText('Chờ chấm');
  }else{
   await expect(scope.locator('.perf-stats').getByText('78,9%',{exact:true}).first()).toBeVisible();
   await expect(scope.getByText('Đã nộp · Chờ chấm tự luận',{exact:true})).toBeVisible();
  }
  await expect(scope.getByText(/Khóa kiểm thử tự động · /)).toBeVisible();await expect(scope.getByText(/^Dữ liệu mô phỏng$/i)).toHaveCount(personal ? 1 : 0);
  await expect(scope.getByRole('progressbar',{name:'Video',exact:true})).toHaveAttribute('value','80');
  await expect(scope.locator('.perf-chart-point .perf-chart-value')).toHaveText(personal?'78,9':'78,9%');
  if(actor!==demo.learner)await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Tài khoản',exact:true}).click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();await expect(page.locator('#login-username')).toBeVisible();
 }
 // Sign back into the actual populated learner view at every required width.
 await page.goto('/login');await page.locator('#login-username').fill(demo.learner.username);await page.locator('#login-password').fill(demo.learner.password);await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(page.locator('.ssi-shell')).toBeVisible();await page.goto('/hoc-vien/hieu-suat');await expect(page.getByRole('progressbar',{name:'Video',exact:true})).toBeVisible();
 for(const width of[360,390,414,768,1440]){await page.setViewportSize({width,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);await expect(page.locator('.lp-stats .lp-stat').filter({hasText:'KPI cá nhân'}).locator('.lp-value')).toHaveText(/78,9\s*\/100/);}
 const axe=await new AxeBuilder({page}).include('.performance-dashboard').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();expect(axe.violations).toEqual([]);
 const future=new Date(today+'T12:00:00Z');future.setUTCDate(future.getUTCDate()+14);const later=future.toISOString().slice(0,10);await page.getByLabel('Đến ngày',{exact:true}).fill(later);await page.getByLabel('Từ ngày',{exact:true}).fill(later);await expect(page.getByText('Có KPI đã công bố ở kỳ khác, ngoài khoảng ngày đang chọn.',{exact:true}).first()).toBeVisible();await page.getByRole('button',{name:'Xem kỳ KPI gần nhất',exact:true}).click();await expect(page.locator('.lp-stats .lp-stat').filter({hasText:'KPI cá nhân'}).locator('.lp-value')).toHaveText(/78,9\s*\/100/);
 await page.getByRole('button',{name:'Tháng trước',exact:true}).click();await expect(page.getByText('Chưa có hồ sơ thực tập trong khoảng ngày đã chọn.',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Đặt lại',exact:true}).click();await expect(page.locator('.lp-stats .lp-stat').filter({hasText:'KPI cá nhân'}).locator('.lp-value')).toHaveText(/78,9\s*\/100/);
 }finally{await demo.cleanup()}
});

test('late response from an earlier date filter cannot replace the latest dashboard',async({page})=>{
 await login(page,f.learner);let release!:()=>void,started!:()=>void;const held=new Promise<void>(r=>release=r),seen=new Promise<void>(r=>started=r);let done=false;
 await page.route('**/api/performance?**',async route=>{const url=new URL(route.request().url());const response=await route.fetch();if(url.searchParams.get('from')==='2026-01-01'){started();await held;const body=await response.json();body.detail.learner.name='STALE_QA_RESPONSE';await route.fulfill({response,json:body});done=true;}else await route.fulfill({response});});
 await page.getByLabel('Từ ngày',{exact:true}).fill('2026-01-01');await seen;await page.getByRole('button',{name:'Đặt lại',exact:true}).click();await expect(page.getByRole('heading',{name:'KPI thực hành · 11 chỉ số'})).toBeVisible();release();await expect.poll(()=>done).toBe(true);await expect(page.locator('.performance-dashboard')).not.toContainText('STALE_QA_RESPONSE');await expect(page.getByLabel('Từ ngày',{exact:true})).toHaveValue(getVnNow().date.slice(0,7)+'-01');
});
test('mobile dashboard fits five viewports, learner sees only self and HTTP failures are retryable',async({page})=>{
 await login(page,f.learner);for(const width of[360,390,414,768,1440]){await page.setViewportSize({width,height:900});await expect(page.getByRole('heading',{name:'KPI thực hành · 11 chỉ số'})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true)}
 await expect(page.getByRole('button',{name:'Hiệu suất mentor',exact:true})).toHaveCount(0);await expect(page.locator('.performance-dashboard')).not.toContainText(f.peer.username);
 await page.route('**/api/performance?**',r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({message:'QA network outage'})}));await page.getByRole('button',{name:'Tải lại',exact:true}).click();await expect(page.getByRole('alert').filter({hasText:'QA network outage'})).toBeVisible();await expect(page.locator('.lp-stats')).toHaveCount(0);
 await page.unroute('**/api/performance?**');await page.getByRole('button',{name:'Thử lại',exact:true}).click();await expect(page.getByRole('heading',{name:'KPI thực hành · 11 chỉ số'})).toBeVisible();
 expect(await page.evaluate(()=>Object.keys(localStorage).every(k=>k==='ssi-sidebar-collapsed'))).toBe(true);
});
test('mentor scope contains no peer intake metadata and filter changes never become unsaved forms',async({page})=>{
 await page.goto('/login');await page.locator('#login-username').fill(f.mentor.username);await page.locator('#login-password').fill(f.mentor.password);await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(page.locator('.ssi-shell')).toBeVisible();await page.goto('/quan-tri/hieu-suat');
 await expect(page.getByRole('heading',{name:'Hiệu suất nhóm phụ trách',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Xem dashboard '+f.learner.username,exact:true})).toBeVisible();expect(await page.getByLabel('Đợt',{exact:true}).locator('option').evaluateAll(options=>options.map(o=>(o as HTMLOptionElement).value))).not.toContain(other.intakeId);
 await page.getByLabel('Trạng thái KPI',{exact:true}).selectOption('Thiếu dữ liệu');await expect(page.getByRole('button',{name:'Xem dashboard '+f.learner.username,exact:true})).toBeVisible();let prompts=0;page.on('dialog',d=>{prompts++;void d.dismiss()});await page.getByRole('navigation',{name:'Điều hướng chính'}).getByRole('button',{name:'Báo cáo',exact:true}).click();expect(prompts).toBe(0);
});
