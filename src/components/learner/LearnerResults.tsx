import React, { useMemo, useState } from 'react';
import { Award, BookOpen, Check, Clock, Download, Lock, NotebookText, TrendingUp } from 'lucide-react';
import { LmsStoreState, UserProfile } from '../../types/lms';
import { computeLearnerResults } from '../../utils/lmsHelpers';
import { Panel, StatusTag, mapWorkflowTone } from '../common/UiPrimitives';
import { PageHeader, PanelTitle } from '../v4/Primitives';
import { exportReportCsv } from '../../services/reportExport';

interface LearnerResultsProps {
  state: LmsStoreState;
  actor: UserProfile;
  onOpenCourse: (courseId: string) => void;
}

function ResultStat({ label, icon, value, detail, progress }: {
  label: string; icon: React.ReactNode; value: React.ReactNode; detail: React.ReactNode; progress?: number;
}) {
  return <Panel className="v4-metric v4-strict-metric v4-results-stat">
    <div><span>{label}</span><i aria-hidden="true">{icon}</i></div>
    <strong>{value}</strong>
    {progress != null && <progress aria-label={label} max={100} value={Math.min(100, Math.max(0, progress))}/>}
    <div className="v4-results-stat-detail">{detail}</div>
  </Panel>;
}

function ResultListRow({ icon, tone, title, detail, status }: {
  icon: React.ReactNode; tone: 'green' | 'red' | 'blue' | 'neutral'; title: string; detail: string; status?: React.ReactNode;
}) {
  return <div className="v4-results-list-row">
    <span className={'v4-results-icon ' + tone} aria-hidden="true">{icon}</span>
    <div className="v4-results-list-text"><strong>{title}</strong><span>{detail}</span></div>
    {status}
  </div>;
}

function formatDeadline(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Chưa có hạn nộp';
  const timeZone = 'Asia/Ho_Chi_Minh';
  return 'Hạn ' + date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone }) +
    ' · ' + date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone });
}

