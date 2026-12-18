<?php
define('CLI_SCRIPT',true);require('/var/www/html/config.php');require_once(__DIR__.'/fixtures.php');require_once($CFG->dirroot.'/course/lib.php');
\core\session\manager::set_user(get_admin());$count=0;
foreach($DB->get_records_select('local_ssi_batch','code LIKE :p',['p'=>'SSI-QA-F2-HTTP-%']) as $b){ssi_qa_cleanup([$b->id],[]);$count++;}
foreach($DB->get_records_select('course','shortname LIKE :p',['p'=>'SSI-QA-F2-TOPIC-%']) as $c){if(str_starts_with($c->fullname,'DỮ LIỆU GIẢ')){delete_course($c,false);$count++;}}
echo 'Cleaned '.$count." marked HTTP QA courses/intakes only.\n";
