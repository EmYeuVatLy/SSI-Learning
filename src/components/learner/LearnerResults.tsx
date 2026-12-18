import React, { useMemo } from 'react';
import { Award, BookOpen, Clock, Info, Lock, TrendingUp } from 'lucide-react';
import { LmsStoreState, UserProfile } from '../../types/lms';
import { computeLearnerResults } from '../../utils/lmsHelpers';
import { Panel, StatusTag, mapWorkflowTone } from '../common/UiPrimitives';

interface LearnerResultsProps {
  state: LmsStoreState;
  actor: UserProfile;
  onOpenCourse: (courseId: string) => void;
}

export const LearnerResults: React.FC<LearnerResultsProps> = ({
  state,
  actor,
  onOpenCourse,
}) => {
  const summary = useMemo(() => computeLearnerResults(state, actor.id), [state, actor.id]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
          Kết quả học tập &amp; Đánh giá
        </h1>
        <p className="text-sm text-[#5B6B84] mt-1">
          Bốn nhóm kết quả được tách biệt rõ ràng: Điểm học tập, Tham gia đào tạo, KPI thực hành (công bố sau duyệt) và Chấm công chuyên cần.
        </p>
      </div>

      {/* 4 Separated Result Cards */}
      <div className="grid grid-cols-4 gap-4">
        <Panel className="p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#5B6B84]">
            <Award className="w-4 h-4 text-[#D7193F]" />
            1. Điểm học tập (chung)
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono-num text-[#24334B]">
            {summary.provisionalAverage !== null ? `${summary.provisionalAverage}/100` : 'Chưa có'}
          </div>
          <div className="mt-1.5 text-xs text-[#5B6B84] leading-relaxed">
            {summary.provisionalAverage !== null
              ? `Trung bình không trọng số của ${summary.gradedCoursesCount}/${summary.coursesWithComponentsCount} khóa đã có điểm công bố (bỏ qua điểm ẩn & chưa chấm).`
              : 'Chưa có đầu điểm nào được chấm và công bố.'}
          </div>
        </Panel>

        <Panel className="p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#5B6B84]">
            <BookOpen className="w-4 h-4 text-[#24334B]" />
            2. Tham gia đào tạo
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono-num text-[#24334B]">
            {summary.trainingParticipation.percent}%
          </div>
          <div className="mt-1.5 text-xs text-[#5B6B84] font-mono-num">
            {summary.trainingParticipation.completedMaterials}/
            {summary.trainingParticipation.totalMaterials} học liệu ·{' '}
            {summary.trainingParticipation.attendedSessions}/
            {summary.trainingParticipation.totalSessions} buổi học
          </div>
        </Panel>

        <Panel className="p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#5B6B84]">
            <TrendingUp className="w-4 h-4 text-[#D7193F]" />
            3. KPI thực hành
          </div>
          <div className="mt-2.5 text-xl font-bold font-mono-num text-[#24334B]">
            {summary.kpiResult.publishedRangeLabel || 'Chờ công bố sau duyệt'}
          </div>
          <div className="mt-1.5 text-xs text-[#5B6B84]">
            {summary.kpiResult.approvedCount} tuần đã duyệt · {summary.kpiResult.pendingCount} tuần chờ duyệt
          </div>
        </Panel>

        <Panel className="p-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#5B6B84]">
            <Clock className="w-4 h-4 text-[#24334B]" />
            4. Chấm công chuyên cần
          </div>
          <div className="mt-2.5 text-2xl font-bold font-mono-num text-[#24334B]">
            {summary.attendanceResult.verifiedDays} ngày
          </div>
          <div className="mt-1.5 text-xs text-[#5B6B84]">
            Đúng giờ: {summary.attendanceResult.onTimeDays} · Trễ: {summary.attendanceResult.lateDays} ({summary.attendanceResult.totalLateMinutes}p)
          </div>
        </Panel>
      </div>

      {/* Component Grades Per Course */}
      <Panel className="overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E4E8F0] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#24334B]">
              Bảng điểm thành phần theo từng khóa học
            </h2>
            <p className="text-xs text-[#5B6B84] mt-0.5">
              Mỗi khóa tính độc lập trên tổng trọng số riêng; phân biệt &quot;Chưa chấm&quot; với điểm 0 và loại trừ điểm đang ẩn.
            </p>
          </div>
          {summary.hasHiddenComponents && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#24334B] bg-[#F5F6FA] border border-[#E4E8F0] px-3 py-1.5 rounded-lg">
              <Lock className="w-3.5 h-3.5 text-[#D7193F]" />
              Có đầu điểm đang ẩn theo cấu hình khóa
            </span>
          )}
        </div>

        <div className="divide-y divide-[#E4E8F0]">
          {summary.courseSummaries.map((cs) => (
            <div key={cs.courseId}>
              <div className="px-6 py-3.5 bg-[#FAFBFD] border-b border-[#EEF1F6] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono-num font-semibold text-[#5B6B84] bg-white border border-[#E4E8F0] px-2 py-0.5 rounded">
                      {cs.courseCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenCourse(cs.courseId)}
                      className="text-sm font-semibold text-[#24334B] hover:text-[#D7193F] hover:underline text-left"
                    >
                      {cs.courseName}
                    </button>
                  </div>
                  <div className="text-xs text-[#5B6B84] mt-1">
                    Ngưỡng đạt khóa: <strong className="font-mono-num text-[#24334B]">{cs.passScore}/100</strong> · Tổng tỷ trọng khóa:{' '}
                    <strong className="font-mono-num text-[#24334B]">{cs.totalWeight}%</strong>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs text-[#5B6B84]">{cs.provisionalLabel || 'Tổng tạm tính khóa'}</div>
                  <div className="text-sm font-bold font-mono-num text-[#24334B]">
                    {cs.provisionalAverage !== null ? (
                      <>
                        {cs.provisionalAverage}/100{' '}
                        <span className="text-xs font-normal text-[#5B6B84]">
                          (trên {cs.gradedVisibleWeight}/{cs.totalWeight}% đã công bố)
                        </span>
                      </>
                    ) : (
                      <span className="text-xs font-normal text-[#5B6B84]">
                        Chưa có điểm công bố (0/{cs.totalWeight}%)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {cs.rows.length === 0 ? (
                <div className="px-6 py-4 text-xs text-[#5B6B84]">
                  Khóa học này tập trung đào tạo học liệu &amp; thực hành, chưa có đầu điểm thành phần.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="ssi-grades w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-[#EEF1F6] text-xs font-semibold text-[#5B6B84]">
                        <th className="py-2.5 px-6">Thành phần</th>
                        <th className="py-2.5 px-4">Loại</th>
                        <th className="py-2.5 px-4 text-right">Tỷ trọng trong khóa</th>
                        <th className="py-2.5 px-4 text-right">Ngưỡng đạt</th>
                        <th className="py-2.5 px-4 text-right">Điểm / Thang</th>
                        <th className="py-2.5 px-6">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF1F6]">
                      {cs.rows.map((row) => (
                        <tr key={row.id} className="hover:bg-[#FAFBFD]">
                          <td className="py-3 px-6 font-medium text-[#24334B]">
                            <div>{row.title}</div>
                            {row.feedback && !row.isHidden && (
                              <div className="text-xs text-[#5B6B84] font-normal mt-0.5">
                                Phản hồi: {row.feedback}
                              </div>
                            )}
                          </td>
                          <td data-label="Loại" className="py-3 px-4 text-xs text-[#5B6B84]">{row.kind}</td>
                          <td data-label="Tỷ trọng trong khóa" className="py-3 px-4 text-right font-mono-num">{row.weight}%</td>
                          <td data-label="Ngưỡng đạt" className="py-3 px-4 text-right font-mono-num">
                            {String(row.passThreshold)+"/"+row.maxScore}
                          </td>
                          <td data-label="Điểm / Thang" className="py-3 px-4 text-right font-mono-num font-semibold text-[#24334B]">
                            {row.isHidden ? (
                              <span className="text-xs font-normal text-[#5B6B84]">Đang ẩn</span>
                            ) : row.score === null ? (
                              <span className="text-xs font-normal text-[#5B6B84]">
                                {row.status}
                              </span>
                            ) : (
                              <span>
                                {row.score} / {row.maxScore}
                              </span>
                            )}
                          </td>
                          <td data-label="Trạng thái" className="py-3 px-6">
                            <StatusTag label={row.status} tone={mapWorkflowTone(row.status)} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="px-6 py-3.5 bg-[#FAFBFD] border-t border-[#E4E8F0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B6B84]">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-[#24334B] shrink-0" />
            <span>
              Cách tính: Tổng tạm tính từng khóa chuẩn hóa về thang 100 chỉ trên các thành phần đã chấm và công bố (mục chưa chấm không tính là 0).
            </span>
          </div>
          <span>Không gộp điểm học tập với chuyên cần hoặc KPI.</span>
        </div>
      </Panel>

      {/* KPI Publication Status */}
      <Panel className="p-6">
        <h2 className="text-base font-semibold text-[#24334B] mb-3">
          Chi tiết KPI thực hành (Chỉ công bố sau khi duyệt)
        </h2>
        {summary.kpiResult.items.length === 0 ? (
          <p className="text-xs text-[#5B6B84]">Chưa có nhật ký KPI nào được tạo.</p>
        ) : (
          <div className="divide-y divide-[#EEF1F6]">
            {summary.kpiResult.items.map((item) => (
              <div key={item.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                <div>
                  <div className="font-semibold text-[#24334B]">
                    {item.periodLabel} · {item.roadmapPhase}
                  </div>
                  <div className="text-xs text-[#5B6B84]">{item.periodCode}</div>
                </div>
                <div className="flex items-center gap-4">
                  <span className="font-mono-num text-xs font-semibold text-[#24334B]">
                    {item.kpiPublished
                      ? item.overallPercent !== null
                        ? `${item.overallPercent}% · ${item.classification}`
                        : item.classification
                      : 'Chờ công bố sau duyệt'}
                  </span>
                  <StatusTag label={item.status} tone={mapWorkflowTone(item.status)} />
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
};
