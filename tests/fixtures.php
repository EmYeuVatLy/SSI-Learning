<?php
defined('CLI_SCRIPT') && CLI_SCRIPT || die('CLI only');
use local_ssi\local\{service as S,policy as P};
require_once($CFG->dirroot.'/user/lib.php');
function ssi_qa_user(string $suffix,string $password): stdClass {
    global $DB,$CFG;
    $username='ssiqa-intern-'.$suffix;
    $u=$DB->get_record('user',['username'=>$username,'deleted'=>0]);
    if(!$u) {
        $u=(object)['username'=>$username,'email'=>$username.'@example.invalid','firstname'=>'Thử nghiệm','lastname'=>$suffix,
            'auth'=>'manual','confirmed'=>1,'password'=>$password,'mnethostid'=>$CFG->mnet_localhost_id,'timezone'=>'Asia/Ho_Chi_Minh'];
        $u->id=user_create_user($u);
    } else { update_internal_user_password($u,$password); }
    return $DB->get_record('user',['id'=>$u->id]);
}
function ssi_qa_cleanup(array $bids,array $uids): void {
    global $DB,$CFG;
    foreach($bids as $bid) {
        $b=$DB->get_record('local_ssi_batch',['id'=>$bid]);
        if(!$b || !str_starts_with($b->code,'SSI-QA-')) { throw new RuntimeException('Refusing to delete an unmarked batch.'); }
        foreach($DB->get_records('local_ssi_member',['batchid'=>$bid]) as $m) {
            foreach(['journal','check','meeting','task','baseline','attend','case'] as $name) { $DB->delete_records('local_ssi_'.$name,['memberid'=>$m->id]); }
        }
        $DB->delete_records('local_ssi_audit',['batchid'=>$bid]);
        $DB->delete_records('local_ssi_member',['batchid'=>$bid]); $DB->delete_records('local_ssi_scope',['batchid'=>$bid]);
        $DB->delete_records('local_ssi_batch',['id'=>$bid]);
        if(!empty($b->courseid)){
            $course=$DB->get_record('course',['id'=>$b->courseid]);
            if($course && $course->idnumber==='ssi-intake-'.$bid){require_once($CFG->dirroot.'/course/lib.php');delete_course($course,false);}
        }
    }
    foreach($uids as $uid) {
        $u=$DB->get_record('user',['id'=>$uid]);
        if(!$u || !str_starts_with($u->username,'ssiqa-intern-') || !str_ends_with($u->email,'@example.invalid')) { throw new RuntimeException('Refusing to delete an unmarked account.'); }
        require_once($CFG->dirroot.'/local/ssi/locallib.php');
        local_ssi_delete_clock_verification($uid);
        $DB->delete_records_select('local_ssi_audit','entity=:e AND actorid=:u',['e'=>'correction','u'=>$uid]);
        foreach($DB->get_records('local_ssi_correction',['userid'=>$uid]) as $r) { $DB->delete_records('local_ssi_audit',['entity'=>'correction','entityid'=>$r->id]); }
        $DB->delete_records('local_ssi_correction',['userid'=>$uid]); $DB->delete_records('local_ssi_daily',['userid'=>$uid]);
        $DB->delete_records('local_ssi_clock',['userid'=>$uid]); $DB->delete_records('local_ssi_notice',['userid'=>$uid]);
        $DB->delete_records('event',['component'=>'local_ssi','userid'=>$uid]);
        foreach($DB->get_records('notifications',['component'=>'local_ssi','useridto'=>$uid]) as $n) {
            $DB->delete_records('message_popup_notifications',['notificationid'=>$n->id]); $DB->delete_records('notifications',['id'=>$n->id]);
        }
        delete_user($u);
    }
}
