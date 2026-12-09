<?php
define('CLI_SCRIPT',true); require('/var/www/html/config.php');
\core\session\manager::set_user(get_admin());
$outside=$DB->count_records_sql('SELECT COUNT(*) FROM {local_ssi_member} m JOIN {user} u ON u.id=m.userid
    WHERE m.status=:s AND u.email NOT LIKE :fake',['s'=>'active','fake'=>'%@example.invalid']);
if($outside) { echo "SKIP: global reminder test refused because non-fixture learners are active.\n"; exit(2); }
$task=new \local_ssi\task\internship_reminders();
$before=$DB->count_records('event',['component'=>'local_ssi']);
$task->execute(); $first=$DB->count_records('event',['component'=>'local_ssi']);
$task->execute(); $second=$DB->count_records('event',['component'=>'local_ssi']);
if($first<$before || $first!==$second) { throw new RuntimeException('Calendar retries duplicated events.'); }
echo "PASS: reminders and user calendar run twice without duplicate events; only fictional learners affected.\n";
