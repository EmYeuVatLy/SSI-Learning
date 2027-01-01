import {useContext} from 'react';
import {NotifyContext} from '../common/Feedback';
import {useEffect,useState} from 'react';
import {registerPlugin} from '@capacitor/core';
import {BellRing} from 'lucide-react';
import {isNative} from '../../services/native';
import {device,friendlyPushError,needsInstall,preparePush,subscribe,supported,type PreparedPush} from '../../services/webPush';

type Options={projectId:string;appId:string;senderId:string;apiKey:string};
const android=registerPlugin<{
  openPushSetup(input:{ticket:string}):Promise<void>;
  enableFcm(input:{userId:string;options:Options}):Promise<void>;
  fcmStatus(input:{userId:string}):Promise<{active:boolean;allowed:boolean}>;
  clearFcm():Promise<void>;
  settings():Promise<void>;
}>('PhoneAlerts');
const btn='rounded-lg px-3 py-2 font-semibold text-xs bg-[#B91335] text-white disabled:opacity-50';
type Status={enabled:boolean};

export function InstantAlerts({userId,enabled,onChange}:{
  userId:string;enabled:boolean;onChange:(value:boolean)=>void;
}) {
  const native=isNative();
  const [prepared,setPrepared]=useState<PreparedPush>();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [loaded,setLoaded]=useState(false);
  const [options,setOptions]=useState<Options|null>(null);
  const [direct,setDirect]=useState(false);
  const [blocked,setBlocked]=useState(false);
  const install=!native && needsInstall();
  const possible=native||supported();

  useEffect(()=>{
    if(install||!possible)return;
    let alive=true;
    const load=async()=>{
      try {
        let endpoint:string|undefined;
        if(!native) {
          const setup=await preparePush();
          if(!alive) return;
          setPrepared(setup);
          endpoint=(await setup.registration.pushManager.getSubscription())?.endpoint;
        }
        const active=(native||!!endpoint) && (await device<Status>('status',{endpoint})).enabled;
        if(!alive)return;
        if(native){
          const [config,local]=await Promise.all([device<{options:Options|null}>('android'),android.fcmStatus({userId})]);
          if(!alive)return;
          setOptions(config.options);
          setDirect(active&&local.active);
          setBlocked(active&&local.active&&!local.allowed);
        }
        onChange(active);
        setLoaded(true);
        if(active)setMessage('');
      } catch(e) { if(alive) setMessage(friendlyPushError(e)); }
    };
    void load();
    const received=(e:MessageEvent)=>{
      if(e.data?.type==='SSI_PUSH_SHOWN' && e.data.test) setMessage('Thiết bị đã nhận thông báo thử.');
    };
    navigator.serviceWorker?.addEventListener('message',received);
    window.addEventListener('focus',load);
    return ()=>{alive=false;navigator.serviceWorker?.removeEventListener('message',received);window.removeEventListener('focus',load);};
  },[userId,install,possible,native,onChange]);

  const notify = useContext(NotifyContext);
  function enabledNotice() {
    notify('success',{title:'Đã bật thông báo trên thiết bị',detail:'Bạn có thể gửi thông báo thử để kiểm tra.',
      action:{label:'Gửi thử',run:async()=>{
        try { await device('test'); notify('success','Đã gửi thông báo thử'); }
        catch(error) {notify('error',friendlyPushError(error));}
      }}});
  }
  async function click(action:'direct'|'subscribe'|'test'|'disable') {
    setBusy(true); setMessage('');
    try {
      if(action==='direct'&&options) {
        await android.enableFcm({userId,options});
        setDirect(true);
        setBlocked(false);
        onChange(true);
        enabledNotice();
      } else if(action==='subscribe') {
        if(native) {
          const {ticket}=await device<{ticket:string}>('pair');
          await android.openPushSetup({ticket});
          setMessage('Cho phép thông báo trong trình duyệt rồi quay lại app.');
        } else if(prepared) {
          await subscribe(prepared);
          onChange(true);
          enabledNotice();
        }
      } else if(action==='disable') {
        if(native&&direct)await android.clearFcm();
        await device('disable');
        setDirect(false);setBlocked(false);
        onChange(false);
        if(prepared) await (await prepared.registration.pushManager.getSubscription())?.unsubscribe();
        setMessage('Đã tắt thông báo tức thời.');
      } else {
        await device('test');
        setMessage(previous=>previous||'Đã gửi. Hãy kiểm tra thông báo trên máy.');
      }
    } catch(e) {
      if((e as {status?:number}).status===410) {
        if(native) await android.clearFcm();
        setDirect(false);onChange(false);
      }
      if((e as {code?:string}).code==='DENIED')setBlocked(true);
      setMessage(friendlyPushError(e));
    }
    finally {setBusy(false);}
  }
  return <section aria-label="Thông báo tức thời" className="bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-700 border-b border-slate-200">
    <strong className="flex gap-2 items-center"><BellRing size={15} color="#B91335"/>Thông báo tức thời</strong>
    {install?<p>Thông báo đẩy chưa khả dụng trên thiết bị này. Bạn có thể xem thông báo trong mục chuông.</p>:
      !possible?<p>Trình duyệt hiện tại chưa hỗ trợ thông báo đẩy.</p>:<>
        <p>{native
          ?direct?blocked?'Android đang chặn thông báo của SSI Training.':'Đang nhận trực tiếp trong ứng dụng SSI Training.'
            :enabled?'Đang nhận qua trình duyệt.':options?'Nhận tin ngay trong ứng dụng qua Dịch vụ Google Play.':'Có thể nhận tin qua trình duyệt trên máy này.'
          :(enabled?'Đang bật. ':'')+'Nhận tin mới của tài khoản này ngay cả khi đã đóng ứng dụng web.'}</p>
        <div className="flex gap-2 flex-wrap mt-2">
          {native && options && !direct &&
            <button className={btn} type="button" disabled={busy||!loaded} onClick={()=>void click('direct')}>
              {busy?'Đang kết nối…':enabled?'Chuyển sang nhận trực tiếp':'Bật thông báo trực tiếp'}
            </button>}
          {native && blocked && <button type="button" className={btn} onClick={()=>void android.settings()}>Mở cài đặt</button>}
          {enabled?<><button className={btn} disabled={busy} type="button" onClick={()=>void click('test')}>Gửi thử</button>
            <button className="rounded-lg border bg-white border-slate-200 px-3 py-2 font-semibold" disabled={busy} type="button" onClick={()=>void click('disable')}>Tắt thông báo tức thời</button></>:
            <button className={native&&options?'text-xs underline p-2':btn} disabled={busy||!loaded} type="button" onClick={()=>void click('subscribe')}>
              {native?'Nhận qua trình duyệt':busy?'Đang kết nối…':'Bật thông báo tức thời'}
            </button>}
        </div>
      </>}
    {message && <p role="status" className="mt-2">{message}</p>}
  </section>;
}

