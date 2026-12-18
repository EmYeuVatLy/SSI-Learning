<?php
defined('MOODLE_INTERNAL') || die();
/** Seed configuration at install/upgrade, never as a side effect of a web GET. */
function local_ssi_install_default_policy(): void {
    global $DB;
    if (!$DB->record_exists('local_ssi_program',['code'=>'ssi-social-selling','version'=>1])) {
        $DB->insert_record('local_ssi_program',(object)['code'=>'ssi-social-selling','version'=>1,
            'effective'=>'2026-01-01','name'=>'SSI • Học tập & thực hành',
            'config'=>\local_ssi\local\service::json(\local_ssi\local\policy::defaults()),'timecreated'=>time()]);
    }
}
function xmldb_local_ssi_install(): void { local_ssi_install_default_policy(); }
