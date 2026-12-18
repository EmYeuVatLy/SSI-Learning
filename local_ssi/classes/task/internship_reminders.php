<?php
namespace local_ssi\task;
defined('MOODLE_INTERNAL') || die();
use local_ssi\local\{service as S,policy as P};
class internship_reminders extends \core\task\scheduled_task {
    public function get_name() { return get_string('internshipreminders','local_ssi'); }
    public function execute() {
        global $DB,$CFG;
        require_once($CFG->dirroot.'/calendar/lib.php');
        $today=P::today(); $period=P::monday($today);
        foreach($DB->get_records_select('local_ssi_member','status=:s AND internstart<=:d AND enddate>=:d2',
                ['s'=>'active','d'=>$today,'d2'=>$today]) as $m) {
            $user=$DB->get_record('user',['id'=>$m->userid,'deleted'=>0,'suspended'=>0]); if(!$user) { continue; }
            $p=S::applicable($m,max($today,$m->roadmapstart)); $config=S::decode($p->config);
            $due=P::timestamp(P::today(P::timestamp($period)+6*DAYSECS),sprintf('%02d:00',$config['journalhour']));
            $key='journal-due-'.$m->id.'-'.$period;
            $lock=S::lock($key);
            try {
                if (!$DB->record_exists('local_ssi_notice',['eventkey'=>'calendar-'.$key,'userid'=>$m->userid]) && $m->roadmapstart<=P::today($due)) {
                    $tx=$DB->start_delegated_transaction();
                    \calendar_event::create((object)['name'=>'Hạn nhật ký tuần SSI','description'=>'<p>Hạn gửi nhật ký tuần theo chương trình thực tập SSI.</p>'.\html_writer::link(new \moodle_url('/local/ssi/portal.php',['mid'=>$m->id,'tab'=>'journal']),'Mở nhật ký tuần để nhập và gửi báo cáo'),
                        'format'=>FORMAT_HTML,'eventtype'=>'user','userid'=>$m->userid,'courseid'=>0,'groupid'=>0,
                        'modulename'=>'','instance'=>0,'timestart'=>$due,'timeduration'=>0,'visible'=>1,'component'=>'local_ssi'],false);
                    $DB->insert_record('local_ssi_notice',(object)['eventkey'=>'calendar-'.$key,'userid'=>$m->userid,'timecreated'=>time()]);
                    $tx->allow_commit();
                }
            } catch(\Throwable $e) {
                if(isset($tx) && !$tx->is_disposed()) { $tx->rollback($e); }
                throw $e;
            } finally { $lock->release(); }
            $j=$DB->get_record('local_ssi_journal',['memberid'=>$m->id,'period'=>$period]);
            if(time()>=$due-DAYSECS && (!$j || !in_array($j->status,['submitted','approved']))) {
                S::notify($m->userid,'reminder-'.$key,'Nhắc hạn nhật ký SSI','Kỳ '.$period.' • hạn Chủ nhật '.$config['journalhour'].':00 Việt Nam.',$m->id);
            }
            foreach($DB->get_records_select('local_ssi_task','memberid=:m AND duedate<=:d AND status<>:s',
                    ['m'=>$m->id,'d'=>$today,'s'=>'done']) as $t) {
                S::notify($m->userid,'taskdue-'.$t->id.'-'.$t->duedate,'Công việc đến hạn',$t->title.' • '.$t->duedate,$m->id);
            }
        }
    }
}
