<?php
define('CLI_SCRIPT',true);require('/var/www/html/config.php');
require_once($CFG->dirroot.'/calendar/lib.php');
\core\session\manager::set_user(get_admin());$courses=0;$events=0;
foreach($DB->get_records('local_ssi_batch') as $b){\local_ssi\local\learning::provision($b->id);$courses++;}
foreach($DB->get_records('event',['component'=>'local_ssi']) as $e){
 if(preg_match('/mid=(\d+)/',$e->description??'',$m) && $DB->record_exists('local_ssi_member',['id'=>(int)$m[1],'userid'=>$e->userid])){
 $description='<p>Hạn nhật ký tuần của chương trình thực tập SSI.</p>'.html_writer::link(new moodle_url('/local/ssi/portal.php',['mid'=>(int)$m[1],'tab'=>'journal']),'Mở nhật ký tuần để nhập và gửi báo cáo');
 if($e->description!==$description || $e->format!=FORMAT_HTML){calendar_event::load($e)->update((object)['description'=>$description,'format'=>FORMAT_HTML]);$events++;}}
}
echo 'Linked '.$courses.' existing intakes, repaired '.$events." calendar event descriptions. Original intake/member IDs preserved.\n";
