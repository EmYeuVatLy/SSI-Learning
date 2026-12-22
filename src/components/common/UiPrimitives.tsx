import React, { useEffect,useRef } from 'react';
import {hasDirtyForm,clearDirtyForm} from '../../services/activity';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit3,
  EyeOff,
  FileWarning,
  X,
  XCircle,
} from 'lucide-react';
const dialogStack:HTMLElement[]=[];let pageOverflowBeforeDialogs='';

export const Panel: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ children, className = '',...props }) => (
  <div
    {...props}
    className={`ssi-panel bg-white border border-[#E4E8F0] rounded-2xl shadow-[0_1px_2px_rgba(36,51,75,0.04)] ${className}`}
  >
    {children}
  </div>
);

export type SemanticTone = 'success' | 'warning' | 'danger' | 'neutral' | 'accent' | 'navy';

export const StatusTag: React.FC<{
  label: string;
  tone?: SemanticTone;
}> = ({ label, tone = 'neutral' }) => {
  const styles: Record<SemanticTone, string> = {
    success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    warning: 'bg-amber-50 text-amber-800 border-amber-200',
    danger: 'bg-rose-50 text-rose-800 border-rose-200',
    accent: 'bg-[#FDF2F4] text-[#B91335] border-[#F8CBD4]',
    navy: 'bg-slate-100 text-[#24334B] border-slate-200',
    neutral: 'bg-[#F5F6FA] text-[#5B6B84] border-[#E4E8F0]',
  };

  const renderIcon = () => {
    switch (tone) {
      case 'success':
        return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
      case 'warning':
        return <Clock className="w-3.5 h-3.5 shrink-0" />;
      case 'danger':
        return <XCircle className="w-3.5 h-3.5 shrink-0" />;
      case 'accent':
        return <AlertCircle className="w-3.5 h-3.5 shrink-0" />;
      case 'navy':
        return <Edit3 className="w-3.5 h-3.5 shrink-0" />;
      default:
        return <EyeOff className="w-3.5 h-3.5 shrink-0" />;
    }
  };

  return (
    <span
      data-tone={tone}
      className={`v4-status-tag inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-xs font-medium whitespace-nowrap shrink-0 ${styles[tone]}`}
    >
      {renderIcon()}
      <span>{label}</span>
    </span>
  );
};

