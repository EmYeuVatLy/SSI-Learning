<?php
require('../../config.php');require_once(__DIR__.'/locallib.php');
use local_ssi\local\{service as S,policy as P,learning as L};
require_once($CFG->libdir.'/formslib.php');
require_login();S::require_admin();$id=required_param('id',PARAM_INT);$course=get_course($id);$context=context_course::instance($id);require_capability('enrol/manual:enrol',$context);
$batch=$DB->get_record('local_ssi_batch',['courseid'=>$id]);$url=new moodle_url('/local/ssi/members.php',['id'=>$id]);$PAGE->set_url($url);$PAGE->set_course($course);$PAGE->set_context($context);$PAGE->set_title('Thêm thành viên · '.$course->fullname);$PAGE->set_heading('Thêm nhiều thành viên');$PAGE->requires->css('/local/ssi/feedback.css?v='.filemtime(__DIR__.'/feedback.css'));$PAGE->requires->js('/local/ssi/csvdrop.js');
$options=[];foreach($DB->get_records_select('user','id>1 AND deleted=0 AND suspended=0',null,'lastname,firstname') as $u){$options[$u->id]=fullname($u).' · '.$u->email;}
class ssi_members_form extends moodleform {
 protected function definition(){global $options;$m=$this->_form;$m->addElement('autocomplete','users','Tìm tên hoặc email, chọn nhiều người',$options,['multiple'=>true]);$m->setType('users',PARAM_INT);$m->addElement('html','<div class="ssi-csv-drop" data-target="id_emails" data-email-only="1"><label for="memberfile">Kéo thả / chọn tệp một cột email hoặc username</label><input id="memberfile" type="file" accept=".csv,.txt"><p role="status" aria-live="polite"></p></div>');$m->addElement('textarea','emails','Hoặc dán email / username (mỗi dòng một người)',['rows'=>6]);$m->setType('emails',PARAM_RAW_TRIMMED);$m->addElement('advcheckbox','confirm','Xác nhận','Ghi danh các tài khoản đã chọn vào khóa học');$this->add_action_buttons(true,'Ghi danh thành viên');}
}
require_once($CFG->libdir.'/formslib.php');
$form=new ssi_members_form($url);$error='';$result=null;
if($form->is_cancelled()){redirect(new moodle_url('/course/view.php',['id'=>$id]));}
if($d=$form->get_data()){require_sesskey();try{
 if(empty($d->confirm)){throw new invalid_parameter_exception('Cần xác nhận trước khi ghi danh.');}
 $selected=$d->users??[];$ids=array_map('intval',is_array($selected)?$selected:[$selected]);
 if(core_text::strlen($d->emails??'')>20000){throw new invalid_parameter_exception('Danh sách nhập quá dài. Tối đa 200 người mỗi lần.');}
 foreach(preg_split('/[\r\n,;]+/',trim($d->emails??''),-1,PREG_SPLIT_NO_EMPTY) as $value){$value=trim($value);$u=$DB->get_records_select('user','deleted=0 AND suspended=0 AND (username=:v OR email=:e)',['v'=>$value,'e'=>$value]);if(count($u)!==1){throw new invalid_parameter_exception('Không tìm thấy duy nhất một tài khoản: '.$value);}$ids[]=(int)reset($u)->id;}
 $ids=array_values(array_unique($ids));if(!$ids || count($ids)>200){throw new invalid_parameter_exception('Chọn từ 1 đến 200 tài khoản đã tạo trước.');}
 foreach($ids as $uid){S::active_user($uid);if($uid<=1 || is_siteadmin($uid)){throw new invalid_parameter_exception('Không ghi danh guest hoặc site admin như người học.');}}
 $tx=$DB->start_delegated_transaction();try{$added=0;$skipped=0;
 foreach($ids as $uid){if(is_enrolled($context,$uid,'',true)){$skipped++;continue;}
  if($batch){$existing=$DB->get_record('local_ssi_member',['batchid'=>$batch->id,'userid'=>$uid]);S::save_member(($existing?array_merge((array)$existing,['status'=>'active']):[])+['batchid'=>$batch->id,'userid'=>$uid,'internstart'=>$batch->trainingstart,'trainingstart'=>$batch->trainingstart,'roadmapstart'=>$batch->trainingstart,'enddate'=>$batch->enddate,'status'=>'active']);}
  else{$plugin=enrol_get_plugin('manual');$instance=$DB->get_record('enrol',['courseid'=>$id,'enrol'=>'manual']);if(!$instance){$iid=$plugin->add_instance($course,['customint4'=>0]);$instance=$DB->get_record('enrol',['id'=>$iid]);}$plugin->enrol_user($instance,$uid,$DB->get_field('role','id',['shortname'=>'student']));}$added++;}
 $tx->allow_commit();$result='Đã ghi danh '.$added.' người; bỏ qua '.$skipped.' người đã được ghi danh.';}catch(Throwable $e){$tx->rollback($e);}
 }catch(invalid_parameter_exception $e){$error=$e->debuginfo??$e->getMessage();}}
echo $OUTPUT->header().'<main class="ssi-report-page"><section class="ssi-report-card"><h2>'.s($course->fullname).'</h2><p>Chỉ ghi danh tài khoản đã được admin tạo. Tìm kiếm và chọn nhiều người, hoặc nhập email/username. Toàn bộ danh sách được kiểm tra trước khi lưu; không sửa mốc tham gia của người đã có hồ sơ.</p>';
if($error){echo $OUTPUT->notification(s($error),'error');}if($result){echo $OUTPUT->notification($result,'success');}$form->display();if($batch){echo html_writer::link(new moodle_url('/local/ssi/import.php',['bid'=>$batch->id]),'Nhập CSV có ngày tham gia riêng cho từng người',['class'=>'btn btn-outline-secondary']);}echo html_writer::link(new moodle_url('/user/index.php',['id'=>$id]),'Xem danh sách thành viên',['class'=>'btn btn-outline-secondary']).'</section></main>'.$OUTPUT->footer();
