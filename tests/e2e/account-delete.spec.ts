import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {createFixture, api, rootDb} from '../helpers/qa.ts';

test('V4 learner actions expose deletion only after archiving and allow cancellation',async({page})=>{
  const f=await createFixture();
  try{
    await page.goto('/login');
    await page.locator('#login-username').fill(f.admin.username);
    await page.locator('#login-password').fill(f.admin.password);
    await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
    await expect(page.locator('.ssi-shell')).toBeVisible();
    await page.goto('/quan-tri/nhan-su');
    const actions=page.getByRole('row').filter({hasText:f.peer.username}).getByRole('button',{name:/^Thao tác /});
    const menu=page.getByRole('dialog',{name:/^Thao tác/});
    const remove=menu.getByRole('button',{name:/^Xóa vĩnh viễn /});
    await actions.click();
    await expect(menu).toBeVisible();
    await expect(remove).toHaveCount(0);
    await menu.getByRole('button',{name:'Đóng cửa sổ'}).click();
    expect((await api(f.admin,'/admin/users/'+f.peer.id+'/archive','POST',{reason:'QA learner menu'})).status).toBe(200);
    await page.reload();
    await page.getByLabel('Xem tài khoản đã ẩn').check();
    await actions.click();
    await remove.click();
    const confirm=page.getByRole('dialog',{name:'Xóa vĩnh viễn tài khoản'});
    await expect(confirm).toContainText(f.peer.username);
    await expect(menu).toHaveCount(0);
    await expect(confirm.getByRole('button',{name:'Xóa vĩnh viễn',exact:true})).toBeDisabled();
    await confirm.getByRole('button',{name:'Hủy',exact:true}).click();
    await expect(confirm).toHaveCount(0);
    await expect(actions).toBeVisible();
  }finally{
    await f.cleanup();
  }
});

test('archived staff deletion requires the matching code and a reason',async({page})=>{
  const f=await createFixture();
  const tag=randomUUID().slice(0,10);
  const code='QA-'+tag.toUpperCase();
  let id:string|undefined;
  try{
    const response=await api(f.admin,'/admin/users','POST',{
      username:'qa.'+tag,code,fullName:'QA archived admin',role:'admin',password:randomUUID(),
    });
    expect(response.status).toBe(201);
    id=(await response.json()).userId;
    expect((await api(f.admin,'/admin/users/'+id+'/archive','POST',{reason:'QA archived admin'})).status).toBe(200);
    await page.goto('/login');
    await page.locator('#login-username').fill(f.admin.username);
    await page.locator('#login-password').fill(f.admin.password);
    await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
    await expect(page.locator('.ssi-shell')).toBeVisible();
    await page.goto('/quan-tri/nhan-su');
    const archived=page.getByLabel('Xem tài khoản đã ẩn');
    await expect(archived).toBeVisible();
    const remove=page.getByRole('button',{name:'Xóa vĩnh viễn QA archived admin ('+code+')'});
    await expect(remove).toHaveCount(0);
    await archived.check();
    await page.setViewportSize({width:390,height:844});
    await remove.click();
    const modal=page.getByRole('dialog',{name:'Xóa vĩnh viễn tài khoản'});
    await expect(modal).toContainText('qa.'+tag);
    const confirm=modal.getByRole('button',{name:'Xóa vĩnh viễn',exact:true});
    await modal.getByLabel(/Nhập mã nhân sự/).fill('QA-WRONG');
    await modal.getByLabel(/Lý do xóa/).fill('QA confirmation');
    await expect(confirm).toBeDisabled();
    await modal.getByLabel(/Nhập mã nhân sự/).fill(code);
    const deletion=page.waitForResponse(r=>r.url().endsWith('/users/'+id+'/delete'));
    await confirm.click();
    expect((await deletion).status()).toBe(200);
    await expect(modal).toHaveCount(0);
    await expect(remove).toHaveCount(0);
  }finally{
    if(id)await rootDb.auth.admin.deleteUser(id);
    await f.cleanup();
  }
});
