<?php
namespace local_ssi;
defined('MOODLE_INTERNAL') || die();
class observer {
    public static function enrolment(\core\event\base $event): void {
        global $DB;
        if(!$event->courseid || !$event->relateduserid){return;}
        $batch=$DB->get_record('local_ssi_batch',['courseid'=>$event->courseid]);if(!$batch){return;}
        $m=$DB->get_record('local_ssi_member',['batchid'=>$batch->id,'userid'=>$event->relateduserid]);
        if($event instanceof \core\event\role_assigned){
            if($m || !$DB->record_exists('role',['id'=>$event->objectid,'archetype'=>'student'])){return;}
            $m=(object)['batchid'=>$batch->id,'userid'=>$event->relateduserid,'internstart'=>$batch->trainingstart,
                'trainingstart'=>$batch->trainingstart,'roadmapstart'=>$batch->trainingstart,'enddate'=>$batch->enddate,'status'=>'active','timecreated'=>time()];
            $m->id=$DB->insert_record('local_ssi_member',$m);
            \local_ssi\local\service::audit('member',$m->id,'enrol',['before'=>null,'after'=>$m],$m->id);
            \local_ssi\local\learning::sync_grade($m->id);
        }elseif($m && !in_array($m->status,['completed','withdrawn'],true)){
            $active=is_enrolled(\context_course::instance($batch->courseid),$m->userid,'',true);
            $status=$active?'active':'paused';
            if($status!==$m->status){$before=clone $m;$m->status=$status;$DB->update_record('local_ssi_member',$m);\local_ssi\local\service::audit('member',$m->id,'enrolstatus',['before'=>$before,'after'=>$m],$m->id);}
        }
    }
}
