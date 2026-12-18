<?php
define('CLI_SCRIPT',true); require('/var/www/html/config.php');
use local_ssi\local\service as S;
$port=(int)parse_url($CFG->wwwroot,PHP_URL_PORT);
if ($port<8001 || $port>8999) { throw new RuntimeException('Restore verification must use an isolated test port.'); }
\core\session\manager::set_user(get_admin());
if(get_config('local_ssi','version')<2026120901) { throw new RuntimeException('Plugin schema not restored.'); }
if(get_config('local_ssi','version')>=2026121002) {
    foreach(['local_ssi_clockreview','local_ssi_clocknotice'] as $table) {
        if(!$DB->get_manager()->table_exists($table)){throw new RuntimeException('Clock verification schema not restored.');}
    }
}
if(get_config('local_ssi','version')>=2026121003) {
    if(!$DB->get_manager()->table_exists('local_ssi_clockarchive')) { throw new RuntimeException('Attendance archive schema not restored.'); }
    foreach($DB->get_records('local_ssi_batch') as $batch) {
        if($batch->courseid && !$DB->record_exists('course',['id'=>$batch->courseid])) { throw new RuntimeException('Restored intake points to a missing Moodle course.'); }
    }
    foreach($DB->get_records('local_ssi_clockarchive') as $archive) {
        if(!is_object(json_decode($archive->payload))) { throw new RuntimeException('Restored attendance archive payload is invalid.'); }
    }
}
$files=$DB->get_records_select('files','filename<>:dot AND filesize>0',['dot'=>'.'],'id','*',0,40); $verified=0;
foreach($files as $row) {
    $f=get_file_storage()->get_file_by_id($row->id);
    if(!$f || sha1($f->get_content())!==$row->contenthash) { throw new RuntimeException('Restored content-addressed file mismatch.'); }
    $verified++;
}
foreach($DB->get_records('local_ssi_batch',['code'=>'SSI-QA-PILOT-A']) as $batch) {
    $aggregate=S::aggregate($batch->id,\local_ssi\local\policy::today());
    if(!$aggregate['people']) { throw new RuntimeException('Restored membership summary missing.'); }
}
echo 'PASS: schema, scoped report and '.$verified." restored file hashes.\n";
