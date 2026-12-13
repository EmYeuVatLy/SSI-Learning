import {useEffect,useState} from 'react';import {requestPwaUpdate} from '../../services/pwa';
type InstallEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>};
export function PwaControls(){
 const [install,setInstall]=useState<InstallEvent|null>(null),[update,setUpdate]=useState(false),[message,setMessage]=useState(''),[offline,setOffline]=useState(!navigator.onLine);
 const standalone=matchMedia('(display-mode: standalone)').matches;
 const ios=/iPhone|iPad|iPod/.test(navigator.userAgent);
 useEffect(()=>{const ready=(e:Event)=>{e.preventDefault();setInstall(e as InstallEvent);},updated=()=>setUpdate(true),blocked=()=>setMessage('Còn tab đang thi, tải tệp hoặc chỉnh sửa. Hãy hoàn tất trước khi cập nhật.'),online=()=>setOffline(false),off=()=>setOffline(true);
 window.addEventListener('beforeinstallprompt',ready);window.addEventListener('ssi:pwa-update',updated);window.addEventListener('ssi:pwa-blocked',blocked);window.addEventListener('online',online);window.addEventListener('offline',off);
 return()=>{window.removeEventListener('beforeinstallprompt',ready);window.removeEventListener('ssi:pwa-update',updated);window.removeEventListener('ssi:pwa-blocked',blocked);window.removeEventListener('online',online);window.removeEventListener('offline',off);};},[]);
 if(import.meta.env.MODE==='native')return null;
 if(!offline&&!install&&!update&&!(ios&&!standalone)&&!message)return null;
 return <aside aria-label="Cài đặt và kết nối" className="fixed bottom-3 left-3 right-3 sm:left-auto sm:max-w-md z-[60] p-3 rounded-xl border border-[#D6DCE8] bg-white shadow-lg text-sm text-[#24334B]" role="status">
 {offline&&<p>Mất kết nối. Chấm công, tải tệp và bài thi cần máy chủ; thao tác chưa xác nhận chưa được coi là đã lưu.</p>}
 {install&&!standalone&&<button type="button" className="underline p-2" onClick={()=>void install.prompt().then(()=>setInstall(null))}>Cài SSI Training trên thiết bị</button>}
 {ios&&!standalone&&!install&&<details><summary className="cursor-pointer p-2">Thêm SSI Training vào màn hình chính</summary><p>Mở menu Chia sẻ của trình duyệt → Thêm vào Màn hình chính. Bản cài vẫn cần mạng để đăng nhập và thao tác.</p></details>}
 {update&&<button type="button" className="underline p-2" onClick={()=>{if(!requestPwaUpdate())setMessage('Hãy lưu dữ liệu và đóng bài thi/biểu mẫu trước khi cập nhật.');}}>Có phiên bản mới — cập nhật khi sẵn sàng</button>}
 {message&&<p>{message}</p>}
 </aside>;
}
