import { chromium } from 'playwright';
import assert from 'node:assert/strict';

// Run only against the isolated local preview harness. No real writes or quiz starts.
const learner = process.env.V4_QA_URL || 'http://127.0.0.1:4181';
const admin = process.env.V4_QA_ADMIN_URL || 'http://127.0.0.1:4182';
for (const url of [learner, admin]) assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const checks = [];
const errors = [];
const events = [
  { day:'16',time:'09:00',title:'Hội nhập SSI',course:'m0',target:'course-session-session-intro',tab:'Đào tạo' },
  { day:'16',time:'18:00',title:'Livestream cá nhân',dialog:'Ghi chú cá nhân' },
  { day:'18',time:'20:00',title:'Nhật ký KPI · Tuần 1',course:'m1',target:'course-journal-j1',tab:'Nhật ký & KPI' },
  { day:'19',time:'20:00',title:'Bài phân tích ngành',course:'m2',dialog:'Bài phân tích ngành',tab:'Đào tạo' },
  { day:'20',time:'17:00',title:'Bài tập phân tích VN-Index',course:'m1',dialog:'Bài tập phân tích VN-Index',tab:'Đào tạo' },
  { day:'23',time:'09:00',title:'Kinh tế vĩ mô',course:'m2',target:'course-session-session-1',tab:'Đào tạo' },
  { day:'23',time:'17:30',title:'Bài kiểm tra 1',course:'m1',quiz:'quiz-1',receipt:true },
  { day:'25',time:'09:00',title:'Đầu tư và đầu cơ',course:'m1',target:'course-session-session-invest',tab:'Đào tạo' },
  { day:'25',time:'20:00',title:'Nhật ký KPI · Tuần 2',course:'m1',target:'course-journal-j2',tab:'Nhật ký & KPI' },
  { day:'28',time:'20:00',title:'Bài kiểm tra cuối kỳ',course:'m2',quiz:'quiz-2' },
  { day:'30',time:'09:00',title:'Phân tích kỹ thuật',course:'m1',target:'course-session-session-technical',tab:'Đào tạo' },
];
const calendarPath = '/hoc-vien/lich-hoc';
// Anchor the December fixture so that upcoming events stay within the test window.
const fixtureNow = {date:'2026-12-20', time:'14:00', isoUtc:'2026-12-20T07:00:00.000Z'};
async function calendarPage() {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.route(/\/api\/workspace(?:\/updates\?.*)?$/, async route => {
    const response = await route.fetch();
    const data = await response.json();
    data.serverVnNow = fixtureNow;
    await route.fulfill({response,json:data});
  });
  return page;
}
async function ensureTarget(page, id) {
  const target = page.locator(`[id="${id}"]`);
  await target.waitFor({state:'visible'});
  await page.waitForFunction(id => {
    const element = document.getElementById(id);
    if (!element || document.activeElement !== element || element.dataset.calendarTarget !== 'true') return false;
    const rect = element.getBoundingClientRect();
    return rect.top < innerHeight && rect.bottom > 0;
  }, id);
  assert.equal(await page.locator('[data-calendar-target=true]').count(), 1);
}
async function verifyDestination(page,event,root=learner,space='hoc-vien') {
  if (event.course) await page.waitForURL(url=>url.pathname.startsWith(`/${space}/khoa-hoc/${event.course}`));
  if (event.quiz) {
    await page.getByRole('dialog',{name:event.title,exact:true}).waitFor();
    if(event.receipt) {
      await page.getByRole('heading',{name:'Biên nhận bài kiểm tra'}).waitFor();
      assert.match(page.url(),new RegExp(`/kiem-tra/${event.quiz}/luot/[^/]+/bien-nhan$`));
    } else assert.equal(new URL(page.url()).pathname,`/${space}/khoa-hoc/${event.course}/kiem-tra/${event.quiz}`);
    return;
  }
  if(event.tab) {
    await page.getByRole('tab',{name:event.tab,exact:true}).waitFor();
    assert.equal(await page.getByRole('tab',{name:event.tab,exact:true}).getAttribute('aria-selected'),'true');
  }
  if(event.target) await ensureTarget(page,event.target);
  if(event.dialog) {
    const dialog=page.getByRole('dialog',{name:event.dialog,exact:true});
    await dialog.waitFor();
    if(!event.course) assert.equal(new URL(page.url()).pathname,calendarPath);
    if(event.course) assert((await dialog.innerText()).includes(`${event.day}/12/2026 ${event.time}`));
  }
}
try {
  const page=await calendarPage();
  await page.goto(learner+'/hoc-vien/hieu-suat');
  await page.getByRole('button',{name:'Tìm kiếm',exact:true}).waitFor();
  await page.keyboard.press('Control+k');
  await page.getByRole('searchbox',{name:'Tìm kiếm toàn hệ thống'}).fill('Kinh tế vĩ mô');
  await page.getByRole('region',{name:'Lịch học',exact:true}).getByRole('button',{name:/Kinh tế vĩ mô/}).click();
  await page.locator('[data-calendar-panel="day"]').getByRole('heading',{name:'Ngày 23/12/2026'}).waitFor();
  assert.deepEqual(errors,[]);
  checks.push('Search: open the correct calendar day');
  for (const mode of ['Tháng','Tuần','Danh sách']) {
    for (const event of events) {
      await page.goto(learner+calendarPath);
      await page.getByRole('heading',{name:'Lịch học',exact:true}).waitFor();
      if(mode==='Tuần') {
        await page.getByRole('button',{name:`${event.day}/12/2026`,exact:true}).click();
        await page.getByRole('button',{name:'Tuần',exact:true}).click();
      } else if(mode==='Danh sách') await page.getByRole('button',{name:mode,exact:true}).click();
      const name=mode==='Danh sách'?`${event.title} ${event.time}`:`${event.time} ${event.title}`;
      await page.getByRole('button',{name,exact:true}).click();
      await verifyDestination(page,event);
      checks.push(`${mode}: ${event.title}`);
    }
  }
  // Selection is still a separate action when clicking the day, not the event.
  await page.goto(learner+calendarPath);
  await page.getByRole('button',{name:'23/12/2026',exact:true}).click();
  assert.equal(new URL(page.url()).pathname,calendarPath);
  await page.getByRole('heading',{name:'Ngày 23/12/2026'}).waitFor();
  await page.locator('[data-calendar-panel="day"]').getByRole('button',{name:'Kinh tế vĩ mô 23/12/2026 · 09:00',exact:true}).click();
  await verifyDestination(page,events[5]); checks.push('Day panel: targeted training session');
  await page.goto(learner+calendarPath);
  await page.locator('[data-calendar-panel="upcoming"]').getByRole('button',{name:'Bài kiểm tra 1 23/12/2026 · 17:30',exact:true}).click();
  await verifyDestination(page,events[6]); checks.push('Upcoming panel: correct quiz receipt');
  // Mobile chip remains interactive (not just a day count).
  await page.setViewportSize({width:390,height:844});
  await page.goto(learner+calendarPath);
  await page.getByRole('button',{name:'17:00 Bài tập phân tích VN-Index',exact:true}).click();
  await verifyDestination(page,events[4]); checks.push('Mobile month: exact assignment');
  await page.setViewportSize({width:1440,height:900});
  // Registration fixture is inserted only into this test tab, never the server data.
  await page.route('**/api/workspace',async route=>{
    const response=await route.fetch(); const data=await response.json();
    data.serverVnNow = fixtureNow;
    data.trainingSessions.push({id:'registration-qa',course_id:'m1',intake_id:'intake-1',title:'Talkshow thử điều hướng',session_order:9,scheduled_start:'2026-12-22T07:00:00Z',scheduled_end:'2026-12-22T08:00:00Z',registration_enabled:true,registration_open:true,registration_closes_at:'2026-12-22T06:00:00Z',event_kind:'talkshow',revision:1});
    await route.fulfill({response,json:data});
  });
  await page.goto(learner+calendarPath);
  await page.getByRole('button',{name:'14:00 Talkshow thử điều hướng',exact:true}).waitFor();
  assert.equal(await page.locator('[data-calendar-event-id="registration:registration-qa"]').count(),1);
  assert.equal(await page.locator('[data-calendar-event-id="cal-s-registration-qa"]').count(),0);
  await page.getByRole('button',{name:'14:00 Talkshow thử điều hướng',exact:true}).click();
  await ensureTarget(page,'training-registration-registration-qa');
  checks.push('Registration: one event, correct card, no duplicate');
  await page.close();
  const staff=await calendarPage();
  for (const [index,week] of [[1,'Tuần 1'],[2,'Tuần 2']]) {
    await staff.goto(admin+'/quan-tri/lich-hoc');
    await staff.getByRole('button',{name:'Danh sách',exact:true}).click();
    assert.equal(await staff.getByText('Livestream cá nhân',{exact:true}).count(),0,'personal note must remain private');
    await staff.getByRole('button',{name:`Nhật ký KPI · ${week} · Nguyễn Minh An 20:00`,exact:true}).click();
    await verifyDestination(staff,{course:'m1',tab:'Nhật ký & KPI',target:`course-journal-j${index}`},admin,'quan-tri');
    checks.push(`Admin: exact journal ${week}, private note absent`);
  }
  await staff.close();
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:checks.length,checks,errors},null,2));
} catch(error) { console.error(JSON.stringify({passed:checks.length,checks,errors},null,2)); throw error; }
finally { await browser.close(); }
