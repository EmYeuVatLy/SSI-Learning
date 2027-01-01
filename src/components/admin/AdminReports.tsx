import type { Notice } from '../common/Feedback';
import { MetricCard, Meter } from '../v4/Primitives';
import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Download,
  FileSpreadsheet,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { LmsStoreState, UserProfile } from '../../types/lms';
import { apiClient, ApiError } from '../../services/apiClient';
import { exportReportCsv, printReport } from '../../services/reportExport';
import { isNative } from '../../services/native';
import {
  canViewPrivateProfile,
  computeLearnerResults,
  formatVnDate,
  getVisibleUsersForActor,
} from '../../utils/lmsHelpers';
import {
  EmptyState,
  Modal,
  Panel,
  SkeletonRows,
  StatusTag,
  mapWorkflowTone,
} from '../common/UiPrimitives';

interface AdminReportsProps {
  state: LmsStoreState;
  actor: UserProfile;
  onShowToast: (type: 'success' | 'error' | 'info', message: Notice) => void;
}

interface SummaryResponse {
  intakes: Array<{ id: string; code: string; name: string; status: string }>;
  summaryRows: Array<{
    intakeId: string;
    intakeCode: string;
    intakeName: string;
    intakeStatus: string;
    activeLearners: number|null;
    totalLearners: number|null;
    attendanceConfirmedOnTime: number|null;
    attendanceConfirmedLate: number|null;
    avgPublishedKpiPercent: number | null;
  }>;
  limitations?:string;
}

