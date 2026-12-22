import React, { useState } from 'react';
import { AlertCircle, ChevronDown, ChevronRight, Layers, Plus } from 'lucide-react';
import { DEFAULT_SHIFT_CONFIG } from '../../../shared/time';
import { DEFAULT_PROGRAM_CONFIG, type TemplateRoadmapPhase } from '../../../shared/templates';
import {parseProgramConfig} from '../../../shared/program-config';
import type { LmsStoreState, UserProfile } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { formatVnDate } from '../../utils/lmsHelpers';
import { ConfirmDialog, Modal, Panel, StatusTag, mapWorkflowTone } from '../common/UiPrimitives';

interface AdminProgramProps {
  state: LmsStoreState;
  actor: UserProfile;
  onRunMutation: (fn: () => Promise<unknown>, successMessage?: string) => Promise<boolean>;
}

export const AdminProgram: React.FC<AdminProgramProps> = ({ state, actor, onRunMutation }) => {
  const vnToday = state.serverVnNow.date;
  const [selectedId, setSelectedId] = useState<string>(
    state.programVersions.find((v) => v.status === 'Đang áp dụng')?.id ||
      state.programVersions[0]?.id ||
      ''
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [compareOpen,setCompareOpen]=useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [vCode, setVCode] = useState('v2027.1');
  const [vTitle, setVTitle] = useState('Khung chuẩn Thực tập Khối Chi nhánh (Phiên bản mới)');
  const [vEffective, setVEffective] = useState(vnToday);
  const [vNote, setVNote] = useState('');
  const [vPass, setVPass] = useState(75);
  const [vQuizW, setVQuizW] = useState(40);
  const [vAsgW, setVAsgW] = useState(40);
  const [vFinalW, setVFinalW] = useState(20);
  const [vLate, setVLate] = useState<string>(DEFAULT_SHIFT_CONFIG.lateThreshold);
  const [vMinAtt, setVMinAtt] = useState<number>(DEFAULT_SHIFT_CONFIG.minAttendancePercent);
  const [vMinHours, setVMinHours] = useState(28);
  const [vHidePending, setVHidePending] = useState(true);
  const [vErr, setVErr] = useState<string | null>(null);
  const [vRoadmap,setVRoadmap]=useState<TemplateRoadmapPhase[]>(()=>DEFAULT_PROGRAM_CONFIG.templates.roadmapPhases.map(p=>({...p,targets:{...p.targets}})));

  const selected =
    state.programVersions.find((v) => v.id === selectedId) || state.programVersions[0];


  const handleValidateAndConfirm = () => {
    if (!vCode.trim() || !vTitle.trim() || !vEffective) {
      setVErr('Vui lòng nhập đầy đủ mã phiên bản, tên và ngày hiệu lực.');
      return;
    }
    if (vEffective <= vnToday) {
      setVErr('Phiên bản mới phải chọn ngày hiệu lực lớn hơn hôm nay để không ảnh hưởng kết quả các đợt cũ.');
      return;
    }
    if (vQuizW + vAsgW + vFinalW !== 100) {
      setVErr('Tổng trọng số (Quiz + Bài tập + Cuối khóa) phải bằng 100%.');
      return;
    }
    if(!vRoadmap.length || vRoadmap[0].weekFrom!==1 || vRoadmap.some((phase,index)=>!phase.title.trim()||phase.weekTo<phase.weekFrom||(index>0&&phase.weekFrom!==vRoadmap[index-1].weekTo+1))){setVErr('Lộ trình cần bắt đầu từ tuần 1, các giai đoạn liên tục và có tên.');return;}
    setVErr(null);
    setConfirmOpen(true);
  };

  const commitFutureVersion = () => {
    const baseConfiguration=parseProgramConfig(selected?.rawConfig);
    void onRunMutation(
      () =>
        apiClient.createProgramVersion({
          programId: selected?.programId,
          versionCode: vCode.trim(),
          title: vTitle.trim(),
          effectiveFrom: vEffective,
          status: 'Hiệu lực tương lai',
          note:
            vNote.trim() ||
            'Cấu hình hiệu lực tương lai — bảo toàn toàn bộ kết quả của phiên bản cũ.',
          config: {
            ...baseConfiguration,
            academic: {
              passScore: vPass,
              quizWeight: vQuizW,
              assignmentWeight: vAsgW,
              finalExamWeight: vFinalW,
            },
            attendance: {
              ...baseConfiguration.attendance,
              lateThreshold: vLate,
              minAttendancePercent: vMinAtt,
            },
            kpi: {
              ...baseConfiguration.kpi,
              minWeeklyHours: vMinHours,
              requireMentorApprovalBeforePublish: true,
              allowRangeEvaluation: true,
            },
            visibility: {
              ...baseConfiguration.visibility,
              hidePendingComponentScores: vHidePending,
              allowProvisionalTotal: true,
            },
            templates:{...baseConfiguration.templates,roadmapPhases:vRoadmap.map((phase,index)=>({...phase,order:index+1,weekLabel:phase.weekFrom===phase.weekTo?`Tuần ${phase.weekFrom}`:`Tuần ${phase.weekFrom}–${phase.weekTo}`}))},
          },
        }),
      `Đã tạo phiên bản ${vCode.trim()} hiệu lực từ ${formatVnDate(vEffective)}.`
    ).then((ok) => {
      if (ok) setModalOpen(false);
    });
  };

  return (
    <div className="v4-page-stack">
      <div className="v4-page-head v4-strict-head">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
            Chương trình
          </h1>
          <p className="text-sm text-[#5B6B84] mt-1">
            Quản lý định mức đào tạo và phiên bản có hiệu lực.
          </p>
        </div>

        <div className="v4-strict-actions"><button className="v4-btn" type="button" onClick={()=>setCompareOpen(true)}>So sánh phiên bản</button>
        {actor.role === 'admin' && (
          <button
            type="button"
            onClick={() => {
              setVErr(null);
              setVRoadmap(parseProgramConfig(selected?.rawConfig).templates.roadmapPhases.map(p=>({...p,targets:{...p.targets}})));
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Tạo phiên bản tương lai
          </button>
        )}</div>
      </div>



      <div className="v4-strict-versions">
        <Panel className="v4-strict-inbox">
          <div className="flex items-center gap-2 px-2 py-1 text-xs font-semibold text-[#5B6B84]">
            <Layers className="w-4 h-4 text-[#D7193F]" />
            Danh sách phiên bản ({state.programVersions.length})
          </div>
          {state.programVersions.map((ver) => {
            const active = ver.id === selected?.id;
            return (
              <button
                key={ver.id}
                type="button"
                onClick={() => setSelectedId(ver.id)}
                aria-pressed={active}
                className={`w-full text-left transition-colors ${
                  active
                    ? 'border-[#D7193F] bg-[#FDF2F4]/60'
                    : 'border-[#E4E8F0] hover:bg-[#FAFBFD]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-xs font-bold text-[#24334B]">
                    {ver.versionCode}
                  </span>
                  <StatusTag label={ver.status} tone={mapWorkflowTone(ver.status)} />
                </div>
                <div className="text-sm font-semibold text-[#24334B] mt-1.5">{ver.title}</div>
                <div className="text-[11px] font-mono-num text-[#5B6B84] mt-1">
                  Hiệu lực từ: {formatVnDate(ver.effectiveFrom)}
                </div>
              </button>
            );
          })}
        </Panel>

        {selected && (
          <div className="v4-page-stack">
            <Panel className="p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-sm font-bold text-[#D7193F]">
                      {selected.versionCode}
                    </span>
                    <StatusTag label={selected.status} tone={mapWorkflowTone(selected.status)} />
                  </div>
                  <h2 className="text-lg font-semibold text-[#24334B] mt-1">{selected.title}</h2>
                  <p className="text-xs text-[#5B6B84] mt-1">{selected.note}</p>
                </div>
                <div className="text-right text-xs text-[#5B6B84] shrink-0">
                  <div>
                    Hiệu lực:{' '}
                    <strong className="font-mono-num text-[#24334B]">
                      {formatVnDate(selected.effectiveFrom)}
                    </strong>
                  </div>
                  <div className="mt-0.5">Tạo bởi: {selected.createdBy}</div>
                </div>
              </div>
            </Panel>

            <Panel className="v4-card">
              <div className="v4-strict-grid2">
                <div><h3 className="font-semibold">Ngưỡng đạt &amp; trọng số học tập</h3>{[['Ngưỡng đạt',selected.groups.academic.passScore+'/100'],['Quiz',selected.groups.academic.quizWeight+'%'],['Bài tập',selected.groups.academic.assignmentWeight+'%'],['Cuối khóa',selected.groups.academic.finalExamWeight+'%']].map(([label,value])=><div className="v4-strict-chart-row" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
                <div><h3 className="font-semibold">Quy định chấm công</h3>{[['Giờ vào ca',selected.groups.attendance.shiftStart],['Giờ tan ca',selected.groups.attendance.shiftEnd],['Ngưỡng trễ',selected.groups.attendance.lateThreshold],['Chuyên cần tối thiểu',selected.groups.attendance.minAttendancePercent+'%']].map(([label,value])=><div className="v4-strict-chart-row" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
                <div><h3 className="font-semibold">Thực hành &amp; KPI</h3><div className="v4-strict-chart-row"><span>Thực hành tối thiểu/tuần</span><strong>{selected.groups.kpi.minWeeklyHours} giờ</strong></div><div className="v4-strict-chart-row"><span>Duyệt trước khi công bố</span><StatusTag label={selected.groups.kpi.requireMentorApprovalBeforePublish?'Bắt buộc':'Không'} tone={selected.groups.kpi.requireMentorApprovalBeforePublish?'success':'neutral'}/></div><div className="v4-strict-chart-row"><span>Giữ khoảng ước lượng</span><StatusTag label={selected.groups.kpi.allowRangeEvaluation?'Bật':'Tắt'} tone={selected.groups.kpi.allowRangeEvaluation?'success':'neutral'}/></div></div>
                <div><h3 className="font-semibold">Điểm &amp; tổng tạm tính</h3><div className="v4-strict-chart-row"><span>Loại điểm đang ẩn</span><StatusTag label={selected.groups.visibility.hidePendingComponentScores?'Bật':'Tắt'} tone={selected.groups.visibility.hidePendingComponentScores?'success':'neutral'}/></div><div className="v4-strict-chart-row"><span>Hiển thị nhãn tạm tính</span><StatusTag label={selected.groups.visibility.allowProvisionalTotal?'Bật':'Tắt'} tone={selected.groups.visibility.allowProvisionalTotal?'success':'neutral'}/></div></div>
              </div>
            </Panel>
            <Panel className="v4-card"><div className="v4-card-head"><h2>Lộ trình chương trình</h2></div>{parseProgramConfig(selected.rawConfig).templates.roadmapPhases.map(phase=><div className="v4-list-row" key={phase.order}><StatusTag label={phase.weekLabel} tone="navy"/><span><strong>{phase.title}</strong><small>{phase.targetOutcome}</small></span></div>)}</Panel>
          </div>
        )}
      </div>

      <details className="v4-strict-note"><summary>Lưu ý định mức</summary><div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/75 flex items-start gap-3 text-xs text-amber-950">
        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <strong className="font-semibold">Lưu ý định mức:</strong> Các ngưỡng điểm đạt, ngưỡng trễ (08:05 cho ca 08:00–17:00) và ngưỡng KPI (90% / 70%) cần người phụ trách đào tạo chi nhánh rà soát trước khi ban hành cho đợt mới.
        </div>
      </div></details>

      <Modal open={compareOpen} onClose={()=>setCompareOpen(false)} title="So sánh phiên bản" maxWidth="max-w-5xl">
        <div className="overflow-x-auto"><table className="w-full border-collapse text-left"><thead><tr><th>Định mức</th>{state.programVersions.map(v=><th key={v.id}>{v.versionCode}</th>)}</tr></thead><tbody>
        {([['Hiệu lực',(v:typeof state.programVersions[number])=>formatVnDate(v.effectiveFrom)],['Ngưỡng đạt',(v:typeof state.programVersions[number])=>v.groups.academic.passScore+'/100'],['Quiz',(v:typeof state.programVersions[number])=>v.groups.academic.quizWeight+'%'],['Bài tập',(v:typeof state.programVersions[number])=>v.groups.academic.assignmentWeight+'%'],['Cuối khóa',(v:typeof state.programVersions[number])=>v.groups.academic.finalExamWeight+'%'],['Ngưỡng trễ',(v:typeof state.programVersions[number])=>v.groups.attendance.lateThreshold],['Chuyên cần',(v:typeof state.programVersions[number])=>v.groups.attendance.minAttendancePercent+'%'],['Thực hành/tuần',(v:typeof state.programVersions[number])=>v.groups.kpi.minWeeklyHours+' giờ']] as const).map(([label,read])=><tr key={label}><td>{label}</td>{state.programVersions.map(v=><td key={v.id}>{read(v)}</td>)}</tr>)}
        </tbody></table></div>
      </Modal>
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Tạo phiên bản chương trình hiệu lực tương lai"
        subtitle="Giữ nguyên toàn bộ kết quả của các đợt đang chạy theo phiên bản cũ."
      >
        <div className="space-y-4">
          {vErr && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
              {vErr}
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="prog-v-code" className="block text-xs font-semibold text-[#24334B] mb-1">
                Mã phiên bản *
              </label>
              <input
                id="prog-v-code"
                type="text"
                value={vCode}
                onChange={(e) => setVCode(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="prog-v-effective" className="block text-xs font-semibold text-[#24334B] mb-1">
                Ngày hiệu lực tương lai *
              </label>
              <input
                id="prog-v-effective"
                type="date"
                value={vEffective}
                onChange={(e) => setVEffective(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
          </div>
          <div>
            <label htmlFor="prog-v-title" className="block text-xs font-semibold text-[#24334B] mb-1">
              Tên phiên bản *
            </label>
            <input
              id="prog-v-title"
              type="text"
              value={vTitle}
              onChange={(e) => setVTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>
          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] text-[#5B6B84] mb-1">Ngưỡng đạt (/100)</label>
              <input
                type="number"
                value={vPass}
                onChange={(e) => setVPass(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#5B6B84] mb-1">Quiz (%)</label>
              <input
                type="number"
                value={vQuizW}
                onChange={(e) => setVQuizW(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#5B6B84] mb-1">Bài tập (%)</label>
              <input
                type="number"
                value={vAsgW}
                onChange={(e) => setVAsgW(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#5B6B84] mb-1">Cuối khóa (%)</label>
              <input
                type="number"
                value={vFinalW}
                onChange={(e) => setVFinalW(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-[#5B6B84] mb-1">Ngưỡng trễ</label>
              <input
                type="time"
                value={vLate}
                onChange={(e) => setVLate(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#5B6B84] mb-1">Chuyên cần (%)</label>
              <input
                type="number"
                value={vMinAtt}
                onChange={(e) => setVMinAtt(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-[11px] text-[#5B6B84] mb-1">Giờ thực hành/tuần</label>
              <input
                type="number"
                value={vMinHours}
                onChange={(e) => setVMinHours(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-[#24334B]">
            <input
              type="checkbox"
              checked={vHidePending}
              onChange={(e) => setVHidePending(e.target.checked)}
              className="accent-[#D7193F]"
            />
            Bảo vệ không lộ điểm ẩn qua tổng tạm tính
          </label>
          <div className="space-y-2 rounded-xl border border-[#E4E8F0] p-3">
            <div className="flex items-center justify-between"><div><div className="text-xs font-semibold">Lộ trình tuần của phiên bản mới</div><p className="text-[11px] text-[#5B6B84]">Sao chép từ phiên bản đang chọn; SSI 01 và các đợt cũ được giữ nguyên.</p></div><button type="button" onClick={()=>setVRoadmap(prev=>{const last=prev[prev.length-1];return [...prev,{order:prev.length+1,weekFrom:(last?.weekTo||0)+1,weekTo:(last?.weekTo||0)+4,weekLabel:'',title:'Giai đoạn mới',targetOutcome:'',targets:{...(last?.targets||{})}}];})} className="text-xs text-[#D7193F] font-semibold">+ Thêm giai đoạn</button></div>
            <div className="max-h-64 overflow-y-auto space-y-2">{vRoadmap.map((phase,index)=><div key={index} className="grid grid-cols-12 gap-2 items-center text-xs">
              <input type="number" min={1} aria-label={`Từ tuần giai đoạn ${index+1}`} value={phase.weekFrom} onChange={e=>setVRoadmap(prev=>prev.map((p,i)=>i===index?{...p,weekFrom:Number(e.target.value)}:p))} className="col-span-2 px-2 py-1.5 rounded border" />
              <input type="number" min={1} aria-label={`Đến tuần giai đoạn ${index+1}`} value={phase.weekTo} onChange={e=>setVRoadmap(prev=>prev.map((p,i)=>i===index?{...p,weekTo:Number(e.target.value)}:p))} className="col-span-2 px-2 py-1.5 rounded border" />
              <input aria-label={`Tên giai đoạn ${index+1}`} value={phase.title} onChange={e=>setVRoadmap(prev=>prev.map((p,i)=>i===index?{...p,title:e.target.value}:p))} className="col-span-3 px-2 py-1.5 rounded border" />
              <input aria-label={`Kết quả giai đoạn ${index+1}`} value={phase.targetOutcome} onChange={e=>setVRoadmap(prev=>prev.map((p,i)=>i===index?{...p,targetOutcome:e.target.value}:p))} className="col-span-4 px-2 py-1.5 rounded border" />
              <button type="button" disabled={vRoadmap.length<=1} onClick={()=>setVRoadmap(prev=>prev.filter((_,i)=>i!==index))} className="col-span-1 text-[#D7193F] disabled:opacity-30" aria-label={`Bỏ giai đoạn ${index+1}`}>×</button>
            </div>)}</div>
          </div>
          <div>
            <label htmlFor="prog-v-note" className="block text-xs font-semibold text-[#24334B] mb-1">
              Ghi chú phiên bản
            </label>
            <input
              id="prog-v-note"
              type="text"
              value={vNote}
              onChange={(e) => setVNote(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E8F0]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[#E4E8F0] text-sm font-medium"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleValidateAndConfirm}
              className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335]"
            >
              Lưu phiên bản tương lai
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={commitFutureVersion}
        title="Xác nhận phát hành phiên bản hiệu lực tương lai"
        message={`Phiên bản ${vCode} sẽ có hiệu lực từ ${formatVnDate(vEffective)}.`}
        confirmLabel="Tạo phiên bản"
      />
    </div>
  );
};
