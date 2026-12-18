<?php
defined('MOODLE_INTERNAL') || die();
function xmldb_local_ssi_upgrade($oldversion) {
    global $DB;
    if ($oldversion < 2026120801) {
        $manager = $DB->get_manager();
        $file = new xmldb_file(__DIR__.'/install.xml');
        $file->loadXMLStructure();
        $table = $file->getStructure()->getTable('local_ssi_daily');
        if (!$manager->table_exists($table)) { $manager->create_table($table); }
        // Preserve every original session. Aggregate a separate daily view for the new policy.
        require_once(__DIR__.'/../locallib.php');
        $days = [];
        foreach ($DB->get_records('local_ssi_clock', null, 'timein ASC') as $old) {
            $date = local_ssi_workdate($old->timein);
            $key = $old->userid.':'.$date;
            if (!isset($days[$key])) {
                $shift = local_ssi_shift($old->timein);
                $days[$key] = (object)['userid'=>$old->userid,'workdate'=>$date,'timein'=>$old->timein,
                    'timeout'=>$old->timeout,'shiftstart'=>$shift->start,'shiftend'=>$shift->end,
                    'latefrom'=>$shift->latefrom,'legacy'=>1];
            } else {
                $days[$key]->timeout = $old->timeout ? max($days[$key]->timeout, $old->timeout) : 0;
            }
        }
        foreach ($days as $day) {
            if (!$DB->record_exists('local_ssi_daily', ['userid'=>$day->userid,'workdate'=>$day->workdate])) {
                $DB->insert_record('local_ssi_daily', $day);
            }
        }
        upgrade_plugin_savepoint(true, 2026120801, 'local', 'ssi');
    }
    if ($oldversion < 2026120902) {
        $file = new xmldb_file(__DIR__.'/install.xml');
        $file->loadXMLStructure();
        foreach ($file->getStructure()->getTables() as $table) {
            if (!$DB->get_manager()->table_exists($table)) {
                $DB->get_manager()->create_table($table);
            }
        }
        require_once(__DIR__.'/install.php');
        local_ssi_install_default_policy();
        upgrade_plugin_savepoint(true, 2026120902, 'local', 'ssi');
    }
    if ($oldversion < 2026121002) {
        $table=new xmldb_table('local_ssi_daily');
        $field=new xmldb_field('notifyenabled',XMLDB_TYPE_INTEGER,'1',null,XMLDB_NOTNULL,null,0,'legacy');
        if(!$DB->get_manager()->field_exists($table,$field)){$DB->get_manager()->add_field($table,$field);}
        $file=new xmldb_file(__DIR__.'/install.xml'); $file->loadXMLStructure();
        foreach(['local_ssi_clockreview','local_ssi_clocknotice'] as $name){
            $table=$file->getStructure()->getTable($name);
            if(!$DB->get_manager()->table_exists($table)){$DB->get_manager()->create_table($table);}
        }
        upgrade_plugin_savepoint(true,2026121002,'local','ssi');
    }
    if($oldversion<2026121003){
        $manager=$DB->get_manager();
        $table=new xmldb_table('local_ssi_batch');
        $field=new xmldb_field('courseid',XMLDB_TYPE_INTEGER,'10',null,XMLDB_NOTNULL,null,0,'programid');
        if(!$manager->field_exists($table,$field)){$manager->add_field($table,$field);}
        $table=new xmldb_table('local_ssi_clockreview');
        foreach([new xmldb_field('arrivalstatus',XMLDB_TYPE_CHAR,'10',null,XMLDB_NOTNULL,null,'auto'),new xmldb_field('lateoverride',XMLDB_TYPE_INTEGER,'10',null,XMLDB_NOTNULL,null,0)] as $field){if(!$manager->field_exists($table,$field)){$manager->add_field($table,$field);}}
        $file=new xmldb_file(__DIR__.'/install.xml');$file->loadXMLStructure();$table=$file->getStructure()->getTable('local_ssi_clockarchive');
        if(!$manager->table_exists($table)){$manager->create_table($table);}
        upgrade_plugin_savepoint(true,2026121003,'local','ssi');
    }
    return true;
}
