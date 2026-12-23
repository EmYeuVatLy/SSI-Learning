import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, Settings2 } from 'lucide-react';
import { materialLabels, materialModes, type MaterialAccess } from '../../../shared/material-access';
import { apiClient } from '../../services/apiClient';
import type { Course, LmsStoreState } from '../../types/lms';
import { Modal } from '../common/UiPrimitives';

type Props = {
  course: Course;
  state: LmsStoreState;
  onRunMutation: (fn: () => Promise<unknown>, successMessage?: string) => Promise<boolean>;
};
type Entry = { id: string; title: string; name: string; access: MaterialAccess; legacy: boolean };
type Group = { course: Course; files: Entry[] };
const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

export function MaterialAccessButton(props: Props) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="v4-btn" onClick={() => setOpen(true)}>
      <Settings2 size={16}/> Chỉnh quyền tài liệu
    </button>
    {open && createPortal(<div className="ssi-v4">
      <AccessDialog {...props} close={() => setOpen(false)} />
    </div>, document.body)}
  </>;
}

function Folder({ title, count, total, expanded, children, select }: {
  title:string; count:number; total:number; expanded:boolean; children:ReactNode;
  select?: (checked:boolean) => void;
}) {
  const [open,setOpen] = useState(expanded);
  return (
    <div>
      <div className={'flex items-center ' + (select ? 'bg-slate-50' : 'bg-[#EDF1F7]')}>
        {select && <label className="flex items-center px-3 min-h-11 cursor-pointer">
          <input type="checkbox" className="h-4 w-4 accent-[#B91335]" aria-label={'Chọn tất cả tệp đang hiển thị trong '+title}
            ref={el => { if (el) el.indeterminate = count>0 && count<total; }} checked={count===total}
            onChange={e=>select(e.target.checked)} />
        </label>}
        <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}
          className={'flex min-w-0 flex-1 items-center gap-x-2 py-3 pr-3 text-left ' + (select ? '' : 'pl-3')}>
          <span className="min-w-0 flex-1 text-sm font-semibold [overflow-wrap:anywhere]">{title}</span>
          <span className={'text-xs whitespace-nowrap '+(count ? 'text-[#B91335] font-semibold':'text-slate-600')}>
            {count ? count+'/' : ''}{total} tệp
          </span>
          <ChevronDown size={16} className={open?'rotate-180':''} aria-hidden="true"/>
        </button>
      </div>
      {open && children}
    </div>
  );
}

