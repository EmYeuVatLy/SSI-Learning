<?php
define('CLI_SCRIPT',true); require('/var/www/html/config.php'); require_once(__DIR__.'/fixtures.php');
use local_ssi\local\{service as S,policy as P};
\core\session\manager::set_user(get_admin());
$path=$CFG->dataroot.'/temp/ssi-internship-fixture.json';
if(($argv[1]??'')==='cleanup') {
    foreach($DB->get_records('local_ssi_batch',['code'=>'SSI-QA-HTTP-FORM']) as $b){ssi_qa_cleanup([$b->id],[]);}
    foreach($DB->get_records('local_ssi_program',['code'=>'SSI-QA-HTTP-FORM']) as $p){
        if($DB->record_exists('local_ssi_batch',['programid'=>$p->id])){throw new RuntimeException('QA program is still referenced; preserve it for review.');}
        $DB->delete_records('local_ssi_audit',['entity'=>'program','entityid'=>$p->id]);
        $DB->delete_records('local_ssi_program',['id'=>$p->id]);
    }

    if(is_file($path)) { $f=json_decode(file_get_contents($path),true); ssi_qa_cleanup($f['batches'],array_column($f['users'],'id')); unlink($path); }
    else {
        // Recovery after container recreation: only these two reserved QA intakes and exact fake usernames.
        $batches=$DB->get_records_list('local_ssi_batch','code',['SSI-QA-PILOT-A','SSI-QA-PILOT-B']);
        $users=$DB->get_records_select('user','username LIKE :prefix AND deleted=0',['prefix'=>'ssiqa-intern-e2e%']);
        $uids=[];
        foreach($users as $u) { if(preg_match('/^ssiqa-intern-e2e[0-9]{3}$/D',$u->username) && str_ends_with($u->email,'@example.invalid')) { $uids[]=$u->id; } }
        ssi_qa_cleanup(array_keys($batches),$uids);
    }
    @unlink('/tmp/ssi-internship-fixture.json');
    echo "Only marked internship HTTP fixtures cleaned.\n"; exit;
}
if(is_file($path)) { throw new RuntimeException('Fixture already exists. Reuse or explicitly clean it first.'); }
$count=max(3,min(100,(int)($argv[1]??100))); $password='QA-'.bin2hex(random_bytes(16)).'!';
$p=S::program(); $start=P::today(time()-10*DAYSECS); $end=P::today(time()+90*DAYSECS);
$testprogram=clone $p; unset($testprogram->id);
$testprogram->code='SSI-QA-HTTP-FORM'; $testprogram->version=1; $testprogram->name='DỮ LIỆU GIẢ • Form policy';
$testprogram->timecreated=time(); $testprogram->effective='2026-01-01';
$formprogramid=$DB->insert_record('local_ssi_program',$testprogram);
$f=['password'=>$password,'users'=>[],'batches'=>[],'members'=>[],'formprogramid'=>$formprogramid];
try {
    foreach(['A','B'] as $letter) { $f['batches'][]=S::save_batch(['code'=>'SSI-QA-PILOT-'.$letter,'name'=>'DỮ LIỆU GIẢ • Đợt thử '.$letter,'programid'=>$p->id,'trainingstart'=>$start,'enddate'=>$end,'status'=>'active']); }
    for($i=1;$i<=$count+3;$i++) {
        $u=ssi_qa_user('e2e'.str_pad($i,3,'0',STR_PAD_LEFT),$password); $f['users'][]=['id'=>$u->id,'username'=>$u->username];
        if($i<=$count) {
            $f['members'][]=S::save_member(['batchid'=>$f['batches'][$i===$count?1:0],'userid'=>$u->id,
                'internstart'=>$start,'trainingstart'=>$start,'roadmapstart'=>$start,'enddate'=>$end,'status'=>'active']);
        }
    }
    $f['mentor']=$f['users'][$count]; $f['manager']=$f['users'][$count+1]; $f['outsider']=$f['users'][$count+2];
    S::assign_scope($f['batches'][0],$f['mentor']['id'],'mentor'); S::assign_scope($f['batches'][0],$f['manager']['id'],'manager');
    \core\session\manager::set_user(core_user::get_user($f['users'][0]['id']));
    $jid=S::journal($f['members'][0],P::monday(P::today()),['metrics'=>['video'=>0,'followers'=>10],'summary'=>'Nhật ký dữ liệu giả cho kiểm thử.','evidence'=>'Không phải dữ liệu nhân sự SSI.'],'submit',0);
    \core\session\manager::set_user(core_user::get_user($f['mentor']['id']));
    S::meeting($f['members'][0],P::today(),'Phản hồi chia sẻ QA','SSI-PRIVATE-NOTE-NOT-FOR-LEARNER');
    $f['task']=S::task($f['members'][0],'DỮ LIỆU GIẢ • thực hành video',P::today(time()+DAYSECS));
    require_once($CFG->dirroot.'/calendar/lib.php');
    foreach([[$f['users'][0]['id'],'SSI-QA-EVENT-OWNER',$f['members'][0]],[$f['outsider']['id'],'SSI-QA-FOREIGN-EVENT',0]] as [$eventuid,$eventname,$eventmid]){
        \calendar_event::create((object)['name'=>$eventname,'description'=>$eventmid?html_writer::link(new moodle_url('/local/ssi/portal.php',['mid'=>$eventmid,'tab'=>'journal']),'Mở nhật ký QA'):'Lịch riêng QA',
            'format'=>FORMAT_HTML,'eventtype'=>'user','userid'=>$eventuid,'courseid'=>0,'groupid'=>0,'modulename'=>'','instance'=>0,'timestart'=>P::timestamp(P::today(),'12:00'),'timeduration'=>0,'visible'=>1,'component'=>'local_ssi'],false);
    }
    $f['courses']=array_map(fn($id)=>(int)$DB->get_field('local_ssi_batch','courseid',['id'=>$id]),$f['batches']);
    $f['today']=P::today();
    file_put_contents($path,S::json($f)); chmod($path,0600);
    file_put_contents('/tmp/ssi-internship-fixture.json',S::json($f)); chmod('/tmp/ssi-internship-fixture.json',0600);
    echo 'Prepared '.$count." fictitious learners plus mentor, manager and outsider; credentials are in private /tmp JSON.\n";
} catch(Throwable $e) { ssi_qa_cleanup($f['batches'],array_column($f['users'],'id')); throw $e; }