export const AdminReports: React.FC<AdminReportsProps> = ({
  state,
  actor,
  onShowToast,
}) => {
  const serverToday = state.serverVnNow.date;
  const defaultFrom = `${serverToday.slice(0, 7)}-01`;

  const [cohortFilter, setCohortFilter] = useState('all');
  const [histFrom, setHistFrom] = useState(defaultFrom);
  const [histTo, setHistTo] = useState(serverToday);
  const reportFilters=useMemo(()=>({from:histFrom,to:histTo,asOf:histTo<serverToday?histTo+'T23:59:59.999+07:00':undefined}),[histFrom,histTo,serverToday]);
  const [dossierUser, setDossierUser] = useState<UserProfile | null>(null);

  const [summaryData, setSummaryData] = useState<SummaryResponse | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  const isManager = actor.role === 'manager';
  const showPrivateNotes = canViewPrivateProfile(actor);

  useEffect(() => {
    let cancelled = false;
    setSummaryLoading(true);
    setSummaryError(null);
    apiClient
      .getReportSummary(cohortFilter === 'all' ? undefined : cohortFilter,reportFilters)
      .then((res) => {
        if (!cancelled) setSummaryData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setSummaryError(
            err instanceof ApiError
              ? err.message
              : 'Không thể tải báo cáo tổng hợp từ máy chủ.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setSummaryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cohortFilter,reportFilters]);

  const visibleLearners = useMemo(() => {
    if (isManager) return [];
    return getVisibleUsersForActor(state, actor);
  }, [state, actor, isManager]);

  const reportRows = useMemo(() => {
    if (isManager) return [];
    return visibleLearners
      .filter((u) => (cohortFilter === 'all' ? true : u.cohortId === cohortFilter))
      .map((u) => {
        const res = computeLearnerResults(state, u.id);
        const periodAttendance = state.attendance.filter(
          (a) =>
            !a.archived &&
            a.userId === u.id &&
            a.date >= histFrom &&
            a.date <= histTo &&
            a.checkInStatus === 'Đã xác nhận' &&
            a.checkOutStatus === 'Đã xác nhận'
        );
        const onTimeCount = periodAttendance.filter((a) => a.conclusion === 'Đúng giờ').length;
        const lateCount = periodAttendance.filter((a) => a.conclusion === 'Trễ').length;

        const periodCourses = state.courses.filter(
          (c) => c.enrolledUserIds.includes(u.id) && c.startDate <= histTo
        );

        const historyEntries = state.lifecycleHistory.filter(
          (h) => h.userId === u.id && h.date >= histFrom && h.date <= histTo
        );

        return {
          user: u,
          courseCount: histTo<serverToday?null:periodCourses.length,
          academicAvg:
            histTo<serverToday?'Chưa có snapshot điểm':res.provisionalAverage !== null ? `${res.provisionalAverage}/100` : 'Chưa chấm',
          attendanceSummary: histTo<serverToday?'Chưa tái dựng trạng thái công':`${periodAttendance.length} ngày (${onTimeCount} đúng · ${lateCount} trễ)`,
          kpiSummary: histTo<serverToday?'Xem snapshot ở bảng tổng hợp':res.kpiResult.publishedRangeLabel || 'Chưa duyệt/công bố',
          historyEntries,
        };
      });
  }, [isManager, visibleLearners, cohortFilter, histFrom, histTo, state]);

  const handleExportCsv = async () => {
    if (exportingCsv) return;
    setExportingCsv(true);
    try {
      const csvText = await apiClient.downloadReportCsv(
        cohortFilter === 'all' ? undefined : cohortFilter,reportFilters
      );
      const filename = isManager
        ? `SSI_Training_BaoCaoTongHop_${serverToday}.csv`
        : `SSI_Training_BaoCaoTongHop_${histFrom}_${histTo}.csv`;
      await exportReportCsv(csvText, filename);
      if (isNative()) return;
      onShowToast(
        'success',
        {title:'Đã xuất báo cáo CSV',detail:isManager
          ? 'Tệp tổng hợp theo đợt không chứa thông tin cá nhân hoặc ghi chú riêng.'
          : 'Tệp tổng hợp sử dụng bộ lọc hiện tại và có ghi chú về phạm vi dữ liệu.'}
      );
    } catch (err) {
      onShowToast(
        'error',
        err instanceof ApiError ? err.message : 'Không thể tải báo cáo CSV từ máy chủ.'
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const intakeOptions = summaryData?.intakes.length
    ? summaryData.intakes
    : state.cohorts.map((c) => ({ id: c.id, code: c.code, name: c.name, status: c.status }));

  const summaryRows = summaryData?.summaryRows ?? [];
  const validRows = !summaryLoading&&!summaryError ? summaryRows : [];
  const hasCounts = validRows.length>0 && validRows.every(r=>r.totalLearners!=null);
  const totalLearners=hasCounts?validRows.reduce((sum,r)=>sum+(r.totalLearners??0),0):null;
  const kpiRows=validRows.filter(r=>r.avgPublishedKpiPercent!=null);
  const cohortKpi=kpiRows.length?Math.round(kpiRows.reduce((sum,r)=>sum+(r.avgPublishedKpiPercent??0),0)/kpiRows.length):null;
  const academicValues=reportRows.map(r=>r.academicAvg.match(/^([0-9]+(?:[.][0-9]+)?)\/100$/)?.[1]).filter((v):v is string=>v!=null).map(Number);
  const averageAcademic=academicValues.length?Math.round(academicValues.reduce((a,b)=>a+b,0)/academicValues.length):null;
  const hasAttendance=validRows.length>0&&validRows.every(r=>r.attendanceConfirmedOnTime!=null&&r.attendanceConfirmedLate!=null);
  const confirmed=hasAttendance?validRows.reduce((sum,r)=>sum+(r.attendanceConfirmedOnTime??0)+(r.attendanceConfirmedLate??0),0):null;

  return (
    <div className="v4-page-stack ssi-summary-report">
      <div className="v4-page-head v4-strict-head">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
            {isManager
              ? 'Báo cáo tổng hợp theo Đợt thực tập'
              : 'Báo cáo'}
          </h1>
          <p className="text-sm text-[#5B6B84] mt-1">
            {isManager
              ? 'Tổng hợp số liệu theo đợt từ máy chủ. Vai trò Quản lý tổng hợp không truy cập danh sách PII cá nhân hay ghi chú riêng.'
              : 'Tổng hợp theo đợt và tra cứu hồ sơ.'}
          </p>
        </div>

        <div className="v4-strict-actions"><button type="button" className="v4-btn" onClick={() => void printReport().catch(() => onShowToast('error', 'Chưa mở được hộp thoại in.'))}>In / PDF</button><button
          type="button"
          disabled={exportingCsv || summaryLoading || !!summaryError || !summaryData}
          onClick={() => void handleExportCsv()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#D7193F] text-white text-sm font-semibold hover:bg-[#B91335] disabled:opacity-50 whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          {exportingCsv
            ? 'Đang xuất CSV...'
            : `Xuất CSV tổng hợp (${summaryRows.length} đợt)`}
        </button></div>
      </div>

      {/* Filter + Security Notice */}
      <div className="v4-strict-toolbar v4-strict-report-filters" data-report-filter>
        <div className="flex flex-wrap items-end gap-4">
          {!isManager && (
            <>
              <div>
                <label
                  htmlFor="report-hist-from"
                  className="block text-[11px] font-semibold text-[#5B6B84] mb-1"
                >
                  Từ ngày
                </label>
                <input
                  id="report-hist-from"
                  type="date"
                  value={histFrom}
                  onChange={(e) => setHistFrom(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
                />
              </div>
              <div>
                <label
                  htmlFor="report-hist-to"
                  className="block text-[11px] font-semibold text-[#5B6B84] mb-1"
                >
                  Đến ngày
                </label>
                <input
                  id="report-hist-to"
                  type="date"
                  value={histTo}
                  onChange={(e) => setHistTo(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-[#E4E8F0] text-sm font-mono-num"
                />
              </div>
            </>
          )}
          <div>
            <label
              htmlFor="report-cohort-filter"
              className="block text-[11px] font-semibold text-[#5B6B84] mb-1"
            >
              Đợt thực tập
            </label>
            <select
              id="report-cohort-filter"
              value={cohortFilter}
              onChange={(e) => setCohortFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-[#E4E8F0] text-sm bg-white"
            >
              <option value="all">Tất cả các đợt được phân quyền</option>
              {intakeOptions.map((co) => (
                <option key={co.id} value={co.id}>
                  {co.code} · {co.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button type="button" className="v4-btn" onClick={()=>{setHistFrom(defaultFrom);setHistTo(serverToday);setCohortFilter('all')}}>Đặt lại</button>

      </div>
      <div className="v4-strict-grid4">
        <MetricCard label="Học viên" value={totalLearners??'—'} detail="Tổng lượt theo đợt" icon={<UserCheck size={17}/>}/>
        <MetricCard label="Điểm học tập TB" value={averageAcademic==null?'—':<>{averageAcademic}<small>/100</small></>} detail={isManager?'Chỉ tổng hợp theo đợt':'Điểm đã công bố'} icon={<FileSpreadsheet size={17}/>}/>
        <MetricCard label="KPI công bố TB" value={cohortKpi==null?'—':cohortKpi+'%'} detail="TB các đợt có KPI công bố" icon={<BarChart3 size={17}/>}/>
        <MetricCard label="Công xác nhận" value={confirmed==null?'—':<>{confirmed} <small>ngày</small></>} detail="Tổng công đúng giờ và đi trễ" icon={<ShieldCheck size={17}/>}/>
      </div>
      <div className="v4-strict-grid2">
        <Panel className="v4-card"><div className="v4-card-head"><h2>KPI công bố theo đợt</h2></div>{validRows.length?validRows.map(row=><div className="v4-strict-chart-row" key={row.intakeId}><span>{row.intakeCode}</span><Meter value={row.avgPublishedKpiPercent} label={'KPI '+row.intakeCode}/></div>):<div className="v4-strict-note">{summaryLoading?'Đang tải báo cáo…':'Chưa có dữ liệu trong kỳ'}</div>}</Panel>
        <Panel className="v4-card">
          <div className="v4-card-head"><h2>Công đúng giờ và đi trễ</h2></div>
          {validRows.length ? validRows.map(({intakeId,intakeCode,attendanceConfirmedOnTime:onTime,attendanceConfirmedLate:late}) => (
            <div key={intakeId} className="v4-strict-chart-row">
              <span>{intakeCode}</span>
              <div className="report-attendance">
                <div><span>{onTime ?? '—'} đúng giờ</span><span>{late ?? '—'} trễ</span></div>
                {onTime != null && late != null && onTime + late > 0 &&
                  <div aria-hidden="true"><i style={{flexGrow:onTime}}/><i style={{flexGrow:late}}/></div>}
              </div>
            </div>
          )) : <div className="v4-strict-note">{summaryLoading ? 'Đang tải báo cáo…' : 'Chưa có dữ liệu trong kỳ'}</div>}
        </Panel>
      </div>
        <details className="v4-strict-note basis-full"><summary>Phạm vi dữ liệu &amp; bảo mật</summary><div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>
            {isManager
              ? 'Máy chủ chỉ trả số liệu tổng hợp theo đợt; ẩn hoàn toàn PII và ghi chú riêng'
              : 'CSV xuất từ máy chủ đã loại bỏ ghi chú riêng & chặn formula injection (=, +, -, @)'}
          </span>
        </div></details>
      {/* Aggregate Cohort Summary Table (Admin, Mentor, Manager) */}
      <Panel className="overflow-hidden">
        <div className="px-6 py-3.5 border-b border-[#E4E8F0] bg-[#FAFBFD] flex items-center justify-between text-xs text-[#5B6B84]">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#24334B]">
            <BarChart3 className="w-4 h-4 text-[#D7193F]" />
            Tổng hợp theo Đợt thực tập (dữ liệu từ máy chủ)
          </span>
          {isManager && (
            <span className="inline-flex items-center gap-1 text-[#5B6B84]">
              <Lock className="w-3.5 h-3.5" /> Chế độ Quản lý tổng hợp (Aggregate-only)
            </span>
          )}
        </div>

        {summaryData?.limitations && <p className="px-6 py-3 text-sm text-[#5B6B84] bg-[#F7F8FC]">{summaryData.limitations}</p>}
        {summaryLoading ? (
          <div className="p-6">
            <SkeletonRows rows={3} />
          </div>
        ) : summaryError ? (
          <div className="p-6">
            <EmptyState title="Không tải được báo cáo tổng hợp" description={summaryError} />
          </div>
        ) : summaryRows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Chưa có dữ liệu đợt trong phạm vi"
              description="Không tìm thấy đợt thực tập phù hợp bộ lọc hoặc phạm vi được giao."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-white border-b border-[#E4E8F0] text-xs font-semibold text-[#5B6B84]">
                  <th className="py-3 px-4">Mã đợt</th>
                  <th className="py-3 px-4">Tên đợt thực tập</th>
                  <th className="py-3 px-4">Trạng thái</th>
                  <th className="py-3 px-4 text-right">Đang tham gia</th>
                  <th className="py-3 px-4 text-right">Tổng học viên</th>
                  <th className="py-3 px-4 text-right">Công đúng giờ</th>
                  <th className="py-3 px-4 text-right">Công đi trễ</th>
                  <th className="py-3 px-4 text-right">KPI công bố TB</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF1F6]">
                {summaryRows.map((row) => (
                  <tr key={row.intakeId} className="hover:bg-[#FAFBFD]">
                    <td className="py-3.5 px-4 font-mono-num text-xs text-[#5B6B84]">
                      {row.intakeCode}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-[#24334B]">{row.intakeName}</td>
                    <td className="py-3.5 px-4">
                      <StatusTag
                        label={row.intakeStatus}
                        tone={mapWorkflowTone(row.intakeStatus)}
                      />
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-[#24334B]">
                      {row.activeLearners??'—'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num">{row.totalLearners??'—'}</td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-emerald-700">
                      {row.attendanceConfirmedOnTime??'—'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-amber-700">
                      {row.attendanceConfirmedLate??'—'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-[#24334B]">
                      {row.avgPublishedKpiPercent !== null
                        ? `${row.avgPublishedKpiPercent}%`
                        : 'Chưa công bố'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Individual Learner Table & Historical Dossier (Admin & Mentor ONLY) */}
      {!isManager && (
        <Panel className="overflow-hidden">
          <div className="px-6 py-3.5 border-b border-[#E4E8F0] bg-[#FAFBFD] flex items-center justify-between text-xs text-[#5B6B84]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#24334B]">
              <FileSpreadsheet className="w-4 h-4 text-[#D7193F]" />
              Chi tiết theo học viên · Kỳ dữ liệu lịch sử: {formatVnDate(histFrom)} –{' '}
              {formatVnDate(histTo)}
            </span>
          </div>

          {reportRows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="Không có dữ liệu học viên trong bộ lọc"
                description="Thử mở rộng khoảng ngày hoặc chọn tất cả các đợt."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-white border-b border-[#E4E8F0] text-xs font-semibold text-[#5B6B84]">
                    <th className="py-3 px-4">Mã</th>
                    <th className="py-3 px-4">Học viên</th>
                    <th className="py-3 px-4">Đợt</th>
                    <th className="py-3 px-4 text-right">Khóa</th>
                    <th className="py-3 px-4 text-right">Điểm HT</th>
                    <th className="py-3 px-4">Công xác nhận trong kỳ</th>
                    <th className="py-3 px-4">KPI công bố</th>
                    <th className="py-3 px-4 text-right">Hồ sơ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1F6]">
                  {reportRows.map((row) => (
                    <tr key={row.user.id} className="hover:bg-[#FAFBFD]">
                      <td className="py-3.5 px-4 font-mono-num text-xs text-[#5B6B84]">
                        {row.user.code}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[#24334B]">
                        {row.user.name}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#5B6B84]">{row.user.cohortName}</td>
                      <td className="py-3.5 px-4 text-right font-mono-num">{row.courseCount}</td>
                      <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-[#24334B]">
                        {row.academicAvg}
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-xs text-[#24334B]">
                        {row.attendanceSummary}
                      </td>
                      <td className="py-3.5 px-4 font-mono-num text-xs text-[#24334B]">
                        {row.kpiSummary}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setDossierUser(row.user)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-xs font-medium text-[#24334B] hover:border-[#D7193F]"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Xem hồ sơ
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {/* LEARNER DOSSIER MODAL (Admin & Mentor ONLY) */}
      {!isManager && (
        <Modal
          open={Boolean(dossierUser)}
          onClose={() => setDossierUser(null)}
          title={`Hồ sơ chi tiết: ${dossierUser?.name || ''}`}
          subtitle={
            dossierUser
              ? `${dossierUser.code} · ${dossierUser.cohortName} · Nhận việc ${formatVnDate(dossierUser.joinDate)}`
              : undefined
          }
          maxWidth="max-w-2xl"
        >
          {dossierUser &&
            (() => {
              const res = computeLearnerResults(state, dossierUser.id);
              const courses = state.courses.filter((c) =>
                c.enrolledUserIds.includes(dossierUser.id)
              );
              const history = state.lifecycleHistory.filter(
                (h) => h.userId === dossierUser.id
              );

              return (
                <div className="space-y-5 text-sm">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
                      <div className="text-xs text-[#5B6B84]">Điểm học tập</div>
                      <div className="text-lg font-bold font-mono-num text-[#24334B] mt-1">
                        {res.provisionalAverage !== null
                          ? `${res.provisionalAverage}/100`
                          : 'Chưa chấm'}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
                      <div className="text-xs text-[#5B6B84]">Công xác nhận</div>
                      <div className="text-lg font-bold font-mono-num text-[#24334B] mt-1">
                        {res.attendanceResult.verifiedDays} ngày
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0]">
                      <div className="text-xs text-[#5B6B84]">Trạng thái</div>
                      <div className="mt-1.5">
                        <StatusTag
                          label={dossierUser.lifecycleStatus}
                          tone={mapWorkflowTone(dossierUser.lifecycleStatus)}
                        />
                      </div>
                    </div>
                  </div>

                  {showPrivateNotes && dossierUser.privateNote && (
                    <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs">
                      <div className="font-semibold text-amber-900 mb-1">
                        Ghi chú riêng nội bộ (Admin / Mentor)
                      </div>
                      <div className="text-amber-950 leading-relaxed">
                        {dossierUser.privateNote}
                      </div>
                    </div>
                  )}

                  <div>
                    <h3 className="text-xs font-semibold text-[#5B6B84] mb-2">
                      Khóa học tham gia ({courses.length})
                    </h3>
                    <div className="space-y-1.5">
                      {courses.map((c) => (
                        <div
                          key={c.id}
                          className="px-3.5 py-2 rounded-xl border border-[#E4E8F0] flex items-center justify-between text-xs"
                        >
                          <span className="font-medium text-[#24334B]">{c.name}</span>
                          <span className="font-mono-num text-[#5B6B84]">{c.code}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold text-[#5B6B84] mb-2">
                      Lịch sử trước – sau (Tiếp nhận / Chuyển đợt / Trạng thái)
                    </h3>
                    {history.length === 0 ? (
                      <p className="text-xs text-[#5B6B84]">
                        Chưa có biến động trước–sau nào.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#EEF1F6] border border-[#E4E8F0] rounded-xl px-4">
                        {history.map((h) => (
                          <div key={h.id} className="py-2.5 text-xs">
                            <div className="flex items-center justify-between">
                              <strong className="text-[#24334B]">{h.action}</strong>
                              <span className="font-mono-num text-[#56657A]">
                                {formatVnDate(h.date)}
                              </span>
                            </div>
                            <div className="text-[#5B6B84] mt-0.5">
                              {h.fromCohort ? `${h.fromCohort} → ` : ''}
                              {h.toCohort || ''} · {h.toStatus} · Lý do: {h.reason}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
        </Modal>
      )}
    </div>
  );
};
