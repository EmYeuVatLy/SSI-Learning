<?php
require('../../config.php');
require_once(__DIR__.'/locallib.php');
require_login();
require_capability('moodle/site:config', context_system::instance());
$PAGE->set_url('/local/ssi/clockdemo.php');
$PAGE->set_context(context_system::instance());
$PAGE->set_title('Thử chấm công · SSI Training');
$PAGE->set_heading('Thử chấm công');
$PAGE->requires->css('/local/ssi/feedback.css');
$PAGE->navbar->add('Chấm công', new moodle_url('/local/ssi/', ['view'=>'clock']));
$demo = $SESSION->local_ssi_clockdemo ?? (object)['timein'=>0,'timeout'=>0];
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    require_sesskey();
    $action = required_param('action', PARAM_ALPHA);
    $changed = false;
    if ($action === 'reset') {
        $demo = (object)['timein'=>0,'timeout'=>0];
        $changed = true;
    } else if ($action === 'in' && !$demo->timein) {
        $shift = local_ssi_shift(time());
        $demo = (object)['timein'=>time(),'timeout'=>0,'shiftstart'=>$shift->start,'shiftend'=>$shift->end,
            'latefrom'=>$shift->latefrom,'legacy'=>0];
        $changed = true;
    } else if ($action === 'out' && $demo->timein && !$demo->timeout) {
        $demo->timeout = max(time(), $demo->timein);
        $changed = true;
    } else if (!in_array($action,['in','out','reset'],true)) {
        throw new invalid_parameter_exception('Invalid action');
    }
    $SESSION->local_ssi_clockdemo = $demo;
    redirect($PAGE->url, $changed ? 'Đã cập nhật ca thử.' : 'Ca thử đã được ghi nhận. Chọn Thử lại để bắt đầu ca thử mới.',
        null, $changed ? \core\output\notification::NOTIFY_SUCCESS : \core\output\notification::NOTIFY_WARNING);
}
echo $OUTPUT->header();
echo '<div class="ssi-report-page"><section class="ssi-report-card"><span class="ssi-kicker">DÀNH CHO ADMIN / CHẾ ĐỘ THỬ</span><h2>Thử thao tác vào và kết thúc ca</h2><p>Ca thử không ghi vào bảng công và không gửi thông báo. Bạn có thể đặt lại để thử nhiều lần; quy tắc chấm công thật vẫn là một lần mỗi ngày.</p>';
if (!$demo->timein) {
    echo '<p><strong>Chưa bắt đầu ca thử.</strong></p>';
} else {
    echo '<div class="ssi-shift-times"><div><span>Vào ca thử</span><strong>'.local_ssi_hm($demo->timein).'</strong></div><div><span>Ra ca thử</span><strong>'.($demo->timeout?local_ssi_hm($demo->timeout):'—').'</strong></div><div><span>Tình trạng</span><strong class="ssi-demo-status">'.s(local_ssi_status($demo)).'</strong></div></div><p>'.($demo->timeout?'Ca thử đã kết thúc. Chọn Thử lại để bắt đầu ca thử mới.':'Ca thử đang mở. Bấm Kết thúc ca thử để đóng ca.').'</p>';
}
echo '<div class="ssi-actions">';
foreach (['in'=>'Bắt đầu ca thử','out'=>'Kết thúc ca thử','reset'=>'Thử lại'] as $action=>$label) {
    if (($action==='in' && $demo->timein) || ($action==='out' && (!$demo->timein || $demo->timeout))) { continue; }
    echo '<form method="post"><input type="hidden" name="sesskey" value="'.sesskey().'"><input type="hidden" name="action" value="'.$action.'"><button class="btn '.($action==='reset'?'btn-outline-secondary':'btn-primary').'">'.$label.'</button></form>';
}
echo '</div></section>'.html_writer::link(new moodle_url('/local/ssi/',['view'=>'clock']),'Quay lại chấm công thật',['class'=>'btn btn-outline-secondary']).'</div>';
echo $OUTPUT->footer();
