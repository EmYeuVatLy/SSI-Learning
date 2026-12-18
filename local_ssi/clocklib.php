<?php
defined('MOODLE_INTERNAL') || die();

/** Zero marks all own SSI notices; never accepts a different recipient from HTTP. */
function local_ssi_read_clock_notice(int $id): void {
    global $DB,$USER;
    if($id<0){throw new invalid_parameter_exception('Thông báo không hợp lệ.');}
    $where=['component'=>'local_ssi','useridto'=>$USER->id];
    if($id){$where['id']=$id;if(!$DB->record_exists('notifications',$where)){throw new invalid_parameter_exception('Thông báo không thuộc tài khoản của bạn.');}}
    $DB->set_field('notifications','timeread',time(),$where);
}

function local_ssi_clock_review_admin(): void {
    if(!is_siteadmin()){throw new required_capability_exception(context_system::instance(),'moodle/site:config','nopermissions','');}
}
function local_ssi_clock_reviews(array $ids): array {
    global $DB;
    $out=[];
    if($ids){
        [$where,$params]=$DB->get_in_or_equal(array_values($ids),SQL_PARAMS_NAMED,'day');
        $rows=$DB->get_records_sql('SELECT r.*,u.id AS reviewerexists,u.firstname,u.lastname,u.firstnamephonetic,u.lastnamephonetic,u.middlename,u.alternatename FROM {local_ssi_clockreview} r LEFT JOIN {user} u ON u.id=r.reviewedby WHERE r.dailyid '.$where,$params);
        foreach($rows as $r){$r->reviewername=$r->reviewerexists?fullname($r):'Người xác nhận đã ẩn';$out[$r->dailyid][$r->eventtype]=$r;}
    }
    return $out;
}
/** Clock-out is tied to the approved arrival revision, not only the claimed departure. */
function local_ssi_clock_review_hash(object $day,string $event,array $reviews): string {
    $data=[(int)$day->id,(int)$day->userid,(string)$day->workdate,(int)$day->timein,(int)$day->shiftstart,(int)$day->shiftend,(int)$day->latefrom];
    if($event==='out'){
        $in=$reviews['in']??null;
        $data[]=[(int)$day->timeout,(int)($in->id??0),(int)($in->revision??0),(string)($in->status??''),(int)($in->observedat??0)];
    }
    return hash('sha256',json_encode($data));
}
function local_ssi_clock_review_state(object $day,string $event,array $reviews): string {
    if($day->legacy){return 'legacy';}
    if($event==='out' && !$day->timeout){return 'notyet';}
    $r=$reviews[$event]??null;
    if(!$r){return 'pending';}
    if(!hash_equals($r->recordhash,local_ssi_clock_review_hash($day,$event,$reviews))){return 'stale';}
    if($event==='out' && $r->status==='approved' && local_ssi_clock_review_state($day,'in',$reviews)!=='approved'){return 'stale';}
    return $r->status;
}
function local_ssi_clock_verified(object $day,array $reviews): ?object {
    if(local_ssi_clock_review_state($day,'in',$reviews)!=='approved' || local_ssi_clock_review_state($day,'out',$reviews)!=='approved'){return null;}
    if($reviews['out']->observedat<$reviews['in']->observedat){return null;}
    $verified=clone $day;
    $verified->timein=(int)$reviews['in']->observedat; $verified->timeout=(int)$reviews['out']->observedat;
    $verified->arrivalstatus=$reviews['in']->arrivalstatus??'auto';$verified->lateoverride=$reviews['in']->lateoverride??0;
    return $verified;
}
function local_ssi_clock_observed(string $value): int {
    foreach(['!Y-m-d\TH:i:s','!Y-m-d\TH:i'] as $format){
        $d=DateTimeImmutable::createFromFormat($format,$value,new DateTimeZone('Asia/Ho_Chi_Minh'));
        if($d && $d->format(substr($format,1))===$value){return $d->getTimestamp();}
    }
    throw new invalid_parameter_exception('Ngày giờ thực tế không hợp lệ.');
}
/** $now is an internal CLI fixture clock, never read from HTTP. */
function local_ssi_confirm_clock(int $dailyid,string $event,string $decision,string $observed,string $reason,int $revision,string $hash,?int $now=null,string $arrivalstatus='auto',int $lateoverride=0): object {
    global $DB,$USER;
    local_ssi_clock_review_admin();
    if(!in_array($arrivalstatus,['auto','ontime','late'],true) || $lateoverride<0 || $lateoverride>1440 || ($arrivalstatus==='late' && !$lateoverride)){throw new invalid_parameter_exception('Kết luận đi trễ cần số phút từ 1 đến 1440.');}
    if(!in_array($event,['in','out'],true) || !in_array($decision,['approved','rejected'],true)){throw new invalid_parameter_exception('Quyết định không hợp lệ.');}
    $reason=trim($reason);
    if(core_text::strlen($reason)<3 || core_text::strlen($reason)>2000){throw new invalid_parameter_exception('Nhập lý do đối chiếu từ 3 đến 2000 ký tự.');}
    $day=$DB->get_record('local_ssi_daily',['id'=>$dailyid],'*',MUST_EXIST);
    $lock=\core\lock\lock_config::get_lock_factory('local_ssi')->get_lock('clock-'.$day->userid,10);
    if(!$lock){throw new moodle_exception('locktimeout');}
    try {
        $day=$DB->get_record('local_ssi_daily',['id'=>$dailyid],'*',MUST_EXIST);
        if($day->legacy || $day->userid==$USER->id){throw new invalid_parameter_exception('Không được tự xác nhận công của mình hoặc xác nhận dữ liệu gộp cũ.');}
        if($event==='out' && !$day->timeout){throw new invalid_parameter_exception('Người học chưa ghi nhận kết thúc ca.');}
        $reviews=local_ssi_clock_reviews([$day->id])[$day->id]??[];
        $old=$reviews[$event]??null;
        if(($old->revision??0)!=$revision || !hash_equals(local_ssi_clock_review_hash($day,$event,$reviews),$hash)){
            throw new invalid_parameter_exception('Bản ghi đã thay đổi. Mở lại trang để đối chiếu bản mới nhất.');
        }
        $at=0; $now=$now??time();
        if($decision==='approved'){
            $at=local_ssi_clock_observed($observed);
            if($at>$now){throw new invalid_parameter_exception('Giờ thực tế không được thuộc tương lai.');}
            if($event==='in' && local_ssi_workdate($at)!==$day->workdate){throw new invalid_parameter_exception('Giờ vào thực tế phải thuộc ngày công đang đối soát.');}
            if($event==='out' && (local_ssi_clock_review_state($day,'in',$reviews)!=='approved' || $at<$reviews['in']->observedat)){
                throw new invalid_parameter_exception('Xác nhận giờ vào trước; giờ ra thực tế phải từ giờ vào trở đi.');
            }
        }
        $tx=$DB->start_delegated_transaction();
        try {
        $r=(object)['dailyid'=>$day->id,'userid'=>$day->userid,'eventtype'=>$event,'status'=>$decision,'observedat'=>$at,
            'arrivalstatus'=>$event==='in'?$arrivalstatus:'auto','lateoverride'=>$event==='in'?$lateoverride:0,
            'reviewedby'=>$USER->id,'reason'=>$reason,'recordhash'=>$hash,'revision'=>$revision+1,
            'timecreated'=>$old->timecreated??time(),'timemodified'=>time()];
        if($old){$r->id=$old->id;$DB->update_record('local_ssi_clockreview',$r);}else{$r->id=$DB->insert_record('local_ssi_clockreview',$r);}
        \local_ssi\local\service::audit('clockreview',$r->id,$decision,['before'=>$old,'after'=>$r,'claimed'=>$event==='in'?$day->timein:$day->timeout]);
        $tx->allow_commit(); return $r;
        } catch(Throwable $e){$tx->rollback($e);}
    } finally {$lock->release();}
}
function local_ssi_clock_review_label(string $state): string {
    return ['approved'=>'Đã xác nhận','rejected'=>'Từ chối','pending'=>'Chờ xác nhận','stale'=>'Cần xác nhận lại','notyet'=>'Chưa ra ca','legacy'=>'Lịch sử chưa đối soát'][$state]??$state;
}
function local_ssi_clock_review_html(object $day,array $reviews,bool $actions=false): string {
    global $USER;
    $html='';
    foreach(['in'=>'Vào','out'=>'Ra'] as $event=>$label){
        $state=local_ssi_clock_review_state($day,$event,$reviews); $r=$reviews[$event]??null;
        $html.='<div class="ssi-clock-review-line"><strong>'.$label.':</strong> <span class="ssi-review-badge state-'.s($state).'">'.s(local_ssi_clock_review_label($state)).'</span>';
        if($r && $state==='approved'){$html.='<small>Thực tế: '.s(local_ssi_hm($r->observedat)).'</small>';}
        if($r && $event==='in' && $state==='approved' && ($r->arrivalstatus??'auto')!=='auto'){$html.='<small>Kết luận admin: '.($r->arrivalstatus==='ontime'?'Đúng giờ':'Trễ '.(int)$r->lateoverride.' phút').'</small>';}
        if($r){$html.='<small>'.s($r->reason).'</small><small>'.s($r->reviewername??('Admin #'.$r->reviewedby)).' • '.s(userdate($r->timemodified,'%d/%m %H:%M')).'</small>';}
        if($actions && is_siteadmin() && $day->userid!=$USER->id && !$day->legacy && !($event==='out' && !$day->timeout)){
            $html.=html_writer::link(new moodle_url('/local/ssi/clockreview.php',['dailyid'=>$day->id,'event'=>$event]),
                in_array($state,['approved','rejected'])?'Xem / xử lý lại':'Xác nhận '.core_text::strtolower($label),['class'=>'ssi-review-link']);
        }
        if($actions && $day->userid==$USER->id && !$day->legacy){$html.='<small>Cần một admin khác xác nhận.</small>';}
        $html.='</div>';
    }
    return $html;
}

