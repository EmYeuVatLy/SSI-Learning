import { _android as android, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { api, createFixture } from './helpers/qa.ts';

// Run on the disposable SSI emulator only. Route app data to the local Hono
// app with isolated fixtures. Share, print, navigation and rendering stay native.
const pkg = 'vn.ssitraining.pilot';
const device = (await android.devices()).find(d => d.serial() === 'emulator-5556')!;
assert(device);
assert.equal((await device.shell('getprop ro.kernel.qemu')).toString().trim(), '1');
const f = await createFixture();
const errors: string[] = [];
const staff = ['', 'hieu-suat', 'khoa-hoc', 'nhan-su', 'lich-hoc', 'cham-cong', 'duyet', 'ho-so', 'bao-cao'];
const menus = {
  learner: ['', 'hieu-suat', 'khoa-hoc', 'cham-cong', 'lich-hoc', 'ho-tro', 'ho-so', 'ket-qua'],
  admin: [...staff, 'chuong-trinh', 'cau-hinh'],
  mentor: staff,
  manager: ['', 'bao-cao'],
};
type Role = keyof typeof menus;
let role: Role = 'learner';
try {
  await device.shell('am start -W -n '+pkg+'/.MainActivity');
  const page = await (await device.webView({pkg})).page();
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.message));
  await page.exposeFunction('qaRequest', async ({path,method}:{path:string;method:string}) => {
    assert(path.startsWith('/api/') && !path.includes('..'));
    assert.equal(method, 'GET');
    const r = await api(f[role], path.slice(4));
    if (!r.ok) errors.push(role+' '+path.split('?')[0]+' '+r.status);
    return {status:r.status,body:await r.text(),headers:{'content-type':r.headers.get('content-type')},hasSession:true};
  });
  await page.addInitScript(() => document.addEventListener('readystatechange', () => {
    if (document.readyState !== 'interactive' || location.origin!=='https://localhost') return;
    const cap = (window as any).Capacitor;
    if (!cap?.nativePromise) throw Error('Native bridge unavailable');
    const original=cap.nativePromise.bind(cap);
    cap.nativePromise=(plugin:string,op:string,data:any) =>
      plugin==='SsiSession' && op==='request' ? (window as any).qaRequest(data) : original(plugin,op,data);
  }));
  const activity = async () => (await device.shell('dumpsys activity activities')).toString().split('\n').find(x=>x.includes('topResumedActivity'))||'';
  async function systemDialog(name: RegExp) {
    await expect.poll(activity,{timeout:15000}).toMatch(name);
    await expect.poll(async()=>String(await device.shell('dumpsys window')).split('\n')
      .find(x=>x.includes('mCurrentFocus'))||'',{timeout:10000}).toMatch(name);
    await device.shell('input keyevent 4');
    await expect.poll(activity,{timeout:8000}).toMatch(/MainActivity/);
  }
  for (role of Object.keys(menus) as Role[]) {
    for (const item of menus[role]) {
      if (process.env.FOCUS_EXPORT && item!=='ket-qua' && item!=='bao-cao') continue;
      const path=(role==='learner'?'/hoc-vien':'/quan-tri')+(item?'/'+item:'');
      await page.goto('https://localhost'+path);
      await page.locator('.ssi-shell').waitFor();
      await page.waitForFunction(()=>(document.querySelector('main')?.innerText.trim().length ?? 0) > 40);
      await page.waitForTimeout(400);
      const state=await page.evaluate(()=>({path:location.pathname,width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth}));
      console.log(role,item||'overview',state);
      if (state.overflow>2 || state.path!==path) errors.push(role+' '+path+' layout/route');
      if (item==='hieu-suat' && role==='learner') {
        await page.locator('.v4-export-menu summary').click();
        await page.getByRole('button',{name:'CSV trang này'}).click();
        await systemDialog(/ChooserActivity|ResolverActivity/);
        console.log('KPI share OK');
      }
      if (item==='ket-qua'||item==='bao-cao') {
        await page.getByRole('button',{name:item==='ket-qua'?'Xuất bảng điểm':/Xuất CSV/}).click();
        await systemDialog(/ChooserActivity|ResolverActivity/);
        console.log('CSV share OK',role);
        if (role==='admin') {
          await page.getByRole('button',{name:'In / PDF'}).click();
          await systemDialog(/printspooler/);
          console.log('Print OK');
        }
      }
    }
  }
  assert.deepEqual(errors,[]);
} finally {
  console.log('Failures',errors);
  await device.shell('am force-stop '+pkg);
  await device.close();
  await f.cleanup();
}