export function PairAndroid({ticket}:{ticket:string}) {
  const [ready,setReady]=useState<PreparedPush>();
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [done,setDone]=useState(false);
  useEffect(()=>{
    if(!ticket)return;
    if(!supported()){setMessage('Hãy mở bằng Chrome để nhận thông báo.');return;}
    preparePush().then(setReady).catch(e=>setMessage(friendlyPushError(e)));
  },[ticket]);
  async function enable(){
    if(!ready||busy)return;
    setBusy(true);setMessage('');
    try{await subscribe(ready,ticket);setDone(true);}
    catch(e){setMessage(friendlyPushError(e));}
    finally{setBusy(false);}
  }
  return <main className="min-h-dvh bg-slate-100 flex items-center justify-center p-5 text-[#24334B]">
    <section className="bg-white rounded-2xl border border-slate-200 p-6 max-w-md w-full space-y-4">
      <strong className="flex gap-2 items-center text-[#B91335]"><BellRing size={18}/>SSI Training</strong>
      <h1 className="text-xl font-bold">{ticket?done?'Đã bật thông báo tức thời':'Kết nối thông báo Android':'Bạn có thông báo mới'}</h1>
      {ticket&&!done?<><p className="text-sm">Chỉ tiếp tục nếu bạn vừa yêu cầu kết nối từ ứng dụng SSI Training trên điện thoại này. Liên kết có hiệu lực 3 phút.</p>
        <button className={btn} type="button" disabled={!ready||busy} onClick={()=>void enable()}>{busy?'Đang kết nối…':'Cho phép thông báo'}</button></>:
        <><p className="text-sm">{done?'Giữ quyền thông báo của trình duyệt. Quay lại ứng dụng để gửi thử.':'Mở hộp thông báo để xem chi tiết.'}</p>
          <a className={btn+' inline-block'} href="ssitraining://inbox">Mở app SSI Training</a>
          <a className="block text-sm underline" href="/?inbox=1">Mở trên web</a></>}
      {message&&<p role="alert" className="text-sm text-red-700">{message}</p>}
    </section>
  </main>;
}
