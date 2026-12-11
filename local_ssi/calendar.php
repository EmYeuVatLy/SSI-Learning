<?php
require('../../config.php');require_once(__DIR__.'/locallib.php');require_once($CFG->dirroot.'/calendar/lib.php');
require_login();if(isguestuser()){throw new moodle_exception('noguest');}
$month=optional_param('month',substr(local_ssi_workdate(time()),0,7),PARAM_RAW_TRIMMED);if(!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/D',$month)){throw new invalid_parameter_exception('Tháng không hợp lệ.');}
$tz=new DateTimeZone('Asia/Ho_Chi_Minh');$start=new DateTimeImmutable($month.'-01',$tz);$end=$start->modify('+1 month');
$courses=enrol_get_my_courses('id,fullname');$courseids=array_keys($courses);$groups=[];foreach($courses as $c){$g=groups_get_user_groups($c->id,$USER->id);$groups=array_merge($groups,$g[0]??[]);}
$events=calendar_get_events($start->getTimestamp(),$end->getTimestamp()-1,[$USER->id],array_values(array_unique($groups)),array_merge([SITEID],$courseids),true,true);
$days=[];foreach($events as $e){$d=local_ssi_workdate($e->timestart);$days[$d][]=$e;}
$url=new moodle_url('/local/ssi/calendar.php',['month'=>$month]);$PAGE->set_url($url);$PAGE->set_context(context_system::instance());$PAGE->set_title('Lịch học SSI');$PAGE->set_heading('Lịch học và hạn công việc');$PAGE->requires->css('/local/ssi/feedback.css?v='.filemtime(__DIR__.'/feedback.css'));
echo $OUTPUT->header().'<main class="ssi-report-page"><div class="ssi-report-heading"><div><span class="ssi-kicker">LỊCH CỦA BẠN</span><h2>Lịch học và hạn nộp</h2><p>Lịch cá nhân, các khóa đã ghi danh và nhóm bạn tham gia. Bấm sự kiện để mở bài học hoặc nhật ký tương ứng.</p></div>'.html_writer::link(new moodle_url('/local/ssi/'),'Về SSI Training',['class'=>'btn btn-outline-secondary']).'</div><div class="ssi-actions">';
foreach([['← Tháng trước',$start->modify('-1 month')->format('Y-m')],['Tháng này',substr(local_ssi_workdate(time()),0,7)],['Tháng sau →',$end->format('Y-m')]] as [$label,$m]){echo html_writer::link(new moodle_url('/local/ssi/calendar.php',['month'=>$m]),$label,['class'=>'btn btn-outline-secondary']);}
echo html_writer::link(new moodle_url('/calendar/view.php',['view'=>'month','time'=>$start->getTimestamp()]),'Lịch Moodle & tạo sự kiện',['class'=>'btn btn-outline-secondary']).'</div><section class="ssi-report-card"><h3>Tháng '.s($start->format('m/Y')).'</h3><div class="ssi-month-grid">';foreach(['T2','T3','T4','T5','T6','T7','CN'] as $d){echo '<strong>'.$d.'</strong>';}
for($i=1;$i<(int)$start->format('N');$i++){echo '<div class="ssi-day blank"></div>';}
for($n=1;$n<=(int)$start->format('t');$n++){$d=$month.'-'.str_pad($n,2,'0',STR_PAD_LEFT);$list=$days[$d]??[];echo '<a class="ssi-day'.($d===local_ssi_workdate(time())?' today':'').'" href="#day-'.s($d).'"><strong>'.$n.'</strong>'.($list?'<span>'.count($list).' sự kiện</span>':'').'</a>';}
echo '</div></section><section class="ssi-report-card"><h3>Sự kiện trong tháng</h3>';
foreach($days as $date=>$list){echo '<section class="ssi-event-day" id="day-'.s($date).'"><h4>'.s((new DateTimeImmutable($date))->format('d/m/Y')).'</h4>';
foreach($list as $e){$target=new moodle_url('/calendar/view.php',['view'=>'day','time'=>$e->timestart]);
 if(($e->component??'')==='local_ssi' && preg_match('/mid=(\d+)/',$e->description??'',$matches)){$m=$DB->get_record('local_ssi_member',['id'=>(int)$matches[1],'userid'=>$USER->id]);if($m){$target=new moodle_url('/local/ssi/portal.php',['mid'=>$m->id,'tab'=>'journal']);}}
 elseif(!empty($e->modulename) && !empty($e->instance)){$cm=get_coursemodule_from_instance($e->modulename,$e->instance,$e->courseid);if($cm && get_fast_modinfo($e->courseid)->get_cm($cm->id)->uservisible){$target=new moodle_url('/mod/'.$e->modulename.'/view.php',['id'=>$cm->id]);}}
 echo '<article class="ssi-event-row"><span>'.local_ssi_hm($e->timestart).'</span><div><strong>'.s($e->name).'</strong><small>'.s(isset($courses[$e->courseid])?$courses[$e->courseid]->fullname:'Lịch cá nhân / lịch chung').'</small></div>'.html_writer::link($target,'Mở nội dung',['class'=>'btn btn-outline-secondary']).'</article>';}
 echo '</section>';}
if(!$events){echo '<p>Tháng này chưa có sự kiện trong phạm vi tài khoản của bạn. Hạn bài tập xuất hiện sau khi khóa học cấu hình ngày nộp; hạn nhật ký được tác vụ lịch SSI tạo mỗi ngày.</p>';}
echo '</section></main>'.$OUTPUT->footer();