export const LearnerResults: React.FC<LearnerResultsProps> = ({ state, actor, onOpenCourse }) => {
  const summary = useMemo(() => computeLearnerResults(state, actor.id), [state, actor.id]);
  const [courseFilter, setCourseFilter] = useState('all');
  const courseCards = summary.courseSummaries.filter(cs => cs.rows.length > 0);
  // Use compact module labels only when unambiguous; keep canonical names in CSV.
  const shortModuleName = (name: string) => name.match(/^(Module\s+\d+)\s*[–—-]\s+/i)?.[1] || name;
  const courseDisplayName = (name: string) => {
    const short = shortModuleName(name);
    return courseCards.filter(cs => shortModuleName(cs.courseName) === short).length === 1 ? short : name;
  };
  const courses = courseCards.filter(cs => courseFilter === 'all' || cs.courseId === courseFilter);
  const rows = courses.flatMap(cs => [...cs.rows].sort((a,b) =>
    Number(b.score != null && !b.isHidden) - Number(a.score != null && !a.isHidden)
  ).map(row => ({ cs, row })));
  const journalItems = [...summary.kpiResult.items].sort((a,b) => a.periodCode.localeCompare(b.periodCode) || a.dueAt.localeCompare(b.dueAt));
  const publishedKpis = journalItems.filter(j => j.status === 'Đã duyệt' && j.kpiPublished);
  const latestKpi = publishedKpis[publishedKpis.length - 1];
  const attendance = summary.attendanceResult;
  const gradeStatus = (row: (typeof rows)[number]['row']) =>
    row.isHidden ? 'Đang ẩn' : row.score == null ? 'Chưa có điểm' : 'Đã công bố';
  const gradeText = (row: (typeof rows)[number]['row']) =>
    row.isHidden ? 'Đang ẩn' : row.score == null ? '—' : row.score + '/' + row.maxScore;
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const exportGrades = async () => {
    if (exporting) return;
    const quote = (v: unknown) => {
      const value = String(v ?? '');
      return '"' + (/^[=+@\-\t\r\n]/.test(value) ? "'" + value : value).replaceAll('"', '""') + '"';
    };
    const csv = [['Thành phần','Khóa học','Loại','Tỷ trọng','Ngưỡng đạt','Điểm','Trạng thái'],
      ...rows.map(({cs,row}) => [row.title,cs.courseName,row.kind,row.weight+'%',row.passThreshold+'/'+row.maxScore,gradeText(row),gradeStatus(row)])
    ].map(row => row.map(quote).join(',')).join('\r\n');
    setExporting(true);
    setExportError('');
    try {
      await exportReportCsv('\uFEFF' + csv, 'SSI-Bang-diem.csv');
    } catch {
      setExportError('Không thể xuất bảng điểm. Vui lòng thử lại.');
    } finally {
      setExporting(false);
    }
  };
  return <div className="v4-page-stack v4-results">
    <PageHeader title="Kết quả học tập" actions={<button className="v4-btn" type="button" disabled={exporting} onClick={exportGrades}><Download size={17}/> Xuất bảng điểm</button>}/>
    {exportError && <p role="alert">{exportError}</p>}
    <div className="v4-strict-grid4 v4-results-summary">
      <ResultStat label="Điểm học tập" value={summary.provisionalAverage == null ? '—' : <>{summary.provisionalAverage}<small> / 100</small></>}
        detail={summary.gradedCoursesCount+' khóa đã có điểm'} icon={<Award size={17}/>}/>
      <ResultStat label="Tham gia đào tạo" value={<>{summary.trainingParticipation.percent}<small>%</small></>}
        detail={summary.trainingParticipation.completedMaterials+'/'+summary.trainingParticipation.totalMaterials+' học liệu'} icon={<BookOpen size={17}/>}
        progress={summary.trainingParticipation.percent}/>
      <ResultStat label="KPI thực hành" value={latestKpi?.overallPercent == null ? '—' : <>{latestKpi.overallPercent}<small> / 100</small></>}
        detail={publishedKpis.length ? <StatusTag label={publishedKpis.length+' tuần công bố'} tone="success"/> : 'Chưa công bố'} icon={<TrendingUp size={17}/>}/>
      <ResultStat label="Chuyên cần" value={<>{attendance.verifiedDays}<small> ngày</small></>}
        detail={attendance.onTimeDays+' đúng giờ · '+attendance.lateDays+' trễ'} icon={<Clock size={17}/>}/>
    </div>
    {courseCards.length > 0 && <div className="v4-strict-grid2 v4-results-courses">
      {courseCards.map(cs => <Panel className="v4-card v4-grade-card" key={cs.courseId}>
        <div className="v4-card-head"><h2 title={cs.courseName}>{courseDisplayName(cs.courseName)} · Kết quả học tập</h2><button type="button" className="v4-link shrink-0" onClick={() => onOpenCourse(cs.courseId)}>Chi tiết</button></div>
        <div className="v4-grade-overview">
          <strong>{cs.provisionalAverage ?? '—'}{cs.provisionalAverage != null && <small>/100</small>}</strong>
          <StatusTag label={cs.provisionalAverage == null ? 'Chưa công bố' : cs.provisionalAverage >= cs.passScore ? 'Đạt ngưỡng khóa' : 'Dưới ngưỡng khóa'}
            tone={cs.provisionalAverage == null ? 'neutral' : cs.provisionalAverage >= cs.passScore ? 'success' : 'warning'}/>
        </div>
        <div className="v4-grade-meter">
          <progress value={Math.min(100,Math.max(0,cs.provisionalAverage ?? 0))} max={100} aria-label={'Điểm '+cs.courseName}/>
          <div className="v4-results-target" data-edge={cs.passScore <= 7 ? "start" : cs.passScore >= 93 ? "end" : undefined} style={{left:Math.min(100,Math.max(0,cs.passScore))+'%'}}><span/><small>Mục tiêu {cs.passScore}</small></div>
        </div>
        <p className="v4-muted">{cs.gradedVisibleWeight}/{cs.totalWeight}% tỷ trọng đã công bố · {cs.provisionalLabel === 'Tạm tính' ? 'Điểm tạm tính' : cs.provisionalLabel || 'Điểm tạm tính'}</p>
      </Panel>)}
    </div>}
    <Panel className="v4-results-table overflow-hidden">
      <PanelTitle title="Bảng điểm thành phần" actions={<select className="v4-btn" data-report-filter aria-label="Lọc bảng điểm theo khóa" value={courseFilter}
        onChange={e => setCourseFilter(e.target.value)}><option value="all">Tất cả khóa học</option>{courseCards.map(cs => <option value={cs.courseId} key={cs.courseId}>{courseDisplayName(cs.courseName)}</option>)}</select>}/>
      {summary.hasHiddenComponents && <p className="v4-strict-note px-5 py-3"><Lock className="inline" size={15}/> Có đầu điểm đang ẩn theo cấu hình khóa.</p>}
      <div className="overflow-x-auto">
        <table className="ssi-grades w-full text-left border-collapse">
          <thead><tr><th>Thành phần</th><th>Khóa học</th><th>Loại</th><th>Tỷ trọng</th><th>Ngưỡng đạt</th><th>Điểm</th><th>Trạng thái</th></tr></thead>
          <tbody>{rows.map(({cs,row}) => <tr key={cs.courseId+'-'+row.id}>
            <td data-label="Thành phần"><strong>{row.title}</strong>{row.feedback && !row.isHidden && <div className="v4-muted">{row.feedback}</div>}</td>
            <td data-label="Khóa học"><button type="button" className="v4-results-course-link" title={cs.courseName} onClick={() => onOpenCourse(cs.courseId)}>{courseDisplayName(cs.courseName)}</button></td>
            <td data-label="Loại">{row.kind}</td><td data-label="Tỷ trọng">{row.weight}%</td>
            <td data-label="Ngưỡng đạt">{row.passThreshold}/{row.maxScore}</td>
            <td data-label="Điểm">{row.score != null && !row.isHidden ? <strong>{gradeText(row)}</strong> : gradeText(row)}</td>
            <td data-label="Trạng thái"><StatusTag label={gradeStatus(row)} tone={row.isHidden ? 'neutral' : row.score == null ? 'neutral' : 'success'}/></td>
          </tr>)}</tbody>
        </table>
        {!rows.length && <p className="p-5 v4-muted">Chưa có đầu điểm thành phần.</p>}
      </div>
      <p className="v4-results-table-footer">{rows.length} thành phần đánh giá</p>
    </Panel>
    <div className="v4-strict-grid2 v4-results-bottom">
      <Panel className="v4-card">
        <div className="v4-card-head"><h2>KPI thực hành</h2><a href="/hoc-vien/hieu-suat" className="v4-link">Dashboard</a></div>
        {journalItems.length ? journalItems.map(item => {
          const published = item.kpiPublished && item.status === 'Đã duyệt';
          return <ResultListRow key={item.id} icon={<NotebookText size={17}/>} tone={published ? 'green' : 'neutral'} title={'Nhật ký KPI · '+item.periodLabel}
            detail={formatDeadline(item.dueAt)} status={<StatusTag label={published ? 'Đã công bố' : item.status === 'Đã duyệt' ? 'Chờ công bố' : item.status}
              tone={published ? 'success' : mapWorkflowTone(item.status)}/>}/>;
        }) : <p className="v4-muted">Chưa có nhật ký KPI.</p>}
      </Panel>
      <Panel className="v4-card">
        <div className="v4-card-head"><h2>Chuyên cần</h2><a href="/hoc-vien/cham-cong" className="v4-link">Chấm công</a></div>
        <ResultListRow icon={<Check size={17}/>} tone="green" title="Đúng giờ" detail={attendance.onTimeDays+' ngày đã xác nhận'}/>
        <ResultListRow icon={<Clock size={17}/>} tone="red" title="Đi trễ" detail={attendance.lateDays+' ngày đã xác nhận'}/>
        <ResultListRow icon={<Clock size={17}/>} tone="blue" title="Chờ duyệt" detail={attendance.pendingDays+' ngày chưa tính công'}/>
      </Panel>
    </div>
    <details className="v4-strict-note"><summary>Cách tính điểm</summary><p>Điểm tạm tính chuẩn hóa về thang 100 trên tỷ trọng đã chấm và công bố. Không đưa điểm ẩn hoặc chưa chấm vào mẫu số, không gộp KPI hay chuyên cần vào điểm học tập.</p></details>
  </div>;
};
