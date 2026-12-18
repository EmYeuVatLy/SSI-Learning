<?php
// Two sample activities in the illustrative onboarding course.
define('CLI_SCRIPT', true);
require('/var/www/html/config.php');
require_once($CFG->dirroot . '/course/modlib.php');
\core\session\manager::set_user(get_admin());

$course = $DB->get_record('course', ['idnumber' => 'ssi-onboarding-demo'], '*', MUST_EXIST);
$activities = [
    ['assign', 'Bài tập hội nhập (demo)'],
    ['attendance', 'Điểm danh buổi đào tạo (demo)'],
];
foreach ($activities as [$modulename, $name]) {
    $table = '{' . $modulename . '}';
    $sql = "SELECT cm.id FROM {course_modules} cm
              JOIN {modules} m ON m.id = cm.module
              JOIN $table a ON a.id = cm.instance
             WHERE cm.course = :courseid AND m.name = :modulename AND a.name = :name";
    if ($DB->record_exists_sql($sql, ['courseid' => $course->id, 'modulename' => $modulename, 'name' => $name])) {
        continue;
    }
    [$module, $context, $section, $cm, $data] = prepare_new_moduleinfo_data($course, $modulename, 1);
    $data->name = $name;
    $data->intro = '<p>Hoạt động minh họa để kiểm thử; chưa dùng dữ liệu nhân viên thật.</p>';
    $data->introformat = FORMAT_HTML;
    $data->introeditor = ['text' => $data->intro, 'format' => FORMAT_HTML, 'itemid' => 0];
    $data->grade = 100;

    if ($modulename === 'assign') {
        foreach ([
            'submissiondrafts', 'requiresubmissionstatement', 'sendnotifications',
            'sendlatenotifications', 'duedate', 'cutoffdate', 'gradingduedate',
            'allowsubmissionsfromdate', 'teamsubmission', 'requireallteammemberssubmit',
            'blindmarking', 'markingworkflow', 'markingallocation',
        ] as $field) {
            $data->$field = 0;
        }
        $data->assignsubmission_file_enabled = 1;
        $data->assignsubmission_onlinetext_enabled = 1;
        $data->assignfeedback_comments_enabled = 1;
        $data->assignsubmission_file_maxfiles = 3;
        $data->assignsubmission_file_maxsizebytes = 10485760;
    }

    $created = add_moduleinfo($data, $course);
    echo "Created {$modulename} course module {$created->coursemodule}.\n";
}

$attendance = $DB->get_record('attendance', [
    'course' => $course->id,
    'name' => 'Điểm danh buổi đào tạo (demo)',
], '*', MUST_EXIST);
if (!$DB->record_exists('attendance_sessions', ['attendanceid' => $attendance->id])) {
    require_once($CFG->dirroot . '/mod/attendance/classes/structure.php');
    require_once($CFG->dirroot . '/mod/attendance/locallib.php');
    $attcm = get_coursemodule_from_instance('attendance', $attendance->id, $course->id, false, MUST_EXIST);
    $structure = new mod_attendance_structure($attendance, $attcm, $course);
    $sessionid = $structure->add_session((object) [
        'groupid' => 0,
        'sessdate' => time() + 7 * DAYSECS,
        'duration' => HOURSECS,
        'description' => '<p>Buổi học mẫu. Người đào tạo sẽ ghi nhận điểm danh tại đây.</p>',
        'descriptionformat' => FORMAT_HTML,
        'descriptionitemid' => 0,
        'calendarevent' => 0,
        'studentscanmark' => 0,
    ]);
    echo "Created demo attendance session {$sessionid}.\n";
}
