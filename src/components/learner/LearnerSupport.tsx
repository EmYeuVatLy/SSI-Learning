import { SupportTicketThread } from '../common/SupportTicketThread';
import React, { useState } from 'react';
import { PageHeader } from '../v4/Primitives';
import { BookOpen, ChartLine, CircleHelp, Clock, MessageSquareText, Plus, Search, ShieldCheck, UserRound } from 'lucide-react';
import { LmsStoreState, SupportTicket, UserProfile } from '../../types/lms';
import { formatVnDateTime } from '../../utils/lmsHelpers';
import { Panel, StatusTag, Modal } from '../common/UiPrimitives';

interface LearnerSupportProps {
  state: LmsStoreState;
  actor: UserProfile;
  onCreateTicket: (category: string, subject: string, message: string) => Promise<boolean>;
}

const FAQS = [
  { id: 'clock-in', group: 'attendance', q: 'Vì sao bắt đầu ca nhưng vẫn chờ duyệt?',
    a: 'Giờ vào và ra ca do bạn tự khai. Công chính thức chỉ được tính sau khi Quản trị hoặc Mentor xác nhận.' },
  { id: 'clock-out', group: 'attendance', q: 'Tôi quên bấm kết thúc ca, phải làm gì?',
    a: 'Vào Chấm công, mở lịch sử, chọn ngày cần sửa và gửi đề nghị điều chỉnh kèm lý do.' },
  { id: 'grades', group: 'learning', q: 'Tại sao chưa có điểm tổng kết?',
    a: 'Các điểm đang ẩn hoặc chưa chấm không được tính vào điểm tạm tính. Bạn có thể kiểm tra trạng thái từng bài trong Kết quả học tập.' },
  { id: 'schedule', group: 'learning', q: 'Tôi xem lịch đào tạo và hạn nộp ở đâu?',
    a: 'Mở Lịch học. Chọn một sự kiện để kiểm tra thời gian, học phần và hoạt động liên quan.' },
  { id: 'kpi', group: 'kpi', q: 'Khi nào KPI thực hành được công bố?',
    a: 'Nhật ký cần được duyệt và KPI được công bố theo quy trình của bộ phận đào tạo. Trạng thái có thể xem tại Dashboard hiệu suất.' },
  { id: 'account', group: 'account', q: 'Tôi gặp vấn đề đăng nhập Google Workspace?',
    a: 'Kiểm tra email được cấp. Nếu tài khoản vẫn không truy cập được, gửi yêu cầu hỗ trợ cho bộ phận đào tạo.' },
] as const;

const GROUPS = [
  ['attendance', 'Chấm công & lịch', Clock],
  ['learning', 'Học tập', BookOpen],
  ['kpi', 'KPI & Mentor', ChartLine],
  ['account', 'Tài khoản', UserRound],
] as const;
const TICKET_FILTERS = [['all', 'Tất cả'], ['open', 'Đang mở'], ['done', 'Đã giải quyết']] as const;
const isResolved = (ticket: SupportTicket) => ticket.status === 'Đã giải quyết' || ticket.status === 'Đã đóng';
const displayTicketStatus = (ticket: SupportTicket) => isResolved(ticket) ? 'Đã giải quyết' : ticket.status;
const displayTicketId = (id: string) => id.length > 16 ? id.slice(0, 8) + '…' : id;
// The workspace mapper already returns a Vietnamese date/time label.
const displayTicketDateTime = (value: string) => /^\d{2}\/\d{2}\/\d{4}(?: |$)/.test(value) ? value : formatVnDateTime(value);
const displayTicketDate = (value: string) => displayTicketDateTime(value).split(' ')[0];
const ticketSortKey = (value: string) => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})(.*)$/.exec(displayTicketDateTime(value));
  return match ? match[3]+'-'+match[2]+'-'+match[1]+match[4] : value;
};

