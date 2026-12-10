<?php
defined('MOODLE_INTERNAL') || die();

/** Account-scoped SSI inbox, independent of the optional Moodle popup/email preferences. */
function local_ssi_notices_view(): void {
    global $DB,$USER,$OUTPUT;
    $page=max(0,optional_param('page',0,PARAM_INT));$size=25;
    $where=['component'=>'local_ssi','useridto'=>$USER->id];
    $count=$DB->count_records('notifications',$where);
    $rows=$DB->get_records('notifications',$where,'id DESC','*',$page*$size,$size);
    $url=new moodle_url('/local/ssi/',['view'=>'notifications']);
    echo '<section class="ssi-report-page"><div class="ssi-report-heading"><div><span class="ssi-kicker">TÀI KHOẢN / THÔNG BÁO</span><h2>Thông báo SSI</h2><p>Các cập nhật gửi riêng cho tài khoản của bạn. Thông báo chấm công cần được đối chiếu thực tế trước khi xác nhận.</p></div></div>';
    echo '<div class="ssi-actions">'.html_writer::link($url,'Làm mới',['class'=>'btn btn-outline-secondary']);
    if($count){echo '<form method="post" action="'.$url.'"><input type="hidden" name="sesskey" value="'.sesskey().'"><input type="hidden" name="notificationid" value="0"><button class="btn btn-outline-secondary">Đánh dấu tất cả đã đọc</button></form>';}
    echo html_writer::link(new moodle_url('/message/output/popup/notifications.php'),'Thông báo Moodle khác',['class'=>'btn btn-outline-secondary']).'</div><div class="ssi-inbox">';
    if(!$rows){echo '<div class="ssi-report-card">Chưa có thông báo SSI.</div>';}
    foreach($rows as $n){
        echo '<article class="ssi-report-card ssi-notice'.(!$n->timeread?' is-unread':'').'"><span class="ssi-kicker">'.(!$n->timeread?'CHƯA ĐỌC':'ĐÃ ĐỌC').'</span><h3>'.s($n->subject).'</h3><small>'.s(userdate($n->timecreated,'%d/%m/%Y %H:%M')).'</small><p>'.nl2br(s($n->fullmessage)).'</p><div class="ssi-actions">';
        // Only first-party SSI routes are actionable from this inbox.
        if($n->contexturl && str_starts_with($n->contexturl,(new moodle_url('/local/ssi/'))->out(false))){
            echo html_writer::link($n->contexturl,s($n->contexturlname?:'Mở chi tiết'),['class'=>'btn btn-primary']);
        }
        if(!$n->timeread){echo '<form method="post" action="'.$url.'"><input type="hidden" name="sesskey" value="'.sesskey().'"><input type="hidden" name="notificationid" value="'.$n->id.'"><button class="btn btn-outline-secondary">Đánh dấu đã đọc</button></form>';}
        echo '</div></article>';
    }
    echo '</div>'.$OUTPUT->paging_bar($count,$page,$size,$url).'</section>';
}
