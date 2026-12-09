<?php
define('CLI_SCRIPT', true);
require('/var/www/html/config.php');
require_once($CFG->dirroot.'/course/modlib.php');
require_once($CFG->dirroot.'/course/lib.php');
require_once($CFG->dirroot.'/mod/quiz/locallib.php');
require_once($CFG->libdir.'/questionlib.php');
require_once($CFG->dirroot.'/mod/assign/locallib.php');
\core\session\manager::set_user(get_admin());
set_config('enablecompletion', 1);
set_config('maxbytes', 10485760);
set_config('pagesize', 'custom', 'theme_academi');
set_config('pagesizecustomval', 1280, 'theme_academi');
set_config('timezone', 'Asia/Ho_Chi_Minh');
set_config('defaulthomepage', '/local/ssi/');
set_config('custommenuitems', "SSI Learning|/local/ssi/\nKhóa học của tôi|/local/ssi/?view=courses\nChấm công|/local/ssi/?view=clock\nLịch học|/calendar/view.php");

function ssi_activity($course, $type, $name, $fields, $section=1) {
    global $DB;
    $existing=$DB->get_record($type,['course'=>$course->id,'name'=>$name]);
    if($existing) { return $existing; }
    [, , , , $data]=prepare_new_moduleinfo_data($course,$type,$section);
    // Use the installed schema defaults for core activity fields.
    foreach($DB->get_columns($type) as $field=>$column) {
        if($field!=='id' && !isset($data->$field) && $column->default_value !== null) { $data->$field=$column->default_value; }
    }
    $data->name=$name; $data->intro='Nội dung mẫu để thực hành trên SSI Learning.';
    $data->introformat=FORMAT_HTML;
    $data->introeditor=['text'=>$data->intro,'format'=>FORMAT_HTML,'itemid'=>0];
    foreach($fields as $field=>$value) { $data->$field=$value; }
    add_moduleinfo($data,$course);
    return $DB->get_record($type,['id'=>$data->instance], '*', MUST_EXIST);
}

