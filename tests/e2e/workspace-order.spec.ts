import{test,expect}from'@playwright/test';import{randomUUID}from'node:crypto';import{createFixture,rootDb,row}from'../helpers/qa.ts';
test('late refresh from an earlier action cannot restore old unread state',async({page})=>{
 const f=await createFixture();let release!:()=>void;const wait=new Promise<void>(r=>release=r);
 try{
 const titles=['QA thông báo A '+randomUUID(),'QA thông báo B '+randomUUID()];
 await row(rootDb.from('notifications').insert(titles.map(title=>({recipient_id:f.learner.id,target_space:'learner',title,detail:'DỮ LIỆU QA',link_path:'/hoc-vien'}))).select('id'));
 await page.goto('/login');await page.locator('#login-username').fill(f.learner.username);await page.locator('#login-password').fill(f.learner.password);await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(page.locator('.ssi-shell')).toBeVisible();
 let held=false,oldRequest:any;
 await page.route('**/api/workspace',async route=>{if(!oldRequest){oldRequest=route.request();const response=await route.fetch();held=true;await wait;await route.fulfill({response})}else await route.continue()});
 const bell=page.locator('header').getByRole('button',{name:'Thông báo',exact:true}),panel=page.getByRole('region',{name:'Thông báo',exact:true});
 await bell.click();await panel.getByRole('button').filter({hasText:titles[0]}).click();await expect.poll(()=>held).toBe(true);
 await bell.click();await panel.getByRole('button').filter({hasText:titles[1]}).click();
 await bell.click();const b=panel.getByRole('article').filter({hasText:titles[1]});await expect(b).toHaveAttribute('data-unread','false');
 const finished=page.waitForResponse(r=>r.request()===oldRequest);release();await(await finished).finished();
 await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
 await expect(b).toHaveAttribute('data-unread','false');
 }finally{release?.();await f.cleanup()}
});
