<?php
defined('MOODLE_INTERNAL') || die();
require_once(__DIR__.'/dashboardlib.php');
function local_ssi_manage_dashboard(bool $manage): void {
    global $DB;
    $courses=[];$bins=['Chưa bắt đầu'=>0,'Đang học'=>0,'Hoàn thành hoạt động'=>0,'Chưa đặt tiêu chí'=>0];$graded=0;$enrolled=0;$rows=[];
    foreach(get_courses('all','fullname ASC','c.id,c.fullname,c.visible') as $c){
        if($c->id==SITEID || !local_ssi_can_course_report(context_course::instance($c->id))){continue;}$courses[]=$c;$people=local_ssi_course_people($c);$sum=0;$known=0;
        foreach($people as $p){$enrolled++;$bins[$p->progress===null?'Chưa đặt tiêu chí':($p->progress>=100?'Hoàn thành hoạt động':($p->progress>0?'Đang học':'Chưa bắt đầu'))]++;if($p->progress!==null){$sum+=$p->progress;$known++;}if($p->finalgrade!==null){$graded++;}}
        $batch=$DB->get_record('local_ssi_batch',['courseid'=>$c->id]);
        $actions=html_writer::link(new moodle_url('/course/view.php',['id'=>$c->id]),'Mở khóa học',['class'=>'btn btn-outline-secondary']).' '.html_writer::link(new moodle_url('/local/ssi/course.php',['id'=>$c->id]),'Dashboard đợt',['class'=>'btn btn-outline-secondary']).' '.html_writer::link(new moodle_url('/user/index.php',['id'=>$c->id]),'Thành viên & ghi danh');
        if(has_capability('moodle/course:update',context_course::instance($c->id))){$actions.=' '.html_writer::link(new moodle_url('/course/edit.php',['id'=>$c->id]),'Sửa tên & ảnh');}
        $rows[]=[s($c->fullname),$batch?'Thực tập / học việc':'Chuyên đề',count($people),$known?round($sum/$known).'%':'Chưa đặt tiêu chí',$actions];
    }
    echo '<div class="ssi-report-heading"><div><span class="ssi-kicker">QUẢN TRỊ ĐÀO TẠO</span><h2>Tiến độ học tập và thực tập</h2><p>Theo dõi khóa học, người học và các công việc cần xử lý trong một không gian.</p></div><div class="ssi-actions">';
    if($manage){echo html_writer::link(new moodle_url('/local/ssi/coursecreate.php'),'Tạo khóa học / đợt thực tập',['class'=>'btn btn-primary']).html_writer::link(new moodle_url('/local/ssi/people.php'),'Nhân sự & hồ sơ',['class'=>'btn btn-outline-secondary']);}echo '</div></div>';
    echo '<div class="ssi-summary-strip"><span><strong>'.count($courses).'</strong> Khóa đang quản lý</span><span><strong>'.$enrolled.'</strong> Lượt ghi danh đang học</span><span><strong>'.$graded.'</strong> Lượt có điểm tổng kết</span></div><div class="ssi-dashboard-grid">'.local_ssi_bar_chart('Phân bố tiến độ hoạt động',$bins).'<section class="ssi-chart-card"><h3>Thao tác quản trị</h3><div class="ssi-admin-tools">';
    if($manage){foreach([['/admin/user.php','Nhân viên','Tìm, sửa và khóa tài khoản'],['/user/editadvanced.php?id=-1','Tạo tài khoản','Cấp tài khoản trước khi ghi danh'],['/admin/tool/uploaduser/index.php','Import nhân viên CSV','Tạo nhiều tài khoản từ tệp'],['/cohort/index.php','Nhóm nhân viên','Ghi danh theo nhóm'],['/course/management.php','Quản lý khóa học','Tổ chức danh mục và nội dung']] as [$path,$title,$help]){echo html_writer::link(new moodle_url($path),'<strong>'.s($title).'</strong><small>'.s($help).'</small>',['class'=>'ssi-admin-tool']);}}
    echo html_writer::link(new moodle_url('/local/ssi/',['view'=>'clock','scope'=>'team']),'<strong>Bảng công theo ngày</strong><small>Đối chiếu vào/ra và xử lý bản ghi lỗi</small>',['class'=>'ssi-admin-tool']).html_writer::link(new moodle_url('/local/ssi/portal.php'),'<strong>Dashboard thực tập</strong><small>Hàng đợi nhật ký, KPI và kèm cặp theo đợt</small>',['class'=>'ssi-admin-tool']).'</div></section></div>';
    $table=new html_table();$table->head=['Khóa học','Loại','Người học','Tiến độ trung bình','Thao tác'];$table->data=$rows;
    echo '<section class="ssi-report-card"><h3>Quản lý theo khóa học</h3><div class="ssi-table-scroll">'.html_writer::table($table).'</div>'.(!$rows?'<p>Chưa có khóa học được quản lý. Tạo khóa mới và ghi danh người học để bắt đầu.</p>':'').'</section>';
    if(is_siteadmin()){echo '<details class="ssi-report-card"><summary>Cấu hình nâng cao Moodle</summary><p>Chỉ dùng để quản trị nền tảng: plugin, quyền, sao lưu và thiết lập máy chủ. Các thao tác đào tạo hằng ngày dùng dashboard phía trên.</p><div class="ssi-actions">'.html_writer::link(new moodle_url('/admin/search.php'),'Mở quản trị nền Moodle',['class'=>'btn btn-outline-secondary']).html_writer::link(new moodle_url('/reportbuilder/index.php'),'Báo cáo Moodle',['class'=>'btn btn-outline-secondary']).html_writer::link(new moodle_url('/local/ssi/schedule.php'),'Đặt giờ ca & ngưỡng trễ',['class'=>'btn btn-outline-secondary']).'</div></details>';}
}
