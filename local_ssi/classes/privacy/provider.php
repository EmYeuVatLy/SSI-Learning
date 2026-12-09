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
            'audit'=>['memberid','actorid','payload','timecreated'],'notice'=>['userid','eventkey']];
        foreach($fields as $name=>$columns) {
            $collection->add_database_table('local_ssi_'.$name,array_fill_keys($columns,'privacy:metadata:internshipfield'), 'privacy:metadata:internship');
        }
        $collection->add_database_table('local_ssi_clock',[
            'userid'=>'privacy:metadata:userid','timein'=>'privacy:metadata:timein','timeout'=>'privacy:metadata:timeout'
        ],'privacy:metadata:local_ssi_clock');
        $collection->add_database_table('local_ssi_daily',[
            'userid'=>'privacy:metadata:userid','workdate'=>'privacy:metadata:workdate',
            'timein'=>'privacy:metadata:timein','timeout'=>'privacy:metadata:timeout',
            'shiftstart'=>'privacy:metadata:shiftstart','shiftend'=>'privacy:metadata:shiftend',
            'latefrom'=>'privacy:metadata:latefrom','legacy'=>'privacy:metadata:legacy',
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
            OR EXISTS (SELECT 1 FROM {local_ssi_notice} n WHERE n.userid=c.instanceid))',['level'=>CONTEXT_USER,'uid'=>$userid]);
        return $list;
    }
    public static function get_users_in_context(userlist $list) {
        $context=$list->get_context();
        if($context->contextlevel===CONTEXT_USER) { $list->add_from_sql('userid','SELECT userid FROM {local_ssi_clock} WHERE userid=:uid',['uid'=>$context->instanceid]); }
        if($context->contextlevel===CONTEXT_USER) { $list->add_from_sql('userid','SELECT userid FROM {local_ssi_daily} WHERE userid=:uid',['uid'=>$context->instanceid]); }
        if($context->contextlevel===CONTEXT_USER) {
            foreach(['member','scope','correction','notice'] as $name) { $list->add_from_sql('userid','SELECT userid FROM {local_ssi_'.$name.'} WHERE userid=:uid',['uid'=>$context->instanceid]); }
            $list->add_from_sql('actorid','SELECT actorid FROM {local_ssi_audit} WHERE actorid=:uid',['uid'=>$context->instanceid]);
        }
    }
    public static function export_user_data(approved_contextlist $list) {
        global $DB;
        foreach($list as $context) {
            if($context->contextlevel===CONTEXT_USER && $context->instanceid==$list->get_user()->id) {
                $rows=array_values($DB->get_records('local_ssi_clock',['userid'=>$context->instanceid],'timein','id,timein,timeout'));
                $daily=array_values($DB->get_records('local_ssi_daily',['userid'=>$context->instanceid],'workdate'));
                writer::with_context($context)->export_data(['SSI Training'],(object)['legacy_sessions'=>$rows,'days'=>$daily]);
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
        global $DB;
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