export const LearnerSupport: React.FC<LearnerSupportProps> = ({ state, actor, onCreateTicket }) => {
  const [category, setCategory] = useState('Chấm công & Lịch học');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [faqQuery, setFaqQuery] = useState('');
  const [faqCategory, setFaqCategory] = useState<string>('all');
  const [collapsedFaqs, setCollapsedFaqs] = useState<Set<string>>(() => new Set());
  const [ticketFilter, setTicketFilter] = useState<string>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  const visibleFaqs = FAQS.filter(item =>
    (faqCategory === 'all' || item.group === faqCategory) &&
    (item.q + ' ' + item.a).toLocaleLowerCase('vi').includes(faqQuery.trim().toLocaleLowerCase('vi')));
  const myTickets = state.supportTickets.filter(ticket => ticket.userId === actor.id)
    .sort((a, b) => ticketSortKey(b.createdAt).localeCompare(ticketSortKey(a.createdAt)));
  const doneCount = myTickets.filter(isResolved).length;
  const tickets = myTickets.filter(ticket => ticketFilter === 'all' || (ticketFilter === 'done' ? isResolved(ticket) : !isResolved(ticket)));
  const selectedTicket = myTickets.find(ticket => ticket.id === selectedTicketId);

  const handleSubmit = async () => {
    if (subject.trim().length < 3 || message.trim().length < 5 || submitting) return;
    setSubmitting(true);
    try {
      const saved = await onCreateTicket(category, subject.trim(), message.trim());
      if (!saved) return;
      setSubject('');
      setMessage('');
      setFormOpen(false);
      setTicketFilter('all');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="v4-page-stack v4-support">
      <PageHeader title="Trung tâm hỗ trợ" actions={
        <button type="button" className="v4-btn primary v4-support-primary" onClick={() => setFormOpen(true)}>
          <Plus size={17} aria-hidden="true" /> Tạo yêu cầu
        </button>
      } />

      <div className="v4-strict-grid4 v4-support-categories" aria-label="Chủ đề hỗ trợ">
        {GROUPS.map(([id, label, Icon]) => (
          <button key={id} type="button" className="v4-strict-category" aria-pressed={faqCategory === id} onClick={() => setFaqCategory(id)}>
            <i><Icon size={18} strokeWidth={1.8} aria-hidden="true" /></i><strong>{label}</strong>
          </button>
        ))}
      </div>

      <div className="v4-grid-main v4-support-main">
        <Panel className="v4-card v4-support-faq-panel">
          <div className="v4-card-head">
            <h2>Câu hỏi thường gặp</h2>
            <button className="v4-link" type="button" onClick={() => { setFaqCategory('all'); setFaqQuery(''); }}>Tất cả</button>
          </div>
          <div className="v4-support-search">
            <Search size={17} strokeWidth={1.8} aria-hidden="true" />
            <input type="search" aria-label="Tìm câu hỏi hỗ trợ" placeholder="Tìm câu hỏi hoặc hướng dẫn"
              value={faqQuery} onChange={event => setFaqQuery(event.target.value)} />
          </div>
          <div className="v4-support-faq-list">
            {visibleFaqs.map(item => (
              <details key={item.id} className="ssi-v4-faq v4-support-faq" open={!collapsedFaqs.has(item.id)}
                onToggle={event => {
                  const isOpen = event.currentTarget.open;
                  setCollapsedFaqs(previous => {
                    if (previous.has(item.id) === !isOpen) return previous;
                    const next = new Set(previous);
                    if (isOpen) next.delete(item.id); else next.add(item.id);
                    return next;
                  });
                }}>
                <summary>{item.q}</summary><p>{item.a}</p>
              </details>
            ))}
            {!visibleFaqs.length && <p role="status" className="v4-support-empty">Không tìm thấy câu hỏi phù hợp.</p>}
          </div>
        </Panel>

        <Panel className="v4-card v4-support-tickets-panel">
          <div className="v4-card-head">
            <h2>Yêu cầu của tôi</h2>
            <button type="button" className="v4-btn v4-support-new" onClick={() => setFormOpen(true)}><Plus size={16} aria-hidden="true" /> Yêu cầu mới</button>
          </div>
          <div className="v4-support-counts">
            <StatusTag label={(myTickets.length - doneCount) + ' đang mở'} tone="warning" />
            <StatusTag label={doneCount + ' đã giải quyết'} tone="success" />
          </div>
          <div className="v4-support-filters" role="group" aria-label="Lọc yêu cầu hỗ trợ">
            {TICKET_FILTERS.map(([key, label]) => (
              <button type="button" key={key} aria-pressed={ticketFilter === key} onClick={() => setTicketFilter(key)}>{label}</button>
            ))}
          </div>
          <div className="v4-support-ticket-list ssi-table-change" key={ticketFilter}>
            {tickets.length ? tickets.map(ticket => (
              <button type="button" key={ticket.id} className="v4-support-ticket" onClick={() => setSelectedTicketId(ticket.id)}>
                <i><MessageSquareText size={18} strokeWidth={1.8} aria-hidden="true" /></i>
                <span className="v4-support-ticket-text">
                  <strong>{ticket.subject}</strong>
                  <small title={ticket.id}>{displayTicketId(ticket.id)} · {displayTicketDate(ticket.createdAt)}</small>
                </span>
                <StatusTag label={displayTicketStatus(ticket)} tone={isResolved(ticket) ? 'success' : 'warning'} />
              </button>
            )) : <div className="v4-support-empty"><CircleHelp size={24} aria-hidden="true" /><strong>Không có yêu cầu</strong></div>}
          </div>
        </Panel>
      </div>

      <Panel className="v4-card v4-support-contact">
        <div className="v4-card-head"><h2>Liên hệ bộ phận Đào tạo</h2></div>
        <div className="v4-support-contact-row">
          <div><h3>Hỗ trợ học viên</h3><p><ShieldCheck size={16} strokeWidth={1.8} aria-hidden="true" /> Yêu cầu được gửi riêng đến bộ phận phụ trách.</p></div>
          <button type="button" className="v4-btn primary v4-support-primary" onClick={() => setFormOpen(true)}>
            <MessageSquareText size={17} strokeWidth={1.8} aria-hidden="true" /> Gửi yêu cầu
          </button>
        </div>
      </Panel>

      <Modal open={!!selectedTicket} onClose={() => setSelectedTicketId(null)} title="Chi tiết yêu cầu hỗ trợ" maxWidth="max-w-lg">
        {selectedTicket && <SupportTicketThread key={selectedTicket.id} ticket={selectedTicket}/> }
      </Modal>
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Gửi yêu cầu hỗ trợ" maxWidth="max-w-lg">
        <div className="space-y-3">
          <div>
            <label htmlFor="support-category" className="block text-xs font-semibold text-[#24334B] mb-1">Nhóm vấn đề</label>
            <select id="support-category" value={category} onChange={event => setCategory(event.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white">
              <option>Chấm công &amp; Lịch học</option><option>Khóa học &amp; Bài kiểm tra</option>
              <option>Nhật ký KPI &amp; Mentor</option><option>Tài khoản &amp; Ghi danh</option>
            </select>
          </div>
          <div>
            <label htmlFor="support-subject" className="block text-xs font-semibold text-[#24334B] mb-1">Tiêu đề</label>
            <input id="support-subject" type="text" minLength={3} maxLength={160} value={subject} onChange={event => setSubject(event.target.value)} placeholder="Tóm tắt ngắn gọn vấn đề cần hỗ trợ..." className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" />
          </div>
          <div>
            <label htmlFor="support-message" className="block text-xs font-semibold text-[#24334B] mb-1">Nội dung chi tiết</label>
            <textarea id="support-message" rows={4} minLength={5} maxLength={3000} value={message} onChange={event => setMessage(event.target.value)} placeholder="Mô tả chi tiết thời gian, khóa học hoặc màn hình gặp sự cố..." className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" />
          </div>
          <button type="button" disabled={submitting || subject.trim().length < 3 || message.trim().length < 5} onClick={() => void handleSubmit()} className="v4-btn primary w-full">
            <MessageSquareText size={17} aria-hidden="true" /> {submitting ? 'Đang gửi...' : 'Gửi yêu cầu hỗ trợ'}
          </button>
        </div>
      </Modal>
    </div>
  );
};
