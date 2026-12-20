import React, {useMemo, useRef, useState} from 'react';
import {Search, UserMinus} from 'lucide-react';
import type {Course, UserProfile} from '../../types/lms';
import {apiClient} from '../../services/apiClient';
import {EmptyState, Modal} from '../common/UiPrimitives';

interface Props {
  course: Course | null;
  users: UserProfile[];
  onClose: () => void;
  onRunMutation: (fn: () => Promise<unknown>, successMessage?: string) => Promise<boolean>;
}

export function CourseLearnersDialog({course, users, onClose, onRunMutation}: Props) {
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const learners = useMemo(() => {
    const byId = new Map(users.map(user => [user.id, user]));
    return (course?.enrolledUserIds || []).map(id => {
      const user = byId.get(id);
      return {id, name: user?.name || 'Học viên', code: user?.code || id, username: user?.username || ''};
    }).sort((a, b) => a.name.localeCompare(b.name, 'vi') || a.code.localeCompare(b.code));
  }, [course?.enrolledUserIds, users]);
  const selected = learners.find(user => user.id === selectedId);
  const filtered = learners.filter(user => `${user.name} ${user.code} ${user.username}`.toLocaleLowerCase('vi').includes(query.trim().toLocaleLowerCase('vi')));

  async function removeLearner() {
    if (!course || !selected || busy.current || reason.trim().length < 3) return;
    busy.current = true;
    setSaving(true);
    setError('');
    let failure = '';
    try {
      const ok = await onRunMutation(async () => {
        try {
          await apiClient.removeLearnerFromCourse(course.id, selected.id, reason.trim());
        } catch (cause) {
          failure = cause instanceof Error ? cause.message : 'Không thể loại học viên khỏi khóa học.';
          throw cause;
        }
      }, `Đã loại ${selected.name} khỏi khóa ${course.name}.`);
      if (ok) {
        setSelectedId(null);
        setReason('');
      } else {
        setError(failure || 'Chưa xác nhận được kết quả. Hãy tải lại danh sách học viên trước khi thử lại.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể cập nhật danh sách học viên. Hãy tải lại trước khi thử lại.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal open={Boolean(course)} onClose={() => {if (!busy.current) onClose();}}
      title="Học viên trong khóa" subtitle={course ? `${course.code} · ${course.name}` : undefined} maxWidth="max-w-2xl">
      {selected ? (
        <form className="space-y-4" onSubmit={event => {event.preventDefault(); void removeLearner();}} aria-busy={saving}>
          <div className="rounded-xl border border-[#D7193F]/20 bg-[#FDF2F4] p-4 text-sm text-[#24334B]">
            <p className="font-semibold">Loại {selected.name} khỏi khóa học này?</p>
            <p className="mt-1 text-xs">{selected.code}{selected.username && ` · ${selected.username}`}</p>
            <p className="mt-3">Học viên sẽ ngừng truy cập khóa này. Tài khoản, điểm, bài làm và lịch sử học tập đã lưu được giữ lại. Các khóa học khác vẫn giữ nguyên.</p>
          </div>
          <div>
            <label htmlFor="course-removal-reason" className="block text-sm font-semibold text-[#24334B] mb-1.5">Lý do loại khỏi khóa *</label>
            <textarea id="course-removal-reason" value={reason} onChange={event => {setReason(event.target.value); setError('');}}
              autoFocus required minLength={3} maxLength={500} rows={3} disabled={saving}
              placeholder="Nhập lý do (ít nhất 3 ký tự)"
              className="w-full rounded-xl border border-[#E4E8F0] px-3 py-2 text-sm disabled:opacity-60" />
          </div>
          {error && <p role="alert" className="text-sm text-[#D7193F]">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" disabled={saving} onClick={() => {setSelectedId(null); setReason(''); setError('');}}
              className="min-h-11 px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm disabled:opacity-60">Quay lại</button>
            <button type="submit" disabled={saving || reason.trim().length < 3}
              className="min-h-11 px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold disabled:opacity-50">
              {saving ? 'Đang loại học viên…' : 'Xác nhận loại khỏi khóa'}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-[#5B6B84]">{learners.length} học viên trong khóa</p>
          {learners.length > 0 && <div className="relative">
            <Search className="absolute left-3 top-3 w-4 h-4 text-[#5B6B84]" />
            <input type="search" aria-label="Tìm học viên trong khóa" value={query} onChange={event => setQuery(event.target.value)}
              placeholder="Tìm theo tên, mã hoặc tài khoản…" className="w-full min-h-11 pl-9 pr-3 py-2 rounded-xl border border-[#E4E8F0] text-sm" />
          </div>}
          {filtered.length ? <ul className="divide-y divide-[#E4E8F0]">
            {filtered.map(user => <li key={user.id} data-learner-id={user.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 break-words">
                <p className="text-sm font-semibold text-[#24334B]">{user.name}</p>
                <p className="text-xs text-[#5B6B84]">{user.code}{user.username && ` · ${user.username}`}</p>
              </div>
              <button type="button" disabled={saving} onClick={() => {setSelectedId(user.id); setReason(''); setError('');}}
                aria-label={`Loại ${user.name} khỏi khóa học`}
                className="inline-flex items-center gap-1.5 min-h-11 px-3 py-2 rounded-xl border border-[#D7193F]/25 text-[#D7193F] text-xs font-semibold hover:bg-[#FDF2F4]">
                <UserMinus className="w-4 h-4" /> Loại khỏi khóa
              </button>
            </li>)}
          </ul> : <EmptyState title={learners.length ? 'Không tìm thấy học viên' : 'Khóa học chưa có học viên'}
            description={learners.length ? 'Thử tên, mã hoặc tài khoản khác.' : 'Các học viên được ghi danh sẽ hiển thị tại đây.'} />}
        </div>
      )}
    </Modal>
  );
}
