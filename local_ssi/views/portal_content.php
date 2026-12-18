<?php
defined('MOODLE_INTERNAL') || die();
use local_ssi\local\{service as S,policy as P,presentation as V};
require_once(__DIR__.'/../dashboardlib.php');
$focus=optional_param('focus','',PARAM_ALPHA);
if ($tab==='clockrequests') {
    echo '<h1>Đối soát chấm công</h1>'.V::note('Đề nghị không sửa dữ liệu gốc cho tới khi được quản trị duyệt. Quản trị không được tự duyệt yêu cầu của mình.');
    echo V::link('Đề nghị điều chỉnh',['form'=>'correction'],'ssi-cta');
    $requests=$DB->get_records('local_ssi_correction',S::admin()?null:['userid'=>$USER->id],'id DESC','*',0,100); $rows=[];
    foreach($requests as $r) {
        $rows[]=[s(fullname(core_user::get_user($r->userid))),s(P::today($r->proposedin)),s(local_ssi_hm($r->proposedin).'–'.local_ssi_hm($r->proposedout)),
            V::prose($r->reason),V::badge($r->status),V::prose($r->response),S::admin()&&$r->status==='pending'&&$r->userid!=$USER->id?
                V::link('Đối soát',['tab'=>'clockrequests','form'=>'reviewclock','request'=>$r->id],'ssi-cta secondary'):'—'];
    }
    echo V::table(['Người đề nghị','Ngày','Giờ đề nghị','Lý do','Trạng thái','Quyết định','Thao tác'],$rows); return;
}
if (!$batch) {
    echo '<div class="ssi-portal-heading"><div><span class="ssi-kicker">HỌC TẬP • THỰC HÀNH • KÈM CẶP</span><h1>Không gian thực tập của bạn</h1><p class="ssi-muted">Theo dõi đào tạo, công việc và kết quả thực hành trong từng đợt.</p></div>';
    if(S::admin()) { echo '<div class="ssi-portal-actions">'.V::link('Tạo đợt thực tập',['form'=>'batch'],'ssi-cta').V::link('Cấu hình chương trình',['form'=>'policy'],'ssi-cta secondary').'</div>'; }
    echo '</div><div class="ssi-portal-grid">';
    $batches=S::batches();
    foreach($batches as $b) {
        $my=$DB->get_record('local_ssi_member',['batchid'=>$b->id,'userid'=>$USER->id,'status'=>'active']);
        $params=S::role($b->id)==='learner'&&$my?['mid'=>$my->id]:['bid'=>$b->id];
        echo '<article class="ssi-portal-card"><span class="ssi-kicker">'.s($b->code).'</span><h2>'.s($b->name).'</h2>'.V::badge($b->status).V::note('Đào tạo từ '.$b->trainingstart.' • Kết thúc '.$b->enddate).V::link('Mở không gian',$params,'ssi-cta secondary').'</article>';
    }
    echo '</div>';
    if(!$batches) { echo '<div class="ssi-empty"><h2>Bạn chưa được phân vào đợt thực tập</h2><p>Quản trị cần tạo đợt và thêm tài khoản của bạn. Các khóa học Moodle đang được giao vẫn có thể truy cập từ mục Học tập.</p></div>'; }
    echo '<section class="ssi-portal-card"><h2>Ba kết quả được theo dõi riêng</h2><p>Học tập sử dụng bài tập, bài kiểm tra và tiêu chí hoàn thành của Moodle. Tham gia đào tạo được mentor xác nhận theo buổi. Thực hành được theo dõi bằng nhật ký tuần, checklist, KPI và công việc kèm cặp.</p>'.V::link('Xem yêu cầu điều chỉnh công',['tab'=>'clockrequests'],'ssi-cta secondary').'</section>'; return;
}
echo '<div class="ssi-portal-heading"><div><span class="ssi-kicker">'.s($batch->code).' • '.s(['admin'=>'Quản trị','mentor'=>'Mentor','manager'=>'Quản lý tổng hợp','learner'=>'Người học'][$role]).'</span><h1>'.s($member?fullname(core_user::get_user($member->userid)):$batch->name).'</h1>';
echo V::note($member?'Hồ sơ #'.$mid.' • '.$batch->name.' • '.(V::STATUS[$member->status]??$member->status):'Báo cáo trong phạm vi đợt được phân công.').'</div><div class="ssi-portal-actions">';
if(!empty($batch->courseid)){echo html_writer::link(new moodle_url('/course/view.php',['id'=>$batch->courseid]),'Vào khóa học',['class'=>'ssi-cta']).html_writer::link(new moodle_url('/local/ssi/learning.php',['id'=>$batch->courseid]),'Điểm & hoàn thành',['class'=>'ssi-cta secondary']);}
if (S::admin()) { echo V::link('Sửa đợt',['bid'=>$bid,'form'=>'batch'],'ssi-cta secondary').V::link('Thêm thành viên',['bid'=>$bid,'form'=>'member'],'ssi-cta').(!empty($batch->courseid)?html_writer::link(new moodle_url('/local/ssi/members.php',['id'=>$batch->courseid]),'Thêm nhiều người',['class'=>'ssi-cta secondary']):'').V::link('Phân công mentor',['bid'=>$bid,'form'=>'scope'],'ssi-cta secondary'); }
if ($member) { echo V::link('Về đợt',['bid'=>$bid],'ssi-cta secondary');if($mentor){echo html_writer::link(new moodle_url('/local/ssi/memberexport.php',['mid'=>$mid,'asof'=>$asof]),'Xuất hồ sơ cá nhân',['class'=>'ssi-cta secondary']);} }
echo '</div></div>';
echo '<form class="ssi-filterbar" method="get"><input type="hidden" name="bid" value="'.$bid.'"><input type="hidden" name="mid" value="'.$mid.'"><input type="hidden" name="tab" value="'.s($tab).'"><div><label for="asof">Ngày báo cáo (Việt Nam)</label><input id="asof" type="date" name="asof" max="'.P::today().'" value="'.s($asof).'"></div><button class="ssi-cta secondary" type="submit">Xem báo cáo</button>'.V::link('Hôm nay',$base,'ssi-cta secondary').'</form>';
if(!$member) {
    $stages=S::decode(S::program($batch->programid)->config)['stages'];
    echo '<form method="get" class="ssi-filterbar"><input type="hidden" name="bid" value="'.$bid.'"><input type="hidden" name="asof" value="'.s($asof).'"><div><label for="stage">Giai đoạn theo lịch</label><select name="stage" id="stage"><option value="">Tất cả giai đoạn</option>';
    foreach($stages as $st) { echo '<option value="'.s($st[0]).'"'.($stagefilter===$st[0]?' selected':'').'>'.s($st[1]).'</option>'; }
    echo '</select></div><button class="ssi-cta secondary">Lọc giai đoạn</button></form>';
}
if($asof!==P::today()) { echo '<div class="ssi-banner">Đang xem lịch sử theo dữ liệu đã được ghi nhận đến cuối ngày '.s($asof).'. Các cập nhật thực hiện sau ngày này không được đưa vào báo cáo. Chức năng cập nhật chỉ mở ở hôm nay.</div>'; }
if (!$member) {
    if ($role==='learner') {
        foreach(S::members($bid) as $m) { echo V::link('Mở hồ sơ của tôi',['mid'=>$m->id],'ssi-cta'); }
        return;
    }
    $a=S::aggregate($bid,$asof,$stagefilter);
    echo local_ssi_batch_dashboard($batch,$asof,$a,$stagefilter);
    if($role==='manager') { echo V::note('Vai trò quản lý chỉ được xem tổng hợp. Muốn xem hồ sơ và duyệt báo cáo cần được phân công thêm vai trò mentor.'); return; }
    if($tab!=='overview') { echo V::note('Chọn người học trong danh sách dưới đây để mở '.(['training'=>'Đào tạo','roadmap'=>'Lộ trình','journal'=>'Nhật ký & KPI','checklist'=>'Checklist','mentoring'=>'Kèm cặp','baseline'=>'Hiện trạng','history'=>'Lịch sử'][$tab]??'hồ sơ').'.'); }
    echo '<details class="ssi-portal-card ssi-queue" id="ssi-queue"'.($focus?' open':'').'><summary>Hồ sơ & hàng đợi xử lý — bấm để xem danh sách</summary>';
    $rows=[];
    foreach(S::members($bid) as $m) {
        $s=S::summary($m->id,$asof); if(!$s['known']) { continue; }
        if($stagefilter!=='' && ($s['stage'][0]??'notstarted')!==$stagefilter) { continue; }
        if(!local_ssi_focus_matches($s,$focus)){continue;}
        $m=$s['member'];
        $rows[]=[V::link(fullname(core_user::get_user($m->userid)),['mid'=>$m->id,'asof'=>$asof,'tab'=>$tab]),V::badge($m->status),s($s['stage'][1]??'Chưa bắt đầu'),
            $s['waiting'], $s['late']?'Trễ báo cáo':'—', $s['missingclasses'], $s['overdue'],V::badge($s['score']['status']??'missing'),$s['verified'],
            $asof===P::today()&&S::admin()?V::link('Sửa hồ sơ',['bid'=>$bid,'form'=>'member','editmember'=>$m->id]):'—'];
    }
    echo V::note('Các thẻ tổng hợp tính hồ sơ đang tham gia. Bảng chi tiết và CSV giữ cả hồ sơ tạm dừng/kết thúc để quản trị đối soát.').V::table(['Người học','Tham gia','Giai đoạn theo lịch','Chờ duyệt','Nhật ký','Thiếu buổi','Việc quá hạn','KPI báo cáo gần nhất','Ghi nhận đã xác minh','Quản trị'],$rows).'</details>';
    echo '<div class="ssi-linklist">'.html_writer::link(new moodle_url('/local/ssi/export.php',['bid'=>$bid,'asof'=>$asof,'stage'=>$stagefilter]),'Xuất báo cáo CSV',['class'=>'ssi-cta secondary']);
    if(S::admin()) { echo V::link('Phiên bản chương trình',['bid'=>$bid,'form'=>'policy'],'ssi-cta secondary').html_writer::link(new moodle_url('/local/ssi/import.php',['bid'=>$bid]),'Nhập thành viên CSV',['class'=>'ssi-cta secondary']); }
    echo '</div>';
    if(S::admin()) {
        $scopes=[];
        foreach($DB->get_records('local_ssi_scope',['batchid'=>$bid]) as $s) { $scopes[]=[s(fullname(core_user::get_user($s->userid))),s($s->role)]; }
        echo V::table(['Người phụ trách','Vai trò được gán'],$scopes,'Chưa có mentor hoặc quản lý được phân công.');
    }
    return;
}
$s=S::summary($mid,$asof);
if(!$s['known']) { echo '<div class="ssi-empty">'.s($s['reason']).'</div>'; return; }
$historicalmember=$s['member'];
$pastconfig=S::decode(S::applicable($historicalmember,max($asof,$historicalmember->roadmapstart))->config);
echo '<nav class="ssi-portal-tabs" aria-label="Các mục hồ sơ">';
foreach($tabs as $key=>$label) { echo html_writer::link(V::url(['mid'=>$mid,'tab'=>$key,'asof'=>$asof]),s($label),['aria-current'=>$tab===$key?'page':'false']); }
echo '</nav>';
$editable=$asof===P::today();
$self=$member->userid==$USER->id;
if($tab==='overview') {
    if($s['verified']) { echo '<div class="ssi-banner">Có '.$s['verified'].' ghi nhận vi phạm được mentor xác nhận. Mở mục Kèm cặp để đối chiếu lý do và minh chứng. KPI được theo dõi riêng.</div>'; }
    echo '<div class="ssi-portal-metrics ssi-compact-metrics">'.V::card('Tuần lộ trình',max(0,$s['week']),$s['stage'][1]??'Chưa bắt đầu')
        .V::card('Buổi đã tham gia',$s['attended'].'/'.$s['sessions'],'Không phải dữ liệu chấm công')
        .V::card('KPI nhật ký gần nhất',isset($s['score']['score'])?round($s['score']['score'],1).'%':'Chưa đủ dữ liệu',($s['latest']->status??'')==='approved'?'Đã được mentor duyệt':'Tạm tính • chờ mentor duyệt')
        .V::card('Công việc quá hạn',$s['overdue'])
        .V::card('Thời gian còn lại',$s['expired']?'Đã hết hạn':$s['remaining'].' ngày')
        .V::card('Nhật ký chờ duyệt',$s['waiting']).'</div>';
    echo local_ssi_kpi_line([$mid],$asof);
    echo '<div class="ssi-portal-grid"><section class="ssi-portal-card"><h2>Việc cần làm</h2>';
    if($s['missingclasses']) { echo '<p>Cần đối soát hoặc bổ sung <strong>'.$s['missingclasses'].'</strong> buổi đào tạo.</p>'; }
    if($s['late']) { echo '<p>Nhật ký đã đạt ngưỡng trễ '.(int)$pastconfig['lateweeks'].' tuần. Đây là nhắc nhở cần hỗ trợ, chưa phải vi phạm đã xác nhận.</p>'; }
    echo V::link('Mở nhật ký',['mid'=>$mid,'tab'=>'journal'],'ssi-cta').'<div class="ssi-linklist">'.V::link('Xem công việc',['mid'=>$mid,'tab'=>'mentoring']).V::link('Checklist',['mid'=>$mid,'tab'=>'checklist']).V::link('Lịch đào tạo',['mid'=>$mid,'tab'=>'training']).'</div></section>';
    echo '<section class="ssi-portal-card"><h2>Các mốc tham gia</h2>'.V::prose('Bắt đầu thực tập: '.$historicalmember->internstart."\nBắt đầu đào tạo: ".$historicalmember->trainingstart."\nBắt đầu lộ trình: ".$historicalmember->roadmapstart."\nKết thúc: ".$historicalmember->enddate).V::note('Giai đoạn theo lịch chỉ cho biết vị trí thời gian; không tự chứng minh đạt checklist hoặc KPI.').'</section></div>';
    echo '<section class="ssi-portal-card"><h2>Công việc và hạn gần nhất</h2>';
    $tasks=S::snapshot($mid,'task',$asof); uasort($tasks,fn($a,$b)=>strcmp($a->duedate,$b->duedate)); $rows=[];
    foreach(array_slice($tasks,0,5) as $t) { $rows[]=[s($t->title),s($t->duedate),V::badge($t->status)]; }
    echo V::table(['Công việc','Hạn','Trạng thái'],$rows).'</section>';
}
if($tab==='roadmap') {
    echo '<h2>Lộ trình thực hành</h2>'.V::note('Giai đoạn theo lịch, giai đoạn của nhật ký và kết quả đã được xác nhận là ba thông tin khác nhau.').'<ol class="ssi-roadmap">';
    foreach($pastconfig['stages'] as $st) {
        echo '<li class="'.(($s['stage'][0]??'')===$st[0]?'current':'').'"><span class="ssi-kicker">Tuần '.$st[2].($st[3]>=5200?'+':'–'.$st[3]).'</span><strong>'.s($st[1]).'</strong><small>'.(($s['stage'][0]??'')===$st[0]?'Đang ở giai đoạn này theo lịch':'Kết quả thực hành xem trong nhật ký & checklist').'</small></li>';
    }
    echo '</ol><details><summary>Quy tắc thử nghiệm cần chủ nhiệm xác nhận</summary><ul>';
    foreach($pastconfig['assumptions'] as $assumption) { echo '<li>'.s($assumption).'</li>'; }
    echo '</ul></details>';
}
if($tab==='journal') {
    echo '<div class="ssi-portal-heading"><div><h2>Nhật ký tuần & KPI</h2>'.V::note('Kỳ lịch từ thứ Hai đến Chủ nhật; hạn tham chiếu '.$pastconfig['journalhour'].':00 Chủ nhật (Việt Nam). Tuần lộ trình gắn theo ngày cuối kỳ. Tuần đầu có thể không trọn vẹn.').'</div>';
    if($editable&&$self) { echo V::link('Viết nhật ký tuần này',['mid'=>$mid,'tab'=>'journal','form'=>'journal'],'ssi-cta'); }
    echo '</div>';
    $journals=S::journals($mid,$asof); $rows=[];
    foreach($journals as $j) {
        $score=S::decode($j->score); $data=S::decode($j->data);
        $reportstages=S::decode(S::program($j->programid)->config)['stages']; $reportstage=$j->stagekey;
        foreach($reportstages as $st) { if($st[0]===$j->stagekey) { $reportstage=$st[1]; break; } }
        $action=$editable?V::link($self?(in_array($j->status,['draft','changes'])?'Chỉnh sửa':'Xem báo cáo'):'Xem / duyệt',['mid'=>$mid,'tab'=>'journal','form'=>'journal','period'=>$j->period],'ssi-cta secondary'):'';
        $rows[]=[s($j->period),s('Tuần '.$j->weeknum.' • '.$reportstage),V::badge($j->status),
            V::badge($score['status']).'<br>'.($score['score']===null?'—':s(round($score['score'],2).'%')),s('v'.$score['policy']['version'].' • lần sửa '.$j->revision),$action];
        $opened=optional_param('form','',PARAM_ALPHA)==='journal' && $period===$j->period;
        echo '<details class="ssi-portal-card"'.($opened?' open':'').'><summary>Kỳ '.s($j->period).' • '.s(V::STATUS[$j->status]).'</summary>';
        if($opened && $self && in_array($j->status,['submitted','approved'])) { echo '<div class="ssi-banner">Báo cáo đã gửi và được khóa chỉnh sửa. Chờ mentor phản hồi hoặc mở lại có lý do trước khi thay đổi.</div>'; }
        echo V::prose($data['summary']).V::prose($data['evidence']);
        if(!empty($data['feedback'])) { echo '<h3>Mentor phản hồi</h3>'.V::prose($data['feedback']); }
        echo V::journal_score($score).'</details>';
    }
    echo V::table(['Kỳ đầu tuần','Giai đoạn báo cáo','Quy trình','KPI','Quy tắc & phiên bản','Thao tác'],$rows,'Chưa có nhật ký. Số video bằng 0 vẫn có thể gửi một nhật ký hợp lệ.');
    if($editable&&$self) {
        echo '<form method="get" class="ssi-filterbar"><input type="hidden" name="mid" value="'.$mid.'"><input type="hidden" name="form" value="journal"><input type="hidden" name="tab" value="journal"><div><label for="period">Bổ sung kỳ cũ (thứ Hai)</label><input type="date" name="period" id="period" max="'.P::monday(P::today()).'" required></div><button class="ssi-cta secondary">Mở kỳ báo cáo</button></form>';
    }
    echo '<h3>Lịch sử các kỳ</h3><ul class="ssi-timeline">';
    $periodmap=[]; foreach($journals as $j) { $periodmap[$j->period]=$j; }
    $start=P::timestamp(P::monday($historicalmember->roadmapstart));
    for($i=0;$i<30;$i++) {
        $d=P::today($start+$i*7*DAYSECS); $j=$periodmap[$d]??null;
        $status=$d>$asof?'Tương lai':($j?(V::STATUS[$j->status]??$j->status):($d===P::monday($asof)?'Đang diễn ra':'Chưa gửi'));
        echo '<li><strong>'.s($d).'</strong>'.s($status).'</li>';
    }
    echo '</ul>';
}
if($tab==='checklist') {
    $checks=S::snapshot($mid,'check',$asof); $bykey=[]; foreach($checks as $c) { $bykey[$c->itemkey]=$c; }
    echo '<section class="ssi-portal-card"><h2>Checklist thực hành</h2>'.V::note('Minh chứng do người học gửi; mentor xác nhận riêng. Không tự động thực hiện tương tác mạng xã hội.');
    foreach($pastconfig['checklist'] as $key=>$item) {
        $c=$bykey[$key]??null;
        echo '<div class="ssi-check-row"><div><strong>'.s($item['label']).'</strong>'.V::note('Hạn tuần '.$item['dueweek'].' • '.($item['group']==='channel'?'Xây kênh':'Thực hành')).V::badge($c->status??'draft');
        if($c) { echo V::prose($c->evidence); } echo '</div>';
        if($editable && (($self&&($c->status??'')!=='confirmed')||($mentor&&in_array($c->status??'',['submitted','confirmed'])))) { echo V::link($self?'Cập nhật minh chứng':(($c->status??'')==='confirmed'?'Mở lại':'Xác nhận'),['mid'=>$mid,'tab'=>'checklist','form'=>'check','item'=>$key],'ssi-cta secondary'); }
        echo '</div>';
    }
    echo '</section>';
}
if($tab==='training') {
    echo '<div class="ssi-portal-heading"><h2>Chương trình đào tạo</h2>';
    if($mentor&&$editable) { echo V::link('Xác nhận / học bù',['mid'=>$mid,'tab'=>'training','form'=>'attendance'],'ssi-cta'); }
    echo '</div>'.V::note('Kết quả tham gia do mentor xác nhận; học liệu, bài tập và điểm vẫn được quản lý bởi Moodle. Tuần 6 dành cho học bù/kèm cặp.');
    $attendance=S::snapshot($mid,'attend',$asof); $bykey=[]; foreach($attendance as $a) { $bykey[$a->sessionkey]=$a; } $rows=[];
    foreach($pastconfig['sessions'] as $key=>$session) {
        $date=P::today(P::timestamp($historicalmember->trainingstart)+(($session['week']-1)*7+$session['day'])*DAYSECS);
        $a=$bykey[$key]??null; $link='Chưa gắn học liệu';
        if(!empty($session['cmid'])) {
            $cm=get_coursemodule_from_id(null,$session['cmid']);
            if($cm && has_capability('moodle/course:view',context_course::instance($cm->course))) { $link=html_writer::link(new moodle_url('/mod/'.$cm->modname.'/view.php',['id'=>$cm->id]),'Mở hoạt động Moodle'); }
        } elseif(!empty($session['courseid']) && has_capability('moodle/course:view',context_course::instance($session['courseid']))) {
            $link=html_writer::link(new moodle_url('/course/view.php',['id'=>$session['courseid']]),'Mở khóa học');
        }
        $rows[]=[s($session['label']),s('Tuần '.$session['week']),s($date),$a?V::badge($a->status):($date>$asof?'Chưa đến lịch':'Chưa xác nhận'),$a?s($a->evidence):'—',$link];
    }
    echo V::table(['Buổi','Tuần','Lịch dự kiến','Tham gia','Ghi chú / minh chứng','Học liệu'],$rows);
}
if($tab==='mentoring') {
    echo '<div class="ssi-portal-heading"><h2>Kèm cặp & việc tiếp theo</h2><div class="ssi-portal-actions">';
    if($mentor&&$editable) { echo V::link('Ghi buổi kèm cặp',['mid'=>$mid,'tab'=>$tab,'form'=>'meeting'],'ssi-cta secondary').V::link('Giao công việc',['mid'=>$mid,'tab'=>$tab,'form'=>'task'],'ssi-cta').V::link('Ghi nhận hỗ trợ / xác minh',['mid'=>$mid,'tab'=>$tab,'form'=>'concern'],'ssi-cta secondary'); }
    echo '</div></div>'; $rows=[];
    foreach(S::snapshot($mid,'task',$asof) as $t) {
        $canupdate=$self?in_array($t->status,['todo','doing','changes']):($mentor&&in_array($t->status,['submitted','done']));
        $rows[]=[s($t->title),s($t->duedate).($t->duedate<$asof&&$t->status!=='done'?'<br>Quá hạn':''),V::badge($t->status),V::prose($t->evidence),
            $editable&&$canupdate?V::link('Cập nhật',['mid'=>$mid,'tab'=>$tab,'form'=>'taskupdate','task'=>$t->id],'ssi-cta secondary'):s($t->status==='submitted'?'Chờ mentor xác nhận':($t->status==='done'?'Đã xác nhận':'Chờ người học gửi'))];
    }
    echo V::table(['Công việc','Hạn','Trạng thái','Kết quả / phản hồi','Thao tác'],$rows);
    echo '<h3 class="mt-4">Ghi nhận hỗ trợ & xác minh</h3>';
    $cases=[];
    foreach(S::snapshot($mid,'case',$asof) as $c) { $cases[]=[V::badge($c->status),V::prose($c->reason),V::prose($c->evidence),$c->verifiedby?s(fullname(core_user::get_user($c->verifiedby))):'Chưa phải xác nhận vi phạm']; }
    echo V::table(['Phân loại','Lý do','Minh chứng','Người xác nhận'],$cases,'Chưa có ghi nhận hỗ trợ hoặc vi phạm đã xác nhận.');
    echo '<h3 class="mt-4">Các buổi kèm cặp</h3>';
    foreach(S::snapshot($mid,'meeting',$asof) as $meeting) {
        echo '<article class="ssi-portal-card"><strong>'.s(P::today($meeting->occurred)).' • '.s(fullname(core_user::get_user($meeting->mentorid))).'</strong>'.V::prose($meeting->shared);
        if(S::admin()||$meeting->mentorid==$USER->id) {
            $private=$DB->get_field('local_ssi_meeting','private',['id'=>$meeting->id]);
            if($private) { echo '<details><summary>Ghi chú riêng • chỉ tác giả và quản trị</summary>'.V::prose($private).'</details>'; }
        }
        echo '</article>';
    }
}
if($tab==='baseline') {
    echo '<div class="ssi-portal-heading"><h2>Hiện trạng ban đầu</h2>';
    if($mentor&&$editable) { echo V::link('Ghi hiện trạng có nguồn',['mid'=>$mid,'tab'=>$tab,'form'=>'baseline'],'ssi-cta'); }
    echo '</div>'.V::note('Ghi lại mốc ban đầu trước khi thực tập: ví dụ số người theo dõi, kênh đã có hoặc kinh nghiệm hiện tại. Mỗi lần cập nhật giữ riêng ngày và nguồn. Số liệu nền dùng để so sánh sự thay đổi, không cộng vào KPI tuần.');
    $rows=S::snapshot($mid,'baseline',$asof);
    if(!$rows) { echo '<div class="ssi-empty">Chưa ghi nhận mốc ban đầu. Người hướng dẫn hoặc admin nhập chỉ tiêu, giá trị và nguồn ở nút Ghi hiện trạng có nguồn; người học được xem các mốc đã ghi.</div>'; }
    foreach($rows as $r) {
        if($r->asof>$asof) { continue; }
        $values=[];
        foreach(S::decode($r->normalized) as $key=>$v) { $values[]=[s($pastconfig['metrics'][$key]['label']??$key),s($v['type']==='range'?$v['min'].'–'.$v['max']:($v['value']??'')),s($v['unit'])]; }
        echo '<article class="ssi-portal-card"><h3>'.s($r->asof).' • '.s($r->source).'</h3>'.V::prose($r->raw).V::table(['Chỉ tiêu','Giá trị ghi nhận','Đơn vị'],$values).'</article>';
    }
}
if($tab==='history') {
    echo '<h2>Lịch sử thay đổi</h2>'.V::note('Dữ liệu có thể truy nguyên theo người thực hiện và thời điểm. Ghi chú riêng của mentor không xuất hiện trong lịch sử chia sẻ.');
    $rows=[];
    $entities=['member'=>'Hồ sơ tham gia','journal'=>'Nhật ký & KPI','check'=>'Checklist','meeting'=>'Kèm cặp','task'=>'Công việc','baseline'=>'Hiện trạng','attend'=>'Đào tạo','case'=>'Hỗ trợ & xác minh'];
    $actions=['create'=>'Tạo mới','update'=>'Cập nhật','save'=>'Lưu nháp','submit'=>'Gửi duyệt','approve'=>'Duyệt','approved'=>'Đã duyệt','changes'=>'Yêu cầu sửa','reopen'=>'Mở lại','confirmed'=>'Xác nhận','enrol'=>'Ghi danh'];
    foreach($DB->get_records_select('local_ssi_audit','memberid=:m AND timecreated<=:cutoff',
            ['m'=>$mid,'cutoff'=>P::timestamp($asof,'23:59')+59],'timecreated DESC,id DESC','*',0,200) as $a) {
        $payload=S::decode($a->payload);$before=$payload['before']??[];$after=$payload['after']??[];$changes=[];
        $labels=['status'=>'Trạng thái','period'=>'Tuần báo cáo','evidence'=>'Minh chứng','shared'=>'Nội dung trao đổi','title'=>'Công việc','duedate'=>'Hạn xử lý','reason'=>'Lý do','source'=>'Nguồn dữ liệu','asof'=>'Ngày ghi nhận','internstart'=>'Bắt đầu thực tập','trainingstart'=>'Bắt đầu đào tạo','roadmapstart'=>'Bắt đầu lộ trình','enddate'=>'Kết thúc'];
        foreach($labels as $key=>$label){if(array_key_exists($key,$after) && ($before[$key]??null)!==$after[$key]){$format=fn($v)=>s($key==='status'?(V::STATUS[$v]??$v):(string)$v);$changes[]=[$label,$format($before[$key]??'—'),$format($after[$key])];}}
        if(isset($after['data'])){$detail=S::decode($after['data']);foreach(['summary'=>'Tổng kết','feedback'=>'Phản hồi','evidence'=>'Minh chứng'] as $key=>$label){if(!empty($detail[$key])){$changes[]=[$label,'',s($detail[$key])];}}}
        $actor=$a->actorid?core_user::get_user($a->actorid):null;
        $rows[]=[s(userdate($a->timecreated,'%d/%m/%Y %H:%M:%S','Asia/Ho_Chi_Minh')),s($actor?fullname($actor):'Tài khoản đã ẩn'),s($entities[$a->entity]??'Cập nhật hồ sơ'),s($actions[$a->action]??$a->action),
            '<details><summary>Xem nội dung thay đổi</summary>'.V::table(['Nội dung','Trước','Sau'],$changes,'Đã ghi nhận thao tác; các kết quả chi tiết được lưu tại mục tương ứng.').'</details>'];
    }
    echo V::table(['Thời điểm (VN)','Người thực hiện','Đối tượng','Thao tác','Chi tiết'],$rows);
}
