<?php
require('../../config.php');require_once(__DIR__.'/locallib.php');require_login();
use local_ssi\local\{service as S,policy as P};
$mid=required_param('mid',PARAM_INT);$asof=optional_param('asof',P::today(),PARAM_RAW_TRIMMED);P::date($asof);if($asof>P::today()){throw new invalid_parameter_exception('Ngày xem không thuộc tương lai.');}
$m=S::member($mid,true);$s=S::summary($mid,$asof);if(!$s['known']){throw new invalid_parameter_exception('Chưa có hồ sơ tại ngày chọn.');}
header('Content-Type: text/csv; charset=utf-8');header('Cache-Control: private, no-store');header('X-Content-Type-Options: nosniff');header('Content-Disposition: attachment; filename="ssi-member-'.$mid.'-'.$asof.'.csv"');$f=fopen('php://output','w');fwrite($f,"\xEF\xBB\xBF");
$put=function(array $row)use($f){fputcsv($f,array_map(function($v){$v=(string)$v;return preg_match('/^[\s]*[=+@-]/u',$v)?"'".$v:$v;},$row),',','"','');};
$put(['Nhóm thông tin','Nội dung','Ngày','Trạng thái','Giá trị','Chi tiết / minh chứng']);
$config=S::decode(S::applicable($s['member'],max($asof,$s['member']->roadmapstart))->config);
$status=fn($value)=>\local_ssi\local\presentation::STATUS[$value]??$value;
$put(['Hồ sơ','Người học',$asof,$status($s['member']->status),fullname(core_user::get_user($m->userid)),'Mã hồ sơ #'.$mid]);
foreach(['internstart'=>'Bắt đầu thực tập','trainingstart'=>'Bắt đầu đào tạo','roadmapstart'=>'Bắt đầu lộ trình','enddate'=>'Ngày kết thúc'] as $key=>$label){$put(['Mốc tham gia',$label,$asof,'',$s['member']->$key,'']);}
$put(['Tổng quan','Giai đoạn theo lịch',$asof,'',$s['stage'][1]??'Chưa bắt đầu','Tuần '.max(0,$s['week'])]);
foreach(S::journals($mid,$asof) as $j){$score=S::decode($j->score);$data=S::decode($j->data);$put(['Nhật ký','KPI tuần',$j->period,$status($j->status),$score['score']??'',$data['summary']??'']);
 foreach($score['metrics']??[] as $key=>$metric){$put(['Chỉ tiêu KPI',$config['metrics'][$key]['label']??$key,$j->period,$status($j->status),$metric['raw']??'',
  'Đơn vị: '.($metric['unit']??'').'; mục tiêu '.($metric['operator']??'>=').' '.($metric['target']??'').'; '.($metric['ratio']===null?'Chưa đủ dữ liệu':'Tỷ lệ '.round($metric['ratio']*100,1).'%')]);}
 if(!empty($data['feedback'])){$put(['Phản hồi nhật ký','Ý kiến mentor',$j->period,$status($j->status),'',$data['feedback']]);}}
foreach(['check','attend','task','baseline','case','meeting'] as $entity){foreach(S::snapshot($mid,$entity,$asof) as $row){
 $data=(array)$row;$d=$data['occurred']??$data['asof']??$data['duedate']??$asof;if(is_numeric($d)){$d=P::today((int)$d);}
 if($entity==='check'){$put(['Checklist',$config['checklist'][$row->itemkey]['label']??$row->itemkey,$d,$status($row->status),'',$row->evidence]);}
 elseif($entity==='attend'){$put(['Đào tạo',$config['sessions'][$row->sessionkey]['label']??$row->sessionkey,$d,$status($row->status),'',$row->evidence]);}
 elseif($entity==='task'){$put(['Công việc',$row->title,$d,$status($row->status),'',$row->evidence??'']);}
 elseif($entity==='meeting'){$put(['Kèm cặp','Nội dung chia sẻ',$d,'','',$row->shared]);}
 elseif($entity==='case'){$put(['Hỗ trợ & xác minh',$row->reason,$d,$status($row->status),'',$row->evidence]);}
 else{foreach(S::decode($row->normalized) as $key=>$v){$put(['Hiện trạng',$config['metrics'][$key]['label']??$key,$d,'',$v['type']==='range'?$v['min'].'–'.$v['max']:($v['value']??''),($v['unit']??'').'; Nguồn: '.$row->source.'; '.$row->raw]);}}
}}
if($asof===P::today()){
 $days=$DB->get_records_select('local_ssi_daily','userid=:u AND workdate>=:start AND workdate<=:end',['u'=>$m->userid,'start'=>$s['member']->internstart,'end'=>$asof],'workdate');$reviews=local_ssi_clock_reviews(array_keys($days));
 foreach($days as $d){$verified=local_ssi_clock_verified($d,$reviews[$d->id]??[]);$put(['Chấm công','Giờ tự ghi nhận',$d->workdate,local_ssi_status($d),local_ssi_hm($d->timein).' / '.($d->timeout?local_ssi_hm($d->timeout):'Chưa ra ca'),'']);$put(['Chấm công đã đối chiếu','Giờ đã xác nhận',$d->workdate,$verified?local_ssi_status($verified):'Chưa xác nhận đủ',$verified?local_ssi_hm($verified->timein).' / '.local_ssi_hm($verified->timeout):'','']);}
 $cid=(int)$DB->get_field('local_ssi_batch','courseid',['id'=>$m->batchid]);if($cid){foreach(\local_ssi\local\learning::grade_rows(get_course($cid),$m->userid) as $g){$put(['Điểm Moodle',$g['name'],$asof,$g['state'],$g['grade']??'','Thang điểm '.$g['max'].'; '.$g['feedback']]);}}
}else{$put(['Phạm vi báo cáo','Dữ liệu lịch sử',$asof,'','','Hồ sơ thực tập chốt theo ngày chọn. Điểm Moodle và bảng công hiện tại chỉ xuất khi chọn hôm nay; các lần sửa/xóa công xem riêng trong lịch sử chấm công.']);}
$put(['Phạm vi báo cáo','Lịch sử',$asof,'','','Dữ liệu theo ngày báo cáo, không xuất ghi chú riêng của buổi kèm cặp. Lịch sử điểm Moodle xem trong sổ điểm khóa học.']);fclose($f);