export function mapWorkflowTone(status: string): SemanticTone {
  switch (status) {
    case 'Đã duyệt':
    case 'Đã xác nhận':
    case 'Đã chấm':
    case 'Hoàn thành':
    case 'Đúng giờ':
    case 'Đang mở':
    case 'Đang diễn ra':
    case 'Đang áp dụng':
    case 'Đang tham gia':
    case 'Đạt':
      return 'success';
    case 'Chờ duyệt':
    case 'Đã gửi':
    case 'Chờ xử lý':
    case 'Hiệu lực tương lai':
    case 'Cần cải thiện':
      return 'warning';
    case 'Yêu cầu sửa':
    case 'Yêu cầu nộp lại':
    case 'Từ chối':
    case 'Trễ':
    case 'Tạm dừng':
    case 'Rút khỏi đợt':
    case 'Cần hỗ trợ':
      return 'danger';
    case 'Mở lại':
    case 'Hết giờ tự chốt':
      return 'accent';
    case 'Nháp':
    case 'Chưa chấm':
    case 'Chưa nộp':
    case 'Chưa bấm':
    case 'Đang ẩn':
    case 'Đã lưu trữ':
    case 'Thiếu dữ liệu':
    default:
      return 'neutral';
  }
}

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  fullPage?: boolean;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidth = 'max-w-2xl', fullPage=false, children }) => {
  const dialogRef=useRef<HTMLDivElement>(null),closeRef=useRef(onClose);
  const requestClose=()=>{const element=dialogRef.current;if(element&&hasDirtyForm(element)){if(!window.confirm('Có nội dung chưa lưu. Đóng và bỏ phần chưa lưu?'))return;clearDirtyForm(element);}onClose();};closeRef.current=requestClose;
  useEffect(() => {
    if (!open) return;
    const previous=document.activeElement as HTMLElement|null,element=dialogRef.current;
    if(!element)return;
    if(!dialogStack.length)pageOverflowBeforeDialogs=document.body.style.overflow;
    dialogStack.push(element);
    document.body.style.overflow='hidden';
    const focusable=()=>Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')||[]).filter(e=>e.getClientRects().length);
    (dialogRef.current?.querySelector<HTMLElement>('input:not(:disabled),textarea:not(:disabled),select:not(:disabled)')||focusable()[0]||dialogRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if(dialogStack.at(-1)!==element)return;
      if (e.key === 'Escape'){e.stopPropagation();closeRef.current();}
      if(e.key==='Tab') {const items=focusable(),first=items[0],last=items.at(-1);if(!first){e.preventDefault();return;}if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
    };
    window.addEventListener('keydown', onKey);
    return () => {window.removeEventListener('keydown', onKey);const index=dialogStack.indexOf(element);if(index>=0)dialogStack.splice(index,1);document.body.style.overflow=dialogStack.length?'hidden':pageOverflowBeforeDialogs;if(previous?.isConnected&&(!dialogStack.length||dialogStack.at(-1)?.contains(previous)))previous.focus();};
  }, [open]);

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      data-full-page={fullPage||undefined}
      className="ssi-dialog fixed inset-0 z-50 flex items-center justify-center bg-[#24334B]/45 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} bg-white border border-[#E4E8F0] rounded-2xl shadow-xl max-h-[90vh] flex flex-col overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E4E8F0]">
          <div>
            <h2 className="text-lg font-semibold text-[#24334B]">{title}</h2>
            {subtitle && <p className="text-xs text-[#5B6B84] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={requestClose}
            className="p-1.5 rounded-lg text-[#5B6B84] hover:text-[#24334B] hover:bg-[#F5F6FA] transition-colors"
            aria-label="Đóng cửa sổ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}> = ({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Xác nhận thực hiện',
  danger = false,
}) => (
  <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
    <p className="text-sm text-[#24334B] leading-relaxed">{message}</p>
    <div className="mt-6 flex items-center justify-end gap-2.5">
      <button
        type="button"
        onClick={onClose}
        className="px-4 py-2 text-sm font-medium rounded-xl border border-[#E4E8F0] text-[#24334B] hover:bg-[#F5F6FA] whitespace-nowrap"
      >
        Hủy bỏ
      </button>
      <button
        type="button"
        onClick={() => {
          onConfirm();
          onClose();
        }}
        className={`px-4 py-2 text-sm font-medium rounded-xl text-white whitespace-nowrap transition-colors ${
          danger ? 'bg-[#D7193F] hover:bg-[#B91335]' : 'bg-[#24334B] hover:bg-[#1A2538]'
        }`}
      >
        {confirmLabel}
      </button>
    </div>
  </Modal>
);

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="py-12 px-6 text-center border border-dashed border-[#D6DCE8] rounded-xl bg-[#FAFBFD]">
    <FileWarning className="w-9 h-9 text-[#8D9BB0] mx-auto mb-3" />
    <h3 className="text-base font-semibold text-[#24334B]">{title}</h3>
    <p className="text-sm text-[#5B6B84] mt-1 max-w-md mx-auto">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 px-4 py-2 text-sm font-medium rounded-xl bg-[#D7193F] text-white hover:bg-[#B91335] transition-colors"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const SkeletonRows: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="space-y-2.5 animate-pulse" aria-hidden="true">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-11 rounded-xl bg-[#EEF1F6]" />
    ))}
  </div>
);

export const ToastBanner: React.FC<{
  toast: { type: 'success' | 'error' | 'info'; message: string;position?:'left'|'right' } | null;
  onDismiss: () => void;
}> = ({ toast, onDismiss }) => {
  if (!toast) return null;
  const tone =
    toast.type === 'success'
      ? 'bg-emerald-900 text-white border-emerald-700'
      : toast.type === 'error'
        ? 'bg-[#B91335] text-white border-[#D7193F]'
        : 'bg-[#24334B] text-white border-[#344663]';

  return (
    <div
      className={`fixed top-5 ${toast.position==='left'?'left-5':'right-5'} z-[100] max-w-md flex items-start gap-3 px-4 py-3 rounded-xl border shadow-lg text-sm toast-enter ${tone}`}
      role={toast.type==='error'?'alert':'status'}
      aria-live={toast.type==='error'?'assertive':'polite'}
    >
      {toast.type==='success'?<CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true"/>:toast.type==='error'?<XCircle className="w-5 h-5 shrink-0" aria-hidden="true"/>:<AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true"/>}
      <span className="flex-1 leading-snug">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="opacity-80 hover:opacity-100 p-0.5"
        aria-label="Đóng thông báo"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
