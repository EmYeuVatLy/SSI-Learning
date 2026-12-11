<?php
define('CLI_SCRIPT', true);
require('/var/www/html/config.php');
$css=file_get_contents($CFG->dirroot.'/local/ssi/moodle.css');
set_config('customcss',$css,'theme_academi');
// A single Moodle navigation row keeps course tools visible without the empty second header.
set_config('themestyleheader', 0, 'theme_academi');
foreach (get_config('theme_academi') as $key=>$value) {
    if (is_string($value) && str_contains($value,'SSI Learning')) {
        set_config($key,str_replace('SSI Learning','SSI Training',$value),'theme_academi');
    }
}
if (!empty($CFG->custommenuitems)) {
    set_config('custommenuitems',str_replace('SSI Learning','SSI Training',$CFG->custommenuitems));
}
set_config('custommenuitems',"SSI Training|/local/ssi/\nKhóa học & thực tập|/local/ssi/?view=courses\nChấm công|/local/ssi/?view=clock\nLịch học|/local/ssi/calendar.php");
$site = get_site();
$DB->set_field('course', 'fullname', 'SSI Training', ['id'=>$site->id]);
$DB->set_field('course', 'shortname', 'SSI Training', ['id'=>$site->id]);
rebuild_course_cache($site->id, true);
theme_reset_all_caches();
echo "SSI shared design applied.\n";
