<?php
require('../../config.php');
require_login();require_sesskey();
if(isguestuser()){throw new moodle_exception('noguest');}
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
echo json_encode(['unread'=>$DB->count_records_select('notifications',
    'component=:component AND useridto=:uid AND timeread IS NULL',['component'=>'local_ssi','uid'=>$USER->id])]);
