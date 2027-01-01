import { useState } from 'react';
import { Bell, CalendarDays, Check, Clock, ListChecks, X } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import type { AppNotification, InboxState } from '../../types/lms';
import { upcomingHolidays } from '../../utils/holidays';
import './NotificationPanel.css';

type Notice = AppNotification & { folder: InboxState };
interface Props {
  settings?: React.ReactNode;
  notices: Notice[];
  unreadCount: number;
  today: string;
  onOpen: (notice: AppNotification) => void;
  onClose: () => void;
  onMarkAll: () => void;
  run: (fn: () => Promise<unknown>, message?: string) => Promise<boolean>;
}

const folders = { active: 'Hộp thư', archive: 'Lưu trữ', trash: 'Thùng rác' };
const filters = { all: 'Tất cả', unread: 'Chưa đọc', action: 'Cần xử lý' };

function needsAction(n: Notice) {
  if (n.requiresAction !== undefined) return n.requiresAction;
  return /:pending$/.test(n.eventKey ?? '')
    || /chờ (duyệt|xác nhận)|gửi duyệt|yêu cầu xác nhận|sắp đến hạn|cần (xử lý|nộp|hoàn thành)/i.test(n.title);
}

function noticeIcon(n: Notice) {
  if (/chấm công|vào ca|kết thúc ca|bắt đầu ca|đi làm/i.test(n.title)) return Clock;
  if (/nhật ký|bài tập|kpi/i.test(n.title)) return ListChecks;
  if (/kiểm tra|bài thi|kết quả/i.test(n.title)) return Check;
  if (/buổi|lịch|đào tạo/i.test(n.title)) return CalendarDays;
  return Bell;
}

function displayTime(value: string, today: string) {
  const yesterday = new Date(Date.parse(today) - 86400000);
  const dateLabel = (date: string) => date.split('-').reverse().join('/');
  const [day, time] = value.split(' ');
  if (day === dateLabel(today)) return 'Hôm nay · ' + time;
  if (Number.isFinite(+yesterday) && day === dateLabel(yesterday.toISOString().slice(0, 10))) return 'Hôm qua · ' + time;
  return value;
}

export function NotificationPanel({ settings, notices, unreadCount, today, onOpen, onClose, onMarkAll, run }: Props) {
  const [folder, setFolder] = useState<InboxState>('active');
  const [filter, setFilter] = useState<keyof typeof filters>('all');
  const [confirmId, setConfirmId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const rows = notices.filter(n => n.folder === folder &&
    (filter === 'all' || (filter === 'unread' ? !n.read : needsAction(n))));
  const reminders = folder === 'active' && filter === 'all' ? upcomingHolidays(today) : [];

  async function update(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      if (await run(fn)) setConfirmId(undefined);
    } finally {
      setBusy(false);
    }
  }

  function move(id: string, next: InboxState) {
    return update(() => apiClient.setInboxState('notification', id, next));
  }

  return (
    <section id="ssi-notifications" className="ssi-notices" aria-label="Thông báo">
      <div className="sn-head">
        <div><h2>Thông báo</h2><span aria-live="polite">{unreadCount} chưa đọc</span></div>
        <button type="button" className="sn-mark" disabled={busy || !unreadCount} onClick={onMarkAll}>Đánh dấu tất cả đã đọc</button>
        <button type="button" className="sn-close" aria-label="Đóng thông báo" onClick={onClose}><X size={20}/></button>
      </div>
      <div className="sn-tabs" role="group" aria-label="Thư mục thông báo">
        {(Object.keys(folders) as InboxState[]).map(key => (
          <button type="button" key={key} aria-pressed={folder === key}
            onClick={() => { setFolder(key); setFilter('all'); setConfirmId(undefined); }}>{folders[key]}</button>
        ))}
      </div>
      {folder === 'active' && (
        <div className="sn-tabs" role="group" aria-label="Lọc thông báo">
          {(Object.keys(filters) as (keyof typeof filters)[]).map(key => (
            <button type="button" key={key} aria-pressed={filter === key}
              onClick={() => { setFilter(key); setConfirmId(undefined); }}>{filters[key]}</button>
          ))}
        </div>
      )}
      <div className="sn-list" key={folder + filter}>
        {settings}
        {reminders.map(h => (
          <div className="sn-row" key={h.id}>
            <span className="sn-icon"><CalendarDays size={17}/></span>
            <div><strong>Sắp đến {h.title}</strong><p>Từ {h.startsOn.split('-').reverse().join('/')} · Xem lịch nghỉ của đơn vị.</p></div>
          </div>
        ))}
        {!rows.length && !reminders.length && (
          <div className="sn-empty" role="status">
            <span><X size={22} strokeWidth={1.7} aria-hidden="true"/></span>
            <strong>Không có thông báo</strong>
          </div>
        )}
        {rows.map(n => {
          const Icon = noticeIcon(n);
          return (
            <article key={n.id} className="sn-row" data-unread={!n.read}>
              <span className="sn-icon"><Icon size={17} aria-hidden="true"/></span>
              <div className="sn-body">
                <button type="button" className="sn-content" onClick={() => onOpen(n)}>
                  <strong>{n.title}</strong>
                  <span>{n.detail.replace(/\s*\(giờ (Việt Nam|VN)\)/gi, '')}</span>
                  <span>{displayTime(n.createdAt, today)}</span>
                </button>
                <div className="sn-actions">
                  {folder !== 'active' ? (
                    <button type="button" disabled={busy} onClick={() => move(n.id, 'active')}>Khôi phục</button>
                  ) : confirmId === n.id ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => setConfirmId(undefined)}>Hủy</button>
                      <button type="button" className="sn-danger" disabled={busy} onClick={() => move(n.id, 'trash')}>Chuyển vào thùng rác</button>
                    </>
                  ) : (
                    <>
                      <button type="button" disabled={busy} onClick={() => update(() => apiClient.markNotificationRead(n.id, !n.read))}>{n.read ? 'Đánh dấu chưa đọc' : 'Đánh dấu đã đọc'}</button>
                      <button type="button" disabled={busy} onClick={() => move(n.id, 'archive')}>Lưu trữ</button>
                      <button type="button" className="sn-danger" disabled={busy} onClick={() => setConfirmId(n.id)}>Xóa</button>
                    </>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
