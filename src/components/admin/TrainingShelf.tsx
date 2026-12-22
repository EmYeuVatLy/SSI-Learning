import { useState } from 'react';
import { Archive, Trash2, RotateCcw } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import type { ShelfItem, ShelfState } from '../../types/lms';
import { Modal, Panel } from '../common/UiPrimitives';

type Run = (fn: () => Promise<unknown>, message?: string) => Promise<boolean>;
const names = { active: 'Khôi phục', trash: 'Chuyển vào thùng rác', archive: 'Lưu trữ' };
export function ShelfActions({ item, run, onDone }: { item: ShelfItem; run: Run; onDone?: () => void }) {
  const [pending, setPending] = useState<ShelfState | null>(null),
    [busy, setBusy] = useState(false);
  const type = item.kind === 'course' ? 'khóa học' : 'đợt thực tập';
  if (item.blocked) return <span className="text-xs text-slate-600">Cần khôi phục đợt trước.</span>;
  return (
    <>
      {item.state !== 'active' && (
        <button
          className="p-2 text-xs flex items-center gap-1 font-semibold text-indigo-800"
          onClick={() => setPending('active')}
        >
          <RotateCcw size={15} />
          Khôi phục
        </button>
      )}
      {item.state === 'active' && (
        <button className="p-2 text-xs flex items-center gap-1" onClick={() => setPending('archive')}>
          <Archive size={15} />
          Lưu trữ
        </button>
      )}
      {item.state !== 'trash' && (
        <button
          aria-label={'Xóa ' + type + ' ' + item.code}
          className="p-2 text-xs flex items-center gap-1 text-[#B91335]"
          onClick={() => setPending('trash')}
        >
          <Trash2 size={15} />
          Xóa
        </button>
      )}
      <Modal
        open={!!pending}
        title={pending ? names[pending] : ''}
        onClose={() => {
          if (!busy) setPending(null);
        }}
        maxWidth="max-w-md"
      >
        {pending && (
          <div className="space-y-4 text-sm">
            <strong>
              {item.code} · {item.name}
            </strong>
            <p>
              {pending === 'active'
                ? 'Mục này sẽ hiển thị lại với cấu hình đã lưu.'
                : 'Mục này sẽ ẩn khỏi danh sách đang dùng. Admin có thể khôi phục. Dữ liệu học tập, điểm và chấm công được giữ nguyên.'}
            </p>
            {item.kind === 'intake' && (
              <p>
                Các khóa thuộc đợt sẽ đi cùng đợt. Khóa đã lưu trữ hoặc xóa riêng vẫn giữ nguyên trạng thái riêng.
              </p>
            )}
            <div className="flex justify-end flex-wrap gap-2">
              <button className="border px-3 py-2 rounded-xl" disabled={busy} onClick={() => setPending(null)}>
                Hủy
              </button>
              <button
                className="text-white bg-[#D7193F] px-3 py-2 rounded-xl"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const ok = await run(
                    () => apiClient.changeShelf(item, pending),
                    'Đã cập nhật ' + type + ' ' + item.code + '.',
                  );
                  setBusy(false);
                  if (ok) {
                    setPending(null);
                    onDone?.();
                  }
                }}
              >
                {names[pending]}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
export function TrainingShelf({ items, run, selected, hideControls = false }: { items: ShelfItem[]; run: Run; selected?: 'archive' | 'trash'; hideControls?: boolean }) {
  const [localTab, setTab] = useState<ShelfState | null>(null);
  const tab = selected ?? localTab;
  const rows = items.filter((x) => x.state === tab);
  return (
    <Panel className="p-3 space-y-3">
      {!hideControls && <div className="flex gap-2 flex-wrap">
        {(['archive', 'trash'] as const).map((k) => (
          <button
            key={k}
            aria-expanded={tab === k}
            className="rounded-lg px-3 py-2 text-sm font-semibold aria-expanded:bg-rose-50 aria-expanded:text-[#B91335]"
            onClick={() => setTab(tab === k ? null : k)}
          >
            {k === 'archive' ? 'Kho lưu trữ' : 'Thùng rác'} ({items.filter((x) => x.state === k).length})
          </button>
        ))}
      </div>}
      {hideControls && <h2 className="ssi-v4-section-title">{tab==='archive'?'Kho lưu trữ':'Thùng rác'}</h2>}
      {tab && (
        <div className="divide-y border-t">
          {!rows.length && <p className="p-3 text-sm text-slate-600">Chưa có mục nào.</p>}
          {rows.map((x) => (
            <div
              key={x.kind + x.id}
              data-shelf-id={x.id}
              className="p-3 flex flex-wrap items-center gap-3 text-sm"
            >
              <div className="mr-auto">
                <strong>{x.name}</strong>
                <p className="text-xs text-slate-600">
                  {x.kind === 'intake' ? 'Đợt' : 'Khóa'} · {x.code} ·{' '}
                  {new Date(x.at!).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                </p>
              </div>
              <ShelfActions item={x} run={run} />
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
