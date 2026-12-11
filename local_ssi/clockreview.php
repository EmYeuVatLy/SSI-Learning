<?php
require('../../config.php');require_once(__DIR__.'/locallib.php');
require_login();local_ssi_clock_review_admin();
$id=required_param('dailyid',PARAM_INT);$event=required_param('event',PARAM_ALPHA);
if(!in_array($event,['in','out'],true)){throw new invalid_parameter_exception('Thao tác không hợp lệ.');}
$day=$DB->get_record('local_ssi_daily',['id'=>$id]);
if(!$day){$archived=$DB->get_record('local_ssi_clockarchive',['dailyid'=>$id],'*',IGNORE_MULTIPLE);if($archived){redirect(new moodle_url('/local/ssi/clockadmin.php',['userid'=>$archived->userid,'date'=>$archived->workdate]),'Bản ghi này đã được xóa hoặc mở lại. Xem bản gốc trong lịch sử.');}throw new invalid_parameter_exception('Bản ghi không tồn tại.');}
if($day->userid==$USER->id || $day->legacy){throw new invalid_parameter_exception('Không tự xác nhận công của mình; dữ liệu gộp cũ chỉ dùng tra cứu.');}
if($event==='out' && !$day->timeout){throw new invalid_parameter_exception('Chưa có giờ ra để xác nhận.');}
$reviews=local_ssi_clock_reviews([$id])[$id]??[];$old=$reviews[$event]??null;
$employee=core_user::get_user($day->userid);
$label=$event==='in'?'giờ vào':'giờ ra';
$url=new moodle_url('/local/ssi/clockreview.php',['dailyid'=>$id,'event'=>$event]);
$back=new moodle_url('/local/ssi/',['view'=>'clock','scope'=>'team','from'=>$day->workdate,'to'=>$day->workdate,'userid'=>$day->userid]);
$PAGE->set_url($url);$PAGE->set_context(context_system::instance());$PAGE->set_title('Xác nhận '.$label.' · SSI Training');$PAGE->set_heading('Xác nhận chấm công');
$PAGE->requires->css('/local/ssi/feedback.css?v='.filemtime(__DIR__.'/feedback.css'));
$form=new \local_ssi\form\clock_review($url);
$observed=$old && $old->status==='approved'?$old->observedat:($event==='in'?$day->timein:$day->timeout);
$form->set_data(['revision'=>$old->revision??0,'recordhash'=>local_ssi_clock_review_hash($day,$event,$reviews),
    'arrivalstatus'=>$old->arrivalstatus??'auto','lateoverride'=>$old->lateoverride??0,'decision'=>$old->status??'approved','reason'=>'','observedat'=>(new DateTimeImmutable('@'.$observed))->setTimezone(new DateTimeZone('Asia/Ho_Chi_Minh'))->format('Y-m-d\TH:i:s')]);
if($form->is_cancelled()){redirect($back);}
$error='';
if($d=$form->get_data()){
    require_sesskey();
    try{local_ssi_confirm_clock($id,$event,$d->decision,$d->observedat??'',$d->reason,(int)$d->revision,$d->recordhash,null,$d->arrivalstatus??'auto',(int)($d->lateoverride??0));redirect($back,'Đã lưu quyết định và lịch sử đối soát.',null,\core\output\notification::NOTIFY_SUCCESS);}
    catch(invalid_parameter_exception $e){$error=$e->debuginfo??$e->getMessage();}
}
echo $OUTPUT->header().'<div class="ssi-report-page ssi-clock-review-page">';
echo html_writer::link($back,'← Về bảng công',['class'=>'btn btn-outline-secondary']);
echo '<section class="ssi-report-card"><span class="ssi-kicker">ADMIN / ĐỐI CHIẾU HIỆN DIỆN</span><h2>Xác nhận '.$label.' — '.s(fullname($employee)).'</h2><p>Ngày công: '.s($day->workdate).' • Ca '.local_ssi_hm($day->shiftstart).'–'.local_ssi_hm($day->shiftend).'</p>';
echo '<p><strong>Người học tự ghi nhận:</strong> '.local_ssi_hm($day->timein).' / '.($day->timeout?local_ssi_hm($day->timeout):'Chưa ra ca').'. Đây chưa phải giờ đã được admin xác nhận.</p>';
echo '<div class="ssi-review-help">Đối chiếu hiện diện thực tế trước khi xác nhận. Nếu người học đến muộn hoặc rời sớm, nhập đúng ngày giờ thực tế; giờ tự bấm vẫn được giữ. Không xác định được thì chọn từ chối và ghi rõ căn cứ.</div>';
if($error){echo $OUTPUT->notification(s($error),'error');}
echo local_ssi_clock_review_html($day,$reviews);$form->display();echo '</section>';
$ids=array_column($reviews,'id');
if($ids){
    [$where,$params]=$DB->get_in_or_equal($ids,SQL_PARAMS_NAMED,'rid');$params['entity']='clockreview';
    $history=$DB->get_records_select('local_ssi_audit','entity=:entity AND entityid '.$where,$params,'id DESC','*',0,30);
    echo '<section class="ssi-report-card"><h3>Lịch sử xác nhận</h3><ul class="ssi-review-history">';
    foreach($history as $a){$payload=\local_ssi\local\service::decode($a->payload);$r=$payload['after']??[];
        $actual=!empty($r['observedat'])?(new DateTimeImmutable('@'.$r['observedat']))->setTimezone(new DateTimeZone('Asia/Ho_Chi_Minh'))->format('d/m/Y H:i:s'):'Không xác nhận';
        echo '<li><small>Giờ thực tế đã đối chiếu: '.s($actual).'</small>';
        $actor=$a->actorid?core_user::get_user($a->actorid):null;
        echo '<strong>'.s(($r['eventtype']??'')==='in'?'Giờ vào':'Giờ ra').': '.s(local_ssi_clock_review_label($r['status']??'')).'</strong><p>'.s($r['reason']??'').'</p><small>'.s($actor?fullname($actor):'Người xác nhận đã ẩn').' • '.s(userdate($a->timecreated,'%d/%m/%Y %H:%M')).'</small></li>';
    }
    echo '</ul></section>';
}
echo '</div>'.$OUTPUT->footer();
