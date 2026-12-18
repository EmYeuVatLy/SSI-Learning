<?php
defined('MOODLE_INTERNAL') || die();
function local_ssi_extend_navigation(global_navigation $navigation) {
    if (isloggedin() && !isguestuser()) {
        $navigation->add('SSI Training', new moodle_url('/local/ssi/'), navigation_node::TYPE_CUSTOM);
        $navigation->add('Khóa học & thực tập',new moodle_url('/local/ssi/',['view'=>'courses']),navigation_node::TYPE_CUSTOM);
    }
}
function local_ssi_extend_navigation_course($navigation, $course, $context) {
    global $DB;
    require_once(__DIR__.'/locallib.php');
    if($DB->record_exists('local_ssi_batch',['courseid'=>$course->id])){$navigation->add('Lộ trình, nhật ký & KPI',new moodle_url('/local/ssi/learning.php',['id'=>$course->id]),navigation_node::TYPE_CUSTOM);}
    if (local_ssi_can_course_report($context)) {
        $navigation->add('Dashboard đợt đào tạo', new moodle_url('/local/ssi/course.php', ['id'=>$course->id]), navigation_node::TYPE_CUSTOM);
    }
}
