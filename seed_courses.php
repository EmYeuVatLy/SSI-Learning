<?php
// Creates illustrative courses only. No SSI employee records or official training content.
define('CLI_SCRIPT', true);
require('/var/www/html/config.php');
require_once($CFG->dirroot . '/course/lib.php');
require_once($CFG->dirroot . '/cohort/lib.php');
\core\session\manager::set_user(get_admin());

$category = $DB->get_record('course_categories', ['idnumber' => 'ssi-pilot']);
if (!$category) {
    $category = core_course_category::create([
        'name' => 'Đào tạo SSI (demo)',
        'idnumber' => 'ssi-pilot',
        'description' => 'Danh mục thử nghiệm. Nội dung thực tế cần SSI phê duyệt.',
        'descriptionformat' => FORMAT_HTML,
    ]);
}

$courses = [
    ['ssi-onboarding-demo', 'Hội nhập nhân viên SSI', 'SSI-HOINHAP-DEMO'],
    ['ssi-security-demo', 'An toàn thông tin và tuân thủ', 'SSI-ATTT-DEMO'],
    ['ssi-market-demo', 'Kiến thức thị trường chứng khoán', 'SSI-TTCK-DEMO'],
];
foreach ($courses as [$idnumber, $fullname, $shortname]) {
    if ($DB->record_exists('course', ['idnumber' => $idnumber])) {
        continue;
    }
    $course = create_course((object) [
        'category' => $category->id,
        'fullname' => $fullname,
        'shortname' => $shortname,
        'idnumber' => $idnumber,
        'summary' => '<p>Khóa học mẫu để kiểm thử giao diện và luồng quản trị. Chưa có nội dung đào tạo SSI chính thức.</p>',
        'summaryformat' => FORMAT_HTML,
        'format' => 'topics',
        'numsections' => 3,
        'visible' => 1,
    ]);
    echo "Created course {$course->id}: {$fullname}\n";
}

$cohort = $DB->get_record('cohort', ['idnumber' => 'ssi-pilot-cohort']);
if (!$cohort) {
    $cohortid = cohort_add_cohort((object) [
        'name' => 'Nhân viên thử nghiệm SSI',
        'idnumber' => 'ssi-pilot-cohort',
        'contextid' => context_system::instance()->id,
        'description' => 'Nhóm trống để thử gán nhân viên vào khóa học; chưa chứa dữ liệu thật.',
    ]);
    $cohort = $DB->get_record('cohort', ['id' => $cohortid], '*', MUST_EXIST);
}
$onboarding = $DB->get_record('course', ['idnumber' => 'ssi-onboarding-demo'], '*', MUST_EXIST);
if (!$DB->record_exists('enrol', [
    'courseid' => $onboarding->id,
    'enrol' => 'cohort',
    'customint1' => $cohort->id,
])) {
    enrol_get_plugin('cohort')->add_instance($onboarding, [
        'customint1' => $cohort->id,
        'roleid' => 5,
        'status' => ENROL_INSTANCE_ENABLED,
    ]);
    echo "Linked demo cohort to onboarding course.\n";
}

// A clearly fictitious record verifies admin-created users and cohort sync.
$demoemail = 'ssi-demo-employee@example.invalid';
$demopass = getenv('MOODLE_DEMO_PASSWORD') ?: 'Aa1!' . bin2hex(random_bytes(24));
$demouser = $DB->get_record('user', ['email' => $demoemail, 'deleted' => 0]);
if (!$demouser) {
    $userid = \core\user::create_user((object) [
        'username' => 'ssidemoemployee',
        'firstname' => 'Nhân viên',
        'lastname' => 'Demo',
        'email' => $demoemail,
        'idnumber' => 'SSI-DEMO-001',
        'auth' => 'manual',
        'confirmed' => 1,
        'emailstop' => 1,
        'mnethostid' => $CFG->mnet_localhost_id,
        'password' => $demopass,
        'lang' => 'vi',
    ]);
    $demouser = $DB->get_record('user', ['id' => $userid], '*', MUST_EXIST);
} else if (getenv('MOODLE_DEMO_PASSWORD')) {
    \core\user::update_user((object) ['id' => $demouser->id, 'password' => $demopass]);
}
cohort_add_member($cohort->id, $demouser->id);
echo "Demo employee linked to cohort (no real email or credentials).\n";
