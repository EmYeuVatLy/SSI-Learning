<?php
namespace local_ssi\task;
defined('MOODLE_INTERNAL') || die();
class clock_notifications extends \core\task\scheduled_task {
    public function get_name(){return get_string('clocknotifications','local_ssi');}
    public function execute(){
        global $CFG;
        require_once($CFG->dirroot.'/local/ssi/locallib.php');
        local_ssi_retry_clock_notifications();
    }
}
