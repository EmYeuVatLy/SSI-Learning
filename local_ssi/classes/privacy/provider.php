<?php
namespace local_ssi\privacy;
defined('MOODLE_INTERNAL') || die();
use core_privacy\local\metadata\collection;
use core_privacy\local\request\{contextlist,approved_contextlist,approved_userlist,userlist,writer};
class provider implements \core_privacy\local\metadata\provider,
        \core_privacy\local\request\plugin\provider, \core_privacy\local\request\core_userlist_provider {
    public static function get_metadata(collection $collection): collection {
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
        return $list;
    }
    public static function get_users_in_context(userlist $list) {
        $context=$list->get_context();
        if($context->contextlevel===CONTEXT_USER) { $list->add_from_sql('userid','SELECT userid FROM {local_ssi_clock} WHERE userid=:uid',['uid'=>$context->instanceid]); }
        if($context->contextlevel===CONTEXT_USER) { $list->add_from_sql('userid','SELECT userid FROM {local_ssi_daily} WHERE userid=:uid',['uid'=>$context->instanceid]); }
    }
    public static function export_user_data(approved_contextlist $list) {
        global $DB;
        foreach($list as $context) {
            if($context->contextlevel===CONTEXT_USER && $context->instanceid==$list->get_user()->id) {
                $rows=array_values($DB->get_records('local_ssi_clock',['userid'=>$context->instanceid],'timein','id,timein,timeout'));
                $daily=array_values($DB->get_records('local_ssi_daily',['userid'=>$context->instanceid],'workdate'));
                writer::with_context($context)->export_data(['SSI Training'],(object)['legacy_sessions'=>$rows,'days'=>$daily]);
            }
        }
    }
    public static function delete_data_for_all_users_in_context(\context $context) {
        global $DB;
        if($context->contextlevel===CONTEXT_USER) { $DB->delete_records('local_ssi_clock',['userid'=>$context->instanceid]); }
        if($context->contextlevel===CONTEXT_USER) { $DB->delete_records('local_ssi_daily',['userid'=>$context->instanceid]); }
    }
    public static function delete_data_for_user(approved_contextlist $list) {
        foreach($list as $context) { if($context->instanceid==$list->get_user()->id) { self::delete_data_for_all_users_in_context($context); } }
    }
    public static function delete_data_for_users(approved_userlist $list) {
        $context=$list->get_context();
        if(in_array($context->instanceid,$list->get_userids())) { self::delete_data_for_all_users_in_context($context); }
    }
}
