import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Download, X } from 'lucide-react';
import { requestPwaUpdate, hasPwaUpdate } from '../../services/pwa';
import { canReload } from '../../services/activity';
import { androidRelease, androidUpdatePage, apkUrl, newerAndroid } from '../../../shared/mobile-release';
import { apiClient } from '../../services/apiClient';

type InstallEvent = Event & { prompt: () => Promise<void> };
type ReleaseProps = { release?: typeof androidRelease };
const native = import.meta.env.MODE === 'native';
const standalone = () =>
  matchMedia('(display-mode: standalone)').matches ||
  !!(navigator as Navigator & { standalone?: boolean }).standalone;
const controls = createContext<{
  install?: () => void;
  update: boolean;
  message: string;
  activate: () => void;
  dismiss: () => void;
}>({
  update: false,
  message: '',
  activate: () => {},
  dismiss: () => {},
});

export function PwaControls({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [update, setUpdate] = useState(false),
    [message, setMessage] = useState(''),
    [offline, setOffline] = useState(!navigator.onLine);
  useEffect(() => {
    const ready = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    const updated = () => setUpdate(hasPwaUpdate());
    const blocked = () => setMessage('Còn tab đang thi, tải tệp hoặc chỉnh sửa. Hãy hoàn tất trước khi cập nhật.');
    const online = () => setOffline(false),
      off = () => setOffline(true),
      installed = () => setPrompt(null);
    const handlers: Record<string, EventListener> = {
      beforeinstallprompt: ready,
      appinstalled: installed,
      'ssi:pwa-update': updated,
      'ssi:pwa-blocked': blocked,
      online,
      offline: off,
    };
    for (const [name, handler] of Object.entries(handlers)) window.addEventListener(name, handler);
    return () => {
      for (const [name, handler] of Object.entries(handlers)) window.removeEventListener(name, handler);
    };
  }, []);
  function install() {
    setPrompt(null);
    void prompt?.prompt().catch(() => setMessage('Không thể mở trình cài đặt. Hãy thử lại từ menu trình duyệt.'));
  }
  function activate() {
    setMessage(requestPwaUpdate() ? '' : 'Hãy lưu dữ liệu và đóng bài thi/biểu mẫu trước khi cập nhật.');
  }
  return (
    <controls.Provider
      value={{
        install: prompt ? install : undefined,
        update,
        message,
        activate,
        dismiss: () => {
          setUpdate(false);
          setMessage('');
        },
      }}
    >
      {offline && (
        <p role="status" className="p-3 bg-amber-50 text-sm">
          Mất kết nối. Chấm công, tải tệp và bài thi cần máy chủ. Hãy kiểm tra lại thao tác chưa được xác nhận.
        </p>
      )}
      {children}
    </controls.Provider>
  );
}

const button =
  'inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold hover:bg-slate-50';

export function MobileDownload({ release }: ReleaseProps) {
  const { install } = useContext(controls);
  const [open, setOpen] = useState(false);
  if (native || standalone()) return null;
  const version = release?.version ?? androidRelease.version;
  const url = apkUrl(version);
  return (
    <div className="space-y-3 text-sm text-[#24334B]">
      <div className="flex items-center gap-3 text-xs text-slate-600">
        <hr className="flex-1" />
        hoặc
        <hr className="flex-1" />
      </div>
      <button type="button" className={button + ' w-full'} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Download className="w-4 h-4 text-[#D7193F]" />
        Tải ứng dụng trên điện thoại
      </button>
      {open && (
        <div className="rounded-xl bg-slate-50 p-3 space-y-3">
          {url && (
            <a
              className="block underline text-[#B91335] font-semibold"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Android · Tải APK {version} (thử nghiệm)
            </a>
          )}
          <p>
            <strong>iPhone</strong> · Mở trang này bằng Safari, chọn Chia sẻ → Thêm vào Màn hình chính. Mở từ biểu tượng vừa thêm, đăng nhập rồi bật thông báo ở mục chuông (iOS 16.4 trở lên).
          </p>
          {install && (
            <button type="button" className={button} onClick={install}>
              Cài bản web trên thiết bị
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function AndroidDownloadPage() {
  const [version, setVersion] = useState(androidRelease.version);
  useEffect(() => {
    document.title = 'Tải SSI Training cho Android';
    void apiClient.getHealth().then(({ androidRelease: latest }) => {
      const newer = newerAndroid(latest, androidRelease.build);
      if (newer) setVersion(newer);
    }).catch(() => {
      // The release bundled with this web build remains available.
    });
  }, []);
  return (
    <main className="min-h-dvh grid place-items-center bg-[#F5F6FA] p-4 text-[#24334B]">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="font-extrabold text-[#B91335]">SSI Training</p>
        <h1 className="mt-4 text-2xl font-bold">Cập nhật ứng dụng Android</h1>
        <p className="mt-3 text-sm leading-6">Nếu đã cài SSI Training, hãy giữ ứng dụng trên máy. Bạn có thể cài bản mới trực tiếp lên bản cũ.</p>
        <a href={apkUrl(version)!} target="_blank" rel="noopener noreferrer"
          className="my-5 flex items-center justify-center gap-2 rounded-xl bg-[#B91335] p-3 font-semibold text-white">
          <Download size={20} aria-hidden="true" /> Tải APK {version}
        </a>
        <p className="text-sm leading-6">Mở <strong className="break-all">SSI-Training-{version}-android.apk</strong> trong thư mục <strong>Tải xuống</strong> và chọn <strong>Cập nhật</strong>.</p>
        <p className="mt-3 text-sm leading-6 text-slate-600">Nếu tải bị dừng, mở trang này trong Chrome và bấm tải lại.</p>
        <a href="/" className="mt-5 inline-block text-sm font-semibold underline">Mở SSI Training trên web</a>
      </section>
    </main>
  );
}

export function InstallBanner() {
  const { install } = useContext(controls);
  const [hidden, setHidden] = useState(false);
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  if (native || hidden || standalone() || (!install && !ios)) return null;
  return (
    <section
      aria-label="Cài đặt ứng dụng"
      className="ssi-install-banner flex items-center justify-between gap-2 p-2 text-sm text-[#24334B] bg-white"
    >
      {install ? (
        <button type="button" className="underline p-2" onClick={install}>
          Cài SSI Training trên thiết bị
        </button>
      ) : (
        <p>Để cài SSI Training, chọn Chia sẻ → Thêm vào Màn hình chính.</p>
      )}
      <button type="button" className="p-2" aria-label="Đóng gợi ý cài đặt" onClick={() => setHidden(true)}>
        <X size={18} />
      </button>
    </section>
  );
}

export function UpdatePrompt({ release }: ReleaseProps) {
  const { update, message, activate, dismiss } = useContext(controls);
  const [version, setVersion] = useState<string | null>(null),
    [later, setLater] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!native) return;
    let disposed = false,
      lastCheck = Date.now();
    async function check(refresh: boolean) {
      try {
        const { App } = await import('@capacitor/app');
        const installed = Number((await App.getInfo()).build);
        const latest = refresh ? (await apiClient.getHealth()).androidRelease : release;
        if (!disposed) setVersion(newerAndroid(latest, installed));
      } catch {
        /* Optional update checks must not block login. */
      }
    }
    void check(false);
    const resume = () => {
      if (navigator.onLine && Date.now() - lastCheck > 300000) {
        lastCheck = Date.now();
        void check(true);
      }
    };
    window.addEventListener('focus', resume);
    return () => {
      disposed = true;
      window.removeEventListener('focus', resume);
    };
  }, [release?.build, release?.version]);
  if (native ? !version || version === later : !update && !message) return null;
  return (
    <aside
      role="status"
      aria-label="Cập nhật ứng dụng"
      className="fixed bottom-[max(16px,env(safe-area-inset-bottom))] inset-x-3 sm:left-auto sm:max-w-sm z-40 rounded-2xl border p-4 bg-white shadow-xl text-sm text-[#24334B]"
    >
      {version ? (
        <a
          href={androidUpdatePage(version)!}
          className="font-semibold text-[#B91335] underline"
          onClick={(e) => {
            if (!canReload()) {
              e.preventDefault();
              e.stopPropagation();
              setBusy(true);
            }
          }}
        >
          Tải bản cập nhật Android {version}
        </a>
      ) : (
        update && (
          <button type="button" className="font-semibold text-[#B91335] underline" onClick={activate}>
            Có phiên bản mới — cập nhật khi sẵn sàng
          </button>
        )
      )}
      {message && <p className="mt-2">{message}</p>}
      {busy && <p>Hãy lưu dữ liệu và hoàn tất thao tác trước khi cập nhật.</p>}
      <button
        type="button"
        className="block mt-2 py-2 underline"
        onClick={() => {
          setLater(version);
          dismiss();
        }}
      >
        Để sau
      </button>
    </aside>
  );
}
