import {nativeMultipart} from './nativeMultipart';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {clearDirtyForm,hasDirtyForm,isActivityActive} from './activity';
type NativeResponse={status:number;headers:Record<string,string>;body:string;hasSession:boolean};
const bridge=registerPlugin<{request:(options:{path:string;method:string;body?:string;bodyBase64?:string;contentType?:string})=>Promise<NativeResponse>}>('SsiSession');
export const isNative=()=>import.meta.env.MODE==='native'&&Capacitor.isNativePlatform();
let sessionHint=false;
let foreground=true;
export const nativeIsForeground=()=>foreground;
export const nativeHasSession=()=>sessionHint;
export async function nativeFetch(path:string,init:RequestInit={}){
 if(!/^\/api\//.test(path)||path.includes('..')||path.includes('\\'))throw Error('Invalid native API path');
 const method=(init.method||'GET').toUpperCase();
 if(init.signal?.aborted)throw Error('Native request cancelled');
 const payload=init.body instanceof FormData?await nativeMultipart(path,method,init.body):{body:typeof init.body==='string'?init.body:undefined};
 if(init.body&&!(init.body instanceof FormData)&&typeof init.body!=='string')throw Error('Unsupported native request body');
 if(init.signal?.aborted)throw Error('Native request cancelled');
 const pending=bridge.request({path,method,...payload});
 const signal=init.signal;let abort:(()=>void)|undefined;
 const result=await(signal?Promise.race([pending,new Promise<never>((_,reject)=>{abort=()=>reject(Error('Native request timed out; verify server state'));if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});})]).finally(()=>{if(abort)signal.removeEventListener('abort',abort);}):pending);
 sessionHint=result.hasSession;
 return new Response(result.body||null,{status:result.status,headers:result.headers});
}
export async function setupNative(){
 if(!isNative())return;
 const {App}=await import('@capacitor/app');
 await App.addListener('appStateChange',({isActive})=>{foreground=isActive;if(isActive)window.dispatchEvent(new Event('focus'));});
 await App.addListener('backButton',({canGoBack})=>{if(isActivityActive('report-export'))return;if(document.querySelector('[role="dialog"]')){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return;}if(hasDirtyForm()&&!confirm('Có nội dung chưa lưu. Rời trang?'))return;clearDirtyForm();if(canGoBack)history.back();else void App.minimizeApp();});
 const {Browser}=await import('@capacitor/browser');
 document.addEventListener('click',event=>{const target=(event.target as Element)?.closest?.('a[href]') as HTMLAnchorElement|null;if(target&&target.origin!==location.origin){event.preventDefault();if(target.protocol==='https:')void Browser.open({url:target.href});}});
}
