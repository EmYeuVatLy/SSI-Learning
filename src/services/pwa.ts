import {canReload} from './activity';
let registration:ServiceWorkerRegistration|undefined;
export async function setupPwa(){
 if(!import.meta.env.PROD||import.meta.env.MODE==='native'||!('serviceWorker'in navigator))return;
 const config=await fetch('/pwa-config.json',{cache:'no-store'}).then(r=>r.headers.get('content-type')?.includes('json')?r.json():{enabled:false}).catch(()=>null);
 if(config?.enabled===false){await disablePwa();return;}
 registration=await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
 const announce=()=>window.dispatchEvent(new Event('ssi:pwa-update'));
 announce();registration.addEventListener('updatefound',()=>{const worker=registration?.installing;worker?.addEventListener('statechange',()=>{if(worker.state==='installed')announce();});});
 navigator.serviceWorker.addEventListener('message',event=>{
  if(event.data?.type==='REQUEST_CLIENT_VERSION')event.source?.postMessage({type:'CLIENT_VERSION',version:document.querySelector<HTMLMetaElement>('meta[name="ssi-build"]')?.content});
  if(event.data?.type==='CHECK_UPDATE_SAFETY')event.source?.postMessage({type:'UPDATE_SAFETY',id:event.data.id,safe:canReload()});
  if(event.data?.type==='UPDATE_BLOCKED')window.dispatchEvent(new Event('ssi:pwa-blocked'));
 });
 let controlled=!!navigator.serviceWorker.controller;
 const reportVersion=()=>navigator.serviceWorker.controller?.postMessage({type:'CLIENT_VERSION',version:document.querySelector<HTMLMetaElement>('meta[name="ssi-build"]')?.content});
 reportVersion();navigator.serviceWorker.addEventListener('controllerchange',()=>{announce();reportVersion();if(controlled&&canReload())location.reload();controlled=true;});
 window.addEventListener('focus',()=>{if(navigator.onLine)void registration?.update().catch(()=>{});});
}
export function hasPwaUpdate(){
 return !!registration?.waiting && !!registration.active && !!navigator.serviceWorker.controller;
}
export function requestPwaUpdate(){if(!canReload())return false;registration?.waiting?.postMessage({type:'ACTIVATE_SAFELY'});return !!registration?.waiting;}
export async function disablePwa(){
 if(!canReload())throw Error('Hãy lưu/đóng thao tác đang làm trước khi tắt bản cài.');
 for(const r of await navigator.serviceWorker.getRegistrations())if(new URL(r.active?.scriptURL||r.waiting?.scriptURL||'/sw.js').pathname==='/sw.js')await r.unregister();
 for(const key of await caches.keys())if(key.startsWith('ssi-training-static-'))await caches.delete(key);
}
