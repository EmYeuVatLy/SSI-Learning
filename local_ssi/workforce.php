<?php
require('../../config.php');
require_once(__DIR__.'/locallib.php');
require_login();
require_capability('local/ssi:viewreports', context_system::instance());
[$from,$to] = local_ssi_report_dates();
$PAGE->set_url('/local/ssi/workforce.php');
$PAGE->set_context(context_system::instance());
$PAGE->set_title('Bảng công theo ngày · SSI Training');
$PAGE->set_heading('Bảng công theo ngày');
$PAGE->requires->css('/local/ssi/feedback.css');
$rows = local_ssi_work_records($from,$to);
echo $OUTPUT->header();
echo '<div class="ssi-report-page"><p>Giờ Việt Nam · Một bản ghi mỗi nhân viên mỗi ngày. Giờ ca và ngưỡng trễ được giữ theo thời điểm vào ca.</p><form method="get" class="ssi-filter"><label for="from">Từ ngày</label><input type="date" id="from" name="from" value="'.s($from).'" class="form-control"><label for="to">Đến ngày</label><input type="date" id="to" name="to" value="'.s($to).'" class="form-control"><button class="btn btn-primary">Xem bảng công</button></form>';
$late = count(array_filter($rows, fn($r)=>!$r->legacy && $r->timein>$r->latefrom));
$open = count(array_filter($rows, fn($r)=>!$r->timeout));
echo '<div class="ssi-metrics"><article><strong>'.count($rows).'</strong><span>Ngày công ghi nhận</span></article><article><strong>'.$late.'</strong><span>Lượt vào trễ</span></article><article><strong>'.$open.'</strong><span>Chưa kết thúc ca</span></article></div>';
$table = new html_table();
$table->head = ['Ngày','Nhân viên','Ca làm việc','Vào / Ra','Tình trạng','Về sớm','Thời lượng ghi nhận'];
foreach ($rows as $r) {
    $early = $r->timeout ? (int)ceil(max(0,$r->shiftend-$r->timeout)/60) : 0;
    $table->data[] = [s($r->workdate),s(fullname($r)).'<small class="d-block">'.s($r->email).'</small>',($r->legacy?'Chưa đặt lịch ca':local_ssi_hm($r->shiftstart).'–'.local_ssi_hm($r->shiftend)),
        local_ssi_hm($r->timein).' / '.($r->timeout?local_ssi_hm($r->timeout):'Đang trong ca'),local_ssi_status($r),$r->legacy?'—':($early?$early.' phút':'—'),
        $r->timeout?format_time(local_ssi_duration($r)):'—'];
}
echo '<section class="ssi-report-card"><div class="ssi-table-scroll">'.html_writer::table($table).'</div>'.(!$rows?'<p>Không có bản ghi trong khoảng ngày này.</p>':'').'</section><div class="ssi-actions">'.
    html_writer::link(new moodle_url('/local/ssi/report.php',['from'=>$from,'to'=>$to]),'Xuất CSV',['class'=>'btn btn-primary']).
    (has_capability('moodle/site:config',context_system::instance())?html_writer::link(new moodle_url('/local/ssi/schedule.php'),'Đặt giờ ca & ngưỡng trễ',['class'=>'btn btn-outline-secondary']):'').
    html_writer::link(new moodle_url('/local/ssi/',['view'=>'manage']),'Quản trị SSI',['class'=>'btn btn-outline-secondary']).'</div><p class="mt-3">Dữ liệu trước nâng cấp được gộp theo ngày để tra cứu; toàn bộ các lần bấm cũ vẫn được lưu. Các dòng này không đánh giá đi trễ hoặc về sớm.</p></div>';
echo $OUTPUT->footer();
