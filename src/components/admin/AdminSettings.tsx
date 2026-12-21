import React, { useState,useEffect } from 'react';
import {apiClient} from '../../services/apiClient';
import { BellRing, Clock, History, Save, Server, ShieldCheck } from 'lucide-react';
import { DEFAULT_SHIFT_CONFIG } from '../../../shared/time';
import { WEEK_DAYS } from '../../../shared/internship-policy';
import type { BackendHealthStatus, LmsStoreState } from '../../types/lms';
import { formatVnDateTime } from '../../utils/lmsHelpers';
import { Panel, StatusTag } from '../common/UiPrimitives';

interface AdminSettingsProps {
  state: LmsStoreState;
  health: BackendHealthStatus | null;
  onUpdateSetting: (key: string, value: Record<string, unknown>) => Promise<boolean>;
  onManagerScopeChange: (intakeId: string, managerId: string, isActive: boolean) => Promise<boolean>;
  onRunReminders: () => Promise<void>;
}

export const AdminSettings: React.FC<AdminSettingsProps> = ({
  state,
  health,
  onUpdateSetting,
  onRunReminders,
  onManagerScopeChange,
}) => {
  const shiftCfg = (state.systemSettings.attendance_shift || {}) as Record<string, unknown>;
  const journalCfg = (state.systemSettings.journal_deadline || {}) as Record<string, unknown>;

  const [shiftName, setShiftName] = useState(
    String(shiftCfg.shiftName || DEFAULT_SHIFT_CONFIG.shiftName)
  );
  const [shiftStart, setShiftStart] = useState(
    String(shiftCfg.shiftStart || DEFAULT_SHIFT_CONFIG.shiftStart)
  );
  const [shiftEnd, setShiftEnd] = useState(
    String(shiftCfg.shiftEnd || DEFAULT_SHIFT_CONFIG.shiftEnd)
  );
  const [lateThreshold, setLateThreshold] = useState(
    String(shiftCfg.lateThreshold || DEFAULT_SHIFT_CONFIG.lateThreshold)
  );
  const [minAttendancePercent, setMinAttendancePercent] = useState(
    Number(shiftCfg.minAttendancePercent ?? DEFAULT_SHIFT_CONFIG.minAttendancePercent)
  );

  const [deadlineDay, setDeadlineDay] = useState(String(journalCfg.dayOfWeek || 'Chủ nhật'));
  const [deadlineHour, setDeadlineHour] = useState(Number(journalCfg.hour ?? 20));
  const [deadlineMinute, setDeadlineMinute] = useState(Number(journalCfg.minute ?? 0));
  const [saving, setSaving] = useState(false);
  const [managerId, setManagerId] = useState('');
  const [intakeId, setIntakeId] = useState('');
  const [operations,setOperations]=useState<Awaited<ReturnType<typeof apiClient.getOperations>>|null>(null),[opsError,setOpsError]=useState('');
  const refreshOperations=()=>{void apiClient.getOperations().then(value=>{setOperations(value);setOpsError('');}).catch(()=>setOpsError('Chưa đọc được trạng thái vận hành. Hãy kiểm tra lại kết nối.'));};
  useEffect(refreshOperations,[]);

  const handleSaveSettings = async () => {
    setSaving(true);
    try {
      const shiftSaved = await onUpdateSetting('attendance_shift', {
        shiftName: shiftName.trim() || DEFAULT_SHIFT_CONFIG.shiftName,
        shiftStart,
        shiftEnd,
        lateThreshold,
        minAttendancePercent,
      });
      if (!shiftSaved) return;
      await onUpdateSetting('journal_deadline', {
        dayOfWeek: deadlineDay,
        hour: deadlineHour,
        minute: deadlineMinute,
      });
    } finally {
      setSaving(false);
    }
  };

  const [settingsTab,setSettingsTab] = useState<"config"|"operations"|"scope"|"audit">("config");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
            Cấu hình &amp; audit
          </h1>
          <p className="text-sm text-[#5B6B84] mt-1">
            Quản lý ca chấm công chuẩn (UTC+7), hạn nộp nhật ký tuần, nhắc hạn tự động và nhật ký kiểm toán máy chủ.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void onRunReminders()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#24334B] text-white text-sm font-semibold hover:bg-[#192436]"
        >
          <BellRing className="w-4 h-4" />
          Gửi nhắc hạn nhật ký &amp; bài tập
        </button>
      </div>

      <div className="ssi-v4-directory-tabs" role="group" aria-label="Phân mục cấu hình">
        {([['config','Cấu hình'],['operations','Vận hành'],['scope','Phân quyền báo cáo'],['audit','Nhật ký audit']] as const).map(([key,label])=><button key={key} type="button" aria-pressed={settingsTab===key} onClick={()=>setSettingsTab(key)}>{label}</button>)}
      </div>
      <div className="v4-page-stack" style={settingsTab==='operations'?undefined:{display:'none'}}>
      <Panel className="p-5 space-y-3">
        <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">Kiểm tra vận hành thực tế</h2><button type="button" onClick={refreshOperations} className="text-sm underline">Kiểm tra lại trạng thái</button></div>
        {opsError&&<p role="alert" className="text-sm text-[#B91335]">{opsError}</p>}
        {operations&&<div className="grid grid-cols-3 gap-4 text-sm">
          <p>DB/Storage: <strong>{operations.readiness.ok?'Sẵn sàng':'Cần kiểm tra'}</strong></p>
          <p>Database: {(operations.metrics.databaseBytes/1e6).toFixed(2)} MB</p>
          <p>Storage: {(operations.metrics.storageBytes/1e6).toFixed(2)} MB · {operations.metrics.storageObjects} tệp</p>
          <p>Cron: <strong>{operations.metrics.cron?.active&&operations.metrics.cron.lastStatus==='succeeded'&&Date.now()-Date.parse(operations.metrics.cron.lastFinishedAt)<15*60000?'Hoạt động':'Chưa xác nhận / quá hạn'}</strong></p>
          <p>API 5xx trong instance hiện tại: {operations.api.failures}</p>
        </div>}
        <p className="text-xs text-[#56657A]">Số lỗi API chỉ thuộc instance đang trả lời, có thể về 0 khi restart/cold start. Đây là kiểm tra tại thời điểm mở trang, chưa phải giám sát liên tục. Egress và hạn mức tháng cần xem Usage dashboard của nhà cung cấp.</p>
      </Panel>
      {/* Live Infrastructure Status */}
      <Panel className="p-5">
        <div className="flex items-center gap-2 mb-3">
          <Server className="w-4 h-4 text-[#D7193F]" />
          <h2 className="text-sm font-semibold text-[#24334B]">Trạng thái hạ tầng máy chủ</h2>
        </div>
        <div className="grid grid-cols-4 gap-4 text-xs">
          <div className="p-3 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
            <div className="text-[#5B6B84]">Database &amp; Auth</div>
            <div className="mt-1">
              <StatusTag
                label={health?.configured ? 'Đã cấu hình Supabase' : 'Chưa cấu hình'}
                tone={health?.configured ? 'success' : 'danger'}
              />
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
            <div className="text-[#5B6B84]">Kho lưu trữ tệp riêng</div>
            <div className="font-mono-num font-semibold text-[#24334B] mt-1.5">
              {health?.storageBucket || 'ssi-private-files'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
            <div className="text-[#5B6B84]">Đăng nhập Google / Gmail</div>
            <div className="mt-1">
              <StatusTag
                label={health?.googleOAuthConfigured ? 'Đã cấu hình' : 'Chưa bật'}
                tone={health?.googleOAuthConfigured ? 'success' : 'neutral'}
              />
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
            <div className="text-[#5B6B84]">Giờ máy chủ (UTC+7)</div>
            <div className="font-mono-num font-semibold text-[#24334B] mt-1.5">
              {state.serverVnNow.time} · {state.serverVnNow.date}
            </div>
          </div>
        </div>
      </Panel>

      </div>
      <div hidden={settingsTab!=='scope'}>
      {/* Shift & Journal Deadline Settings */}
      <Panel className="p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#24334B]">Phạm vi báo cáo của quản lý</h2>
        <p className="text-sm text-[#5B6B84]">Quản lý chỉ xem số liệu tổng hợp của đợt được phân công.</p>
        <div className="flex gap-3 items-center">
          <select aria-label="Tài khoản quản lý" value={managerId} onChange={e => setManagerId(e.target.value)} className="p-3 border rounded-xl flex-1">
            <option value="">Chọn quản lý</option>{state.users.filter(u => u.role === 'manager').map(u => <option key={u.id} value={u.id}>{u.name} · {u.code}</option>)}
          </select>
          <select aria-label="Đợt được xem báo cáo" value={intakeId} onChange={e => setIntakeId(e.target.value)} className="p-3 border rounded-xl flex-1">
            <option value="">Chọn đợt</option>{state.cohorts.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
          <button disabled={!managerId || !intakeId || saving} className="bg-[#D7193F] text-white px-4 py-3 rounded-xl disabled:opacity-50" onClick={async () => {setSaving(true);try{await onManagerScopeChange(intakeId,managerId,true);}finally{setSaving(false);}}}>Cấp quyền</button>
        </div>
        {(state.managerScopes ?? []).filter(s => s.isActive).map(s => <div key={`${s.intakeId}:${s.managerId}`} className="flex justify-between text-sm border-t pt-3">
          <span>{state.users.find(u => u.id === s.managerId)?.name} · {state.cohorts.find(i => i.id === s.intakeId)?.name}</span>
          <button disabled={saving} className="text-[#D7193F] font-semibold" onClick={async () => {setSaving(true);try{await onManagerScopeChange(s.intakeId,s.managerId,false);}finally{setSaving(false);}}}>Thu hồi</button>
        </div>)}
      </Panel>
      </div>
      <div hidden={settingsTab!=='config'}>
        <Panel className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#D7193F]" />
            <h2 className="text-base font-semibold text-[#24334B]">
              Ca chấm công &amp; Hạn nhật ký tuần
            </h2>
          </div>

          <div>
            <label htmlFor="set-shift-name" className="block text-xs font-semibold text-[#24334B] mb-1">
              Tên ca làm việc
            </label>
            <input
              id="set-shift-name"
              type="text"
              value={shiftName}
              onChange={(e) => setShiftName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-[#E4E8F0] text-sm"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="set-shift-start" className="block text-xs font-semibold text-[#24334B] mb-1">
                Vào ca
              </label>
              <input
                id="set-shift-start"
                type="time"
                value={shiftStart}
                onChange={(e) => setShiftStart(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="set-shift-end" className="block text-xs font-semibold text-[#24334B] mb-1">
                Tan ca
              </label>
              <input
                id="set-shift-end"
                type="time"
                value={shiftEnd}
                onChange={(e) => setShiftEnd(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="set-late-thresh" className="block text-xs font-semibold text-[#24334B] mb-1">
                Ngưỡng trễ
              </label>
              <input
                id="set-late-thresh"
                type="time"
                value={lateThreshold}
                onChange={(e) => setLateThreshold(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="set-min-att" className="block text-xs font-semibold text-[#24334B] mb-1">
                Chuyên cần tối thiểu (%)
              </label>
              <input
                id="set-min-att"
                type="number"
                min={0}
                max={100}
                value={minAttendancePercent}
                onChange={(e) => setMinAttendancePercent(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="set-j-day" className="block text-xs font-semibold text-[#24334B] mb-1">
                Hạn nhật ký (Thứ)
              </label>
              <select
                id="set-j-day"
                value={deadlineDay}
                onChange={(e) => setDeadlineDay(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#E4E8F0] text-sm"
              >{WEEK_DAYS.map(day => <option key={day}>{day}</option>)}</select>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label htmlFor="set-j-hour" className="block text-xs font-semibold text-[#24334B] mb-1">
                  Giờ
                </label>
                <input
                  id="set-j-hour"
                  type="number"
                  min={0}
                  max={23}
                  value={deadlineHour}
                  onChange={(e) => setDeadlineHour(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="set-j-min" className="block text-xs font-semibold text-[#24334B] mb-1">
                  Phút
                </label>
                <input
                  id="set-j-min"
                  type="number"
                  min={0}
                  max={59}
                  value={deadlineMinute}
                  onChange={(e) => setDeadlineMinute(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
                />
              </div>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveSettings()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Đang lưu...' : 'Lưu cấu hình'}
            </button>
          </div>
        </Panel>

      </div>
      <div hidden={settingsTab!=='audit'}>
        <Panel className="p-6 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#24334B]" />
              <h2 className="text-base font-semibold text-[#24334B]">
                Nhật ký Audit hệ thống ({state.auditLogs.length})
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" /> Chỉ đọc (Append-only)
            </span>
          </div>

          <div className="divide-y divide-[#EEF1F6] text-xs">
            {state.auditLogs.length === 0 ? (
              <p className="text-[#5B6B84] py-4">Chưa có bản ghi kiểm toán nào.</p>
            ) : (
              state.auditLogs.slice(0, 50).map((log) => (
                <div key={log.id} className="py-2.5 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#24334B]">{log.action}</span>
                    <span className="font-mono-num text-[#56657A]">
                      {formatVnDateTime(log.serverTime)}
                    </span>
                  </div>
                  <div className="text-[#5B6B84]">
                    Đối tượng: <code className="font-mono-num">{log.entityType}</code> · Lý do:{' '}
                    {log.reason || '—'}
                  </div>
                </div>
              ))
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
};
