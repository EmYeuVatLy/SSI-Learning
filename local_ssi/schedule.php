<?php
require('../../config.php');
require_once(__DIR__.'/locallib.php');
require_login();
require_capability('moodle/site:config', context_system::instance());
$PAGE->set_url('/local/ssi/schedule.php');
$PAGE->set_context(context_system::instance());
$PAGE->set_title('Lịch chấm công · SSI Training');
$PAGE->set_heading('Lịch chấm công');
$PAGE->navbar->add('SSI Training', new moodle_url('/local/ssi/', ['view'=>'manage']));
$form = new \local_ssi\form\schedule();
if ($form->is_cancelled()) { redirect(new moodle_url('/local/ssi/', ['view'=>'manage'])); }
if ($data = $form->get_data()) {
    $previous = get_config('local_ssi');
    foreach (['shiftstart','shiftend','latefrom'] as $key) {
        if (($previous->$key ?? null) !== $data->$key) {
            set_config($key, $data->$key, 'local_ssi');
            add_to_config_log($key, $previous->$key ?? null, $data->$key, 'local_ssi');
        }
    }
    redirect($PAGE->url, 'Đã lưu lịch chấm công.', null, \core\output\notification::NOTIFY_SUCCESS);
}
$form->set_data(local_ssi_schedule());
echo $OUTPUT->header();
echo '<p>Mỗi nhân viên vào ca một lần mỗi ngày. Nhân viên kết thúc ca trước khi mở ca mới; giờ ghi nhận lấy từ máy chủ.</p>';
$form->display();
echo $OUTPUT->footer();
