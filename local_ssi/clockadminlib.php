<?php
defined('MOODLE_INTERNAL') || die();

function local_ssi_admin_clock_hash(?object $day): string {
    return hash('sha256',json_encode($day ? [$day->id,$day->userid,$day->workdate,$day->timein,$day->timeout,$day->shiftstart,$day->shiftend,$day->latefrom] : ['new']));
}
/** Recoverable delete/reset; shared lock serializes this with employee clock-in and review. */
function local_ssi_admin_clock_change(int $uid,string $date,string $operation,string $in,string $out,string $reason,string $fingerprint,int $archiveid=0): int {
    global $DB,$USER;
    local_ssi_clock_review_admin();
    \local_ssi\local\policy::date($date);
    if($uid==$USER->id || $date>local_ssi_workdate(time())){throw new invalid_parameter_exception('Không tự sửa công của mình hoặc xử lý ngày tương lai.');}
    if(!in_array($operation,['save','delete','restore'],true) || core_text::strlen(trim($reason))<5 || core_text::strlen($reason)>2000){throw new invalid_parameter_exception('Chọn thao tác và nhập căn cứ từ 5 đến 2000 ký tự.');}
    $DB->get_record('user',['id'=>$uid,'deleted'=>0],'id',MUST_EXIST);
    $lock=\core\lock\lock_config::get_lock_factory('local_ssi')->get_lock('clock-'.$uid,10);
    if(!$lock){throw new moodle_exception('locktimeout');}
    try {
        $day=$DB->get_record('local_ssi_daily',['userid'=>$uid,'workdate'=>$date])?:null;
        if(!hash_equals(local_ssi_admin_clock_hash($day),$fingerprint)){throw new invalid_parameter_exception('Bản ghi đã thay đổi. Tải lại trước khi sửa.');}
        if($day && $day->legacy){throw new invalid_parameter_exception('Dữ liệu gộp cũ chỉ dùng tra cứu.');}
        $archive=null;
        if($operation==='restore'){
            $archive=$DB->get_record('local_ssi_clockarchive',['id'=>$archiveid,'userid'=>$uid,'workdate'=>$date,'action'=>'delete','restoredid'=>0]);if(!$archive){throw new invalid_parameter_exception('Bản lưu không hợp lệ hoặc đã được khôi phục.');}
            if($day){throw new invalid_parameter_exception('Đã có bản ghi mới cho ngày này, không ghi đè khi khôi phục.');}
            $saved=json_decode($archive->payload);$in=(new DateTimeImmutable('@'.$saved->timein))->setTimezone(new DateTimeZone('Asia/Ho_Chi_Minh'))->format('H:i:s');
            $out=$saved->timeout?(new DateTimeImmutable('@'.$saved->timeout))->setTimezone(new DateTimeZone('Asia/Ho_Chi_Minh'))->format('Y-m-d\TH:i:s'):'';
        }
        if($operation==='delete' && !$day){throw new invalid_parameter_exception('Không có bản ghi để xóa.');}
        if($day && $DB->record_exists('local_ssi_correction',['dailyid'=>$day->id,'status'=>'pending'])){throw new invalid_parameter_exception('Đang có đề nghị điều chỉnh chờ xử lý. Đối soát đề nghị trước.');}
        $at=0;$end=0;
        if($operation!=='delete'){
            $at=local_ssi_clock_observed($date.'T'.$in);
            $end=$out!==''?local_ssi_clock_observed($out):0;
            if($at>time() || ($end && ($end<$at || $end>time()))){throw new invalid_parameter_exception('Giờ vào/ra không hợp lệ hoặc thuộc tương lai.');}
            if(!$end && $DB->record_exists_select('local_ssi_daily','userid=:u AND timeout=0 AND id<>:id',['u'=>$uid,'id'=>$day->id??0])){throw new invalid_parameter_exception('Cần đóng ca khác đang mở trước.');}
        }
        $tx=$DB->start_delegated_transaction();
        try {
            if($day){
                $reviews=$DB->get_records('local_ssi_clockreview',['dailyid'=>$day->id]);
                $aid=$DB->insert_record('local_ssi_clockarchive',(object)['dailyid'=>$day->id,'userid'=>$uid,'workdate'=>$date,'payload'=>json_encode($day),
                    'reviews'=>json_encode(array_values($reviews)),'actorid'=>$USER->id,'action'=>$operation==='delete'?'delete':'edit','reason'=>trim($reason),'timecreated'=>time()]);
                if($operation==='delete'){$DB->delete_records('local_ssi_clockreview',['dailyid'=>$day->id]);$DB->delete_records('local_ssi_daily',['id'=>$day->id]);}
            }
            $id=0;
            if($operation!=='delete'){
                $shift=local_ssi_shift($at);
                $new=$day?clone $day:($archive?clone $saved:(object)['userid'=>$uid,'workdate'=>$date,'shiftstart'=>$shift->start,'shiftend'=>$shift->end,'latefrom'=>$shift->latefrom,'legacy'=>0]);
                if(!$day){unset($new->id);}$new->timein=$at;$new->timeout=$end;$new->notifyenabled=0;
                if($day){$DB->update_record('local_ssi_daily',$new);$id=$new->id;}else{$id=$DB->insert_record('local_ssi_daily',$new);}
                if($archive){$DB->set_field('local_ssi_clockarchive','restoredid',$id,['id'=>$archiveid]);}
            }
            \local_ssi\local\service::audit('clockadmin',$id?:$day->id,$operation,['userid'=>$uid,'date'=>$date,'reason'=>trim($reason),'before'=>$day,'after'=>$new??null,'archiveid'=>$aid??$archiveid]);
            $tx->allow_commit();return $id;
        }catch(Throwable $e){$tx->rollback($e);}
    }finally{$lock->release();}
}
