import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Download, Eye, Settings2 } from 'lucide-react';
import { materialLabels, materialModes, type MaterialAccess, type MaterialPreview } from '../../../shared/material-access';
import { apiClient } from '../../services/apiClient';
import type { LearningMaterial } from '../../types/lms';
import { Modal } from './UiPrimitives';

type Mutation = (fn: () => Promise<unknown>, successMessage?: string) => Promise<boolean>;

export function MaterialAccessSelect({ value, change, mime }: {
  value: MaterialAccess; change: (value: MaterialAccess) => void; mime?: string;
}) {
  const legacy = mime === 'application/msword';
  return (
    <div className="mt-3 rounded-xl border border-slate-200 p-3 text-sm text-[#24334B]">
      <label className="font-semibold">Quyền của học viên đối với tệp
        <select className="mt-2 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-normal"
          value={value} onChange={e => change(e.target.value as MaterialAccess)}>
          {materialModes.map(mode => <option key={mode} value={mode} disabled={legacy && mode === 'view'}>
            {legacy && mode === 'download' ? 'Cho phép tải xuống' : materialLabels[mode]}
          </option>)}
        </select>
      </label>
      <p className="mt-2 text-xs leading-5 text-slate-600">
        {value === 'hidden' ? 'Học viên không thể mở hoặc tải tệp. Tiêu đề và mô tả bài học vẫn hiển thị.'
          : legacy ? 'Tệp DOC cũ chỉ hỗ trợ tải xuống. Chuyển sang PDF hoặc DOCX để xem trực tuyến.'
          : value === 'view' ? 'Học viên xem trên hệ thống và không được tải tệp gốc. Người xem vẫn có thể chụp màn hình.'
          : 'Học viên có thể xem trực tuyến và tải tệp gốc.'}
        {value !== 'hidden' && mime?.includes('openxmlformats') && ' Bản xem chỉ hiển thị văn bản. Dùng PDF để giữ bố cục và hình ảnh.'}
        {' '}Quyền này không áp dụng cho liên kết ngoài.
      </p>
    </div>
  );
}

function FileViewer({ fileId, title, close }: {fileId:string; title:string; close:()=>void}) {
  const [page,setPage] = useState(1);
  const [preview,setPreview] = useState<MaterialPreview | null>(null);
  const [error,setError] = useState('');
  const [zoom,setZoom] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    setPreview(null);
    setError('');
    apiClient.previewMaterial(fileId,page,request.signal).then(result => {
      if (!request.signal.aborted) setPreview(result);
    }).catch(e => {
      if (!request.signal.aborted) setError(e instanceof Error ? e.message : 'Không mở được tài liệu.');
    });
    return () => request.abort();
  }, [fileId,page]);
  return (
    <Modal open title={title} onClose={close} fullPage>
      {error ? <p role="alert" className="text-rose-700">{error}</p> : !preview || preview.page !== page ?
        <p role="status">Đang mở tài liệu…</p> :
        <div className="min-w-0">
          <div className="sticky top-0 z-10 flex flex-wrap items-center justify-center gap-2 bg-white p-2 border-b border-slate-200 text-sm">
            <button type="button" className="v4-btn" aria-label="Trang trước" disabled={page <= 1} onClick={() => setPage(page-1)}><ChevronLeft size={18}/></button>
            <span aria-live="polite">Trang {page} / {preview.pages}</span>
            <button type="button" className="v4-btn" aria-label="Trang sau" disabled={page >= preview.pages} onClick={() => setPage(page+1)}><ChevronRight size={18}/></button>
            {preview.kind === 'image' && <button type="button" className="v4-btn" onClick={() => setZoom(!zoom)}>{zoom ? 'Vừa màn hình' : 'Phóng to'}</button>}
          </div>
          {preview.kind === 'image' ?
            <div className="overflow-x-auto bg-white">
              <img src={'data:image/jpeg;base64,'+preview.jpeg} alt={title+' · Trang '+page} draggable={false}
                className={zoom ? 'max-w-none w-[180%]' : 'max-w-full mx-auto'} />
            </div> :
            <pre className="bg-white p-4 whitespace-pre-wrap break-words font-sans text-sm leading-6 text-slate-800">{preview.text}</pre>}
        </div>}
    </Modal>
  );
}

export function MaterialFile({ material, download, manage }: {
  material: LearningMaterial;
  download: (fileId:string, name:string) => Promise<void>;
  manage?: Mutation;
}) {
  const [viewing,setViewing] = useState(false);
  const [editing,setEditing] = useState(false);
  const [busy,setBusy] = useState(false);
  const [next,setNext] = useState<MaterialAccess>('download');
  const [original,setOriginal] = useState<MaterialAccess>('download');
  const {fileId, title, fileAccess: access = 'hidden', fileMime} = material;
  if (!fileId) return null;
  if (!manage && access === 'hidden') return <span className="text-xs text-slate-500">Tệp đang tạm ẩn</span>;
  const legacy = fileMime === 'application/msword';
  const save = async () => {
    if (!manage || busy || next === original) return;
    setBusy(true);
    try {
      if (await manage(() => apiClient.setMaterialAccess(fileId,next,original),'Đã cập nhật quyền tài liệu.')) setEditing(false);
    } finally { setBusy(false); }
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      {manage && <span className="w-full text-slate-600">Học viên · {legacy && access === 'download' ? 'Được tải xuống' : materialLabels[access]}</span>}
      {!legacy && <button type="button" className="inline-flex items-center gap-1 font-semibold text-[#B91335] py-1" onClick={() => setViewing(true)}>
        <Eye size={15}/> Xem tài liệu
      </button>}
      {(manage || access === 'download') && <button type="button" className="inline-flex items-center gap-1 font-semibold text-[#B91335] py-1"
        onClick={() => void download(fileId,title)}><Download size={15}/> Tải tài liệu</button>}
      {manage && material.canEditFileAccess && <button type="button" className="inline-flex items-center gap-1 font-semibold py-1 text-[#24334B]"
        onClick={() => {setOriginal(access);setNext(access);setEditing(true);}}><Settings2 size={15}/> Sửa quyền</button>}
      {viewing && createPortal(<div className="ssi-v4"><FileViewer key={fileId} fileId={fileId} title={title} close={() => setViewing(false)}/></div>,document.body)}
      {editing && manage && material.canEditFileAccess && createPortal(
        <div className="ssi-v4"><Modal open title="Sửa quyền tài liệu" subtitle={title} maxWidth="max-w-md" onClose={() => {if(!busy)setEditing(false);}}>
          <fieldset disabled={busy}>
            <MaterialAccessSelect value={next} change={setNext} mime={fileMime}/>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="v4-btn" onClick={() => setEditing(false)}>Hủy</button>
              <button type="button" className="v4-btn primary" disabled={original===next || busy} onClick={() => void save()}>{busy?'Đang lưu…':'Lưu quyền'}</button>
            </div>
          </fieldset>
        </Modal></div>,document.body)}
    </div>
  );
}
