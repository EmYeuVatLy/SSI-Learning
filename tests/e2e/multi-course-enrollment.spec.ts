import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { createFixture, api, rootDb, row } from '../helpers/qa.ts';
import { getVnNow } from '../../shared/time.ts';

for (const mobile of [false, true]) test('admin enrolls learners in multiple courses on ' + (mobile ? 'mobile' : 'desktop'), async ({ page }) => {
  const f = await createFixture();
  try {
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 });
    const learner = await f.addLearner();
    const code = 'QA-' + randomUUID().slice(0,8);
    const extra = await api(f.admin, '/courses', 'POST', {
      code, name: 'Kỹ năng phân tích', intakeId: f.intakeId, startDate: getVnNow().date, endDate: '2027-12-31',
    });
    expect(extra.status).toBe(201);
    const second = (await extra.json()).course.id;
    const first = await row<{code:string}>(rootDb.from('courses').select('code').eq('id', f.courseId).single());
    await page.goto('/login');
    await page.locator('#login-username').fill(f.admin.username);
    await page.locator('#login-password').fill(f.admin.password);
    await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
    await expect(page.locator('.ssi-shell')).toBeVisible();
    await page.goto('/quan-tri/nhan-su');
    const dialog = page.getByRole('dialog', { name: 'Ghi danh nhân sự vào khóa học' });
    if (mobile) {
      const person = page.locator('tr').filter({hasText:learner.username});
      await person.getByRole('button',{name:/Thao tác/}).click();
      await page.getByRole('button',{name:'Ghi danh khóa học', exact:true}).click();
      await expect(dialog.getByText('Học viên (1)', {exact:true})).toBeVisible();
    } else {
      await page.getByRole('button',{name:'Ghi danh',exact:true}).click();
      const findLearner = dialog.getByRole('searchbox', {name:'Tìm học viên'});
      for (const person of [learner, f.peer]) {
        await findLearner.fill(person.username);
        await dialog.getByRole('group',{name:'Học viên'}).getByRole('checkbox').check();
      }
      await expect(dialog.getByText('Học viên (2)',{exact:true})).toBeVisible();
      await dialog.getByRole('button',{name:/Dán mã/}).click();
      const input = dialog.getByRole('textbox',{name:/Dán danh sách/});
      await input.fill(learner.username+'\nunknown-person');
      await expect(dialog.getByRole('alert')).toBeVisible();
      await dialog.locator('input[type=file]').setInputFiles({
        name:'test.csv',mimeType:'text/csv',buffer:Buffer.from('username\n'+learner.username+'\n'+f.peer.username),
      });
      await expect(dialog.getByRole('alert')).toHaveCount(0);
    }
    const search = dialog.getByRole('searchbox',{name:'Tìm khóa học'});
    for(const id of [first.code,code]) {
      await search.fill(id);
      await dialog.getByRole('button',{name:'Chọn tất cả (1)', exact:true}).first().click();
    }
    await search.fill('');
    await expect(dialog.getByText(mobile ? '2 lượt cần ghi danh · Bỏ qua 0 lượt đã có' : '3 lượt cần ghi danh · Bỏ qua 1 lượt đã có')).toBeVisible();
    if (!mobile) {
      await dialog.getByRole('button',{name:'Chọn học viên'}).click();
      await dialog.getByRole('searchbox',{name:'Tìm học viên'}).fill('');
      await dialog.getByRole('button',{name:'Xem đã chọn'}).last().click();
      await expect(dialog.getByRole('group',{name:'Học viên'}).getByRole('checkbox',{checked:true})).toHaveCount(2);
    }
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({path:test.info().outputPath('enrollment.png')});
    if (!mobile) await dialog.getByRole('button',{name:/Dán mã/}).click();
    const send = dialog.getByRole('button',{name:'Xác nhận ghi danh'});
    let calls=0;
    await page.route('**/api/courses/enroll-bulk', async route => {
      calls++;
      await new Promise(r=>setTimeout(r,400));
      await route.continue();
    });
    await send.click();
    await expect(dialog.getByRole('button',{name:'Đang ghi danh…'})).toBeDisabled();
    await expect(dialog).toHaveCount(0);
    expect(calls).toBe(1);
    const users = mobile ? [learner.id] : [learner.id, f.peer.id];
    const records = await row(rootDb.from('course_enrollments').select('id').in('course_id',[f.courseId,second]).in('user_id',users).eq('status','active'));
    expect(records.length).toBe(users.length * 2);
  } finally { await f.cleanup(); }
});
