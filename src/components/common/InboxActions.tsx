import { useState } from 'react';
import { Archive, Trash2, RotateCcw } from 'lucide-react';
import type { InboxKind, InboxState, LmsStoreState } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { Modal } from './UiPrimitives';
export function inboxState(state: LmsStoreState, kind: InboxKind, id: string): InboxState {
  return state.inboxStates?.find((s) => s.kind === kind && s.item_id === id)?.state || 'active';
}
export function InboxFilter({ value, onChange }: { value: InboxState; onChange: (s: InboxState) => void }) {
  return (
    <div role="group" aria-label="Lọc lưu trữ" className="flex flex-wrap gap-1">
      {(['active', 'archive', 'trash'] as const).map((s) => (
        <button
          type="button"
          key={s}
          aria-pressed={value === s}
          onClick={() => onChange(s)}
          className={
            'min-h-11 px-3 py-2 rounded-lg text-xs border ' +
            (value === s ? 'bg-[#24334B] text-white' : 'bg-white text-[#24334B]')
          }
        >
          {s === 'active' ? 'Đang hiển thị' : s === 'archive' ? 'Lưu trữ' : 'Thùng rác'}
        </button>
      ))}
    </div>
  );
}
export function InboxActions({
  kind,
  id,
  value,
  run,
}: {
  kind: InboxKind;
  id: string;
  value: InboxState;
  run: (f: () => Promise<unknown>, message?: string) => Promise<boolean>;
}) {
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false);
  async function change(next: InboxState) {
    if (busy) return;
    setBusy(true);
    try {
      if (
        await run(
          () => apiClient.setInboxState(kind, id, next),
          next === 'active'
            ? 'Đã khôi phục vào danh sách.'
            : next === 'archive'
              ? 'Đã lưu trữ trong danh sách của bạn.'
              : 'Đã chuyển vào thùng rác của bạn.',
        )
      )
        setConfirm(false);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="flex flex-wrap gap-2 text-xs">
        {value !== 'active' && (
          <button
            type="button"
            disabled={busy}
            className="min-h-11 border rounded-lg px-2 py-2 inline-flex items-center gap-1"
            onClick={() => void change('active')}
          >
            <RotateCcw size={14} />
            Khôi phục
          </button>
        )}
        {value === 'active' && (
          <button
            type="button"
            disabled={busy}
            className="min-h-11 border rounded-lg px-2 py-2 inline-flex items-center gap-1"
            onClick={() => void change('archive')}
          >
            <Archive size={14} />
            Lưu trữ
          </button>
        )}
        {value !== 'trash' && (
          <button
            type="button"
            disabled={busy}
            className="min-h-11 border rounded-lg px-2 py-2 inline-flex items-center gap-1 text-[#B91335]"
            onClick={() => setConfirm(true)}
          >
            <Trash2 size={14} />
            Xóa khỏi danh sách
          </button>
        )}
      </div>
      <Modal
        open={confirm}
        onClose={() => {
          if (!busy) setConfirm(false);
        }}
        title="Chuyển vào thùng rác"
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-sm">
          <p>
            Ẩn mục này khỏi danh sách của bạn. Dữ liệu, điểm và lịch sử được giữ để tổng hợp dashboard. Bạn có thể
            khôi phục từ Thùng rác.
          </p>
          <div className="flex justify-end gap-2">
            <button disabled={busy} className="border rounded-lg px-3 py-2" onClick={() => setConfirm(false)}>
              Hủy
            </button>
            <button
              disabled={busy}
              className="bg-[#D7193F] text-white rounded-lg px-3 py-2"
              onClick={() => void change('trash')}
            >
              {busy ? 'Đang chuyển…' : 'Chuyển vào thùng rác'}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
