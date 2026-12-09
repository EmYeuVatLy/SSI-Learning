<?php
// Local pilot branding. Run only after the Moodle CLI installer finishes.
define('CLI_SCRIPT', true);
require('/var/www/html/config.php');

set_config('theme', 'academi');
set_config('lang', 'vi');
set_config('autolang', '0');
set_config('authpreventaccountcreation', '1');
set_config('guestloginbutton', '0');
set_config('enrol_plugins_enabled', 'manual,cohort');
set_config('auth_instructions', '<h2>Chào mừng đến SSI Learning</h2><p>Không gian học tập dành cho nhân viên SSI. Đăng nhập để xem khóa học, tài liệu, bài tập và kết quả của bạn.</p>');
set_config('primarycolor', '#e31b23', 'theme_academi');
set_config('secondarycolor', '#b9151b', 'theme_academi');
set_config('phoneno', '', 'theme_academi');
set_config('emailid', '', 'theme_academi');
set_config('address', '', 'theme_academi');
set_config('footnote', '<p>SSI Learning — nền tảng đào tạo nội bộ. Nội dung và quyền truy cập do SSI quản lý.</p>', 'theme_academi');
set_config('copyright_footer', '© 2026 SSI Learning', 'theme_academi');
set_config('footerb2_status', '0', 'theme_academi');
set_config('footerb3_status', '0', 'theme_academi');
set_config('footerb4_status', '0', 'theme_academi');
set_config('numberofslides', '1', 'theme_academi');
set_config('slide1status', '1', 'theme_academi');
set_config('slide1contentstatus', '1', 'theme_academi');
set_config('slide1caption', 'SSI Learning', 'theme_academi');
set_config('slide1desc', 'Nền tảng đào tạo và phát triển nhân viên SSI', 'theme_academi');
set_config('slide1btntext', 'Xem khóa học', 'theme_academi');
set_config('slide1btnurl', '/course/index.php', 'theme_academi');

// Fill the four login strings currently missing from Moodle's vi pack.
$localdir = $CFG->dataroot . '/lang/vi_local';
if (!is_dir($localdir)) {
    mkdir($localdir, 0770, true);
}
$localstrings = [
    'loginwelcomeback' => 'Chào mừng trở lại',
    'loginenterusernameoremail' => 'Nhập tên tài khoản hoặc email',
    'loginenterpassword' => 'Nhập mật khẩu',
    'loginforgotpassword' => 'Quên mật khẩu?',
];
$content = "<?php\n";
foreach ($localstrings as $key => $value) {
    $content .= '$string[' . var_export($key, true) . '] = ' . var_export($value, true) . ";\n";
}
file_put_contents($localdir . '/moodle.php', $content);

$storage = get_file_storage();
$contextid = context_system::instance()->id;
foreach ([
    ['theme_academi', 'logo', 'ssi-official-logo.png', 'logo'],
    ['theme_academi', 'slide1image', 'ssi-official-hero.png', 'slide1image'],
    ['theme_boost', 'loginbackgroundimage', 'ssi-official-hero.png', 'loginbackgroundimage'],
] as [$component, $setting, $filename, $filearea]) {
    $existing = $storage->get_area_files($contextid, $component, $filearea, 0, 'id', false);
    foreach ($existing as $file) {
        $file->delete();
    }
    $storage->create_file_from_pathname([
        'contextid' => $contextid,
        'component' => $component,
        'filearea' => $filearea,
        'itemid' => 0,
        'filepath' => '/',
        'filename' => $filename,
        'userid' => 2,
        'license' => 'allrightsreserved',
    ], '/opt/ssi-assets/' . $filename);
    set_config($setting, '/' . $filename, $component);
}

echo "SSI theme and assets configured.\n";
