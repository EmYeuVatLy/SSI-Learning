import React, { useMemo, useState } from 'react';
import { BookOpen, Search } from 'lucide-react';
import { CourseTabKey, LmsStoreState, UserProfile } from '../../types/lms';
import { computeCourseProgress, formatVnDate } from '../../utils/lmsHelpers';
import { EmptyState, Panel } from '../common/UiPrimitives';

interface LearnerCoursesProps {
  state: LmsStoreState;
  actor: UserProfile;
  onOpenCourse: (courseId: string, tab?: CourseTabKey) => void;
}

export const LearnerCourses: React.FC<LearnerCoursesProps> = ({
  state,
  actor,
  onOpenCourse,
}) => {
  const [query, setQuery] = useState('');
  const [progressFilter, setProgressFilter] = useState<'all' | 'in_progress' | 'completed'>('all');

  const enrolledCourses = useMemo(
    () => state.courses.filter((c) => c.enrolledUserIds.includes(actor.id)),
    [state.courses, actor.id]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return enrolledCourses.filter((c) => {
      const pct = computeCourseProgress(c, actor.id);
      if (progressFilter === 'completed' && pct < 100) return false;
      if (progressFilter === 'in_progress' && pct >= 100) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.mentorName.toLowerCase().includes(q)
      );
    });
  }, [enrolledCourses, query, progressFilter, actor.id]);

  return (
    <div className="space-y-6 ssi-v4-course-directory">
      <div className="ssi-v4-course-summary" aria-label="Tổng hợp khóa học đã ghi danh">
        {[
          ['Khóa học', enrolledCourses.length, 'Đã ghi danh'],
          ['Đang học', enrolledCourses.filter(c => computeCourseProgress(c, actor.id) < 100).length, 'Đang tham gia'],
          ['Hoàn thành', enrolledCourses.filter(c => computeCourseProgress(c, actor.id) >= 100).length, 'Đã hoàn thành nội dung'],
        ].map(([label, value, note]) => <Panel key={label} className="ssi-v4-course-stat"><span>{label}</span><strong>{value}</strong><small>{note}</small></Panel>)}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
            Khóa học &amp; thực tập
          </h1>
          <p className="text-sm text-[#5B6B84] mt-1">
            Danh sách học phần thuộc {actor.cohortName || 'chi nhánh'}. Bấm vào thẻ khóa để mở học liệu, bài tập và nhật ký KPI.
          </p>
        </div>

      </div>
      <div className="ssi-v4-course-toolbar flex items-center justify-between gap-3">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-[#56657A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Tìm tên khóa học hoặc mã"
              placeholder="Tìm tên khóa hoặc mã..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#E4E8F0] bg-white text-sm"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-white border border-[#E4E8F0] rounded-xl">
            {(
              [
                { key: 'all', label: 'Tất cả' },
                { key: 'in_progress', label: 'Đang học' },
                { key: 'completed', label: 'Hoàn thành' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setProgressFilter(opt.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  progressFilter === opt.key
                    ? 'bg-[#24334B] text-white'
                    : 'text-[#5B6B84] hover:text-[#24334B]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="Không có khóa học phù hợp bộ lọc"
          description="Thử xóa từ khóa tìm kiếm hoặc chuyển sang bộ lọc Tất cả để xem toàn bộ khóa đã ghi danh."
          actionLabel="Đặt lại bộ lọc"
          onAction={() => {
            setQuery('');
            setProgressFilter('all');
          }}
        />
      ) : (
        <div className="grid grid-cols-3 gap-5">
          {filtered.map((course) => {
            const pct = computeCourseProgress(course, actor.id);
            return (
              <Panel
                key={course.id}
                data-course-id={course.id}
                className="overflow-hidden flex flex-col justify-between hover:border-[#C9D2E3] transition-colors"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenCourse(course.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenCourse(course.id);
                    }
                  }}
                  className="text-left cursor-pointer focus:outline-none"
                >
                  <div className="ssi-v4-course-badge-row"><span className="ssi-v4-course-badge">{course.code.match(/\d+/)?.[0]?.slice(-2) || 'SSI'}</span><span>{pct >= 100 ? 'Hoàn thành' : 'Đang học'}</span></div>
                  <div className="p-5">
                    <div className="flex items-center gap-1.5 text-xs text-[#5B6B84] mb-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-[#D7193F] shrink-0" />
                      <span className="truncate">{course.cohortName}</span>
                    </div>
                    <h2 className="text-[16px] font-semibold text-[#24334B] leading-snug line-clamp-2 hover:text-[#D7193F] transition-colors">
                      {course.name}
                    </h2>
                    <p className="text-xs text-[#5B6B84] mt-2 line-clamp-2 leading-relaxed">
                      {course.description}
                    </p>
                    <div className="mt-3 text-[11px] font-mono-num text-[#56657A]">
                      {formatVnDate(course.startDate)} – {formatVnDate(course.endDate)} · Ngưỡng đạt {course.passScore}/100
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 border-t border-[#F0F3F8] flex items-center justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#5B6B84]">Tiến độ hoàn thành</span>
                      <span className="font-mono-num font-semibold text-[#24334B]">{pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EEF1F6] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#D7193F] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenCourse(course.id)}
                    className="px-4 py-2 rounded-xl bg-[#D7193F] text-white text-xs font-semibold hover:bg-[#B91335] transition-colors whitespace-nowrap shrink-0"
                  >
                    Vào học
                  </button>
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
};
