import React, { useState } from 'react';
import { HelpCircle, LifeBuoy, Send, ShieldCheck } from 'lucide-react';
import { LmsStoreState, UserProfile } from '../../types/lms';
import { formatVnDateTime } from '../../utils/lmsHelpers';
import { Panel, StatusTag } from '../common/UiPrimitives';

interface LearnerSupportProps {
  state: LmsStoreState;
  actor: UserProfile;
  onCreateTicket: (category: string, subject: string, message: string) => Promise<void>;
}

const FAQS = [
  {
    q: 'Vì sao bấm Bắt đầu ca nhưng trạng thái vẫn là "Chờ duyệt"?',
    a: 'Hệ thống tách biệt giờ tự khai của thực tập sinh và bước xác nhận của Quản trị/Mentor. Giờ công chính thức chỉ được tính sau khi Quản trị kiểm tra căn cứ và xác nhận.',
  },
  {
    q: 'Khi quên bấm Kết thúc ca cuối ngày thì xử lý thế nào?',
    a: 'Bạn mở mục Chấm công, chọn ngày bị thiếu giờ ra và bấm "Đề nghị điều chỉnh", ghi rõ lý do để Quản trị kiểm tra và bổ sung có lưu lịch sử audit.',
  },
  {
    q: 'Tại sao có bài kiểm tra ghi "Đang ẩn" và chưa cộng vào tổng?',
    a: 'Một số bài đánh giá tổng hợp được cấu hình ẩn điểm cho đến khi toàn đợt hoàn tất chấm. Hệ thống không đưa điểm ẩn vào tổng tạm tính để đảm bảo minh bạch.',
  },
  {
    q: 'Đăng nhập bằng Google Workspace hoạt động như thế nào?',
    a: 'Xác thực Google chỉ hoạt động khi máy chủ đã cấu hình OAuth và email Google của bạn đã được Quản trị đào tạo liên kết sẵn trong danh sách allowlist của chi nhánh.',
  },
];

export const LearnerSupport: React.FC<LearnerSupportProps> = ({
  state,
  actor,
  onCreateTicket,
}) => {
  const [category, setCategory] = useState('Chấm công & Lịch học');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [faqQuery, setFaqQuery] = useState('');
  const visibleFaqs = FAQS.filter(item => (item.q + ' ' + item.a).toLocaleLowerCase('vi').includes(faqQuery.trim().toLocaleLowerCase('vi')));

  const myTickets = state.supportTickets.filter((t) => t.userId === actor.id);

  const handleSubmit = async () => {
    if (!subject.trim() || !message.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onCreateTicket(category, subject.trim(), message.trim());
      setSubject('');
      setMessage('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
          Hỗ trợ thực tập sinh
        </h1>
        <p className="text-sm text-[#5B6B84] mt-1">
          Giải đáp quy định đào tạo, chấm công và gửi yêu cầu tới bộ phận Đào tạo chi nhánh.
        </p>
      </div>

      <div className="grid grid-cols-12 gap-6 items-start">
        <div className="col-span-7 space-y-5">
          <Panel className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-[#D7193F]" />
              <h2 className="text-base font-semibold text-[#24334B]">Câu hỏi thường gặp</h2>
            </div>
            <input type="search" aria-label="Tìm câu hỏi hỗ trợ" placeholder="Tìm kiếm câu hỏi thường gặp..." value={faqQuery} onChange={e => setFaqQuery(e.target.value)} className="ssi-v4-faq-search" />
            <div className="divide-y divide-[#EEF1F6]">
              {visibleFaqs.map((item) => (
                <details key={item.q} className="ssi-v4-faq py-3.5 first:pt-0 last:pb-0">
                  <summary className="text-sm font-semibold text-[#24334B]">{item.q}</summary>
                  <p className="text-xs text-[#5B6B84] mt-1 leading-relaxed">{item.a}</p>
                </details>
              ))}
              {!visibleFaqs.length && <p role="status" className="text-sm py-4">Không tìm thấy câu hỏi phù hợp. Bạn có thể gửi yêu cầu hỗ trợ.</p>}
            </div>
          </Panel>

          <Panel className="p-5 bg-[#FAFBFD]">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#24334B] shrink-0 mt-0.5" />
              <div className="text-xs text-[#5B6B84] space-y-1 leading-relaxed">
                <div className="font-semibold text-[#24334B]">
                  Lưu trữ &amp; Bảo mật yêu cầu hỗ trợ
                </div>
                <p>
                  Mọi yêu cầu hỗ trợ được lưu trực tiếp vào cơ sở dữ liệu chi nhánh và gửi thông báo tới Quản trị đào tạo phụ trách.
                </p>
              </div>
            </div>
          </Panel>
        </div>

        <div className="col-span-5 space-y-5">
          <Panel className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <LifeBuoy className="w-5 h-5 text-[#D7193F]" />
              <h2 className="text-base font-semibold text-[#24334B]">Gửi yêu cầu hỗ trợ</h2>
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="support-category" className="block text-xs font-semibold text-[#24334B] mb-1">
                  Nhóm vấn đề
                </label>
                <select
                  id="support-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm bg-white"
                >
                  <option>Chấm công &amp; Lịch học</option>
                  <option>Khóa học &amp; Bài kiểm tra</option>
                  <option>Nhật ký KPI &amp; Mentor</option>
                  <option>Tài khoản &amp; Ghi danh</option>
                </select>
              </div>
              <div>
                <label htmlFor="support-subject" className="block text-xs font-semibold text-[#24334B] mb-1">
                  Tiêu đề
                </label>
                <input
                  id="support-subject"
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Tóm tắt ngắn gọn vấn đề cần hỗ trợ..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
                />
              </div>
              <div>
                <label htmlFor="support-message" className="block text-xs font-semibold text-[#24334B] mb-1">
                  Nội dung chi tiết
                </label>
                <textarea
                  id="support-message"
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Mô tả chi tiết thời gian, khóa học hoặc màn hình gặp sự cố..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
                />
              </div>
              <button
                type="button"
                disabled={submitting || !subject.trim() || !message.trim()}
                onClick={() => void handleSubmit()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Đang gửi...' : 'Gửi yêu cầu hỗ trợ'}
              </button>
            </div>
          </Panel>

          <Panel className="p-5">
            <h3 className="text-sm font-semibold text-[#24334B] mb-3">
              Yêu cầu đã gửi ({myTickets.length})
            </h3>
            {myTickets.length === 0 ? (
              <p className="text-xs text-[#5B6B84]">Bạn chưa gửi yêu cầu hỗ trợ nào.</p>
            ) : (
              <div className="space-y-3">
                {myTickets.map((t) => (
                  <div key={t.id} className="pb-3 border-b border-[#EEF1F6] last:border-b-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#24334B]">{t.subject}</span>
                      <StatusTag label={t.status} tone="warning" />
                    </div>
                    <p className="text-xs text-[#5B6B84] mt-1">{t.message}</p>
                    <div className="text-[11px] font-mono-num text-[#56657A] mt-1">
                      {t.category} · {formatVnDateTime(t.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
};
