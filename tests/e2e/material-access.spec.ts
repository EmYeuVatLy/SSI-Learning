import { test, expect, type Page } from '@playwright/test';
import { createFixture, type QaUser } from '../helpers/qa.ts';
import { openQaCourse } from '../helpers/course-ui.ts';

async function login(page: Page, user: QaUser) {
  await page.goto('/login');
  await page.locator('#login-username').fill(user.username);
  await page.locator('#login-password').fill(user.password);
  await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
  await expect(page.locator('.ssi-shell')).toBeVisible();
}

test('uploader sets PDF access, learner views pages on mobile and permissions can be changed',async({page,browser})=>{
  const f=await createFixture();
  const mobile=await browser.newPage({viewport:{width:390,height:844}});
  try {
    await page.setContent('<h1 style="break-after:page">SSI Training</h1><h1>Trang 2</h1>');
    const pdf=await page.pdf();
    await login(page,f.admin);
    await openQaCourse(page,f,true);
    await page.getByRole('tab',{name:'Đào tạo',exact:true}).click();
    await page.getByRole('button',{name:'Thêm học liệu',exact:true}).click();
    const form=page.getByRole('dialog',{name:/Thêm học liệu/});
    await form.locator('#content-title').fill('Tài liệu thử nghiệm');
    await form.locator('input[type=file]').setInputFiles({name:'training.pdf',mimeType:'application/pdf',buffer:pdf});
    await form.getByLabel('Quyền của học viên đối với tệp').selectOption('view');
    const intent=page.waitForResponse(r=>r.url().endsWith('/api/files/upload-url'));
    await form.getByRole('button',{name:'Lưu vào khóa học'}).click();
    const upload=await (await intent).json();
    expect(upload.file.material_access).toBe('view');
    f.storagePaths.push(upload.file.storage_path);
    await expect(form).toHaveCount(0);
    await login(mobile,f.learner);
    async function openTraining() {
      await openQaCourse(mobile,f);
      await mobile.getByRole('tab',{name:'Đào tạo',exact:true}).click();
      await expect(mobile.locator('[id^="course-material-"]').getByText('Tài liệu thử nghiệm',{exact:true})).toBeVisible();
    }
    await openTraining();
    const download=mobile.getByRole('button',{name:'Tải tài liệu',exact:true});
    const view=mobile.getByRole('button',{name:'Xem tài liệu',exact:true});
    await expect(download).toHaveCount(0);
    await view.click();
    const viewer=mobile.getByRole('dialog',{name:'Tài liệu thử nghiệm'});
    await expect(viewer.getByText('Trang 1 / 2')).toBeVisible();
    await expect(viewer.getByRole('img')).toHaveJSProperty('complete',true);
    await viewer.getByRole('button',{name:'Trang sau'}).click();
    await expect(viewer.getByText('Trang 2 / 2')).toBeVisible();
    await expect.poll(()=>viewer.getByRole('img').evaluate((i:HTMLImageElement)=>i.naturalWidth)).toBeGreaterThan(0);
    await mobile.screenshot({path:test.info().outputPath('preview.png')});
    await viewer.getByRole('button',{name:'Đóng cửa sổ'}).click();
    for (const mode of ['download','hidden']) {
      await page.getByRole('button',{name:'Sửa quyền',exact:true}).click();
      const edit=page.getByRole('dialog',{name:'Sửa quyền tài liệu'});
      await edit.getByRole('combobox').selectOption(mode);
      await edit.getByRole('button',{name:'Lưu quyền'}).click();
      await expect(edit).toHaveCount(0);
      await openTraining();
      if(mode==='download') await expect(download).toBeVisible();
      else {
        await expect(mobile.getByText('Tệp đang tạm ẩn')).toBeVisible();
        await expect(view).toHaveCount(0);
        await expect(download).toHaveCount(0);
      }
    }
    await page.getByRole('button',{name:'Thêm học liệu',exact:true}).click();
    await form.locator('#content-title').fill('Bổ sung QA');
    await form.locator('input[type=file]').setInputFiles({name:'training-2.txt',mimeType:'text/plain',buffer:Buffer.from('QA')});
    await form.getByLabel('Quyền của học viên đối với tệp').selectOption('download');
    const second=page.waitForResponse(r=>r.url().endsWith('/api/files/upload-url'));
    await form.getByRole('button',{name:'Lưu vào khóa học'}).click();
    f.storagePaths.push((await (await second).json()).file.storage_path);
    await expect(form).toHaveCount(0);
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:'Chỉnh quyền tài liệu',exact:true}).click();
    const batch=page.getByRole('dialog',{name:'Chỉnh quyền tài liệu'});
    const course=batch.getByRole('checkbox',{name:/Chọn tất cả tệp/}).first();
    const folder=batch.locator('button[aria-expanded=true]').first();
    await folder.click();
    await expect(course).toHaveCount(0);
    await batch.locator('button[aria-expanded=false]').first().click();
    await course.check();
    await expect(batch.getByText('Đã chọn 2 tệp')).toBeVisible();
    await batch.getByRole('searchbox').fill('bo sung');
    await expect(batch.getByText('Tài liệu thử nghiệm')).toHaveCount(0);
    await batch.getByRole('button',{name:'Xem đã chọn'}).click();
    await expect(batch.getByText('Tài liệu thử nghiệm')).toBeVisible();
    await batch.getByRole('combobox').selectOption('view');
    await expect(batch.getByText(/2 tệp sẽ đổi quyền/)).toBeVisible();
    await page.screenshot({path:test.info().outputPath('batch.png')});
    await batch.getByRole('button',{name:'Lưu quyền'}).click();
    await expect(batch).toHaveCount(0);
    await openTraining();
    await expect(download).toHaveCount(0);
    await expect(view).toHaveCount(2);
  } finally {await mobile.close();await f.cleanup();}
});
