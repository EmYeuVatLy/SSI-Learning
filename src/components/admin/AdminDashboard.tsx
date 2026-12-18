import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Lock,
  Users,
} from 'lucide-react';
import type { AdminNavKey, LmsStoreState, UserProfile } from '../../types/lms';
import { apiClient } from '../../services/apiClient';
import { computeCourseProgress, getVisibleUsersForActor } from '../../utils/lmsHelpers';
import {
  InteractiveStatusChart,
  InteractiveWeeklyKpiChart,
  StatusChartBucket,
  WeeklyKpiBar,
} from '../common/BrandArtwork';
import { EmptyState, Panel, StatusTag, mapWorkflowTone } from '../common/UiPrimitives';

interface AdminDashboardProps {
  state: LmsStoreState;
  actor: UserProfile;
  onNavigate: (nav: AdminNavKey) => void;
}

interface ReportSummaryRow {
  intakeId: string;
  intakeCode: string;
  intakeName: string;
  intakeStatus: string;
  activeLearners: number|null;
  totalLearners: number|null;
  attendanceConfirmedOnTime: number|null;
  attendanceConfirmedLate: number|null;
  avgPublishedKpiPercent: number | null;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ state, actor, onNavigate }) => {
  const [selectedStatusBucket, setSelectedStatusBucket] = useState<string | null>(null);
  const [selectedWeekKey, setSelectedWeekKey] = useState<string | null>(null);
  const [showDetailedTable, setShowDetailedTable] = useState(true);
  const [managerRows, setManagerRows] = useState<ReportSummaryRow[]>([]);
  const [loadingSummary, setLoadingSummary] = useState(false);

  const isManager = actor.role === 'manager';

  useEffect(() => {
    if (!isManager) return;
    let active = true;
    setLoadingSummary(true);
    apiClient
      .getReportSummary()
      .then((res) => {
        if (active) setManagerRows(res.summaryRows || []);
      })
      .catch(() => {
        if (active) setManagerRows([]);
      })
      .finally(() => {
        if (active) setLoadingSummary(false);
      });
    return () => {
      active = false;
    };
  }, [isManager, state.cohorts.length]);

  const visibleLearners = useMemo(() => getVisibleUsersForActor(state, actor), [state, actor]);
  const visibleIds = useMemo(() => new Set(visibleLearners.map((u) => u.id)), [visibleLearners]);

  const visibleCourses = useMemo(() => {
    if (actor.role === 'mentor') {
      const assigned = new Set(actor.assignedCohortIds || []);
      return state.courses.filter((c) => assigned.has(c.cohortId));
    }
    return state.courses;
  }, [state.courses, actor]);

  const totalEnrollments = useMemo(
    () =>
      visibleCourses.reduce(
        (sum, c) => sum + c.enrolledUserIds.filter((id) => visibleIds.has(id)).length,
        0
      ),
    [visibleCourses, visibleIds]
  );

  const completionRate = useMemo(() => {
    if (visibleLearners.length === 0 || visibleCourses.length === 0) return null;
    let totalPairs = 0;
    let totalProgress = 0;
    for (const c of visibleCourses) {
      for (const uid of c.enrolledUserIds) {
        if (!visibleIds.has(uid)) continue;
        totalPairs += 1;
        totalProgress += computeCourseProgress(c, uid);
      }
    }
    return totalPairs > 0 ? Math.round(totalProgress / totalPairs) : null;
  }, [visibleCourses, visibleLearners.length, visibleIds]);

  const pendingClockCount = useMemo(
    () =>
      state.attendance.filter(
        (a) =>
          !a.archived &&
          visibleIds.has(a.userId) &&
          (a.checkInStatus === 'Chờ duyệt' ||
            a.checkOutStatus === 'Chờ duyệt' ||
            a.adjustmentRequest?.status === 'Chờ xử lý')
      ).length,
    [state.attendance, visibleIds]
  );

  const pendingApprovals = useMemo(
    () =>
      state.approvals.filter(
        (a) =>
          visibleIds.has(a.learnerId) &&
          (a.status === 'Chờ duyệt' || a.status === 'Đã gửi' || a.status === 'Yêu cầu sửa')
      ),
    [state.approvals, visibleIds]
  );

  const learnerRows = useMemo(() => {
    return visibleLearners.map((learner) => {
      const myCourses = visibleCourses.filter((c) => c.enrolledUserIds.includes(learner.id));
      const avgPct =
        myCourses.length > 0
          ? Math.round(
              myCourses.reduce((s, c) => s + computeCourseProgress(c, learner.id), 0) /
                myCourses.length
            )
          : 0;
      const myKpis = state.weeklyJournals.filter((j) => j.learnerId === learner.id);
      const latestPeriod = myKpis[myKpis.length - 1]?.periodCode || 'W1';
      const weekKey = latestPeriod.includes('3')
        ? 'tuan-3'
        : latestPeriod.includes('2')
          ? 'tuan-2'
          : 'tuan-1';

      let statusBucket = 'on_track';
      if (learner.lifecycleStatus === 'Hoàn thành') statusBucket = 'completed';
      else if (learner.lifecycleStatus === 'Tạm dừng' || learner.lifecycleStatus === 'Rút khỏi đợt') {
        statusBucket = 'paused';
      } else if (avgPct < 30) {
        statusBucket = 'attention';
      }

      return {
        learner,
        courseCount: myCourses.length,
        avgPct,
        statusBucket,
        weekKey,
      };
    });
  }, [visibleLearners, visibleCourses, state.weeklyJournals]);

  const statusBuckets: StatusChartBucket[] = useMemo(() => {
    const total = Math.max(learnerRows.length, 1);
    const defs = [
      {
        key: 'on_track',
        label: 'Đúng tiến độ',
        color: '#24334B',
        hint: 'Đang tham gia ổn định theo lộ trình tuần',
      },
      {
        key: 'attention',
        label: 'Cần theo dõi thêm',
        color: '#D7193F',
        hint: 'Tiến độ học liệu dưới 30% hoặc chưa có bài nộp',
      },
      {
        key: 'completed',
        label: 'Đã hoàn thành đợt',
        color: '#16A34A',
        hint: 'Hoàn tất đủ tiêu chí chương trình',
      },
      {
        key: 'paused',
        label: 'Tạm dừng / Rút khỏi đợt',
        color: '#D97706',
        hint: 'Đang tạm hoãn hoặc đã dừng tham gia',
      },
    ];
    return defs.map((d) => {
      const count = learnerRows.filter((r) => r.statusBucket === d.key).length;
      return {
        ...d,
        count,
        percent: Math.round((count / total) * 100),
      };
    });
  }, [learnerRows]);

  const weeklyBars: WeeklyKpiBar[] = useMemo(() => {
    const weeks = [
      { key: 'tuan-1', weekLabel: 'Tuần 1', phaseLabel: 'Hội nhập' },
      { key: 'tuan-2', weekLabel: 'Tuần 2', phaseLabel: 'Quy trình' },
      { key: 'tuan-3', weekLabel: 'Tuần 3', phaseLabel: 'Thực hành' },
      { key: 'tuan-4', weekLabel: 'Tuần 4', phaseLabel: 'Đánh giá' },
    ];
    const scopedApprovals = state.approvals.filter((a) => visibleIds.has(a.learnerId));
    return weeks.map((w) => {
      const matching = scopedApprovals.filter((a) =>
        a.periodLabel.toLowerCase().includes(w.weekLabel.toLowerCase())
      );
      return {
        ...w,
        approvedCount: matching.filter((m) => m.status === 'Đã duyệt').length,
        pendingCount: matching.filter((m) => m.status === 'Chờ duyệt' || m.status === 'Đã gửi')
          .length,
        revisionCount: matching.filter(
          (m) => m.status === 'Yêu cầu sửa' || m.status === 'Nháp' || m.status === 'Mở lại'
        ).length,
      };
    });
  }, [state.approvals, visibleIds]);

  const filteredTableRows = useMemo(() => {
    return learnerRows.filter((r) => {
      if (selectedStatusBucket && r.statusBucket !== selectedStatusBucket) return false;
      if (selectedWeekKey && r.weekKey !== selectedWeekKey) return false;
      return true;
    });
  }, [learnerRows, selectedStatusBucket, selectedWeekKey]);

  if (isManager) {
    const totalActive = managerRows.reduce((s, r) => s + (r.activeLearners??0), 0);
    const totalLearners = managerRows.reduce((s, r) => s + (r.totalLearners??0), 0);
    const kpiValues = managerRows
      .map((r) => r.avgPublishedKpiPercent)
      .filter((v): v is number => v !== null);
    const branchAvgKpi =
      kpiValues.length > 0
        ? Math.round(kpiValues.reduce((a, b) => a + b, 0) / kpiValues.length)
        : null;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-[#5B6B84]">
              Phạm vi Quản lý tổng hợp · Chỉ xem số liệu tổng hợp theo đợt
            </p>
            <h1 className="text-[28px] font-bold tracking-tight text-[#24334B] mt-1">
              Tổng quan báo cáo chi nhánh
            </h1>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-xs font-semibold hover:bg-[#B91335]"
          >
            Mở Báo cáo &amp; Xuất CSV tổng hợp
          </button>
        </div>

        <div className="p-4 rounded-xl bg-[#FAFBFD] border border-[#E4E8F0] flex items-center gap-2.5 text-xs text-[#24334B]">
          <Lock className="w-4 h-4 text-[#D7193F] shrink-0" />
          <span>
            Chế độ <strong>Quản lý tổng hợp</strong> chỉ hiển thị thống kê tổng hợp theo đợt; danh sách hồ sơ cá nhân, ghi chú kèm cặp riêng và chi tiết từng người học được ẩn theo chính sách phân quyền.
          </span>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <Panel className="p-5">
            <div className="text-xs font-medium text-[#5B6B84]">Tổng số đợt thực tập</div>
            <div className="text-3xl font-bold font-mono-num text-[#24334B] mt-2">
              {managerRows.length}
            </div>
          </Panel>
          <Panel className="p-5">
            <div className="text-xs font-medium text-[#5B6B84]">Học viên đang tham gia / Tổng</div>
            <div className="text-3xl font-bold font-mono-num text-[#24334B] mt-2">
              {totalActive} / {totalLearners}
            </div>
          </Panel>
          <Panel className="p-5">
            <div className="text-xs font-medium text-[#5B6B84]">KPI công bố trung bình</div>
            <div className="text-3xl font-bold font-mono-num text-[#24334B] mt-2">
              {branchAvgKpi !== null ? `${branchAvgKpi}%` : 'Chưa có'}
            </div>
          </Panel>
        </div>

        <Panel className="overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E4E8F0]">
            <h2 className="text-base font-semibold text-[#24334B]">
              Số liệu tổng hợp theo đợt thực tập
            </h2>
          </div>
          {loadingSummary ? (
            <div className="p-6 text-sm text-[#5B6B84]">Đang tải số liệu tổng hợp...</div>
          ) : managerRows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="Chưa có dữ liệu tổng hợp"
                description="Khi chi nhánh tạo đợt và ghi danh thực tập sinh, bảng tổng hợp sẽ tự động cập nhật."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#FAFBFD] border-b border-[#E4E8F0] text-xs font-semibold text-[#5B6B84]">
                    <th className="py-3 px-4">Mã đợt</th>
                    <th className="py-3 px-4">Tên đợt</th>
                    <th className="py-3 px-4">Trạng thái</th>
                    <th className="py-3 px-4 text-right">Đang tham gia</th>
                    <th className="py-3 px-4 text-right">Công đúng giờ / Trễ</th>
                    <th className="py-3 px-4 text-right">KPI công bố TB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1F6]">
                  {managerRows.map((row) => (
                    <tr key={row.intakeId} className="hover:bg-[#FAFBFD]">
                      <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#24334B]">
                        {row.intakeCode}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#24334B]">{row.intakeName}</td>
                      <td className="py-3 px-4">
                        <StatusTag label={row.intakeStatus} tone={mapWorkflowTone(row.intakeStatus)} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        {row.activeLearners} / {row.totalLearners}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-xs">
                        {row.attendanceConfirmedOnTime} đúng · {row.attendanceConfirmedLate} trễ
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold">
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
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#5B6B84]">
            {actor.role === 'mentor'
              ? `Phạm vi Mentor: ${actor.cohortName}`
              : 'Phạm vi Quản trị Đào tạo Chi nhánh'}
          </p>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B] mt-1">
            Tổng quan quản trị đào tạo
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="px-4 py-2 rounded-xl border border-[#E4E8F0] bg-white text-xs font-semibold text-[#24334B] hover:border-[#D7193F]"
          >
            Duyệt chấm công ({pendingClockCount})
          </button>
          <button
            type="button"
            onClick={() => onNavigate('approvals')}
            className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-xs font-semibold hover:bg-[#B91335]"
          >
            Duyệt nhật ký / KPI ({pendingApprovals.length})
          </button>
        </div>
      </div>

      {/* Compact Metrics + Action Queue */}
      <div className="grid grid-cols-12 gap-5 items-stretch">
        <div className="col-span-12 grid grid-cols-4 gap-4">
          <Panel className="p-5 flex flex-col justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-[#5B6B84]">
              <BookOpen className="w-4 h-4 text-[#D7193F]" />
              Khóa học trong phạm vi
            </div>
            <div className="text-3xl font-bold font-mono-num text-[#24334B] mt-3">
              {visibleCourses.length}
            </div>
            <div className="text-xs text-[#5B6B84] mt-2">
              {state.cohorts.filter((c) => c.status === 'Đang diễn ra').length} đợt đang diễn ra
            </div>
          </Panel>

          <Panel className="p-5 flex flex-col justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-[#5B6B84]">
              <Users className="w-4 h-4 text-[#24334B]" />
              Lượt ghi danh
            </div>
            <div className="text-3xl font-bold font-mono-num text-[#24334B] mt-3">
              {totalEnrollments}
            </div>
            <div className="text-xs text-[#5B6B84] mt-2">
              Trên {visibleLearners.length} học viên trong phạm vi
            </div>
          </Panel>

          <Panel className="p-5 flex flex-col justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-[#5B6B84]">
              <ClipboardCheck className="w-4 h-4 text-[#D7193F]" />
              Hoàn thành trung bình
            </div>
            <div className="text-3xl font-bold font-mono-num text-[#24334B] mt-3">
              {completionRate !== null ? `${completionRate}%` : 'Chưa có'}
            </div>
            <div className="text-xs text-[#5B6B84] mt-2">
              Tính theo học liệu &amp; bài nộp thực tế
            </div>
          </Panel>
          <Panel className="p-5 flex flex-col justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-[#5B6B84]"><ClipboardCheck className="w-4 h-4 text-[#D7193F]" />Việc cần xử lý</div>
            <div className="text-3xl font-bold font-mono-num text-[#24334B] mt-3">{pendingClockCount + pendingApprovals.length}</div>
            <div className="text-xs text-[#5B6B84] mt-2">Chấm công và hồ sơ chờ duyệt</div>
          </Panel>
        </div>

        {/* Action Queue */}
        <Panel className="col-span-12 p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-[#24334B]">Hàng đợi chờ xử lý</h2>
            <span className="text-xs font-mono-num text-[#D7193F] font-semibold">
              {pendingClockCount + pendingApprovals.length} mục
            </span>
          </div>
          <div className="divide-y divide-[#EEF1F6] text-xs">
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="w-full py-2 flex items-center justify-between hover:text-[#D7193F]"
            >
              <span className="flex items-center gap-2 font-medium text-[#24334B]">
                <Clock className="w-3.5 h-3.5 text-[#D7193F]" />
                Chấm công chờ xác nhận / đề nghị điều chỉnh
              </span>
              <span className="font-mono-num font-semibold flex items-center gap-1">
                {pendingClockCount} <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('approvals')}
              className="w-full py-2 flex items-center justify-between hover:text-[#D7193F]"
            >
              <span className="flex items-center gap-2 font-medium text-[#24334B]">
                <ClipboardCheck className="w-3.5 h-3.5 text-[#24334B]" />
                Nhật ký KPI, checklist &amp; học bù chờ duyệt
              </span>
              <span className="font-mono-num font-semibold flex items-center gap-1">
                {pendingApprovals.length} <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>
          </div>
        </Panel>
      </div>

      {/* Interactive Charts */}
      <div className="grid grid-cols-2 gap-6">
        <Panel className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#24334B]">
                Tiến độ &amp; Trạng thái thực tập sinh
              </h2>
              <p className="text-xs text-[#5B6B84] mt-0.5">
                Rê chuột để xem chi tiết, bấm vào thanh trạng thái để lọc danh sách bên dưới.
              </p>
            </div>
            {selectedStatusBucket && (
              <button
                type="button"
                onClick={() => setSelectedStatusBucket(null)}
                className="text-xs font-medium text-[#D7193F] hover:underline"
              >
                Bỏ lọc
              </button>
            )}
          </div>
          <InteractiveStatusChart
            buckets={statusBuckets}
            activeKey={selectedStatusBucket}
            onSelectBucket={setSelectedStatusBucket}
          />
        </Panel>

        <Panel className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#24334B]">
                KPI &amp; Hồ sơ thực hành theo tuần / giai đoạn
              </h2>
              <p className="text-xs text-[#5B6B84] mt-0.5">
                Tổng hợp từ nhật ký, checklist và đầu việc kèm cặp theo tuần.
              </p>
            </div>
            {selectedWeekKey && (
              <button
                type="button"
                onClick={() => setSelectedWeekKey(null)}
                className="text-xs font-medium text-[#D7193F] hover:underline"
              >
                Bỏ lọc tuần
              </button>
            )}
          </div>
          <InteractiveWeeklyKpiChart
            bars={weeklyBars}
            activeWeekKey={selectedWeekKey}
            onSelectWeek={setSelectedWeekKey}
          />
        </Panel>
      </div>

      {/* Filtered Detail Table */}
      <Panel className="overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E8F0] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#24334B]">
              Danh sách theo dõi học viên ({filteredTableRows.length})
            </h2>
            <p className="text-xs text-[#5B6B84]">
              {selectedStatusBucket || selectedWeekKey
                ? 'Đang lọc theo lựa chọn từ biểu đồ phía trên.'
                : 'Hiển thị toàn bộ học viên trong phạm vi phân quyền.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowDetailedTable((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E4E8F0] text-xs font-medium text-[#24334B] hover:bg-[#F5F6FA]"
          >
            {showDetailedTable ? (
              <>
                <ChevronUp className="w-4 h-4" /> Thu gọn bảng
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4" /> Mở bảng chi tiết
              </>
            )}
          </button>
        </div>

        {showDetailedTable && (
          <div className="overflow-x-auto">
            {filteredTableRows.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="Không có học viên nào khớp bộ lọc"
                  description="Bấm đặt lại bộ lọc để xem toàn bộ danh sách."
                  actionLabel={selectedStatusBucket || selectedWeekKey ? 'Hiện tất cả' : undefined}
                  onAction={() => {
                    setSelectedStatusBucket(null);
                    setSelectedWeekKey(null);
                  }}
                />
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#FAFBFD] border-b border-[#E4E8F0] text-xs font-semibold text-[#5B6B84]">
                    <th className="py-3 px-4">Mã</th>
                    <th className="py-3 px-4">Học viên</th>
                    <th className="py-3 px-4">Đợt</th>
                    <th className="py-3 px-4">Mentor</th>
                    <th className="py-3 px-4 text-right">Số khóa</th>
                    <th className="py-3 px-4 text-right">Tiến độ TB</th>
                    <th className="py-3 px-4">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF1F6]">
                  {filteredTableRows.map(({ learner, courseCount, avgPct }) => (
                    <tr key={learner.id} className="hover:bg-[#FAFBFD]">
                      <td className="py-3 px-4 font-mono-num text-xs text-[#5B6B84]">
                        {learner.code}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#24334B]">{learner.name}</td>
                      <td className="py-3 px-4 text-xs text-[#5B6B84]">{learner.cohortName}</td>
                      <td className="py-3 px-4 text-xs text-[#24334B]">
                        {learner.mentorName || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">{courseCount}</td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold">
                        {avgPct}%
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag
                          label={learner.lifecycleStatus}
                          tone={mapWorkflowTone(learner.lifecycleStatus)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
};
