<?php
// Local pilot only. Use the fictitious demo employee and roll back all database writes,
// so repeated runs do not consume its quiz attempts or overwrite its visible grades.
define('CLI_SCRIPT', true);
require('/var/www/html/config.php');
require_once($CFG->dirroot.'/mod/assign/locallib.php');
require_once($CFG->dirroot.'/mod/quiz/locallib.php');
require_once($CFG->dirroot.'/mod/attendance/locallib.php');
require_once($CFG->dirroot.'/local/ssi/locallib.php');
function check_ssi($condition,$message) {
    if(!$condition) { throw new RuntimeException('FAIL: '.$message); }
    echo 'PASS: '.$message."\n";
}
class ssi_acceptance_rollback extends Exception {}
$transaction=$DB->start_delegated_transaction();
try {
$student=$DB->get_record('user',['username'=>'ssidemoemployee','email'=>'ssi-demo-employee@example.invalid'],'*',MUST_EXIST);
$course=$DB->get_record('course',['idnumber'=>'ssi-onboarding-demo'],'*',MUST_EXIST);
\core\session\manager::set_user($student);
$context=context_course::instance($course->id);
check_ssi(is_enrolled($context,$student,'',true),'Cohort sync enrols demo employee');
check_ssi(!has_capability('moodle/user:create',context_system::instance()),'Employee cannot create accounts');
check_ssi(!has_capability('local/ssi:viewreports',context_system::instance()),'Employee cannot export branch time records');
check_ssi(!has_capability('mod/assign:grade',$context),'Employee cannot grade submissions');

$a=$DB->get_record('assign',['course'=>$course->id],'*',MUST_EXIST);
$cm=get_coursemodule_from_instance('assign',$a->id,$course->id);
$assignment=new assign(context_module::instance($cm->id),$cm,$course);
$draft=file_get_unused_draft_itemid();
get_file_storage()->create_file_from_string([
    'contextid'=>context_user::instance($student->id)->id,'component'=>'user','filearea'=>'draft',
    'itemid'=>$draft,'filepath'=>'/','filename'=>'ssi-acceptance.txt','userid'=>$student->id,
],"Local test submission. No real employee or client data.\n");
$data=(object)['onlinetext_editor'=>['text'=>'Bài nộp kiểm thử của tài khoản demo.','format'=>FORMAT_HTML,'itemid'=>file_get_unused_draft_itemid()], 'files_filemanager'=>$draft];
$notices=[];
check_ssi($assignment->save_submission($data,$notices),'Assignment saves online text and file');
$submission=$assignment->get_user_submission($student->id,false);
check_ssi($submission->status==='submitted','Submission status is submitted');
$files=get_file_storage()->get_area_files(context_module::instance($cm->id)->id,'assignsubmission_file','submission_files',$submission->id,'id',false);
check_ssi(count($files)>0,'Submitted file is stored in moodledata');

\core\session\manager::set_user(get_admin());
$assignment=new assign(context_module::instance($cm->id),$cm,$course);
$grade=(object)['grade'=>85,'attemptnumber'=>$submission->attemptnumber,'sendstudentnotifications'=>0,
    'assignfeedbackcomments_editor'=>['text'=>'Kiểm thử phản hồi của người đào tạo.','format'=>FORMAT_HTML,'itemid'=>0]];
check_ssi($assignment->save_grade($student->id,$grade),'Teacher/admin saves score and feedback');
$saved=$assignment->get_user_grade($student->id,false);
check_ssi((float)$saved->grade===85.0,'Assignment score persists');
$sql='SELECT g.finalgrade FROM {grade_grades} g JOIN {grade_items} i ON i.id=g.itemid WHERE i.itemmodule=:module AND i.iteminstance=:instance AND g.userid=:userid';
check_ssi((float)$DB->get_field_sql($sql,['module'=>'assign','instance'=>$a->id,'userid'=>$student->id])===85.0,'Gradebook receives assignment score');

\core\session\manager::set_user($student);
$quiz=$DB->get_record('quiz',['course'=>$course->id],'*',MUST_EXIST);
$quizobj=\mod_quiz\quiz_settings::create($quiz->id,$student->id);
$quba=question_engine::make_questions_usage_by_activity('mod_quiz',$quizobj->get_context());
$quba->set_preferred_behaviour($quiz->preferredbehaviour);
$number=1+$DB->count_records('quiz_attempts',['quiz'=>$quiz->id,'userid'=>$student->id]);
$attempt=quiz_create_attempt($quizobj,$number,false,time(),false,$student->id);
quiz_start_new_attempt($quizobj,$quba,$attempt,$number,time());
quiz_attempt_save_started($quizobj,$quba,$attempt);
$attemptobj=\mod_quiz\quiz_attempt::create($attempt->id);
$responses=[];
foreach($attemptobj->get_slots() as $slot) {
    $question=$attemptobj->get_question_attempt($slot)->get_question();
    foreach($question->answers as $answer) { if((float)$answer->fraction===1.0) { $responses[$slot]=['answer'=>clean_param($answer->answer,PARAM_NOTAGS)]; break; } }
}
$attemptobj->process_submitted_actions(time(),false,$responses);
$attemptobj->process_submit(time(),false);
$attemptobj->process_grade_submission(time());
$attemptobj=\mod_quiz\quiz_attempt::create($attempt->id);
check_ssi($attemptobj->is_finished() && $attemptobj->get_sum_marks()==3,'Quiz accepts answers and automatically grades 3 questions');
check_ssi((float)$DB->get_field('quiz_grades','grade',['quiz'=>$quiz->id,'userid'=>$student->id])===10.0,'Quiz score is 10/10 in database');

check_ssi($DB->get_manager()->table_exists('local_ssi_daily'),'Daily attendance schema is installed');

\core\session\manager::set_user(get_admin());
$attendance=$DB->get_record('attendance',['course'=>$course->id],'*',MUST_EXIST);
$attcm=get_coursemodule_from_instance('attendance',$attendance->id,$course->id);
$session=$DB->get_record('attendance_sessions',['attendanceid'=>$attendance->id],'*',MUST_EXIST);
$status=$DB->get_record('attendance_statuses',['attendanceid'=>$attendance->id,'acronym'=>'P'],'*',MUST_EXIST);
$pageparams=(object)['sessionid'=>$session->id];
$structure=new mod_attendance_structure($attendance,$attcm,$course,null,$pageparams);
$structure->save_log([(object)['studentid'=>$student->id,'sessionid'=>$session->id,'statusid'=>$status->id,
    'statusset'=>$status->id,'remarks'=>'Local acceptance test','timetaken'=>time(),'takenby'=>get_admin()->id]]);
check_ssi($DB->record_exists('attendance_log',['studentid'=>$student->id,'sessionid'=>$session->id,'statusid'=>$status->id]),'Attendance status persists');
echo "ALL ACCEPTANCE CHECKS PASSED\n";
$transaction->rollback(new ssi_acceptance_rollback());
} catch(ssi_acceptance_rollback $e) {
    echo "Demo database state restored after acceptance checks.\n";
} catch(Throwable $e) {
    if(!$transaction->is_disposed()) { $transaction->rollback($e); }
    throw $e;
}
