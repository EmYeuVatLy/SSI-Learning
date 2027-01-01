import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CloudDownload,
  Download,
  FileDown,
  FolderDown,
  GraduationCap,
  Monitor,
  Minus,
  Square,
  QrCode,
  Search,
  Smartphone,
  Sparkle,
  Wifi,
  X,
} from 'lucide-react';
import { androidDownload, windowsDownload } from '../../services/downloads';
import './InstallDialog.css';

const devices = [
  { id: 'android', label: 'Android', Icon: Smartphone },
  { id: 'desktop', label: 'Máy tính', Icon: Monitor },
] as const;
type Device = (typeof devices)[number]['id'];
const logo = <span className="logo">SSI</span>;
const titlebar = <div className="miniHead">{logo}SSI Training</div>;
const brand = (
  <>
    {logo}
    <strong>SSI Training</strong>
    <small>Cổng đào tạo</small>
  </>
);
const phoneTop = (
  <div className="phoneTop">
    <b>9:41</b>
    <span />
    <Wifi />
  </div>
);

function Illustration({ device, step, version }: { device: Device; step: number; version: string }) {
  if (device === 'desktop')
    return (
      <div className="browser">
        <div className="browserTop">
          <strong>{step === 1 ? 'Cài đặt' : 'SSI Training'}</strong>
          <Minus />
          <Square />
          <X />
        </div>
        <div className="artMain">
          {step === 0 ? (
            <>
              {logo}
              <strong>SSI Training</strong>
              <div className="sim point">
                <Download /> Tải cho Windows
              </div>
              <small>Windows 10/11 · x64</small>
            </>
          ) : step === 1 ? (
            <>
              <div className="paper">
                {logo}
                <div>{windowsDownload.name}</div>
              </div>
              <div className="sim point">
                <Check /> Cài đặt
              </div>
            </>
          ) : (
            <>
              {titlebar}
              <div className="barLine">Tên đăng nhập</div>
              <div className="barLine">Mật khẩu</div>
              <div className="sim point">Đăng nhập</div>
            </>
          )}
        </div>
      </div>
    );
  return (
    <div className="device">
      {phoneTop}
      {step === 0 && titlebar}
      {step === 1 && (
        <div className="miniHead">
          <FolderDown /> Tải xuống
        </div>
      )}
      <div className="artMain">
        {
          [
            <>
              {brand}
              <div className="sim point">
                <Download /> Tải APK
              </div>
              <small>Phiên bản {version}</small>
            </>,
            <>
              <div className="barLine">
                <Search /> Tìm tệp
              </div>
              <div className="paper point">
                <FileDown />
                <div>SSI-Training-{version}-android.apk</div>
              </div>
              <div className="mockRow" />
            </>,
            <div className="popupMock">
              {titlebar}
              <p>Cài đặt ứng dụng này?</p>
              <div className="sim point">Cài đặt</div>
            </div>,
          ][step]
        }
      </div>
    </div>
  );
}

