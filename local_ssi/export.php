<?php
require('../../config.php');
require_login();
use local_ssi\local\{service as S,policy as P};
$bid=required_param('bid',PARAM_INT); $asof=optional_param('asof',P::today(),PARAM_RAW_TRIMMED); P::date($asof);
$stagefilter=optional_param('stage','',PARAM_ALPHANUMEXT);
S::batch($bid);
if (!in_array(S::role($bid),['admin','mentor'])) { throw new required_capability_exception(context_system::instance(),'local/ssi:mentorinternships','nopermissions',''); }
if ($asof>P::today()) { throw new invalid_parameter_exception('Ngày không thuộc tương lai.'); }
header('Content-Type: text/csv; charset=utf-8'); header('Content-Disposition: attachment; filename="ssi-internship-'.$bid.'-'.$asof.'.csv"');
header('Cache-Control: private, no-store'); header('X-Content-Type-Options: nosniff');
$f=fopen('php://output','w'); fwrite($f,"\xEF\xBB\xBF");
$safe=static function($v) { $v=(string)$v; return preg_match('/^[\s]*[=+@-]/u',$v)?"'".$v:$v; };
fputcsv($f,['member_id','user_id','name','as_of','status','roadmap_week','stage','journal_status','kpi_score','kpi_status','attended','missing_classes','overdue_tasks','ending','expired','verified_incidents']);
foreach(S::members($bid) as $m) {
    $s=S::summary($m->id,$asof); if (!$s['known']) { continue; }
    if($stagefilter!=='' && ($s['stage'][0]??'notstarted')!==$stagefilter) { continue; }
    fputcsv($f,array_map($safe,[$m->id,$m->userid,fullname(core_user::get_user($m->userid)),$asof,$s['member']->status,$s['week'],$s['stage'][0]??'',
        $s['latest']->status??'missing',$s['score']['score']??'',$s['score']['status']??'missing',$s['attended'],$s['missingclasses'],$s['overdue'],(int)$s['ending'],(int)$s['expired'],$s['verified']]));
}
fclose($f); exit;
