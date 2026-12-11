<?php
defined('MOODLE_INTERNAL') || die();

/** One report renderer for the admin clock tab and the standalone report. */
function local_ssi_workforce_view(bool $embedded=false): void {
    global $DB,$USER;
    require_capability('local/ssi:viewreports',context_system::instance());
    [$from,$to]=local_ssi_report_dates();
    if($embedded && !optional_param('from','',PARAM_RAW_TRIMMED) && !optional_param('to','',PARAM_RAW_TRIMMED)) {
        $from=$to=local_ssi_workdate(time());
    }
    $userid=optional_param('userid',0,PARAM_INT);
    $rows=local_ssi_work_records($from,$to,$userid);
    $reviewmap=local_ssi_clock_reviews(array_keys($rows));
    $confirmed=0;$pending=0;$rejected=0;
    foreach($rows as $day){$rs=$reviewmap[$day->id]??[];if(local_ssi_clock_verified($day,$rs)){$confirmed++;}elseif(in_array('rejected',[local_ssi_clock_review_state($day,'in',$rs),local_ssi_clock_review_state($day,'out',$rs)],true)){$rejected++;}elseif(!$day->legacy){$pending++;}}
    $path=$embedded?'/local/ssi/':'/local/ssi/workforce.php';
    $base=$embedded?['view'=>'clock','scope'=>'team']:[];
    $people=$DB->get_records_select('user','id>1 AND deleted=0',null,'lastname,firstname',
        'id,firstname,lastname,firstnamephonetic,lastnamephonetic,middlename,alternatename,email');
    echo '<section class="ssi-report-page ssi-workforce"><div class="ssi-report-heading"><div><span class="ssi-kicker">QUẢN TRỊ / CHẤM CÔNG</span><h2>Bảng công theo ngày</h2><p>Xem người khác theo ngày hoặc khoảng ngày. Giờ Việt Nam; giữ nguyên lịch ca tại lúc ghi nhận. Chỉ khi admin xác nhận cả vào và ra mới có thời lượng đã xác nhận.</p></div></div>';
    echo '<form method="get" class="ssi-filter ssi-workforce-filter" action="'.new moodle_url($path).'">';
    foreach($base as $key=>$value){echo '<input type="hidden" name="'.s($key).'" value="'.s($value).'">';}
    echo '<div><label for="from">Từ ngày</label><input type="date" id="from" name="from" value="'.s($from).'" class="form-control" required></div><div><label for="to">Đến ngày</label><input type="date" id="to" name="to" value="'.s($to).'" class="form-control" required></div><div><label for="userid">Người chấm công</label><select id="userid" name="userid" class="form-select"><option value="0">Tất cả mọi người</option>';
    foreach($people as $u){echo '<option value="'.$u->id.'"'.($userid==$u->id?' selected':'').'>'.s(fullname($u).' • '.$u->email).'</option>';}
    echo '</select></div><button class="btn btn-primary">Xem bảng công</button></form><div class="ssi-actions ssi-day-shortcuts">';
    foreach(['Hôm nay'=>0,'Hôm qua'=>1,'7 ngày gần nhất'=>6] as $label=>$days){
        $start=local_ssi_workdate(time()-$days*DAYSECS); $end=$days===1?$start:local_ssi_workdate(time());
        echo html_writer::link(new moodle_url($path,$base+['from'=>$start,'to'=>$end,'userid'=>$userid]),$label,['class'=>'btn btn-outline-secondary']);
    }
    if(is_siteadmin()){echo html_writer::link(new moodle_url('/local/ssi/clockadmin.php'),'Bổ sung giờ quên chấm công',['class'=>'btn btn-outline-secondary']);}
    echo '</div>';
    $open=count(array_filter($rows,fn($r)=>!$r->timeout));
    $count=count(array_unique(array_column($rows,'userid')));
    echo '<div class="ssi-metrics">';
    foreach([[count($rows),'Ngày đã ghi nhận'],[$count,'Người có ghi nhận'],[$pending,'Chờ admin xác nhận'],[$confirmed,'Đã xác nhận đủ'],[$rejected,'Có lượt bị từ chối'],[$open,'Chưa kết thúc ca']] as [$value,$label]){
        echo '<article><strong>'.$value.'</strong><span>'.$label.'</span></article>';
    }
    echo '</div>';
    $table=new html_table();
    $table->head=['Ngày','Người chấm công','Ca làm việc','Người học tự ghi nhận','Xác nhận admin','Thời lượng đã xác nhận'];
    foreach($rows as $r){
        $early=$r->timeout?(int)ceil(max(0,$r->shiftend-$r->timeout)/60):0;
        $rs=$reviewmap[$r->id]??[];$verified=local_ssi_clock_verified($r,$rs);
        $table->data[]=[s($r->workdate),s(fullname($r)).'<small class="d-block">'.s($r->email).'</small>',
            $r->legacy?'Chưa đặt lịch ca':local_ssi_hm($r->shiftstart).'–'.local_ssi_hm($r->shiftend),
            '<strong>'.local_ssi_hm($r->timein).' / '.($r->timeout?local_ssi_hm($r->timeout):'Đang trong ca').'</strong><small class="d-block">'.s(local_ssi_status($r)).'</small>'.
            (!$r->legacy && $early?'<small class="d-block">Về sớm '.$early.' phút</small>':'').
            ($r->timeout?'<small class="d-block">Thời lượng: '.s(local_ssi_format_duration(local_ssi_duration($r))).'</small>':''),
            local_ssi_clock_review_html($r,$rs,true).(is_siteadmin() && $r->userid!=$USER->id && !$r->legacy?'<p>'.html_writer::link(new moodle_url('/local/ssi/clockadmin.php',['userid'=>$r->userid,'date'=>$r->workdate]),'Sửa / xóa / chấm lại',['class'=>'ssi-review-link']).'</p>':''),$verified?local_ssi_format_duration($verified->timeout-$verified->timein).'<small class="d-block">'.s(local_ssi_status($verified)).' • về sớm '.(int)ceil(max(0,$r->shiftend-$verified->timeout)/60).' phút</small>':'Chưa xác nhận đủ'];
    }
    echo '<section class="ssi-report-card"><h3>'.s($from===$to?'Ngày '.$from:$from.' → '.$to).'</h3>';
    if($rows){echo '<div class="ssi-table-scroll" tabindex="0" aria-label="Bảng công, cuộn ngang khi cần">'.html_writer::table($table).'</div>';}
    else{echo '<div class="ssi-empty">Không có bản ghi theo bộ lọc này. Ngày chưa ghi nhận không tự được tính là vắng.</div>';}
    echo '</section><div class="ssi-actions">'.html_writer::link(new moodle_url('/local/ssi/report.php',['from'=>$from,'to'=>$to,'userid'=>$userid]),'Xuất CSV theo bộ lọc',['class'=>'btn btn-primary']);
    if(has_capability('moodle/site:config',context_system::instance())){
        echo html_writer::link(new moodle_url('/local/ssi/schedule.php'),'Đặt giờ ca & ngưỡng trễ',['class'=>'btn btn-outline-secondary']);
        echo html_writer::link(new moodle_url('/local/ssi/clockdemo.php'),'Thử chấm công',['class'=>'btn btn-outline-secondary']);
    }
    echo html_writer::link(new moodle_url('/local/ssi/portal.php',['tab'=>'clockrequests']),'Đối soát điều chỉnh công',['class'=>'btn btn-outline-secondary']).'</div><p class="ssi-note">Dữ liệu trước nâng cấp được gộp theo ngày để tra cứu; các phiên gốc vẫn được lưu và không đánh giá đi trễ/về sớm.</p></section>';
}
