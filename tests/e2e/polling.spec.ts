import {test,expect} from '@playwright/test';import {createFixture} from '../helpers/qa.ts';
test('hidden tabs stop polling and returning to a visible tab uses a lightweight authenticated probe',async({page})=>{
 const f=await createFixture();try{
 await page.clock.install();let workspaces=0,probes=0;page.on('request',r=>{if(r.url().endsWith('/api/workspace'))workspaces++;if(r.url().includes('/api/workspace/updates'))probes++;});
 await page.goto('/login');await page.locator('#login-username').fill(f.learner.username);await page.locator('#login-password').fill(f.learner.password);await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();await expect(page.locator('.ssi-shell')).toBeVisible();
 const initial=workspaces;await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
 await page.clock.fastForward(45000);expect(probes).toBe(0);expect(workspaces).toBe(initial);
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});document.dispatchEvent(new Event('visibilitychange'));});await expect.poll(()=>probes).toBe(1);expect(workspaces).toBe(initial);
 }finally{await f.cleanup();}
});
