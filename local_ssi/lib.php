<?php
defined('MOODLE_INTERNAL') || die();
function local_ssi_extend_navigation(global_navigation $navigation) {
    if (isloggedin() && !isguestuser()) {
        $navigation->add('SSI Training', new moodle_url('/local/ssi/'), navigation_node::TYPE_CUSTOM);
        $navigation->add('Thực tập & học việc', new moodle_url('/local/ssi/portal.php'), navigation_node::TYPE_CUSTOM);
    }
}
function local_ssi_extend_navigation_course($navigation, $course, $context) {
    require_once(__DIR__.'/locallib.php');
    if (local_ssi_can_course_report($context)) {
        $navigation->add('Dashboard đợt đào tạo', new moodle_url('/local/ssi/course.php', ['id'=>$course->id]), navigation_node::TYPE_CUSTOM);
    }
}