function AccessDialog({ course, state, onRunMutation, close }: Props & {close:()=>void}) {
  const [selected, setSelected] = useState(new Map<string, MaterialAccess>());
  const [query, setQuery] = useState('');
  const [onlySelected, setOnlySelected] = useState(false);
  const [mode, setMode] = useState<MaterialAccess | ''>('');
  const [busy, setBusy] = useState(false);
  const names = new Map(state.fileObjects.map(f => [f.id, f.originalName]));
  const cohorts = new Map(state.cohorts.map(c => [c.id, [c.name,c.code].filter(Boolean).join(' · ')]));
  const files = new Map<string, Entry>();
  const groups = new Map<string, Group[]>();
  const words = normalize(query.trim()).split(/\s+/);
  const courses = [course, ...state.courses.filter(c => c.id !== course.id)];
  for (const c of courses) {
    const items: Entry[] = [];
    const intake = cohorts.get(c.cohortId) || c.cohortName;
    for (const m of c.materials) {
      if (!m.fileId || !m.fileAccess || !m.canEditFileAccess || files.has(m.fileId)) continue;
      const item = {id:m.fileId, title:m.title, name:names.get(m.fileId) || '', access:m.fileAccess, legacy:m.fileMime==='application/msword'};
      files.set(item.id,item);
      if (onlySelected && !selected.has(item.id)) continue;
      const match = normalize([intake,c.name,c.code,item.title,item.name].join(' '));
      if (words.every(word => match.includes(word))) items.push(item);
    }
    if (items.length) {
      const group = groups.get(c.cohortId) || [];
      group.push({course:c,files:items});
      groups.set(c.cohortId,group);
    }
  }
  const count = (items:Entry[]) => items.filter(item => selected.has(item.id)).length;
  const targets = [...selected].map(([id,expected])=>({id,expected}));
  const stale = targets.some(t=>files.get(t.id)?.access!==t.expected);
  const legacy = targets.some(t=>files.get(t.id)?.legacy);
  const changes = mode ? targets.filter(t=>t.expected!==mode).length : 0;
  const blocked = busy || !changes || stale || (legacy && mode==='view');
  function select(items:Entry[], checked:boolean) {
    const next = new Map(selected);
    for (const item of items) {
      if (!checked) next.delete(item.id);
      else if (!next.has(item.id)) next.set(item.id,item.access);
    }
    setSelected(next);
  }
  async function save() {
    if (blocked || !mode) return;
    setBusy(true);
    try {
      const ok = await onRunMutation(() => apiClient.setMaterialAccessBulk(targets,mode),
        'Đã cập nhật quyền cho '+changes+' tài liệu.');
      if (ok) close();
    } finally { setBusy(false); }
  }
  const expand = !!query.trim() || onlySelected;
  return (
    <Modal open title="Chỉnh quyền tài liệu" maxWidth="max-w-2xl" onClose={()=>{if(!busy)close();}}
      subtitle="Mở đợt và khóa học để chọn tệp. Tích ô cạnh khóa để chọn tất cả tệp đang hiển thị trong khóa.">
      <fieldset disabled={busy} className="min-w-0 text-sm text-[#24334B] space-y-3">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-3 text-slate-500" aria-hidden="true"/>
          <input type="search" aria-label="Tìm tài liệu" placeholder="Tìm tài liệu, khóa học hoặc đợt" value={query}
            onChange={e=>setQuery(e.target.value)} className="w-full border border-slate-200 rounded-xl py-2 pl-9 pr-3"/>
        </div>
        <div className="flex flex-wrap justify-between items-center gap-x-3 text-xs">
          <strong aria-live="polite">Đã chọn {selected.size} tệp</strong>
          <button type="button" className="underline" aria-pressed={onlySelected}
            onClick={()=>{setOnlySelected(!onlySelected);setQuery('');}}>{onlySelected?'Xem tất cả':'Xem đã chọn'}</button>
          {!!selected.size && <button type="button" className="text-[#B91335]" onClick={()=>{setSelected(new Map());setOnlySelected(false);}}>Bỏ chọn hết</button>}
        </div>
        <div className="rounded-xl border border-slate-200 overflow-y-auto max-h-[38dvh] divide-y divide-slate-200">
          {!groups.size && <p className="p-4 text-slate-600">{!files.size?'Chưa có tệp bạn được phép chỉnh sửa.':onlySelected && !selected.size?'Chưa chọn tài liệu.':'Không có tài liệu phù hợp.'}</p>}
          {[...groups].map(([id,list])=>{
            const all = list.flatMap(g=>g.files);
            return <Folder key={id+query+onlySelected} title={cohorts.get(id)||list[0].course.cohortName} count={count(all)}
              total={all.length} expanded={expand||id===course.cohortId}>
              {list.map(({course:c,files:items})=><Folder key={c.id} title={c.name+' · '+c.code} count={count(items)}
                total={items.length} expanded={expand||c.id===course.id} select={checked=>select(items,checked)}>
                {items.map(item=><label key={item.id} className={'flex items-center gap-x-3 py-2 pl-6 pr-3 cursor-pointer '+(selected.has(item.id)?'bg-rose-50':'hover:bg-slate-50')}>
                  <input type="checkbox" className="h-4 w-4 shrink-0 accent-[#B91335]" checked={selected.has(item.id)}
                    onChange={e=>select([item],e.target.checked)}/>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <strong className="block">{item.title}</strong>
                    <span className="block text-xs text-slate-500">{item.name}</span>
                    <span className="text-xs text-[#B91335]">{item.legacy && item.access==='download'?'Cho phép tải xuống':materialLabels[item.access]}</span>
                  </span>
                </label>)}
              </Folder>)}
            </Folder>;
          })}
        </div>
        <label className="block font-semibold">Quyền mới của học viên
          <select className="block w-full border border-slate-200 bg-white rounded-xl px-3 py-2 mt-1 font-normal" value={mode}
            onChange={e=>setMode(e.target.value as MaterialAccess|'')}>
            <option value="">Chọn quyền áp dụng</option>
            {materialModes.map(m=><option key={m} value={m} disabled={legacy && m==='view'}>{materialLabels[m]}</option>)}
          </select>
        </label>
        {legacy && <p className="text-xs text-amber-800">Tệp DOC cũ không hỗ trợ chế độ chỉ xem. Bỏ chọn tệp DOC để dùng chế độ này.</p>}
        {stale && <p role="alert">Danh sách hoặc quyền đã thay đổi. Vui lòng chọn lại tệp.</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <span className="text-xs" aria-live="polite">{mode ? changes+' tệp sẽ đổi quyền · '+(targets.length-changes)+' tệp giữ nguyên' : 'Chỉ áp dụng cho tệp đã chọn.'}</span>
          <div className="flex gap-2">
            <button type="button" className="v4-btn" onClick={close}>Hủy</button>
            <button type="button" className="v4-btn primary" disabled={blocked} onClick={()=>void save()}>{busy?'Đang lưu…':'Lưu quyền'}</button>
          </div>
        </div>
      </fieldset>
    </Modal>
  );
}
