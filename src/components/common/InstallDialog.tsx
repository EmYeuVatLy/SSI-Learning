import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CloudDownload,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FolderDown,
  GraduationCap,
  LockKeyhole,
  Monitor,
  MonitorDown,
  QrCode,
  RotateCw,
  Search,
  Share,
  Smartphone,
  Sparkle,
  SquarePlus,
  Star,
  TabletSmartphone,
  Wifi,
  X,
} from 'lucide-react';
import { apkUrl, releasePage } from '../../../shared/mobile-release';
import './InstallDialog.css';

const site = 'https://ssi-learning-portal.vercel.app/login';
const external = { target: '_blank', rel: 'noopener noreferrer' };
const devices = [
  { id: 'android', label: 'Android', Icon: Smartphone },
  { id: 'ios', label: 'iPhone / iPad', Icon: TabletSmartphone },
  { id: 'desktop', label: 'Máy tính', Icon: Monitor },
] as const;
type Device = (typeof devices)[number]['id'];
export const isAppleMobile = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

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
          <i />
          <i />
          <i />
          <div>{new URL(site).host}</div>
          <span className={step === 1 ? 'point' : ''}>
            <MonitorDown />
          </span>
        </div>
        <div className="artMain">
          {
            [
              <>
                {brand}
                <div className="sim">Đăng nhập</div>
              </>,
              <>
                {titlebar}
                <div className="barLine point">
                  <MonitorDown /> Cài đặt SSI Training
                </div>
                <div className="barLine">
                  <Share /> Chia sẻ
                </div>
              </>,
              <>
                <strong>Cài đặt ứng dụng?</strong>
                {titlebar}
                <div className="sim point">
                  <Check /> Cài đặt
                </div>
              </>,
            ][step]
          }
        </div>
      </div>
    );
  return (
    <div className="device">
      {phoneTop}
      {device === 'android' && step === 0 && titlebar}
      {device === 'android' && step === 1 && (
        <div className="miniHead">
          <FolderDown /> Tải xuống
        </div>
      )}
      <div className="artMain">
        {device === 'android'
          ? [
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
          : [
              <>
                {brand}
                <div className="sim">Đăng nhập</div>
                <div className="barLine point">
                  <LockKeyhole /> SSI Training <RotateCw />
                </div>
              </>,
              <>
                {logo}
                <strong>SSI Training</strong>
                <div className="paper">
                  <BookOpen /> Khóa học
                </div>
                <div className="paper">
                  <CalendarDays /> Lịch học
                </div>
                <div className="barLine point">
                  <Share /> Chia sẻ
                </div>
              </>,
              <div className="popupMock">
                {titlebar}
                <div className="barLine">
                  <Copy /> Sao chép
                </div>
                <div className="barLine point">
                  <SquarePlus /> Thêm vào Màn hình chính
                </div>
                <div className="barLine">
                  <Star /> Dấu trang
                </div>
              </div>,
            ][step]}
      </div>
    </div>
  );
}

function Guide({ version, install, back }: { version: string; install?: () => void; back: () => void }) {
  const [device, setDevice] = useState<Device>(isAppleMobile() ? 'ios' : 'android');
  const [step, setStep] = useState(0);
  const [qr, setQr] = useState(false);
  const android = device === 'android';
  const guide = {
    android: {
      steps: [
        ['Tải tệp cài đặt', 'Chọn “Tải APK” trên điện thoại. Trên máy tính, hãy mở mã QR cạnh nút tải.'],
        ['Mở tệp vừa tải', `Vào Tệp → Tải xuống. Chọn SSI-Training-${version}-android.apk.`],
        ['Cài đặt và đăng nhập', 'Chọn Cài đặt hoặc Cập nhật. Mở SSI Training và dùng tài khoản hiện có.'],
      ],
      meta: 'Bản thử nghiệm ' + version + (version === '0.3.24' ? ' · 8,26 MB' : ''),
      fallback: 'Không tải được?',
      backup: 'Tải dự phòng trên GitHub',
      href: releasePage(version),
    },
    ios: {
      steps: [
        [
          'Mở SSI Training bằng Safari',
          'Trên iPhone hoặc iPad, vào trang đăng nhập của SSI Training trong Safari.',
        ],
        ['Chọn Chia sẻ', 'Nhấn biểu tượng chia sẻ hoặc mở menu ••• rồi chọn Chia sẻ.'],
        [
          'Thêm vào Màn hình chính',
          'Chọn Thêm vào Màn hình chính, bật Mở dưới dạng ứng dụng web nếu có, rồi nhấn Thêm.',
        ],
      ],
      meta: 'Mở từ màn hình chính để bật thông báo trên iOS 16.4 trở lên.',
      fallback: 'Thiếu tùy chọn?',
      backup: 'Hướng dẫn của Apple',
      href: 'https://support.apple.com/vi-vn/guide/iphone/iphea86e5236/ios',
    },
    desktop: {
      steps: [
        ['Mở trang SSI Training', 'Mở trang đăng nhập chính thức trong Google Chrome trên máy tính.'],
        [
          'Chọn biểu tượng cài đặt',
          'Ở cuối thanh địa chỉ, chọn Cài đặt. Hoặc vào ⋮ → Truyền, lưu và chia sẻ → Cài đặt trang dưới dạng ứng dụng.',
        ],
        ['Xác nhận cài đặt', 'Chọn Cài đặt rồi mở SSI Training từ danh sách ứng dụng trên máy tính.'],
      ],
      meta: 'Cài bản web từ Google Chrome trên máy tính.',
      fallback: 'Không thấy nút cài?',
      backup: 'Hướng dẫn Chrome',
      href: 'https://support.google.com/chrome/answer/9658361?hl=vi&co=GENIE.Platform%3DDesktop',
    },
  }[device];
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
                <img alt="" src={android ? '/icons/install-android.png' : '/icons/install-web.png'} />
                Quét mã để mở {android ? 'trang tải APK' : 'SSI Training'}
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
              <a className="primary" {...external} href={android ? apkUrl(version)! : site}>
                {android ? (
                  <>
                    <Download />
                    Tải APK cho Android
                  </>
                ) : (
                  <>
                    <ExternalLink />
                    Mở SSI Training
                  </>
                )}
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
            {install && device !== 'ios' && (
              <button className="web-install" onClick={install}>
                Cài bản web trên thiết bị
              </button>
            )}
          </div>
        </div>
      </div>
      <footer>
        <div className="backup">
          <CircleHelp />
          <span>
            {guide.fallback}{' '}
            <a {...external} href={guide.href}>
              {guide.backup}
              <ArrowUpRight />
            </a>
          </span>
        </div>
        {android && (
          <a href={site} {...external}>
            Dùng bản web <ArrowUpRight />
          </a>
        )}
      </footer>
    </section>
  );
}

export function InstallDialog({
  invite,
  version,
  install,
  onClose,
}: {
  invite: boolean;
  version: string;
  install?: () => void;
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
              <p>Truy cập nhanh khóa học, xem lịch và theo dõi tiến độ ngay từ màn hình chính.</p>
              <button className="primary" onClick={() => setIntro(false)}>
                <Download /> Tải ứng dụng
              </button>
              <button className="later" onClick={close}>
                Để sau
              </button>
            </div>
          </section>
        ) : (
          <Guide version={version} install={install} back={() => setIntro(true)} />
        )}
      </div>
    </dialog>,
    document.body,
  );
}
