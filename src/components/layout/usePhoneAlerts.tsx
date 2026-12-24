import {device} from '../../services/webPush';
import {InstantAlerts} from './InstantAlerts';
import {useEffect, useState, useCallback} from 'react';
import {registerPlugin, type PluginListenerHandle} from '@capacitor/core';
import {BellRing} from 'lucide-react';
import {isNative} from '../../services/native';
import {inboxState} from '../common/InboxActions';
import type {LmsStoreState, UserProfile} from '../../types/lms';

type Status = {asked:boolean; enabled:boolean; allowed:boolean};
type Identity = {userId:string;now:number};
type Item = {time:number;title:string;detail:string};
const phone=registerPlugin<{
  sync(input:Identity & {items?:Item[]}):Promise<Status>;
  enable(input:Identity):Promise<Status>;
  disable(input:Identity):Promise<Status>;
  test(input:Identity):Promise<Status>;
  settings():Promise<void>;
  addListener(name:'openInbox',callback:()=>void):Promise<PluginListenerHandle>;
}>('PhoneAlerts');

export function usePhoneAlerts(actor:UserProfile,state:LmsStoreState,openInbox:()=>void) {
  const [status,setStatus]=useState<Status|null>(null);
  const [instant,setInstant]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const available=isNative() && !actor.mustChangePassword;
  const userId=actor.id;
  const identity=()=>({userId,now:Date.parse(state.serverVnNow.isoUtc)||Date.now()});
  useEffect(()=>{
    if(!available) return;
    const handle=phone.addListener('openInbox',openInbox);
    return ()=>{void handle.then(h=>h.remove());};
  },[available,userId,openInbox]);
  useEffect(()=>{
    if(!available) return;
    let active=true;
    const items=state.notifications.filter(n=>!n.read && n.targetSpace===(actor.role==='learner'?'learner':'admin')
      && inboxState(state,'notification',n.id)==='active' && n.createdMs)
      .map(n=>({time:n.createdMs!,title:n.title.slice(0,120),detail:n.detail.slice(0,240)}));
    const refresh=()=>{void phone.sync({...identity(),items}).then(s=>{if(active)setStatus(s);})
      .catch(()=>{if(active)setMessage('Không thể kiểm tra thông báo. Hãy mở lại ứng dụng.');});};
    refresh();
    window.addEventListener('focus',refresh);
    return ()=>{active=false;window.removeEventListener('focus',refresh);};
  },[available,userId,actor.role,state.notifications,state.inboxStates]);

  async function change(action:'enable'|'disable'|'test'|'settings') {
    if(busy) return;
    setBusy(true);
    setMessage('');
    try {
      if(action==='settings') await phone.settings();
      else {
        setStatus(await phone[action](identity()));
        if(action==='test') setMessage('Đã gửi thử. Vuốt xuống để kiểm tra.');
      }
    } catch {setMessage('Chưa thực hiện được. Vui lòng kiểm tra cài đặt thông báo Android.');}
    finally {setBusy(false);}
  }
  const stopPeriodic=useCallback(async()=>{
    if(status?.enabled) setStatus(await phone.disable({userId,now:Date.now()}));
  },[userId,status?.enabled]);
  useEffect(()=>{
    if(isNative()) return;
    const open=(event:MessageEvent)=>{if(event.data?.type==='OPEN_SSI_INBOX')openInbox();};
    if(new URLSearchParams(location.search).get('inbox')==='1'||sessionStorage.getItem('ssi:inbox')==='1'){
      sessionStorage.removeItem('ssi:inbox');
      openInbox();
      const url=new URL(location.href);
      url.searchParams.delete('inbox');
      history.replaceState(history.state,'',url);
    }
    navigator.serviceWorker?.addEventListener('message',open);
    return ()=>navigator.serviceWorker?.removeEventListener('message',open);
  },[openInbox,userId]);
  useEffect(()=>{
    if(!available) return;
    let active=true;
    const check=()=>void device<{enabled:boolean}>('status').then(result=>{
      if(!active)return;
      setInstant(result.enabled);
      if(result.enabled) void stopPeriodic().catch(()=>setMessage('Hãy tắt kiểm tra định kỳ để tránh tin trùng.'));
    }).catch(()=>{});
    check();
    window.addEventListener('focus',check);
    return ()=>{active=false;window.removeEventListener('focus',check);};
  },[available,userId,stopPeriodic]);
  const push=<InstantAlerts userId={userId} enabled={instant} onChange={setInstant}/>;
  if(!available) return actor.mustChangePassword||(!import.meta.env.PROD&&!isNative()) ? {} : {settings:push};
  const button=(text:string,action:Parameters<typeof change>[0],primary=false)=>(
    <button type="button" disabled={busy} onClick={()=>void change(action)}
      className={'rounded-lg px-3 py-2 font-semibold text-xs disabled:opacity-50 '+(primary?'bg-[#B91335] text-white':'bg-white border border-slate-200 text-slate-700')}>{text}</button>
  );
  const hint='Nhận tin mới từ hộp thông báo. Khi chạy nền, app kiểm tra khoảng 15 phút một lần và có thể trễ hơn khi tiết kiệm pin.';
  const prompt=!instant && status && !status.asked && (
    <section className="flex flex-wrap gap-3 items-center rounded-xl p-4 mb-4 border border-slate-200 bg-white" aria-label="Nhận thông báo trên điện thoại">
      <div className="flex-1 min-w-[200px]">
        <strong className="flex gap-2 items-center text-sm text-slate-800"><BellRing size={17} color="#B91335"/>Thông báo trên điện thoại</strong>
        <p className="text-xs mt-1">Để nhận ngay, mở biểu tượng chuông và chọn Bật thông báo tức thời.</p>
        <p className="text-xs leading-5 mt-1 text-slate-600">{hint}</p>
        {message && <p className="text-xs" role="status">{message}</p>}
      </div>
      <div className="flex gap-2">{button('Bật thông báo','enable',true)}{button('Để sau','disable')}</div>
    </section>
  );
  const settings=(<>
    {push}
    {!instant && <div className="bg-slate-50 px-4 py-3 text-xs text-slate-700 border-b border-slate-200">
      <strong>Kiểm tra định kỳ trên Android</strong>
      {status && <>
        <p className="mt-1 leading-4">{status.enabled ? status.allowed ? 'Đang bật. '+hint : 'Android đang chặn thông báo. Hãy cho phép SSI Training trong cài đặt.' : 'Đang tắt. '+hint}</p>
        <div className="flex gap-2 mt-2">
          {status.enabled ? <>{status.allowed ? button('Gửi thử','test') : button('Mở cài đặt','settings',true)}{button('Tắt','disable')}</> : button('Bật thông báo','enable',true)}
        </div>
      </>}
      {message && <p role="status" className="mt-1">{message}</p>}
    </div>}
  </>);
  return {prompt,settings};
}
