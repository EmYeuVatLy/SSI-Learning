import {useEffect, useState} from 'react';
import type {AttendanceRecord} from '../../types/lms';
import {calculateLateMinutes, formatVnDate} from '../../utils/lmsHelpers';
import {apiClient} from '../../services/apiClient';
import {Modal} from '../common/UiPrimitives';

function eligible(r: AttendanceRecord, actorId: string) {
  if (r.archived || r.userId === actorId || r.adjustmentRequest?.status === 'Chờ xử lý') return false;
  const pendingOut = r.checkOutStatus === 'Chờ duyệt' && !!r.selfClockOut;
  if (r.checkInStatus === 'Đã xác nhận') {
    return pendingOut && !!r.verifiedClockIn && r.selfClockOut! >= r.verifiedClockIn;
  }
  return r.checkInStatus === 'Chờ duyệt' && !!r.selfClockIn &&
    ((r.checkOutStatus === 'Chưa bấm' && !r.selfClockOut) || (pendingOut && r.selfClockOut! >= r.selfClockIn));
}

export function useAttendanceSelection(records: AttendanceRecord[], actorId: string, filterKey: string) {
  const [selection, setSelection] = useState(new Map<string,number>());
  const [review, setReview] = useState<AttendanceRecord[] | null>(null);
  useEffect(() => { setSelection(new Map()); setReview(null); }, [actorId,filterKey]);
  const available = records.filter(r => eligible(r,actorId));
  const active = new Map(available.map(r => [r.id,r.revision]));
  const selected = available.filter(r => selection.get(r.id) === r.revision);
  const all = available.length > 0 && selected.length === available.length;

  return {
    selected, review, available,
    stale: review?.some(r => active.get(r.id) !== r.revision) ?? false,
    open: () => setReview(selected),
    close: (saved:boolean) => { setReview(null); if (saved) setSelection(new Map()); },
    selectAll: <input type="checkbox" className="size-4 align-middle accent-[#B91335] cursor-pointer"
      aria-label="Chọn tất cả bản ghi đủ điều kiện trong bộ lọc"
      disabled={!available.length} checked={all}
      ref={el=>{if(el) el.indeterminate = !!selected.length && !all;}}
      onChange={e=>setSelection(e.target.checked ? active : new Map())}/>,
    checkbox: (r:AttendanceRecord) => (
      <input type="checkbox" className="size-4 align-middle accent-[#B91335] cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
        aria-label={'Chọn công '+r.userName+' ngày '+formatVnDate(r.date)}
        disabled={!active.has(r.id)} checked={active.has(r.id) && selection.get(r.id) === r.revision}
        onChange={e=>{
          const next = new Map(selection);
          if (e.target.checked) next.set(r.id,r.revision);
          else next.delete(r.id);
          setSelection(next);
        }}/>
    ),
  };
}

type Props = {
  records: AttendanceRecord[];
  codes: Map<string,string>;
  stale: boolean;
  close: (saved:boolean)=>void;
  run: (fn:()=>Promise<unknown>, message?:string)=>Promise<boolean>;
};

export function BulkAttendanceDialog({records,codes,stale,close,run}:Props) {
  const [evidence,setEvidence] = useState('');
  const [reason,setReason] = useState('');
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState(false);
  const blocked = saving || stale || evidence.trim().length < 3 || reason.trim().length < 3;
  const ins = records.filter(r=>r.checkInStatus==='Chờ duyệt').length;
  const outs = records.filter(r=>r.checkOutStatus==='Chờ duyệt').length;
  async function save() {
    if (blocked) return;
    setSaving(true);
    setError(false);
    try {
      const items = records.map(({id,revision})=>({id,revision}));
      const ok = await run(()=>apiClient.verifyAttendanceBulk(items,evidence.trim(),reason.trim()),
        'Đã xác nhận '+records.length+' bản ghi chấm công.');
      if (ok) close(true);
      else setError(true);
    } finally { setSaving(false); }
  }
  return <Modal open title="Xác nhận giờ công hàng loạt" maxWidth="max-w-2xl"
    subtitle={records.length+' bản ghi · '+ins+' giờ vào · '+outs+' giờ ra'}
    onClose={()=>{if(!saving) close(false);}}>
    <form className="v4-attendance-form" onSubmit={e=>{e.preventDefault();void save();}}>
      <p className="text-sm text-slate-600">Duyệt giờ tự khai đang chờ theo lịch từng người. Các mốc đã xác nhận được giữ nguyên.</p>
      <ul className="shrink-0 max-h-[32dvh] overflow-y-auto divide-y divide-slate-200 border border-slate-200 rounded-xl">
        {records.map(r=>{
          const incoming = r.checkInStatus==='Chờ duyệt';
          const minutes = calculateLateMinutes(r.selfClockIn,r.lateThreshold);
          return <li key={r.id} className="px-3 py-2 flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm">
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <strong>{r.userName}</strong>
              <div className="text-xs text-slate-500">{formatVnDate(r.date)} · {codes.get(r.userId)}</div>
            </div>
            <div className="font-mono-num text-right">
              {incoming && 'Vào '+r.selfClockIn}
              {incoming && r.selfClockOut && ' · '}
              {r.selfClockOut && 'Ra '+r.selfClockOut}
              {incoming && <div className={minutes?'text-xs text-amber-800':'text-xs text-emerald-700'}>
                {minutes?'Trễ '+minutes+' phút':'Đúng giờ'}
              </div>}
            </div>
          </li>;
        })}
      </ul>
      <label>Căn cứ đối chiếu chung
        <input required minLength={3} disabled={saving} placeholder="Ví dụ, nhật ký ra vào chi nhánh" value={evidence} onChange={e=>setEvidence(e.target.value)}/>
      </label>
      <label>Lý do xác nhận chung
        <textarea required minLength={3} rows={2} disabled={saving} value={reason} onChange={e=>setReason(e.target.value)}/>
      </label>
      <p className="text-xs text-slate-500">Mỗi ô cần ít nhất 3 ký tự. Căn cứ và lý do sẽ được lưu vào lịch sử từng bản ghi.</p>
      {(stale || error) && <p role="alert" className="text-sm text-red-700">
        {stale?'Bảng công đã thay đổi. Hãy đóng và chọn lại bản ghi.':'Chưa thể xác nhận. Hãy kiểm tra thông báo và tải lại bảng công.'}
      </p>}
      <div className="v4-attendance-form-footer">
        <button type="button" className="v4-btn" disabled={saving} onClick={()=>close(false)}>Hủy</button>
        <button type="submit" className="v4-btn primary" disabled={blocked}>{saving?'Đang lưu…':'Xác nhận '+records.length+' bản ghi'}</button>
      </div>
    </form>
  </Modal>;
}