function Guide({ version, back }: { version: string; back: () => void }) {
  const [device, setDevice] = useState<Device>('android');
  const [step, setStep] = useState(0);
  const [qr, setQr] = useState(false);
  const android = device === 'android';
  const file = android ? androidDownload(version) : windowsDownload;
  const guide = android
    ? {
        steps: [
          ['Tải tệp APK', 'Chọn “Tải APK” trên điện thoại Android. Trên máy tính, bạn có thể quét mã QR.'],
          ['Mở tệp vừa tải', 'Vào Tệp → Tải xuống. Chọn ' + file.name + '.'],
          [
            'Cài đặt và đăng nhập',
            'Chọn Cài đặt hoặc Cập nhật. Mở SSI Training và đăng nhập bằng tài khoản hiện có.',
          ],
        ],
        meta: 'Bản thử nghiệm ' + version,
        action: 'Tải APK cho Android',
      }
    : {
        steps: [
          ['Tải ứng dụng Windows', 'Tải tệp ' + file.name + ' về máy tính Windows 64 bit.'],
          [
            'Cài đặt SSI Training',
            'Mở tệp trong thư mục Tải xuống và chọn Cài đặt. Ứng dụng cần Microsoft Edge WebView2 Runtime.',
          ],
          [
            'Đăng nhập',
            'Mở SSI Training từ màn hình nền hoặc menu Start. Dùng tài khoản hiện có để truy cập dữ liệu trên hệ thống.',
          ],
        ],
        meta: 'Windows 10/11 · x64 · Bộ cài chưa ký số',
        action: 'Tải cho Windows',
      };
  function go(i: number) {
    setStep(i);
    setQr(false);
  }
  function select(id: Device) {
    setDevice(id);
    go(0);
  }
  return (
    <section className="install-guide">
      <div className="guideHead">
        <button className="back plain" aria-label="Quay lại gợi ý" onClick={back}>
          <ArrowLeft />
        </button>
        <div>
          <h2 tabIndex={-1} id="install-title">
            Hướng dẫn cài đặt
          </h2>
          <small>Chọn thiết bị bạn muốn sử dụng SSI Training.</small>
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="Chọn thiết bị">
        {devices.map(({ id, label, Icon }, i) => (
          <button
            key={id}
            role="tab"
            id={'install-' + id}
            aria-controls="install-panel"
            aria-selected={device === id}
            tabIndex={device === id ? 0 : -1}
            onClick={() => select(id)}
            onKeyDown={(e) => {
              const n = devices.length;
              const next = (
                { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 } as Record<
                  string,
                  number
                >
              )[e.key];
              if (next === undefined) return;
              e.preventDefault();
              select(devices[next].id);
              document.getElementById('install-' + devices[next].id)?.focus();
            }}
          >
            <Icon />
            {label}
          </button>
        ))}
      </div>
      <div className="install-panel" id="install-panel" role="tabpanel" aria-labelledby={'install-' + device}>
        <div className="install-preview">
          <div className="install-art" aria-hidden="true">
            {qr ? (
              <div className="qrImage">
                <img alt="" src="/icons/install-android.png" />
                Quét mã để mở trang tải APK
              </div>
            ) : (
              <Illustration key={device + step} device={device} step={step} version={version} />
            )}
          </div>
          <div className="pager">
            <button
              className="prev plain"
              aria-label="Bước trước"
              disabled={!qr && step === 0}
              onClick={() => go(qr ? step : step - 1)}
            >
              <ChevronLeft />
            </button>
            <span aria-live="polite">{qr ? 'Mã QR' : `Bước ${step + 1} / 3`}</span>
            <button
              className="next plain"
              disabled={!qr && step === 2}
              aria-label="Bước tiếp theo"
              onClick={() => go(qr ? step : step + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
        <div className="actions">
          <div className="install-steps">
            {guide.steps.map(([heading, description], i) => (
              <button key={heading} className="step" aria-pressed={!qr && step === i} onClick={() => go(i)}>
                <span className="num">{i + 1}</span>
                <span>
                  <b>{heading}</b>
                  <small>{description}</small>
                </span>
              </button>
            ))}
          </div>
          <div className="links">
            <div className="ctaRow">
              <a className="primary" href={file.url} download={file.name}>
                <Download />
                {guide.action}
                {file.size && <span className="file-size">{file.size}</span>}
              </a>
              {device !== 'desktop' && (
                <button
                  className="install-qr"
                  aria-pressed={qr}
                  aria-label={qr ? 'Trở lại hình hướng dẫn' : 'Hiện mã QR trên màn hình'}
                  title={qr ? 'Trở lại hình hướng dẫn' : 'Quét mã bằng điện thoại'}
                  onClick={() => setQr(!qr)}
                >
                  <QrCode />
                </button>
              )}
            </div>
            <div className="install-meta">{guide.meta}</div>
          </div>
        </div>
      </div>
      {file.backup && (
        <footer>
          <div className="backup">
            <CircleHelp />
            <span>
              Không tải được?{' '}
              <a href={file.backup} download={file.name}>
                <Download /> Tải dự phòng {android ? '.apk' : '.exe'}
              </a>
            </span>
          </div>
          <small>{android ? 'Android · APK' : 'Windows · EXE'}</small>
        </footer>
      )}
    </section>
  );
}

export function InstallDialog({
  invite,
  version,
  onClose,
}: {
  invite: boolean;
  version: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [intro, setIntro] = useState(invite);
  const [closing, setClosing] = useState(false);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const installed = () => setClosing(true);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('appinstalled', installed);
      dialog.close();
    };
  }, []);
  useLayoutEffect(() => {
    ref.current!.scrollTop = 0;
    ref.current!.querySelector('h2')?.focus({ preventScroll: true });
  }, [intro]);
  useLayoutEffect(() => {
    if (!closing) return;
    const timer = setTimeout(onClose, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 175);
    return () => clearTimeout(timer);
  }, [closing, onClose]);
  const close = () => setClosing(true);
  return createPortal(
    <dialog
      role="dialog"
      ref={ref}
      className={'ssi-installer' + (intro ? '' : ' wide') + (closing ? ' closing' : '')}
      aria-labelledby="install-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="surface">
        <button
          className="close plain"
          aria-label={intro ? 'Đóng gợi ý cài đặt' : 'Đóng cửa sổ'}
          onClick={close}
        >
          <X />
        </button>
        {intro ? (
          <section>
            <div className="hero" aria-hidden="true">
              <div className="halo" />
              <div className="halo small" />
              <div className="ornament one">
                <Sparkle />
              </div>
              <div className="ornament two">
                <Sparkle />
              </div>
              <div className="device heroPhone">
                {phoneTop}
                {titlebar}
                <div className="miniTitle">Tiến độ học tập</div>
                <div className="miniCard">
                  <div className="donut">68%</div>
                  <div className="skeleton" />
                </div>
                <div className="miniCard">
                  <BookOpen />
                  <div className="skeleton" />
                </div>
              </div>
              <div className="fly left">
                <GraduationCap />
              </div>
              <div className="fly right">
                <CloudDownload />
              </div>
            </div>
            <div className="pitch">
              <h2 tabIndex={-1} id="install-title">
                Cài SSI Training trên thiết bị
              </h2>
              <p>Tải ứng dụng cho điện thoại Android hoặc máy tính Windows để truy cập SSI Training.</p>
              <button className="primary" onClick={() => setIntro(false)}>
                <Download /> Tải ứng dụng
              </button>
              <button className="later" onClick={close}>
                Để sau
              </button>
            </div>
          </section>
        ) : (
          <Guide version={version} back={() => setIntro(true)} />
        )}
      </div>
    </dialog>,
    document.body,
  );
}
