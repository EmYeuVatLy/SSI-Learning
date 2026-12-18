<?php
require('../../config.php');
require_once(__DIR__.'/locallib.php');
require_login();
require_capability('local/ssi:viewreports', context_system::instance());
[$from,$to] = local_ssi_report_dates();
$userid=optional_param('userid',0,PARAM_INT);
$rows = local_ssi_work_records($from,$to,$userid);
$reviewmap=local_ssi_clock_reviews(array_keys($rows));
header('Content-Type: text/csv; charset=utf-8');
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
header('Content-Disposition: attachment; filename="ssi-time-records.csv"');
$out=fopen('php://output','w'); fwrite($out,"\xEF\xBB\xBF");
fputcsv($out,['Ngày','Tài khoản','Họ tên','Giờ vào ca','Giờ tan ca','Ngưỡng trễ','Giờ vào tự ghi nhận','Giờ ra tự ghi nhận','Tình trạng tự ghi nhận','Phút về sớm tự ghi nhận','Phút tự ghi nhận','Xác nhận vào','Giờ vào thực tế đã đối chiếu','Người xác nhận vào','Căn cứ vào','Xác nhận ra','Giờ ra thực tế đã đối chiếu','Người xác nhận ra','Căn cứ ra','Phút đã xác nhận','Tình trạng đã đối chiếu','Phút về sớm đã đối chiếu'],',','"','');
foreach($rows as $r) {
    $safe=fn($s)=>preg_match('/^[\x00-\x20]*[=+@\-]|^[\t\r\n]/u',$s)?"'".$s:$s;
    $stamp = fn($time)=>(new DateTimeImmutable('@'.$time))->setTimezone(new DateTimeZone('Asia/Ho_Chi_Minh'))->format('Y-m-d H:i:s');
    $reviews=$reviewmap[$r->id]??[];$verified=local_ssi_clock_verified($r,$reviews);
    $reviewfields=[];
    foreach(['in','out'] as $event){$state=local_ssi_clock_review_state($r,$event,$reviews);$d=$reviews[$event]??null;$reviewfields[]=local_ssi_clock_review_label($state);$reviewfields[]=$state==='approved'?$stamp($d->observedat):'';$reviewfields[]=$safe($d->reviewername??'');$reviewfields[]=$safe($d->reason??'');}
    $reviewfields[]=$verified?round(($verified->timeout-$verified->timein)/60,1):'';
    $reviewfields[]=$verified?local_ssi_status($verified):'';
    $reviewfields[]=$verified?(int)ceil(max(0,$r->shiftend-$verified->timeout)/60):'';
    fputcsv($out,[$r->workdate,$safe($r->username),$safe(fullname($r)),$r->legacy?'':local_ssi_hm($r->shiftstart),$r->legacy?'':local_ssi_hm($r->shiftend),$r->legacy?'':local_ssi_hm($r->latefrom),$stamp($r->timein),$r->timeout?$stamp($r->timeout):'',local_ssi_status($r),$r->timeout&&!$r->legacy?ceil(max(0,$r->shiftend-$r->timeout)/60):'', $r->timeout?round(local_ssi_duration($r)/60,1):'',...$reviewfields],',','"','');
}
fclose($out); exit;