$courses=$DB->get_records_select('course','idnumber LIKE :prefix',['prefix'=>'ssi-%-demo']);
foreach($courses as $course) {
    update_course((object)['id'=>$course->id,'enablecompletion'=>1]);
    $course=$DB->get_record('course',['id'=>$course->id]);
    course_create_sections_if_missing($course,[1,2,3]);
    foreach([1=>'Bắt đầu & học liệu',2=>'Thực hành & đánh giá',3=>'Thảo luận & hỗ trợ'] as $num=>$name) {
        $section=$DB->get_record('course_sections',['course'=>$course->id,'section'=>$num]);
        course_update_section($course,$section,['name'=>$name]);
    }
    ssi_activity($course,'page','Hướng dẫn học và hoàn thành khóa',[
        'content'=>'<h2>Chào mừng đến '.s($course->fullname).'</h2><p>Đây là khóa mẫu, chưa phải học liệu chính thức của SSI.</p><ol><li>Đọc tài liệu trong từng chủ đề.</li><li>Thực hiện bài tập và kiểm tra trước hạn nộp.</li><li>Xem trạng thái nộp, phản hồi và điểm của mình.</li><li>Liên hệ người đào tạo qua diễn đàn khi cần hỗ trợ.</li></ol><h3>Lưu ý</h3><p>Không đưa mật khẩu, dữ liệu khách hàng hoặc tài liệu không được phép chia sẻ vào bài nộp.</p>',
        'contentformat'=>FORMAT_HTML,'display'=>5,'displayoptions'=>'a:2:{s:12:"printheading";i:1;s:10:"printintro";i:0;}',
        'completion'=>COMPLETION_TRACKING_AUTOMATIC,'completionview'=>1,
    ]);
    ssi_activity($course,'forum','Hỏi đáp với người đào tạo',[
        'type'=>'general','forcesubscribe'=>0,'trackingtype'=>1,'maxbytes'=>10485760,'maxattachments'=>3,
    ],3);
    if($course->idnumber !== 'ssi-onboarding-demo') {
        ssi_activity($course,'assign','Bài tập thực hành (mẫu)',[
            'grade'=>100,'submissiondrafts'=>0,'requiresubmissionstatement'=>0,'sendnotifications'=>0,
            'sendlatenotifications'=>0,'duedate'=>0,'cutoffdate'=>0,'gradingduedate'=>0,
            'allowsubmissionsfromdate'=>0,'teamsubmission'=>0,'requireallteammemberssubmit'=>0,
            'blindmarking'=>0,'markingworkflow'=>0,'markingallocation'=>0,
            'assignsubmission_file_enabled'=>1,'assignsubmission_onlinetext_enabled'=>1,
            'assignfeedback_comments_enabled'=>1,'assignsubmission_file_maxfiles'=>3,
            'assignsubmission_file_maxsizebytes'=>10485760,
        ],2);
    }
    $quiz=ssi_activity($course,'quiz','Kiểm tra sử dụng SSI Learning (mẫu)',[
        'quizpassword'=>'','subnet'=>'','browsersecurity'=>'','preferredbehaviour'=>'deferredfeedback',
        'overduehandling'=>'autosubmit','attempts'=>3,'grade'=>10,'grademethod'=>1,'questionsperpage'=>1,'navmethod'=>'free',
        'timelimit'=>600,'completion'=>COMPLETION_TRACKING_AUTOMATIC,'completionusegrade'=>1,
        'attemptimmediately'=>1,'marksopen'=>1,'marksimmediately'=>1,'correctnessimmediately'=>1,
        'specificfeedbackimmediately'=>1,'generalfeedbackimmediately'=>1,'rightanswerimmediately'=>1,
    ],2);
    $cm=get_coursemodule_from_instance('quiz',$quiz->id,$course->id);
    $context=context_module::instance($cm->id);
    $category=question_get_default_category($context->id,true);
    foreach([
        ['SSI-01','Sau khi nộp bài, bạn xem trạng thái ở đâu?',['Trang bài tập tương ứng','Trong hộp thư rác','Không thể xem được']],
        ['SSI-02','Bạn nên đưa thông tin nào vào bài tập mẫu?',['Nội dung thực hành không chứa dữ liệu khách hàng','Mật khẩu Gmail cá nhân','Danh sách tài khoản khách hàng']],
        ['SSI-03','Ai cấp quyền học khóa bắt buộc cho nhân viên?',['Admin hoặc người quản lý được phân quyền','Mọi khách truy cập','Bất cứ người học nào']],
    ] as [$key,$text,$answers]) {
        $name=$course->shortname.'-'.$key;
        $existing=$DB->get_record('question',['name'=>$name]);
        if(!$existing) {
            $editor=fn($text)=>['text'=>$text,'format'=>FORMAT_HTML,'itemid'=>0];
            $form=(object)['category'=>(string)$category->id,'name'=>$name,'questiontext'=>$editor($text),
                'generalfeedback'=>$editor('Xem phần Hướng dẫn học và hoàn thành khóa.'),'defaultmark'=>1,'penalty'=>0,
                'single'=>1,'shuffleanswers'=>1,'answernumbering'=>'abc','fraction'=>[1,0,0],
                'answer'=>array_map($editor,$answers),'feedback'=>[$editor('Đúng.'),$editor('Hãy đọc lại hướng dẫn.'),$editor('Hãy đọc lại hướng dẫn.')],
                'correctfeedback'=>$editor('Chính xác'),'partiallycorrectfeedback'=>$editor(''),'incorrectfeedback'=>$editor('Chưa chính xác'),
                'shownumcorrect'=>0,'idnumber'=>$key];
            $existing=question_bank::get_qtype('multichoice')->save_question((object)['qtype'=>'multichoice'],$form);
        }
        quiz_add_quiz_question($existing->id,$quiz,0,1);
    }
    \mod_quiz\grade_calculator::create(\mod_quiz\quiz_settings::create($quiz->id))->recompute_quiz_sumgrades();
    rebuild_course_cache($course->id,true);
    echo "Enriched course {$course->id}\n";
}

foreach($DB->get_records('assign') as $a) {
    if(!isset($courses[$a->course])) { continue; }
    $cm=get_coursemodule_from_instance('assign',$a->id,$a->course);
    $assignment=new assign(context_module::instance($cm->id),$cm,$courses[$a->course]);
    $assignment->get_submission_plugin_by_type('file')->set_config('maxfilesubmissions',3);
    $assignment->get_submission_plugin_by_type('file')->set_config('maxsubmissionsizebytes',10485760);
}

// Optionally enrol an existing learner without embedding anyone's personal address in source.
$owneremail=getenv('SSI_SAMPLE_LEARNER_EMAIL');
$owner=$owneremail ? $DB->get_record('user',['email'=>$owneremail,'deleted'=>0]) : false;
if($owner) {
    $role=$DB->get_record('role',['shortname'=>'student'],'*',MUST_EXIST);
    $plugin=enrol_get_plugin('manual');
    foreach($courses as $course) {
        $instances=enrol_get_instances($course->id,true);
        $instance=null;
        foreach($instances as $i) { if($i->enrol==='manual') { $instance=$i; break; } }
        if(!$instance) { $id=$plugin->add_instance($course,['status'=>ENROL_INSTANCE_ENABLED]); $instance=$DB->get_record('enrol',['id'=>$id]); }
        $plugin->enrol_user($instance,$owner->id,$role->id);
    }
    echo "Owner enrolled in sample courses.\n";
}
