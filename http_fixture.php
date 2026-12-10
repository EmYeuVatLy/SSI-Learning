<?php
// CLI only. Fictitious user and temporary QA course isolated from employee data.
define('CLI_SCRIPT',true);
require('/var/www/html/config.php');
require_once($CFG->dirroot.'/user/lib.php');
require_once($CFG->dirroot.'/course/lib.php');
require_once($CFG->dirroot.'/group/lib.php');
require_once($CFG->dirroot.'/local/ssi/locallib.php');
\core\session\manager::set_user(get_admin());
$user=$DB->get_record('user',['username'=>'ssiqa-http','email'=>'ssiqa-http@example.invalid','deleted'=>0]);
$course=$DB->get_record('course',['idnumber'=>'ssi-qa-feedback']);
$other=$DB->get_record('user',['username'=>'ssiqa-http-other','email'=>'ssiqa-http-other@example.invalid','deleted'=>0]);
if (($argv[1]??'') === 'cleanup') {
    if ($course) { delete_course($course,false); }
    if ($user) {
        local_ssi_delete_clock_verification($user->id);
        $DB->delete_records('local_ssi_daily',['userid'=>$user->id]);
        $DB->delete_records('local_ssi_clock',['userid'=>$user->id]);
        foreach($DB->get_records_select('notifications','component=:component AND fullmessage LIKE :pattern',
                ['component'=>'local_ssi','pattern'=>'%ssiqa-http@example.invalid%']) as $notification) {
            $DB->delete_records('message_popup_notifications',['notificationid'=>$notification->id]);
            $DB->delete_records('notifications',['id'=>$notification->id]);
        }
        delete_user($user);
    }
    if($other){local_ssi_delete_clock_verification($other->id);$DB->delete_records('local_ssi_daily',['userid'=>$other->id]);$DB->delete_records('local_ssi_clock',['userid'=>$other->id]);delete_user($other);}
    @unlink('/tmp/ssi-http-fixture.json');
    echo "Isolated HTTP fixtures removed.\n";exit;
}
if(($argv[1]??'')==='verify-notices'){
    if(!$user){throw new RuntimeException('Missing marked QA employee.');}
    $d=$DB->get_record('local_ssi_daily',['userid'=>$user->id,'workdate'=>local_ssi_workdate(time())],'*',MUST_EXIST);$count=0;
    foreach(get_admins() as $a){if($a->id==$user->id || $a->suspended || $a->deleted){continue;}
        foreach(['in'=>'clockin','out'=>'clockout'] as $event=>$provider){
            $n=$DB->get_record('local_ssi_clocknotice',['dailyid'=>$d->id,'eventtype'=>$event,'recipientid'=>$a->id],'*',MUST_EXIST);
            if(!$DB->record_exists('notifications',['id'=>$n->notificationid,'useridto'=>$a->id,'component'=>'local_ssi','eventtype'=>$provider])){throw new RuntimeException('Admin account delivery missing.');}
            $count++;
        }
    }
    echo 'PASS: '.$count." clock-in/out account deliveries verified across all active site admins, including popup-disabled accounts.\n";exit;
}
$password='Qa-'.bin2hex(random_bytes(12)).'!';
if (!$user) {
    $user=(object)['username'=>'ssiqa-http','email'=>'ssiqa-http@example.invalid','firstname'=>'QA','lastname'=>'HTTP Fixture',
        'auth'=>'manual','password'=>$password,'confirmed'=>1,'mnethostid'=>$CFG->mnet_localhost_id];
    $user->id=user_create_user($user);
} else { update_internal_user_password($user,$password); }
$DB->delete_records('local_ssi_daily',['userid'=>$user->id]);
if(!$other){
    $other=(object)['username'=>'ssiqa-http-other','email'=>'ssiqa-http-other@example.invalid','firstname'=>'QA','lastname'=>'Other Clock',
        'auth'=>'manual','password'=>$password,'confirmed'=>1,'mnethostid'=>$CFG->mnet_localhost_id];
    $other->id=user_create_user($other);
}
$DB->delete_records('local_ssi_daily',['userid'=>$other->id]);
$clockdates=[];
foreach([0,1] as $days){
    $day=local_ssi_workdate(time()-$days*DAYSECS); $clockdates[]=$day;
    $at=(new DateTimeImmutable($day.' 09:00:00',new DateTimeZone('Asia/Ho_Chi_Minh')))->getTimestamp();
    local_ssi_clock($other->id,'in',$at,false);local_ssi_clock($other->id,'out',$at+8*HOURSECS,false);
}
if (!$course) {
    $category=$DB->get_field('course_categories','id',[],IGNORE_MULTIPLE);
    $course=create_course((object)['fullname'=>'QA Đợt đào tạo tháng 1','shortname'=>'SSI-QA-Feedback',
        'idnumber'=>'ssi-qa-feedback','category'=>$category,'visible'=>1,'enablecompletion'=>1,
        'startdate'=>strtotime('2030-01-01'),'enddate'=>strtotime('2030-04-01')]);
}
$DB->set_field('course','visible',1,['id'=>$course->id]);
$plugin=enrol_get_plugin('manual');
$instance=$DB->get_record('enrol',['courseid'=>$course->id,'enrol'=>'manual']);
if (!$instance) {$id=$plugin->add_instance($course);$instance=$DB->get_record('enrol',['id'=>$id]);}
$plugin->enrol_user($instance,$user->id,$DB->get_field('role','id',['shortname'=>'student']));
$fs=get_file_storage();$context=context_course::instance($course->id);
$fs->delete_area_files($context->id,'course','overviewfiles');
$fs->create_file_from_pathname(['contextid'=>$context->id,'component'=>'course','filearea'=>'overviewfiles',
    'itemid'=>0,'filepath'=>'/','filename'=>'ssi-qa-cover.png'],$CFG->dirroot.'/local/ssi/assets/ssi-official-hero.png');
$group=$DB->get_record('groups',['courseid'=>$course->id,'name'=>'QA Nhóm A']);
if (!$group) {$group=(object)['courseid'=>$course->id,'name'=>'QA Nhóm A','description'=>'Isolated QA group'];$group->id=groups_create_group($group);}
groups_add_member($group->id,$user->id);
$uploadrepo=$DB->get_field_sql("SELECT i.id FROM {repository_instances} i JOIN {repository} r ON r.id=i.typeid WHERE r.type='upload'");
$data=['username'=>$user->username,'password'=>$password,'userid'=>$user->id,'adminid'=>get_admin()->id,'courseid'=>$course->id,
    'otheruserid'=>$other->id,'clockdates'=>$clockdates,'groupid'=>$group->id,'contextid'=>$context->id,'uploadrepo'=>$uploadrepo];
file_put_contents('/tmp/ssi-http-fixture.json',json_encode($data));chmod('/tmp/ssi-http-fixture.json',0600);
echo "HTTP fixture prepared with temporary QA course and fictitious employee.\n";
