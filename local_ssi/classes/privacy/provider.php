<?php
namespace local_ssi\privacy;
defined('MOODLE_INTERNAL') || die();
use core_privacy\local\metadata\collection;
use core_privacy\local\request\{contextlist,approved_contextlist,approved_userlist,userlist,writer};
class provider implements \core_privacy\local\metadata\provider,
        \core_privacy\local\request\plugin\provider, \core_privacy\local\request\core_userlist_provider {
    private const MEMBER_TABLES=['journal','check','meeting','task','baseline','attend','case'];
    public static function get_metadata(collection $collection): collection {
        $fields=['member'=>['userid','internstart','trainingstart','roadmapstart','enddate','status'],
            'scope'=>['userid','role'],'journal'=>['memberid','period','status','data','score','revision'],
            'check'=>['memberid','evidence','confirmedby'],'meeting'=>['memberid','mentorid','shared','private'],
            'task'=>['memberid','ownerid','title','evidence'],'baseline'=>['memberid','source','raw','normalized'],
            'attend'=>['memberid','evidence','confirmedby'],'case'=>['memberid','reason','evidence','verifiedby'],
            'correction'=>['userid','dailyid','proposedin','proposedout','reason','reviewerid','response'],
            'clockreview'=>['userid','dailyid','eventtype','status','observedat','reviewedby','reason','recordhash','revision','timemodified','arrivalstatus','lateoverride'],
            'clocknotice'=>['userid','dailyid','eventtype','recipientid','notificationid','timecreated'],
            'clockarchive'=>['userid','dailyid','workdate','payload','reviews','reason','actorid','action','timecreated'],
            'audit'=>['memberid','actorid','payload','timecreated'],'notice'=>['userid','eventkey']];
        foreach($fields as $name=>$columns) {
            $clock=str_starts_with($name,'clock');
            $collection->add_database_table('local_ssi_'.$name,array_fill_keys($columns,$clock?'privacy:metadata:clockfield':'privacy:metadata:internshipfield'),$clock?'privacy:metadata:clockverification':'privacy:metadata:internship');
        }
        $collection->add_database_table('local_ssi_clock',[
            'userid'=>'privacy:metadata:userid','timein'=>'privacy:metadata:timein','timeout'=>'privacy:metadata:timeout'
        ],'privacy:metadata:local_ssi_clock');
        $collection->add_database_table('local_ssi_daily',[
            'userid'=>'privacy:metadata:userid','workdate'=>'privacy:metadata:workdate',
            'timein'=>'privacy:metadata:timein','timeout'=>'privacy:metadata:timeout',
            'shiftstart'=>'privacy:metadata:shiftstart','shiftend'=>'privacy:metadata:shiftend',
            'latefrom'=>'privacy:metadata:latefrom','legacy'=>'privacy:metadata:legacy','notifyenabled'=>'privacy:metadata:clockfield',
        ],'privacy:metadata:local_ssi_daily');
        return $collection->add_subsystem_link('core_message', [], 'messageprovider:clockin');
    }
    public static function get_contexts_for_userid(int $userid): contextlist {
        $list=new contextlist();
        $list->add_from_sql('SELECT c.id FROM {context} c JOIN {local_ssi_clock} t ON t.userid=c.instanceid WHERE c.contextlevel=:level AND t.userid=:userid', ['level'=>CONTEXT_USER,'userid'=>$userid]);
        $list->add_from_sql('SELECT c.id FROM {context} c JOIN {local_ssi_daily} t ON t.userid=c.instanceid WHERE c.contextlevel=:level AND t.userid=:userid', ['level'=>CONTEXT_USER,'userid'=>$userid]);
        $list->add_from_sql('SELECT c.id FROM {context} c WHERE c.contextlevel=:level AND c.instanceid=:uid AND
            (EXISTS (SELECT 1 FROM {local_ssi_member} m WHERE m.userid=c.instanceid)
            OR EXISTS (SELECT 1 FROM {local_ssi_scope} s WHERE s.userid=c.instanceid)
            OR EXISTS (SELECT 1 FROM {local_ssi_audit} a WHERE a.actorid=c.instanceid)
            OR EXISTS (SELECT 1 FROM {local_ssi_correction} r WHERE r.userid=c.instanceid)
            OR EXISTS (SELECT 1 FROM {local_ssi_notice} n WHERE n.userid=c.instanceid)
            OR EXISTS (SELECT 1 FROM {local_ssi_clockreview} v WHERE v.userid=c.instanceid OR v.reviewedby=c.instanceid)
            OR EXISTS (SELECT 1 FROM {local_ssi_clocknotice} v WHERE v.userid=c.instanceid OR v.recipientid=c.instanceid)
            OR EXISTS (SELECT 1 FROM {local_ssi_clockarchive} v WHERE v.userid=c.instanceid OR v.actorid=c.instanceid))',['level'=>CONTEXT_USER,'uid'=>$userid]);
        return $list;
    }
    public static function get_users_in_context(userlist $list) {
        $context=$list->get_context();
        if($context->contextlevel===CONTEXT_USER) { $list->add_from_sql('userid','SELECT userid FROM {local_ssi_clock} WHERE userid=:uid',['uid'=>$context->instanceid]); }
        if($context->contextlevel===CONTEXT_USER) { $list->add_from_sql('userid','SELECT userid FROM {local_ssi_daily} WHERE userid=:uid',['uid'=>$context->instanceid]); }
        if($context->contextlevel===CONTEXT_USER) {
            foreach(['member','scope','correction','notice','clockreview','clocknotice'] as $name) { $list->add_from_sql('userid','SELECT userid FROM {local_ssi_'.$name.'} WHERE userid=:uid',['uid'=>$context->instanceid]); }
            $list->add_from_sql('reviewedby','SELECT reviewedby FROM {local_ssi_clockreview} WHERE reviewedby=:uid',['uid'=>$context->instanceid]);
            $list->add_from_sql('recipientid','SELECT recipientid FROM {local_ssi_clocknotice} WHERE recipientid=:uid',['uid'=>$context->instanceid]);
            $list->add_from_sql('userid','SELECT userid FROM {local_ssi_clockarchive} WHERE userid=:uid',['uid'=>$context->instanceid]);
            $list->add_from_sql('actorid','SELECT actorid FROM {local_ssi_clockarchive} WHERE actorid=:uid',['uid'=>$context->instanceid]);
            $list->add_from_sql('actorid','SELECT actorid FROM {local_ssi_audit} WHERE actorid=:uid',['uid'=>$context->instanceid]);
        }
    }
    public static function export_user_data(approved_contextlist $list) {
        global $DB;
        foreach($list as $context) {
            if($context->contextlevel===CONTEXT_USER && $context->instanceid==$list->get_user()->id) {
                $rows=array_values($DB->get_records('local_ssi_clock',['userid'=>$context->instanceid],'timein','id,timein,timeout'));
                $daily=array_values($DB->get_records('local_ssi_daily',['userid'=>$context->instanceid],'workdate'));
                writer::with_context($context)->export_data(['SSI Training'],(object)['legacy_sessions'=>$rows,'days'=>$daily,
                    'clock_archives'=>array_values($DB->get_records('local_ssi_clockarchive',['userid'=>$context->instanceid])),
                    'clock_reviews'=>array_values($DB->get_records('local_ssi_clockreview',['userid'=>$context->instanceid])),
                    'authored_clock_reviews'=>array_values($DB->get_records('local_ssi_clockreview',['reviewedby'=>$context->instanceid],'id','id,dailyid,eventtype,status,observedat,reviewedby,reason,timemodified')),
                    'clock_notices'=>array_values($DB->get_records('local_ssi_clocknotice',['userid'=>$context->instanceid])),
                    'received_clock_notices'=>array_values($DB->get_records('local_ssi_clocknotice',['recipientid'=>$context->instanceid],'id','id,eventtype,notificationid,timecreated'))]);
                $own=[];
                foreach($DB->get_records('local_ssi_member',['userid'=>$context->instanceid]) as $m) {
                    $data=['membership'=>$m];
                    foreach(self::MEMBER_TABLES as $name) {
                        $items=$DB->get_records('local_ssi_'.$name,['memberid'=>$m->id]);
                        if($name==='meeting') { foreach($items as $item) { unset($item->private); } }
                        $data[$name]=array_values($items);
                    }
                    $own[]=$data;
                }
                writer::with_context($context)->export_data(['SSI Training','Internships'],(object)[
                    'memberships'=>$own,'scopes'=>array_values($DB->get_records('local_ssi_scope',['userid'=>$context->instanceid])),
                    'authored_meetings'=>array_values($DB->get_records('local_ssi_meeting',['mentorid'=>$context->instanceid])),
                    'corrections'=>array_values($DB->get_records('local_ssi_correction',['userid'=>$context->instanceid]))]);
            }
        }
    }
    public static function delete_data_for_all_users_in_context(\context $context) {
        global $DB,$CFG;
        require_once($CFG->dirroot.'/local/ssi/locallib.php');
        if($context->contextlevel===CONTEXT_USER){
            $uid=$context->instanceid;local_ssi_delete_clock_verification($uid);
            $DB->set_field('local_ssi_clockarchive','reason','Nội dung đã ẩn theo yêu cầu dữ liệu cá nhân.',['actorid'=>$uid]);
            $DB->set_field('local_ssi_clockarchive','actorid',0,['actorid'=>$uid]);
            foreach($DB->get_records('local_ssi_clockarchive') as $archive){$rows=json_decode($archive->reviews,true)?:[];$changed=false;
                foreach($rows as &$r){if((int)($r['reviewedby']??0)==$uid){$r['reviewedby']=0;$r['reason']='Nội dung đã ẩn theo yêu cầu dữ liệu cá nhân.';$changed=true;}}unset($r);
                if($changed){$DB->set_field('local_ssi_clockarchive','reviews',json_encode($rows,JSON_UNESCAPED_UNICODE),['id'=>$archive->id]);}}

            $DB->set_field('local_ssi_clockreview','reason','Nội dung đã ẩn theo yêu cầu dữ liệu cá nhân.',['reviewedby'=>$uid]);
            $DB->set_field('local_ssi_clockreview','reviewedby',0,['reviewedby'=>$uid]);
            $DB->delete_records('local_ssi_clocknotice',['recipientid'=>$uid]);
            foreach($DB->get_records('local_ssi_audit',['entity'=>'clockreview']) as $audit){
                $payload=\local_ssi\local\service::decode($audit->payload);$changed=false;
                foreach(['before','after'] as $key){if((int)($payload[$key]['reviewedby']??0)==$uid){
                    $payload[$key]['reviewedby']=0;$payload[$key]['reason']='Nội dung đã ẩn theo yêu cầu dữ liệu cá nhân.';
                    foreach(['firstname','lastname','firstnamephonetic','lastnamephonetic','middlename','alternatename','reviewername','reviewerexists'] as $name){unset($payload[$key][$name]);}$changed=true;
                }}
                if($changed){$DB->set_field('local_ssi_audit','payload',\local_ssi\local\service::json($payload),['id'=>$audit->id]);}
            }
        }
        if($context->contextlevel===CONTEXT_USER) { $DB->delete_records('local_ssi_clock',['userid'=>$context->instanceid]); }
        if($context->contextlevel===CONTEXT_USER) { $DB->delete_records('local_ssi_daily',['userid'=>$context->instanceid]); }
        if($context->contextlevel===CONTEXT_USER) {
            $uid=$context->instanceid;
            foreach($DB->get_records('local_ssi_correction',['userid'=>$uid]) as $request) {
                $DB->delete_records('local_ssi_audit',['entity'=>'correction','entityid'=>$request->id]);
            }
            foreach($DB->get_records('local_ssi_member',['userid'=>$uid]) as $m) {
                foreach(self::MEMBER_TABLES as $name) { $DB->delete_records('local_ssi_'.$name,['memberid'=>$m->id]); }
                $DB->delete_records('local_ssi_audit',['memberid'=>$m->id]);
            }
            $DB->delete_records('local_ssi_member',['userid'=>$uid]);
            foreach(['scope','correction','notice'] as $name) { $DB->delete_records('local_ssi_'.$name,['userid'=>$uid]); }
            $DB->delete_records('local_ssi_audit',['actorid'=>$uid]);
            $DB->delete_records('local_ssi_meeting',['mentorid'=>$uid]);
            $DB->delete_records('event',['userid'=>$uid,'component'=>'local_ssi']);
        }
    }
    public static function delete_data_for_user(approved_contextlist $list) {
        foreach($list as $context) { if($context->instanceid==$list->get_user()->id) { self::delete_data_for_all_users_in_context($context); } }
    }
    public static function delete_data_for_users(approved_userlist $list) {
        $context=$list->get_context();
        if(in_array($context->instanceid,$list->get_userids())) { self::delete_data_for_all_users_in_context($context); }
    }
}
