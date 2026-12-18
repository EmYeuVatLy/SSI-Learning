<?php
require('../../config.php');require_once(__DIR__.'/locallib.php');require_once($CFG->dirroot.'/course/lib.php');require_once($CFG->libdir.'/gradelib.php');
use local_ssi\local\{service as S,policy as P};
require_login();S::require_admin();$context=context_system::instance();$url=new moodle_url('/local/ssi/coursecreate.php');$PAGE->set_url($url);$PAGE->set_context($context);$PAGE->set_title('Tạo khóa học SSI');$PAGE->set_heading('Tạo khóa học SSI');$PAGE->requires->css('/local/ssi/feedback.css?v='.filemtime(__DIR__.'/feedback.css'));
$form=new \local_ssi\form\internship($url,['kind'=>'coursecreate','fields'=>['type'=>['Loại khóa học','select',['internship'=>'Thực tập / học việc (tích hợp lộ trình, KPI, kèm cặp)','topic'=>'Khóa chuyên đề SSI']],
 'code'=>['Mã khóa học duy nhất','text'],'name'=>['Tên khóa học','text'],'trainingstart'=>['Ngày bắt đầu','date'],'enddate'=>['Ngày kết thúc','date'],'pass'=>['Điểm đạt tổng kết (0–100)','text'],'summary'=>['Giới thiệu và mục tiêu khóa học','textarea']],
 'hint'=>'Khóa mới quy đổi tổng kết về thang 100, trung bình các thành phần đã có điểm; điểm tổng trước khi chấm đủ là tạm tính. Sau khi tạo: thêm học liệu/bài tập/quiz, cấu hình điểm và hoàn thành, rồi ghi danh. Khóa thực tập tự tạo hồ sơ theo chương trình SSI đang áp dụng.','submit'=>'Tạo khóa học']);$form->set_data(['pass'=>S::decode(S::program()->config)['pass'],'trainingstart'=>P::today(),'enddate'=>P::today(time()+90*DAYSECS)]);
$error='';if($form->is_cancelled()){redirect(new moodle_url('/local/ssi/',['view'=>'manage']));}
if($d=$form->get_data()){require_sesskey();try{
 P::date($d->trainingstart);P::date($d->enddate);if($d->enddate<$d->trainingstart || !is_numeric($d->pass) || $d->pass<0 || $d->pass>100 || !preg_match('/^[A-Za-z0-9_-]{2,80}$/D',$d->code)){throw new invalid_parameter_exception('Kiểm tra mã ASCII, khoảng ngày và điểm đạt từ 0 đến 100.');}
 if($DB->record_exists('course',['shortname'=>$d->code]) || $DB->record_exists('local_ssi_batch',['code'=>$d->code])){throw new invalid_parameter_exception('Mã khóa đã được sử dụng.');}
 if(!in_array($d->type,['internship','topic'],true)){throw new invalid_parameter_exception('Loại khóa học không hợp lệ.');}
 $tx=$DB->start_delegated_transaction();try {
 if($d->type==='internship'){$bid=S::save_batch(['code'=>$d->code,'name'=>$d->name,'programid'=>S::program()->id,'trainingstart'=>$d->trainingstart,'enddate'=>$d->enddate,'status'=>'active']);$cid=$DB->get_field('local_ssi_batch','courseid',['id'=>$bid]);$course=get_course($cid);update_course((object)['id'=>$cid,'shortname'=>$d->code,'summary'=>s($d->summary),'summaryformat'=>FORMAT_HTML]);}
 else{$cat=$DB->get_record('course_categories',['idnumber'=>'ssi-topics']);if(!$cat){$cat=\core_course_category::create(['name'=>'Chuyên đề SSI','idnumber'=>'ssi-topics']);}$course=create_course((object)['fullname'=>S::text($d->name,200),'shortname'=>$d->code,'category'=>$cat->id,'summary'=>s($d->summary),'summaryformat'=>FORMAT_HTML,'format'=>'topics','numsections'=>4,'enablecompletion'=>1,'visible'=>1,'startdate'=>P::timestamp($d->trainingstart),'enddate'=>P::timestamp($d->enddate)+DAYSECS]);$cid=$course->id;}
 \local_ssi\local\learning::configure_new_grades($cid,(float)$d->pass);
 $item=grade_item::fetch(['courseid'=>$cid,'itemtype'=>'course']);if($item){$item->gradepass=(float)$d->pass;$item->update();}
 $tx->allow_commit();}catch(Throwable $e){$tx->rollback($e);}
 redirect(new moodle_url('/local/ssi/learning.php',['id'=>$cid]),'Đã tạo khóa học. Tiếp tục thêm nội dung và ghi danh.',null,\core\output\notification::NOTIFY_SUCCESS);
 }catch(invalid_parameter_exception $e){$error=$e->debuginfo??$e->getMessage();}}
echo $OUTPUT->header().'<main class="ssi-report-page"><section class="ssi-report-card"><h2>Tạo khóa học và đợt thực tập</h2><p>1. Tạo khóa học → 2. Thêm nội dung và cấu hình đánh giá → 3. Ghi danh người học → 4. Theo dõi kết quả.</p>';if($error){echo $OUTPUT->notification(s($error),'error');}$form->display();echo '</section></main>'.$OUTPUT->footer();
