import {apiFetch} from './apiClient';

export const isiPhone=()=>/iPhone|iPad|iPod/i.test(navigator.userAgent)||
  (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1);
export const needsInstall=()=>isiPhone() && !matchMedia('(display-mode: standalone)').matches &&
  !(navigator as Navigator & {standalone?:boolean}).standalone;
export const supported=()=>window.isSecureContext && 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window;

export function device<T>(action:'pair'|'android'|'test'|'status'|'subscribe'|'disable',body:object={}) {
  return apiFetch<T>('/api/push/device/'+action,{method:'POST',body:JSON.stringify(body)});
}
export async function preparePush() {
  const result=await apiFetch<{publicKey:string|null}>('/api/push/key');
  if(!result.publicKey)throw Error('Máy chủ chưa sẵn sàng gửi thông báo.');
  const registration=await Promise.race([navigator.serviceWorker.ready,new Promise<never>((_,reject)=>
    setTimeout(()=>reject(Error('Chưa cài xong ứng dụng web. Hãy tải lại trang.')),18000))]);
  const ready=await new Promise<boolean>(resolve=>{
    const channel=new MessageChannel();
    channel.port1.onmessage=()=>{channel.port1.close();resolve(true);};
    registration.active?.postMessage({type:'SSI_PUSH_READY'},[channel.port2]);
    setTimeout(()=>{channel.port1.close();resolve(false);},3000);
  });
  if(!ready) throw Error('Hãy cập nhật bản web hoặc đóng các tab SSI Training rồi mở lại.');
  return {registration,key:Uint8Array.from(atob(result.publicKey.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0))};
}
export type PreparedPush=Awaited<ReturnType<typeof preparePush>>;

export async function subscribe(prepared:PreparedPush, ticket?:string) {
  // Permission must be requested directly from the user gesture on iOS.
  if(await Notification.requestPermission()!=='granted') {
    throw Error('Hãy cho phép thông báo của SSI Training trong cài đặt thiết bị hoặc trình duyệt.');
  }
  const {registration,key}=prepared;
  const subscription=await registration.pushManager.getSubscription() ??
    await Promise.race([registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key}),
      new Promise<never>((_,reject)=>setTimeout(()=>reject(Error('Chưa kết nối được dịch vụ thông báo. Hãy kiểm tra mạng và thử lại.')),75000))]);
  const data=subscription.toJSON();
  if(ticket) {
    const result=await fetch('/api/push/complete',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({...data,ticket}),credentials:'omit',redirect:'error'});
    if(!result.ok) throw Error('Kết nối đã hết hạn hoặc không được hỗ trợ. Hãy vào app Android và thử lại.');
  } else await device('subscribe',data);
}

export function friendlyPushError(error:unknown) {
  if(error instanceof DOMException) return 'Không đăng ký được. Hãy kiểm tra mạng và quyền thông báo của trình duyệt.';
  return error instanceof Error?error.message:'Chưa thể bật thông báo. Hãy thử lại.';
}
