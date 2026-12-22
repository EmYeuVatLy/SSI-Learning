import React, { useMemo, useState } from 'react';
import { BookOpen, Search, CalendarDays, Check, Clock, UserRound } from 'lucide-react';
import { CourseTabKey, LmsStoreState, UserProfile } from '../../types/lms';
import { computeCourseProgress, formatVnDate, formatVnDateTime } from '../../utils/lmsHelpers';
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
    <div className="ssi-v4-course-directory">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-[#24334B]">
            Khóa học &amp; thực tập
          </h1>
          <p className="text-sm text-[#5B6B84] mt-1">
            {actor.cohortName || 'Chi nhánh SSI'}
          </p>
        </div>

      </div>
      <div className="ssi-v4-course-summary" aria-label="Tổng hợp khóa học đã ghi danh">
        {[
          {label:'Khóa học', value:enrolledCourses.length, note:'Đã ghi danh', Icon:BookOpen},
          {label:'Đang học', value:enrolledCourses.filter(c => computeCourseProgress(c, actor.id) < 100).length, note:'Đang tham gia', Icon:Clock},
          {label:'Hoàn thành', value:enrolledCourses.filter(c => computeCourseProgress(c, actor.id) >= 100).length, note:'Đã hoàn thành nội dung', Icon:Check},
        ].map(({label, value, note, Icon}) => <Panel key={label} className="ssi-v4-course-stat"><span className="ssi-v4-stat-head">{label}<i><Icon size={17}/></i></span><strong>{value}</strong><small>{note}</small></Panel>)}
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
          <div className="ssi-v4-segmented flex items-center gap-1 p-1 bg-white border border-[#E4E8F0] rounded-xl">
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
                aria-pressed={progressFilter === opt.key}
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
            const materialDone = course.materials.filter(m => m.completedByLearnerIds.includes(actor.id)).length;
            const nextSession = state.trainingSessions.filter(s => s.courseId === course.id && Date.parse(s.scheduledStart) >= Date.parse(state.serverVnNow.isoUtc))
              .sort((a,b)=>Date.parse(a.scheduledStart)-Date.parse(b.scheduledStart))[0];
            return (
              <Panel
                key={course.id}
                data-course-id={course.id}
                className="ssi-v4-learning-card overflow-hidden flex flex-col justify-between hover:border-[#C9D2E3] transition-colors"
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
                  className="ssi-v4-learning-card-body text-left cursor-pointer focus:outline-none"
                >
                  <div className="ssi-v4-course-badge-row"><span className="ssi-v4-course-badge" data-complete={pct>=100}>{course.code.match(/\d+/)?.[0]?.slice(-2) || 'SSI'}</span><span data-complete={pct>=100}>{pct >= 100 ? 'Hoàn thành' : 'Đang học'}</span></div>
                  <div className="p-5">
                    <p className="ssi-v4-course-code">{course.code}</p>
                    <h2 className="text-[16px] font-semibold text-[#24334B] leading-snug line-clamp-2 hover:text-[#D7193F] transition-colors">
                      {course.name}
                    </h2>
                    <div className="ssi-v4-course-meta"><UserRound size={16}/>{course.mentorName}</div>
                    <div className="ssi-v4-course-meta"><CalendarDays size={16}/>{formatVnDate(course.startDate)} – {formatVnDate(course.endDate)}</div>
                    <div className="ssi-v4-course-next">{nextSession ? <>{nextSession.title} · {formatVnDateTime(nextSession.scheduledStart)}</> : pct>=100 ? 'Đã hoàn thành nội dung' : 'Chưa có lịch học sắp tới'}</div>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 border-t border-[#F0F3F8] flex items-center justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-[#5B6B84]">{materialDone}/{course.materials.length} học liệu</span>
                      <span className="font-mono-num font-semibold text-[#24334B]">{pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EEF1F6] overflow-hidden">
                      <div
                        className={'h-full rounded-full transition-all '+(pct>=100?'bg-emerald-700':'bg-[#D7193F]')}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenCourse(course.id)}
                    className={`ssi-v4-course-button px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 ${pct>=100?'border bg-white text-[#24334B]':'bg-[#D7193F] text-white hover:bg-[#B91335]'}`}
                  >
                    <BookOpen size={16}/> {pct>=100?'Xem lại':'Vào học'}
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
