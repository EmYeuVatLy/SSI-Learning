<?php
defined('MOODLE_INTERNAL') || die();
$observers=[
 ['eventname'=>'\\core\\event\\role_assigned','callback'=>'\\local_ssi\\observer::enrolment'],
 ['eventname'=>'\\core\\event\\user_enrolment_updated','callback'=>'\\local_ssi\\observer::enrolment'],
 ['eventname'=>'\\core\\event\\user_enrolment_deleted','callback'=>'\\local_ssi\\observer::enrolment'],
];