/** Notification and unique ledger commit together; a failed delivery remains retryable. */
function local_ssi_notify_clock_event(object $day,string $event,?array $recipients=null): void {
    global $DB,$CFG;
    if(!in_array($event,['in','out'],true) || ($event==='out' && !$day->timeout)){return;}
    $employee=$DB->get_record('user',['id'=>$day->userid],'*',MUST_EXIST);
    foreach($recipients??get_admins() as $admin){
        if($admin->id==$day->userid || $admin->suspended || $admin->deleted){continue;}
        $lock=\core\lock\lock_config::get_lock_factory('local_ssi')->get_lock('clocknotice-'.$day->id.'-'.$event.'-'.$admin->id,10);
        if(!$lock){continue;}
        try {
            $key=['dailyid'=>$day->id,'eventtype'=>$event,'recipientid'=>$admin->id];
            if($DB->record_exists('local_ssi_clocknotice',$key)){continue;}
            try {
                $tx=$DB->start_delegated_transaction();
                try {
                    $message=new \core\message\message(); $message->component='local_ssi'; $message->name=$event==='in'?'clockin':'clockout';
                    $message->userfrom=\core_user::get_noreply_user(); $message->userto=$admin;
                    $action=$event==='in'?'vừa bắt đầu ca':'vừa kết thúc ca'; $stamp=$event==='in'?$day->timein:$day->timeout;
                    $message->subject=fullname($employee).' '.$action.' · '.local_ssi_status($day).' · Chờ xác nhận';
                    $message->fullmessage=fullname($employee).' ('.$employee->email.') '.$action.' ngày '.$day->workdate.' lúc '.local_ssi_hm($stamp).
                        '. '.local_ssi_status($day).'. Giờ Việt Nam. Đây là giờ tự ghi nhận; cần admin đối chiếu hiện diện thực tế và xác nhận.';
                    $message->fullmessageformat=FORMAT_PLAIN; $message->smallmessage=$message->fullmessage; $message->notification=1;
                    $message->contexturl=(new moodle_url('/local/ssi/clockreview.php',['dailyid'=>$day->id,'event'=>$event]))->out(false);
                    $message->contexturlname=$event==='in'?'Xác nhận giờ vào':'Xác nhận giờ ra';
                    $id=message_send($message);
                    if($id){
                        // Moodle auto-reads notices with no enabled processors. SSI has its own mandatory
                        // account inbox, so a new clock alert must still begin unread, without changing emailstop.
                        $DB->set_field('notifications','timeread',null,['id'=>$id,'component'=>'local_ssi','useridto'=>$admin->id]);
                        $DB->insert_record('local_ssi_clocknotice',(object)($key+['userid'=>$day->userid,'notificationid'=>$id,'timecreated'=>time()]));
                    }
                    $tx->allow_commit();
                } catch(Throwable $e){$tx->rollback($e);}
            } catch(Throwable $e){error_log('SSI clock notification pending retry for daily record '.$day->id);}
        } finally {$lock->release();}
    }
}
function local_ssi_retry_clock_notifications(?array $recipients=null): void {
    global $DB;
    foreach($recipients??get_admins() as $admin){
        if($admin->deleted || $admin->suspended){continue;}
        $days=$DB->get_records_sql("SELECT d.* FROM {local_ssi_daily} d WHERE d.notifyenabled=1 AND d.legacy=0
            AND d.userid<>:self AND d.timein<=:now AND (NOT EXISTS (SELECT 1 FROM {local_ssi_clocknotice} n
                WHERE n.dailyid=d.id AND n.eventtype='in' AND n.recipientid=:ri)
            OR (d.timeout>0 AND NOT EXISTS (SELECT 1 FROM {local_ssi_clocknotice} n
                WHERE n.dailyid=d.id AND n.eventtype='out' AND n.recipientid=:ro))) ORDER BY d.id",
            ['self'=>$admin->id,'now'=>time(),'ri'=>$admin->id,'ro'=>$admin->id],0,100);
        foreach($days as $day){local_ssi_notify_clock_event($day,'in',[$admin]);if($day->timeout){local_ssi_notify_clock_event($day,'out',[$admin]);}}
    }
}
/** Remove only verification and messages linked to this person's clock records. */
function local_ssi_delete_clock_verification(int $userid): void {
    global $DB;
    foreach($DB->get_records('local_ssi_clockarchive',['userid'=>$userid]) as $archive){foreach(json_decode($archive->reviews)?:[] as $r){$DB->delete_records('local_ssi_audit',['entity'=>'clockreview','entityid'=>$r->id]);}}
    $DB->delete_records('local_ssi_clockarchive',['userid'=>$userid]);
    foreach($DB->get_records('local_ssi_audit',['entity'=>'clockadmin']) as $audit){$data=json_decode($audit->payload);if(($data->userid??0)==$userid){$DB->delete_records('local_ssi_audit',['id'=>$audit->id]);}}
    foreach($DB->get_records('local_ssi_clockreview',['userid'=>$userid]) as $r){$DB->delete_records('local_ssi_audit',['entity'=>'clockreview','entityid'=>$r->id]);}
    foreach($DB->get_records('local_ssi_clocknotice',['userid'=>$userid]) as $n){
        if($DB->record_exists('notifications',['id'=>$n->notificationid,'component'=>'local_ssi'])){
            $DB->delete_records('message_popup_notifications',['notificationid'=>$n->notificationid]);
            $DB->delete_records('notifications',['id'=>$n->notificationid,'component'=>'local_ssi']);
        }
    }
    $DB->delete_records('local_ssi_clockreview',['userid'=>$userid]);$DB->delete_records('local_ssi_clocknotice',['userid'=>$userid]);
}
