<?php
/** Native Moodle boundary cases on a disposable course and fictional users only. */
define('CLI_SCRIPT',true); require('/var/www/html/config.php'); require_once(__DIR__.'/fixtures.php');
require_once($CFG->dirroot.'/course/lib.php'); require_once($CFG->dirroot.'/course/modlib.php');
require_once($CFG->dirroot.'/mod/assign/locallib.php'); require_once($CFG->dirroot.'/mod/quiz/locallib.php');
require_once($CFG->libdir.'/questionlib.php');
use local_ssi\local\service as S;
$admin=get_admin(); \core\session\manager::set_user($admin); $uids=[]; $course=null; $checks=[];
function ssi_lms_ok($ok,string $message): void { global $checks; if(!$ok) { throw new RuntimeException('FAIL: '.$message); } $checks[]=$message; echo 'PASS: '.$message."\n"; }
function ssi_lms_module($course,string $type,string $name,array $fields): stdClass {
    global $DB;
    [,,,,$data]=prepare_new_moduleinfo_data($course,$type,0);
    foreach($DB->get_columns($type) as $field=>$column) { if($field!=='id' && !isset($data->$field) && $column->default_value!==null) { $data->$field=$column->default_value; } }
    $data->name=$name; $data->introeditor=['text'=>'Disposable SSI QA activity','format'=>FORMAT_HTML,'itemid'=>0];
    foreach($fields as $k=>$v) { $data->$k=$v; }
    add_moduleinfo($data,$course); return $DB->get_record($type,['id'=>$data->instance],'*',MUST_EXIST);
}
try {
    $salt=bin2hex(random_bytes(4)); $password='QA-'.bin2hex(random_bytes(16));
    $student=ssi_qa_user('lms-'.$salt,$password); $other=ssi_qa_user('lms-other-'.$salt,$password); $uids=[$student->id,$other->id];
    $course=create_course((object)['fullname'=>'SSI QA Assessment Boundaries','shortname'=>'SSI-QA-LMS-'.$salt,'idnumber'=>'ssi-qa-lms-'.$salt,
        'category'=>$DB->get_field('course_categories','id',[],IGNORE_MULTIPLE),'enablecompletion'=>1]);
    $enrol=enrol_get_plugin('manual'); $instance=$DB->get_record('enrol',['courseid'=>$course->id,'enrol'=>'manual']);
    foreach($uids as $uid) { $enrol->enrol_user($instance,$uid,$DB->get_field('role','id',['shortname'=>'student'])); }
    $assignment=ssi_lms_module($course,'assign','QA Draft and deadline',[
        'grade'=>100,'submissiondrafts'=>1,'requiresubmissionstatement'=>0,'sendnotifications'=>0,'sendlatenotifications'=>0,
        'duedate'=>time()+3600,'cutoffdate'=>time()+7200,'gradingduedate'=>0,'allowsubmissionsfromdate'=>time()-3600,
        'teamsubmission'=>0,'requireallteammemberssubmit'=>0,'blindmarking'=>0,'markingworkflow'=>0,'markingallocation'=>0,
        'assignsubmission_file_enabled'=>1,'assignsubmission_onlinetext_enabled'=>1,'assignfeedback_comments_enabled'=>1,
        'assignsubmission_file_maxfiles'=>1,'assignsubmission_file_maxsizebytes'=>1048576,'assignsubmission_file_filetypes'=>'.pdf,.txt',
    ]);
    $cm=get_coursemodule_from_instance('assign',$assignment->id,$course->id); $ctx=context_module::instance($cm->id);
    \core\session\manager::set_user($student); $assign=new assign($ctx,$cm,$course);
    ssi_lms_ok($assign->can_edit_submission($student->id),'Before cutoff learner can edit own assignment');
    ssi_lms_ok(!$assign->can_view_submission($other->id),'Learner cannot access another submission or its files');
    $draft=file_get_unused_draft_itemid();
    get_file_storage()->create_file_from_string(['contextid'=>context_user::instance($student->id)->id,'component'=>'user','filearea'=>'draft','itemid'=>$draft,'filepath'=>'/','filename'=>'qa.txt','userid'=>$student->id],'Fake assignment evidence.');
    $data=(object)['onlinetext_editor'=>['text'=>'Bản nháp QA','format'=>FORMAT_HTML,'itemid'=>file_get_unused_draft_itemid()],'files_filemanager'=>$draft]; $notices=[];
    ssi_lms_ok($assign->save_submission($data,$notices),'Native assignment draft and attached file save');
    ssi_lms_ok($assign->get_user_submission($student->id,false)->status===ASSIGN_SUBMISSION_STATUS_DRAFT,'Draft remains unsubmitted until learner confirms');
    $DB->set_field('assign','cutoffdate',time()-60,['id'=>$assignment->id]);
    $closed=new assign($ctx,$cm,$course);
    ssi_lms_ok(!$closed->can_edit_submission($student->id),'Cutoff rejects further learner edits');
    $DB->set_field('assign','cutoffdate',time()+7200,['id'=>$assignment->id]);
    $assign=new assign($ctx,$cm,$course); $notices=[];
    ssi_lms_ok($assign->submit_for_grading((object)['submissionstatement'=>1],$notices),'Learner explicitly confirms final submission');
    ssi_lms_ok($assign->get_user_submission($student->id,false)->status===ASSIGN_SUBMISSION_STATUS_SUBMITTED,'Final submission has persisted receipt state');
    \core\session\manager::set_user($admin); $assign=new assign($ctx,$cm,$course);
    ssi_lms_ok($assign->revert_to_draft($student->id),'Teacher can reopen assignment for resubmission');
    ssi_lms_ok($assign->get_user_submission($student->id,false)->status===ASSIGN_SUBMISSION_STATUS_DRAFT,'Reopened assignment preserves file and draft status');
    $sub=$assign->get_user_submission($student->id,false);
    ssi_lms_ok(count(get_file_storage()->get_area_files($ctx->id,'assignsubmission_file','submission_files',$sub->id,'id',false))===1,'Reopening does not discard previously submitted evidence');
    $quiz=ssi_lms_module($course,'quiz','QA Timer and recovery',[
        'quizpassword'=>'','subnet'=>'','browsersecurity'=>'','preferredbehaviour'=>'deferredfeedback','overduehandling'=>'autosubmit',
        'attempts'=>1,'grade'=>10,'grademethod'=>1,'questionsperpage'=>1,'navmethod'=>'free','timelimit'=>60,
    ]);
    $quizcm=get_coursemodule_from_instance('quiz',$quiz->id,$course->id); $category=question_get_default_category(context_module::instance($quizcm->id)->id,true);
    $editor=fn($text)=>['text'=>$text,'format'=>FORMAT_HTML,'itemid'=>0];
    $form=(object)['category'=>(string)$category->id,'name'=>'QA isolated question','questiontext'=>$editor('Chọn đáp án an toàn.'),
        'generalfeedback'=>$editor('Đây là câu hỏi giả.'),'defaultmark'=>1,'penalty'=>0,'single'=>1,'shuffleanswers'=>0,'answernumbering'=>'abc',
        'fraction'=>[1,0],'answer'=>[$editor('Dữ liệu giả'),$editor('Dữ liệu khách hàng')],'feedback'=>[$editor('Đúng'),$editor('Sai')],
        'correctfeedback'=>$editor('Đúng'),'partiallycorrectfeedback'=>$editor(''),'incorrectfeedback'=>$editor('Sai'),'shownumcorrect'=>0];
    $q=question_bank::get_qtype('multichoice')->save_question((object)['qtype'=>'multichoice'],$form);
    quiz_add_quiz_question($q->id,$quiz,0,1);
    \mod_quiz\grade_calculator::create(\mod_quiz\quiz_settings::create($quiz->id))->recompute_quiz_sumgrades();
    \core\session\manager::set_user($student);
    $settings=\mod_quiz\quiz_settings::create($quiz->id,$student->id); $quba=question_engine::make_questions_usage_by_activity('mod_quiz',$settings->get_context());
    $quba->set_preferred_behaviour($quiz->preferredbehaviour); $start=time()-120;
    $attempt=quiz_create_attempt($settings,1,false,$start,false,$student->id);
    quiz_start_new_attempt($settings,$quba,$attempt,1,$start); quiz_attempt_save_started($settings,$quba,$attempt,$start);
    $obj=\mod_quiz\quiz_attempt::create($attempt->id); $slot=$obj->get_slots()[0];
    $question=$obj->get_question_attempt($slot)->get_question(); $answer='';
    foreach($question->answers as $a) { if((float)$a->fraction===1.0) { $answer=clean_param($a->answer,PARAM_NOTAGS); } }
    $responses=[$slot=>['answer'=>$answer]];
    $usage=$quba; $post=$usage->prepare_simulated_post_data($responses);
    $usage->process_all_autosaves($start+20,$post); question_engine::save_questions_usage_by_activity($usage);
    $reloaded=\mod_quiz\quiz_attempt::create($attempt->id);
    ssi_lms_ok($reloaded->get_question_attempt($slot)->get_last_qt_var('answer')!==null,'Autosaved answer survives recreation of quiz attempt object');
    $reloaded->handle_if_time_expired(time(),false);
    $finished=\mod_quiz\quiz_attempt::create($attempt->id);
    ssi_lms_ok($finished->is_finished(),'Expired quiz automatically submits without an active browser');
    ssi_lms_ok((float)$DB->get_field('quiz_grades','grade',['quiz'=>$quiz->id,'userid'=>$student->id])===10.0,'Expired quiz grades autosaved correct response');
    ssi_lms_ok(count($settings->get_access_manager(time())->prevent_new_attempt(1,$finished->get_attempt()))>0,'Configured attempt limit prevents an additional attempt');
    $finished->handle_if_time_expired(time()+10,false);
    ssi_lms_ok($DB->count_records('quiz_attempts',['quiz'=>$quiz->id,'userid'=>$student->id])===1,'Repeated expiry handler does not create another attempt');
    ssi_lms_ok(!(new completion_info($course))->is_course_complete($student->id),'A graded quiz does not bypass actual course completion criteria');
    file_put_contents('/tmp/ssi-lms-boundaries.json',S::json(['time'=>gmdate('c'),'checks'=>$checks]));
    echo 'TOTAL '.count($checks)." native Moodle boundary assertions passed.\n";
} finally {
    \core\session\manager::set_user($admin);
    if($course) { delete_course($course,false); }
    ssi_qa_cleanup([],$uids);
}
