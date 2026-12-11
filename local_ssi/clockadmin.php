<?php
require('../../config.php');require_once(__DIR__.'/locallib.php');require_once(__DIR__.'/clockadminlib.php');
require_login();local_ssi_clock_review_admin();
$uid=optional_param('userid',0,PARAM_INT);$date=optional_param('date',local_ssi_workdate(time()),PARAM_RAW_TRIMMED);\local_ssi\local\policy::date($date);
$url=new moodle_url('/local/ssi/clockadmin.php',['userid'=>$uid,'date'=>$date]);
$PAGE->set_url($url);$PAGE->set_context(context_system::instance());$PAGE->set_title('Điều chỉnh công · SSI Training');$PAGE->set_heading('Điều chỉnh chấm công');
$PAGE->requires->css('/local/ssi/feedback.css?v='.filemtime(__DIR__.'/feedback.css'));
$people=[0=>'Chọn nhân sự'];foreach($DB->get_records_select('user','id>1 AND id<>:me AND deleted=0 AND suspended=0',['me'=>$USER->id],'lastname,firstname') as $u){$people[$u->id]=fullname($u).' · '.$u->email;}
$day=$uid?$DB->get_record('local_ssi_daily',['userid'=>$uid,'workdate'=>$date]):null;
$archiveoptions=[0=>'Chọn bản đã xóa để khôi phục'];if($uid){foreach($DB->get_records('local_ssi_clockarchive',['userid'=>$uid,'workdate'=>$date,'action'=>'delete','restoredid'=>0],'id DESC') as $a){$saved=json_decode($a->payload);$archiveoptions[$a->id]='#'.$a->id.' · '.local_ssi_hm($saved->timein).' · '.$a->reason;}}
$form=new \local_ssi\form\internship($url,['kind'=>'clockadmin','fields'=>['userid'=>['Nhân sự','select',$people],'date'=>['Ngày công','date'],
 'operation'=>['Thao tác','select',['save'=>'Thêm / sửa giờ trực tiếp','delete'=>'Xóa bản ghi để chấm công lại (có thể khôi phục)','restore'=>'Khôi phục bản ghi đã xóa']],
 'timein'=>['Giờ vào (giờ Việt Nam)','time'],'timeout'=>['Ngày giờ ra (giờ Việt Nam, để trống nếu đang trong ca)','datetime'],
 'archiveid'=>['Bản đã xóa cần khôi phục','select',$archiveoptions],'fingerprint'=>['Phiên dữ liệu','hidden'],'reason'=>['Căn cứ điều chỉnh','textarea']],
 'optional'=>['timein','timeout','archiveid'],'hint'=>'Chọn nhân sự và ngày rồi bấm Xem bản ghi trước khi sửa. Bản khai sau sửa cần được xác nhận vào/ra lại.','submit'=>'Lưu điều chỉnh']);
$form->set_data(['userid'=>$uid,'date'=>$date,'fingerprint'=>local_ssi_admin_clock_hash($day?:null),'timein'=>$day?local_ssi_hm($day->timein):'',
 'timeout'=>$day&&$day->timeout?(new DateTimeImmutable('@'.$day->timeout))->setTimezone(new DateTimeZone('Asia/Ho_Chi_Minh'))->format('Y-m-d\TH:i:s'):'']);
if($form->is_cancelled()){redirect(new moodle_url('/local/ssi/',['view'=>'clock','scope'=>'team']));}
$error='';if($d=$form->get_data()){require_sesskey();try{
 if((int)$d->userid!==$uid || $d->date!==$date){throw new invalid_parameter_exception('Bấm Xem bản ghi để nạp đúng nhân sự và ngày trước khi lưu.');}
 local_ssi_admin_clock_change($uid,$date,$d->operation,$d->timein??'',$d->timeout??'',$d->reason,$d->fingerprint,(int)($d->archiveid??0));redirect($url,'Đã lưu điều chỉnh và bản lịch sử.',null,\core\output\notification::NOTIFY_SUCCESS);
 }catch(invalid_parameter_exception $e){$error=$e->debuginfo??$e->getMessage();}}
echo $OUTPUT->header().'<main class="ssi-report-page">'.html_writer::link(new moodle_url('/local/ssi/',['view'=>'clock','scope'=>'team']),'← Bảng công',['class'=>'btn btn-outline-secondary']).'<section class="ssi-report-card"><h2>Điều chỉnh giờ và mở lại chấm công</h2><p>Admin nhập bổ sung khi nhân sự quên chấm công, sửa giờ, hoặc xóa có lưu bản gốc để nhân sự bấm lại. Việc xác nhận đúng giờ/đi trễ thực hiện ở mục Xác nhận vào.</p><form class="ssi-filter" method="get"><label for="pickuser">Nhân sự</label><select name="userid" id="pickuser" class="form-select">';
foreach($people as $id=>$name){echo '<option value="'.$id.'"'.($id==$uid?' selected':'').'>'.s($name).'</option>';}
echo '</select><label for="pickdate">Ngày công</label><input type="date" name="date" id="pickdate" value="'.s($date).'"><button class="btn btn-secondary">Xem bản ghi</button></form>';
if($error){echo $OUTPUT->notification(s($error),'error');}if($uid){$form->display();}echo '</section>';
$history=$uid?$DB->get_records('local_ssi_clockarchive',['userid'=>$uid,'workdate'=>$date],'id DESC'):[];
echo '<section class="ssi-report-card"><h3>Bản gốc và lịch sử thao tác</h3>';
foreach($history as $a){$old=json_decode($a->payload);echo '<details><summary>#'.$a->id.' · '.s($a->action).' · '.s(userdate($a->timecreated,'%d/%m/%Y %H:%M')).'</summary><p>Giờ gốc '.local_ssi_hm($old->timein).' / '.($old->timeout?local_ssi_hm($old->timeout):'Chưa ra ca').'</p><p>'.s($a->reason).'</p><small>Người thao tác: '.s($a->actorid?fullname(core_user::get_user($a->actorid)):'Tài khoản đã ẩn').($a->restoredid?' · Đã khôi phục #'.$a->restoredid:'').'</small></details>';}
if(!$history){echo '<p>Chưa có lần sửa hoặc xóa được lưu.</p>';}echo '</section></main>'.$OUTPUT->footer();
