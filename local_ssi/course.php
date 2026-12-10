<?php
require('../../config.php');
require_once(__DIR__.'/locallib.php');
$id = required_param('id', PARAM_INT);
$course = get_course($id);
require_login($course);
$context = context_course::instance($id);
if ($id == SITEID || !local_ssi_can_course_report($context)) {
    throw new required_capability_exception($context, 'moodle/grade:viewall', 'nopermissions', '');
}
if (groups_get_course_groupmode($course) == SEPARATEGROUPS) {
    require_capability('moodle/site:accessallgroups', $context);
}
$PAGE->set_url('/local/ssi/course.php', ['id'=>$id]);
$PAGE->set_course($course);
$PAGE->set_context($context);
$PAGE->set_title('Dashboard đợt đào tạo · '.format_string($course->fullname));
$PAGE->set_heading(format_string($course->fullname));
$PAGE->requires->css('/local/ssi/feedback.css?v='.filemtime(__DIR__.'/feedback.css'));
$people = local_ssi_course_people($course);
$groupid = optional_param('group', 0, PARAM_INT);
$groups = groups_get_all_groups($id);
if ($groupid && !isset($groups[$groupid])) { throw new invalid_parameter_exception('Group does not belong to course'); }
if ($groupid) { $people = array_filter($people, fn($p)=>groups_is_member($groupid, $p->id)); }
$bins = [0,0,0,0]; $total = 0; $attended = 0; $marked = 0; $graded = 0;
foreach ($people as $p) {
    $bins[$p->progress === null ? 3 : ($p->progress >= 100 ? 2 : ($p->progress > 0 ? 1 : 0))]++;
    $total += $p->progress ?? 0; $attended += $p->attended; $marked += $p->marked;
    if ($p->finalgrade !== null) { $graded++; }
}
echo $OUTPUT->header();
echo '<div class="ssi-report-page"><div class="ssi-report-heading"><div><span class="ssi-kicker">SSI TRAINING / ĐỢT ĐÀO TẠO</span><h2>Tổng quan nhân sự</h2><p>'.
    ($course->startdate ? userdate($course->startdate, '%d/%m/%Y') : 'Chưa đặt ngày bắt đầu').' — '.
    ($course->enddate ? userdate($course->enddate, '%d/%m/%Y') : 'Chưa đặt ngày kết thúc').'</p></div><div class="ssi-actions">'.
    html_writer::link(new moodle_url('/user/index.php', ['id'=>$id]), 'Thành viên & ghi danh', ['class'=>'btn btn-outline-secondary']).
    (has_capability('moodle/course:update',$context) ? html_writer::link(new moodle_url('/course/edit.php', ['id'=>$id]), 'Sửa tên, ảnh & thời gian', ['class'=>'btn btn-primary']) : '').'</div></div>';
echo '<form method="get" class="ssi-filter"><input type="hidden" name="id" value="'.$id.'"><label for="group">Nhóm trong đợt</label><select id="group" name="group" class="form-select"><option value="0">Tất cả nhân sự</option>';
foreach ($groups as $g) { echo '<option value="'.$g->id.'"'.($g->id==$groupid?' selected':'').'>'.s($g->name).'</option>'; }
echo '</select><button class="btn btn-secondary">Lọc nhóm</button></form>';
echo '<div class="ssi-metrics"><article><strong>'.count($people).'</strong><span>Nhân sự đang học</span></article><article><strong>'.(count($people)?round($total/count($people)):0).'%</strong><span>Tiến độ trung bình</span></article><article><strong>'.$bins[2].'</strong><span>Hoàn thành hoạt động</span></article><article><strong>'.$graded.'</strong><span>Đã có điểm tổng kết</span></article></div>';
echo '<div class="ssi-chart-grid"><section class="ssi-report-card"><h3>Phân bố tiến độ</h3><p>Số nhân sự theo mức hoàn thành hoạt động.</p>';
foreach (['Chưa bắt đầu','Đang học','Đã hoàn thành','Chưa bật theo dõi'] as $i=>$label) {
    echo '<div class="ssi-bar-row"><span>'.$label.'</span><div><i style="width:'.(count($people)?100*$bins[$i]/count($people):0).'%"></i></div><strong>'.$bins[$i].'</strong></div>';
}
echo '</section><section class="ssi-report-card"><h3>Điểm danh đào tạo</h3><div class="ssi-attendance-number">'.$attended.'<small> / '.$marked.' lượt đã ghi nhận</small></div><p>Có mặt hoặc đi trễ (P/L) trong hoạt động Attendance của khóa này. Các trạng thái khác vẫn xem được trong báo cáo Attendance.</p><p>Chấm công làm việc được quản lý riêng trong bảng công theo ngày.</p></section></div>';
$table = new html_table();
$table->head = ['Nhân sự','Email','Tiến độ hoạt động','Điểm tổng kết','Có mặt / đã điểm danh','Chi tiết'];
foreach ($people as $p) {
    $table->data[] = [s(fullname($p)),s($p->email),$p->progress===null?'Chưa bật':$p->progress.'%',
        $p->finalgrade===null?'Chưa có điểm':format_float($p->finalgrade,1).' / '.format_float($p->grademax,1),
        $p->attended.' / '.$p->marked,
        html_writer::link(new moodle_url('/grade/report/user/index.php',['id'=>$id,'userid'=>$p->id]),'Xem kết quả')];
}
echo '<section class="ssi-report-card"><h3>Nhân sự trong đợt</h3><div class="ssi-table-scroll">'.html_writer::table($table).'</div>'.(!$people?'<p>Chưa có học viên trong nhóm được chọn.</p>':'').'</section><div class="ssi-actions">'.
    html_writer::link(new moodle_url('/course/view.php',['id'=>$id]),'Vào khóa học',['class'=>'btn btn-outline-secondary']).
    html_writer::link(new moodle_url('/grade/report/grader/index.php',['id'=>$id]),'Sổ điểm',['class'=>'btn btn-outline-secondary']).
    html_writer::link(new moodle_url('/local/ssi/',['view'=>'manage']),'Quản trị SSI',['class'=>'btn btn-outline-secondary']).'</div></div>';
echo $OUTPUT->footer();
