<?php
// CLI-only regression suite. All new records are rolled back, including notifications.
define('CLI_SCRIPT', true);
require('/var/www/html/config.php');
require_once($CFG->dirroot.'/local/ssi/locallib.php');
require_once($CFG->dirroot.'/user/lib.php');
class ssi_fixture_rollback extends Exception {}
$count=0;
function ssi_check($ok, $label) {
    global $count;
    if (!$ok) { throw new RuntimeException('FAIL: '.$label); }
    $count++; echo 'PASS: '.$label."\n";
}
\core\session\manager::set_user(get_admin());
$saved=get_config('local_ssi');
$transaction=$DB->start_delegated_transaction();
try {
    $user=(object)['username'=>'ssiqa-'.bin2hex(random_bytes(5)), 'password'=>'Fixture-Test2026!',
        'firstname'=>'QA','lastname'=>'Fixture','email'=>'ssiqa@example.invalid','auth'=>'manual','confirmed'=>1,'mnethostid'=>$CFG->mnet_localhost_id];
    $user->id=user_create_user($user);
    $user=$DB->get_record('user',['id'=>$user->id]);
    set_config('shiftstart','08:00','local_ssi');set_config('shiftend','17:00','local_ssi');set_config('latefrom','08:05','local_ssi');
    $time=fn($d,$hm)=>(new DateTimeImmutable('2030-01-'.$d.' '.$hm,new DateTimeZone('Asia/Ho_Chi_Minh')))->getTimestamp();
    ssi_check(local_ssi_workdate($time('01','00:01'))==='2030-01-01','Calendar day uses Vietnam timezone at midnight');
    ssi_check(local_ssi_clock($user->id,'in',$time('01','07:45'),false),'Early clock in is accepted');
    ssi_check(!local_ssi_clock($user->id,'in',$time('01','07:46'),false),'Repeated clock in cannot create another record');
    $day=$DB->get_record('local_ssi_daily',['userid'=>$user->id,'workdate'=>'2030-01-01']);
    ssi_check(local_ssi_status($day)==='Sớm 15 phút','Early arrival is calculated from scheduled start');
    ssi_check(local_ssi_clock($user->id,'out',$time('01','16:30'),false),'Clock out persists');
    $day=$DB->get_record('local_ssi_daily',['id'=>$day->id]);
    ssi_check($day->shiftend-$day->timeout===30*60,'Early departure is 30 minutes');
    ssi_check(!local_ssi_clock($user->id,'out',$time('01','16:31'),false),'Second clock out cannot overwrite recorded time');
    ssi_check(!local_ssi_clock($user->id,'in',$time('01','17:01'),false),'Finished workday cannot reopen');
    ssi_check(local_ssi_clock($user->id,'in',$time('02','08:05'),false),'Next calendar day permits a new record');
    $grace=$DB->get_record('local_ssi_daily',['userid'=>$user->id,'workdate'=>'2030-01-02']);
    ssi_check(local_ssi_status($grace)==='Đúng giờ','Exactly at late threshold is on time');
    ssi_check(!local_ssi_clock($user->id,'in',$time('03','08:00'),false),'Unclosed previous workday blocks new clock in');
    ssi_check(local_ssi_clock($user->id,'out',$time('03','07:00'),false),'Previous workday can be closed after midnight');
    ssi_check(local_ssi_clock($user->id,'in',$time('03','08:06:30'),false),'Late arrival is accepted and recorded');
    $late=$DB->get_record('local_ssi_daily',['userid'=>$user->id,'workdate'=>'2030-01-03']);
    ssi_check(local_ssi_status($late)==='Trễ 2 phút','Late minutes round up after the configured threshold');
    set_config('latefrom','08:30','local_ssi');
    ssi_check(local_ssi_status($DB->get_record('local_ssi_daily',['id'=>$late->id]))==='Trễ 2 phút','Changing schedule does not rewrite existing lateness');
    local_ssi_clock($user->id,'out',$time('03','17:00'),false);
    local_ssi_clock($user->id,'in',$time('04','08:15'),false);
    $next=$DB->get_record('local_ssi_daily',['userid'=>$user->id,'workdate'=>'2030-01-04']);
    ssi_check(local_ssi_status($next)==='Đúng giờ','New workday takes the updated schedule');
    $before=$DB->count_records('notifications',['useridto'=>$user->id,'component'=>'local_ssi']);
    local_ssi_notify_clock($late,[$user]); // Self-recipient is intentionally ignored.
    ssi_check($DB->count_records('notifications',['useridto'=>$user->id,'component'=>'local_ssi'])===$before,'No self notification');
    $recipient=clone $user;unset($recipient->id);$recipient->password='Fixture-Test2026!';$recipient->username.='-recipient';$recipient->email='ssiqa-recipient@example.invalid';$recipient->id=user_create_user($recipient);
    $recipient=$DB->get_record('user',['id'=>$recipient->id]);
    local_ssi_notify_clock($late,[$recipient]);
    $message=$DB->get_record('notifications',['useridto'=>$recipient->id,'component'=>'local_ssi','eventtype'=>'clockin']);
    ssi_check($message && str_contains($message->subject,'Trễ 2 phút'),'Check in notification persists with employee lateness');
    ssi_check(str_contains($message->contexturl,'/local/ssi/clockreview.php?dailyid='.$late->id.'&event=in'),'Notification opens the exact clock-in review');
    $indexes=$DB->get_indexes('local_ssi_daily');
    ssi_check(count(array_filter($indexes,fn($i)=>$i['unique'] && $i['columns']===['userid','workdate']))===1,'Database enforces one work record per user and day');
    $form=new \local_ssi\form\schedule();
    $valid=['shiftstart'=>'08:00','shiftend'=>'17:00','latefrom'=>'08:05'];
    ssi_check(!$form->validation($valid,[]),'Valid same-day schedule is accepted');
    foreach ([['shiftstart','25:00'],['shiftend','07:00'],['latefrom','07:59'],['latefrom','17:00'],['shiftstart','8:00']] as [$key,$value]) {
        $bad=$valid;$bad[$key]=$value;ssi_check((bool)$form->validation($bad,[]),'Invalid schedule rejected: '.$key.' '.$value);
    }
    $course=$DB->get_record('course',['idnumber'=>'ssi-onboarding-demo'],'*',MUST_EXIST);
    $people=local_ssi_course_people($course);
    $demo=$DB->get_record('user',['username'=>'ssidemoemployee']);
    ssi_check(isset($people[$demo->id]),'Course dashboard uses actively enrolled learners');
    ssi_check($people[$demo->id]->finalgrade!==null,'Course dashboard reads real gradebook totals');
    ssi_check((int)$people[$demo->id]->marked>0,'Course dashboard reads actual training attendance');
    ssi_check(local_ssi_can_course_report(context_course::instance($course->id)),'Site admin can view course dashboard');
    \core\session\manager::set_user($demo);
    ssi_check(!local_ssi_can_course_report(context_course::instance($course->id)),'Learner cannot view other employees course records');
    ssi_check(!has_capability('moodle/site:config',context_system::instance()),'Learner cannot set shift policy');
    // Create legacy fixtures here so a fresh installation needs no employee history.
    foreach ([['07:40','07:50'],['08:10','08:20']] as [$in,$out]) {
        $DB->insert_record('local_ssi_clock',(object)['userid'=>$user->id,'timein'=>$time('05',$in),'timeout'=>$time('05',$out)]);
    }
    $legacy=(object)['userid'=>$user->id,'workdate'=>'2030-01-05','timein'=>$time('05','07:40'),'timeout'=>$time('05','08:20'),'legacy'=>1];
    ssi_check(local_ssi_duration($legacy)===20*60,'Legacy duration totals two ten-minute sessions without their gap');
    ssi_check($DB->count_records('local_ssi_clock',['userid'=>$user->id])===2,'Reading legacy totals preserves original multi-session history');
    $transaction->rollback(new ssi_fixture_rollback('fixture cleanup'));
} catch (ssi_fixture_rollback $e) {
    echo "All database test fixtures rolled back.\n";
} finally {
    foreach (['shiftstart','shiftend','latefrom'] as $key) {
        if (isset($saved->$key)) {set_config($key,$saved->$key,'local_ssi');} else {unset_config($key,'local_ssi');}
    }
}
echo "ALL $count FEEDBACK BACKEND CHECKS PASSED\n";
