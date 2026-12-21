/* Local QA data only. These sample records never reach the production backend. */
import { evaluateSingleWeekKpi } from '../shared/kpi.ts';

export function createResultsFixture(iso, intakeId) {
  const learner_id = 'learner-1';
  const titles = {
    m1: ['Định hướng SSI','Quy trình thực tập','Tổng quan thị trường chứng khoán','Các loại chứng khoán','Sàn giao dịch','Lệnh giao dịch','Chỉ số VN-Index','Đọc bảng giá','Phân tích cơ bản','Phân tích kỹ thuật','Quản trị rủi ro','Đạo đức nghề nghiệp','Tâm lý đầu tư','Phân bổ tài sản','Thực hành phân tích VN-Index','Ôn tập Module 1'],
    m2: ['Định hướng Module 2','Kinh tế vĩ mô','Đọc báo cáo tài chính','Phân tích ngành','Phân tích doanh thu','Phân tích biên lợi nhuận','Dòng tiền doanh nghiệp','Định giá P/E','Định giá P/B','Định giá DCF','Báo cáo nghiên cứu','Kịch bản đầu tư','Quản lý danh mục','Thực hành phân tích ngành','Trình bày khuyến nghị','Ôn tập cuối kỳ'],
  };
  const materials = Object.entries(titles).flatMap(([course_id,list]) => list.map((title,i) => ({
    id:course_id+'-material-'+i,course_id,title,group_key:'hoc_lieu',material_type:'Tài liệu PDF',sort_order:i,duration_label:'20 phút',
    updated_at:iso,content_markdown:'Học liệu minh họa trong bản duplicate: '+title+'.',
  })));
  const materialProgress = materials.filter(m => Number(m.id.split('-').at(-1)) < (m.course_id === 'm1' ? 12 : 10))
    .map(m => ({material_id:m.id,user_id:learner_id}));
  const assignments = [
    {id:'assignment-1',course_id:'m1',title:'Bài tập phân tích VN-Index',description:'Phân tích diễn biến chỉ số VN-Index.',due_at:'2026-12-20T10:00:00Z',weight:30},
    {id:'assignment-2',course_id:'m2',title:'Bài phân tích ngành',description:'Đánh giá triển vọng và rủi ro của một ngành.',due_at:'2026-12-19T13:00:00Z',weight:20},
  ].map(a => ({...a,created_at:iso,max_score:100,pass_threshold:70,is_hidden_score:false,allow_late:true}));
  const submissions = [{id:'submission-result-2',assignment_id:'assignment-2',learner_id,submitted_at:'2026-12-18T09:00:00Z',
    latest_text:'Báo cáo minh họa: phân tích triển vọng ngành, các chỉ số định giá và rủi ro.',latest_attachments:[],score:74,status:'Đã chấm',is_late:false,revision:1}];
  const seedAttempts = [{id:'attempt-result-1',quiz_id:'quiz-1',learner_id,attempt_number:1,status:'Đã chấm',
    started_at:'2026-12-12T02:00:00Z',expires_at:'2026-12-12T02:15:00Z',submitted_at:'2026-12-12T02:12:00Z',total_score:50}];
  const attendanceRecords = [15,16,17].map((day,i) => ({
    id:'attendance-result-'+day,user_id:learner_id,intake_id:intakeId,work_date:'2026-12-'+day,shift_name:'Ca hành chính',
    shift_start:'08:00',shift_end:'17:00',late_threshold:'08:00',self_clock_in:i===0?'08:12':'07:55',self_clock_out:'17:00',
    verified_clock_in:i===0?'08:12':null,verified_clock_out:i===0?'17:00':null,
    check_in_status:i===0?'Đã xác nhận':'Chờ duyệt',check_out_status:i===0?'Đã xác nhận':'Chờ duyệt',
    conclusion:i===0?'Trễ':'Chưa xác nhận',late_minutes:i===0?12:0,archived:false,revision:1,
  }));
  const checklistTitles = ['Hoàn tất hồ sơ','Định hướng văn hóa SSI','Quy định thực tập','Thiết lập tài khoản','Hoàn thiện hồ sơ kênh','Xác định nhóm khách hàng','Lập kế hoạch nội dung','Xây dựng bộ nhận diện','Soạn chủ đề video','Hoàn thành video đầu tiên','Thiết lập livestream','Chuẩn bị kịch bản','Tổng hợp số liệu tương tác','Cập nhật cộng đồng','Báo cáo tuần','Tổng hợp phản hồi','Rà soát nội dung','Tối ưu kịch bản','Đánh giá kết quả','Kế hoạch tuần tiếp theo'];
  const checklistItems = checklistTitles.map((title,i) => ({
    id:'checklist-result-'+(i+1),membership_id:'membership-0',course_id:'m1',learner_id,item_order:i+1,title,
    phase_label:'Thực hành',due_week_label:i<10?'Tuần 1':'Tuần 2',status:i<17?'Đã duyệt':'Nháp',updated_at:iso,
  }));
  const weeklyJournals = [1,2].map(week => {
    const kpi_metrics = {
      video:{value:4},livestream:{value:3},avg_duration:{value:54,weightCount:3},views:{value:week===1?2500:4000},
      end_follower:{value:week===1?1005:1215},avg_concurrent_viewers:{value:32,weightCount:3},
      end_community_members:{value:180},new_vips:{value:3},new_accounts:{value:4},activity_ratio:{numerator:48,denominator:100},
    };
    const kpi_summary = evaluateSingleWeekKpi({input:kpi_metrics,checklistApprovedCount:17,checklistTotalApplicable:20,approvedByMentor:true});
    return {id:'j'+week,membership_id:'membership-0',course_id:'m1',learner_id,period_code:'2026-W'+(49+week),period_label:'Tuần '+week,
      roadmap_phase:'Thực hành',due_at:week===1?'2026-12-18T13:00:00Z':'2026-12-25T13:00:00Z',status:'Đã duyệt',revision:1,
      work_summary:'Thực hiện video, livestream và cập nhật kết quả tương tác.',results_summary:'Đã tổng hợp 11 chỉ số thực hành.',
      blockers_summary:'Tiếp tục cải thiện tỷ lệ tương tác.',next_plan:'Tăng chất lượng nội dung và theo dõi KPI.',evidence_links:[],
      kpi_metrics,kpi_summary,kpi_published:true,created_at:iso,updated_at:iso};
  });
  return {materials,materialProgress,assignments,submissions,seedAttempts,attendanceRecords,checklistItems,weeklyJournals};
}
