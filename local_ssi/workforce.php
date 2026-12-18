<?php
require('../../config.php');
require_once(__DIR__.'/locallib.php');
require_login();
require_capability('local/ssi:viewreports', context_system::instance());
[$from,$to] = local_ssi_report_dates();
$PAGE->set_url('/local/ssi/workforce.php');
$PAGE->set_context(context_system::instance());
$PAGE->set_title('Bảng công theo ngày · SSI Training');
$PAGE->set_heading('Bảng công theo ngày');
$PAGE->requires->css('/local/ssi/feedback.css?v='.filemtime(__DIR__.'/feedback.css'));
echo $OUTPUT->header();
require_once(__DIR__.'/workforce_view.php');
local_ssi_workforce_view();
echo $OUTPUT->footer();
