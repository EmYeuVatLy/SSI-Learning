<?php
require('../../config.php');
require_once(__DIR__ . '/locallib.php');
require_once($CFG->libdir . '/completionlib.php');
require_login();
if (isguestuser()) { throw new moodle_exception('noguest'); }
$context = context_system::instance();
$view = optional_param('view', 'home', PARAM_ALPHA);
if (!in_array($view, ['home', 'courses', 'clock', 'manage', 'notifications'], true)) { $view = 'home'; }
$manage = has_capability('moodle/user:create', $context) && has_capability('moodle/course:create', $context);
$reports = has_capability('local/ssi:viewreports', $context);
$clockscope=optional_param('scope',$reports?'team':'mine',PARAM_ALPHA);
if(!in_array($clockscope,['team','mine'],true)){$clockscope='mine';}
if($view==='clock' && $clockscope==='team'){require_capability('local/ssi:viewreports',$context);}
if ($view === 'manage' && !$manage && !$reports) { throw new required_capability_exception($context, 'local/ssi:viewreports', 'nopermissions', ''); }
$url = new moodle_url('/local/ssi/', ['view' => $view]);
$PAGE->set_url($url);
$PAGE->set_context($context);
$PAGE->set_pagelayout('standard');
$PAGE->set_title('SSI Training');
$PAGE->set_heading('SSI Training');
$PAGE->requires->css('/local/ssi/styles.css');
$PAGE->requires->css('/local/ssi/clarity.css');
$PAGE->requires->css('/local/ssi/feedback.css?v='.filemtime(__DIR__.'/feedback.css'));
$PAGE->requires->js('/local/ssi/notifications.js');

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $view==='notifications') {
    require_sesskey();
    local_ssi_read_clock_notice(required_param('notificationid',PARAM_INT));
    redirect(new moodle_url('/local/ssi/',['view'=>'notifications']));
}
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    require_sesskey();
    require_capability('local/ssi:clock', $context);
    $action = required_param('clockaction', PARAM_ALPHA);
    if (!in_array($action, ['in', 'out'], true)) { throw new invalid_parameter_exception('Invalid action'); }
    $changed = local_ssi_clock($USER->id, $action);
    redirect(new moodle_url('/local/ssi/', ['view' => 'clock','scope'=>'mine']), $changed ? 'Đã ghi nhận giờ chấm công. Đang chờ admin đối chiếu và xác nhận.' : 'Ngày này đã được ghi nhận hoặc bạn cần kết thúc ca đang mở.', null, $changed ? \core\output\notification::NOTIFY_SUCCESS : \core\output\notification::NOTIFY_WARNING);
}
$courses = enrol_get_my_courses('summary,enablecompletion', 'fullname ASC');
$q = optional_param('q', '', PARAM_TEXT);
$allcourses = $courses;
if ($q !== '') { $courses = array_filter($courses, fn($c) => core_text::strpos(core_text::strtolower($c->fullname), core_text::strtolower($q)) !== false); }
$open = $DB->get_record('local_ssi_daily', ['userid' => $USER->id, 'timeout' => 0]);
$today = $DB->get_record('local_ssi_daily', ['userid'=>$USER->id,'workdate'=>local_ssi_workdate(time())]);
$unread = $DB->count_records_select('notifications', 'component=:component AND useridto=:uid AND timeread IS NULL', ['component'=>'local_ssi','uid'=>$USER->id]);
$progressmap=[]; $completionmap=[]; $completed=0; $totalprogress=0; $activities=[];
foreach($allcourses as $course) {
    $p=\core_completion\progress::get_course_progress_percentage($course,$USER->id);
    $progressmap[$course->id]=$p===null?null:(int)round($p);
    $totalprogress+=$p??0;
    $completion=new completion_info($course);
    $completionmap[$course->id]=$completion->is_enabled() && $completion->is_course_complete($USER->id);
    if ($completionmap[$course->id]) { $completed++; }
    if($view==='home') {
        foreach(get_fast_modinfo($course,$USER->id)->get_cms() as $cm) {
            if($cm->uservisible && in_array($cm->modname,['assign','quiz'],true)) {
                $activities[]=['name'=>$cm->name,'course'=>$course->fullname,'type'=>$cm->modname,'url'=>$cm->url];
            }
        }
    }
}
$average=count($allcourses)?(int)round($totalprogress/count($allcourses)):0;
$titles=['home'=>'Tổng quan học tập','courses'=>'Khóa học của tôi','clock'=>($clockscope==='team'?'Bảng công mọi người':'Chấm công cá nhân'),'manage'=>'Quản trị & báo cáo','notifications'=>'Thông báo SSI'];
echo $OUTPUT->header();
echo '<div class="ssi-app"><aside class="ssi-sidebar"><a class="ssi-brand" href="'.$CFG->wwwroot.'/local/ssi/"><img src="assets/ssi-official-logo.png" alt="SSI"><span>Training</span></a><span class="ssi-nav-label">KHÔNG GIAN CỦA BẠN</span><nav class="ssi-nav" aria-label="SSI Training">';
foreach (['home'=>['Tổng quan','home'], 'courses'=>['Khóa học của tôi','book'], 'clock'=>['Chấm công','clock']] as $key=>[$title,$icon]) {
    echo html_writer::link(new moodle_url('/local/ssi/', ['view'=>$key]), local_ssi_icon($icon).'<span>'.$title.'</span>', ['class'=>$view===$key?'active':'','aria-current'=>$view===$key?'page':'false']);
}
echo html_writer::link(new moodle_url('/calendar/view.php'),local_ssi_icon('calendar').'<span>Lịch học</span>');
echo html_writer::link(new moodle_url('/local/ssi/portal.php'),local_ssi_icon('chart').'<span>Thực tập & học việc</span>');
echo html_writer::link(new moodle_url('/grade/report/overview/index.php'),local_ssi_icon('chart').'<span>Kết quả học tập</span>');
if ($manage || $reports) { echo html_writer::link(new moodle_url('/local/ssi/', ['view'=>'manage']),local_ssi_icon('settings').'<span>Quản trị & báo cáo</span>', ['class'=>$view==='manage'?'active':'']); }
echo html_writer::link(new moodle_url('/login/logout.php',['sesskey'=>sesskey()]),local_ssi_icon('user').'<span>Đăng xuất</span>');
echo '</nav><div class="ssi-sidebar-bottom"><div class="ssi-support">'.local_ssi_icon('help').'<strong>Cần hỗ trợ học tập?</strong><p>Trao đổi với người đào tạo trong diễn đàn của khóa học.</p>'.html_writer::link(new moodle_url('/local/ssi/',['view'=>'courses']),'Xem khóa học').'</div>'.html_writer::link(new moodle_url('/user/profile.php'),'<span class="ssi-avatar">'.s(core_text::substr($USER->firstname,0,1)).'</span><span>'.s(fullname($USER)).'<small>Hồ sơ cá nhân</small></span>',['class'=>'ssi-profile']).'</div></aside><div class="ssi-workspace"><header class="ssi-topbar"><div><span class="ssi-breadcrumb">Không gian nhân viên /</span><strong>'.$titles[$view].'</strong></div><div class="ssi-topbar-right">'.html_writer::link(new moodle_url('/local/ssi/',['view'=>'notifications']),local_ssi_icon('bell').'<span class="ssi-notification-count" role="status" aria-live="polite"'.(!$unread?' hidden':'').'>'.($unread>99?'99+':$unread).'</span>',['aria-label'=>'Thông báo: '.$unread.' chưa đọc','class'=>'ssi-notification','data-count-url'=>(new moodle_url('/local/ssi/noticecount.php',['sesskey'=>sesskey()]))->out(false)]).html_writer::link(new moodle_url('/calendar/view.php'),local_ssi_icon('calendar').'<span>'.userdate(time(),'%d/%m/%Y').'</span>').html_writer::link(new moodle_url('/user/profile.php'),'<span class="ssi-avatar">'.s(core_text::substr($USER->firstname,0,1)).'</span>',['aria-label'=>'Hồ sơ cá nhân']).'</div></header><div class="ssi-content">';

if($view==='notifications'){require_once(__DIR__.'/notices_view.php');local_ssi_notices_view();}

if ($view === 'home') {
    echo '<div class="ssi-activity-panel"><h2>Thực tập & học việc</h2><p>Lộ trình, nhật ký tuần, KPI và phản hồi mentor.</p>'.html_writer::link(new moodle_url('/local/ssi/portal.php'),'Mở không gian thực tập',['class'=>'ssi-button']).'</div>';
    echo '<div class="ssi-welcome"><div><h1>Chào '.s($USER->firstname).', sẵn sàng học điều mới?</h1><p>Các khóa học, tiến độ và hoạt động của bạn ở cùng một nơi.</p></div></div>';
    echo '<section class="ssi-hero"><div class="ssi-hero-copy"><span class="ssi-eyebrow">PHÁT TRIỂN CÙNG SSI</span><h2>Đầu tư vào tri thức.<br>Kiến tạo tương lai.</h2><p>Nâng cao chuyên môn theo lộ trình được giao.</p>' . html_writer::link(new moodle_url('/local/ssi/', ['view'=>'courses']), 'Khám phá khóa học', ['class'=>'ssi-button ssi-button-white']) . '</div><img src="assets/ssi-official-hero.png" alt="Trụ sở SSI"></section>';
    echo '<div class="ssi-stats"><article><span class="ssi-stat-icon rose">'.local_ssi_icon('book').'</span><div><strong>'.count($allcourses).'</strong><span>Khóa học được giao</span></div></article><article><span class="ssi-stat-icon green">'.local_ssi_icon('check').'</span><div><strong>'.$completed.'</strong><span>Khóa học đã hoàn thành</span></div></article><article><span class="ssi-stat-icon blue">'.local_ssi_icon('chart').'</span><div><strong>'.$average.'<small>%</small></strong><span>Tiến độ trung bình</span></div></article><article><span class="ssi-stat-icon amber">'.local_ssi_icon('clock').'</span><div><strong class="ssi-shift-label">'.($open?'Đang trong ca':($today?'Đã kết thúc ca':'Chưa vào ca')).'</strong><span>Chấm công hôm nay</span></div></article></div>';
}
if ($view === 'home' || $view === 'courses') {
    echo '<div class="ssi-section-title"><div><h2>Khóa học của tôi <span class="ssi-count">'.count($allcourses).'</span></h2><p>Tiếp tục hành trình học tập theo lộ trình của bạn.</p></div><form method="get" class="ssi-search"><input type="hidden" name="view" value="courses"><label class="accesshide" for="ssi-search">Tìm khóa học</label>'.local_ssi_icon('search').'<input id="ssi-search" name="q" value="'.s($q).'" placeholder="Tìm tên khóa học…"><button type="submit">Tìm</button></form></div><div class="ssi-grid">';
    foreach ($courses as $c) {
        $progress=$progressmap[$c->id];
        $art=str_contains($c->idnumber??'', 'security')?'security':(str_contains($c->idnumber??'', 'market')?'market':'onboarding');
        // Course ids remain stable in the pilot; use readable names for fallback art.
        if(str_contains(core_text::strtolower($c->fullname),'an toàn')) { $art='security'; }
        if(str_contains(core_text::strtolower($c->fullname),'thị trường')) { $art='market'; }
        $cover = local_ssi_course_cover($c) ?? new moodle_url('/local/ssi/assets/course-'.$art.'.svg');
        echo '<article class="ssi-card"><a class="ssi-course-art art-'.$art.'" href="'.new moodle_url('/course/view.php',['id'=>$c->id]).'" aria-label="'.s($c->fullname).'"><img src="'.$cover.'" alt=""><span class="ssi-art-brand">SSI <small>TRAINING</small></span></a><div class="ssi-card-body"><div class="ssi-card-meta"><span class="ssi-tag">Đào tạo nội bộ</span><span class="ssi-course-state">'.($completionmap[$c->id]?'Đã hoàn thành khóa':($progress===null?'Chưa bật theo dõi':($progress>=100?'Hoàn tất hoạt động':($progress>0?'Đang học':'Chưa bắt đầu')))).'</span></div><h3>'.html_writer::link(new moodle_url('/course/view.php',['id'=>$c->id]),s($c->fullname)).'</h3>';
        if ($progress !== null) { echo '<label>Tiến độ hoạt động: '.$progress.'%<progress max="100" value="'.$progress.'">'.$progress.'%</progress></label>'; }
        echo '<div class="ssi-card-footer">'.local_ssi_icon('book').'<span>Học theo chủ đề</span>'.html_writer::link(new moodle_url('/course/view.php',['id'=>$c->id]),$progress>0?'Tiếp tục học':'Vào học', ['class'=>'ssi-course-link']).'</div></div></article>';
    }
    if (!$courses) { echo '<p>Chưa có khóa học phù hợp. HR sẽ gán khóa học vào tài khoản của bạn.</p>'; }
    echo '</div>';
    echo '<p class="ssi-note">'.html_writer::link(new moodle_url('/course/index.php'), 'Xem danh mục khóa học').' · '.html_writer::link(new moodle_url('/my/'), 'Mốc thời gian và hạn nộp').'</p>';
    if($view==='home' && $activities) {
        echo '<section class="ssi-activity-panel"><div class="ssi-section-title"><div><h2>Bài tập & kiểm tra</h2><p>Các hoạt động trong khóa học bạn được giao.</p></div>'.html_writer::link(new moodle_url('/my/'),'Xem mốc thời gian',['class'=>'ssi-text-link']).'</div>';
        foreach(array_slice($activities,0,3) as $activity) { echo '<a class="ssi-activity-row" href="'.$activity['url'].'"><span class="ssi-stat-icon '.($activity['type']==='quiz'?'blue':'rose').'">'.local_ssi_icon($activity['type']==='quiz'?'check':'book').'</span><span><strong>'.s($activity['name']).'</strong><small>'.s($activity['course']).'</small></span><span class="ssi-activity-type">'.($activity['type']==='quiz'?'Trắc nghiệm':'Bài tập').'</span></a>'; }
        echo '</section>';
    }
}
if ($view === 'clock') {
    if($reports){
        echo '<nav class="ssi-clock-tabs" aria-label="Phạm vi chấm công">'.html_writer::link(new moodle_url('/local/ssi/',['view'=>'clock','scope'=>'team']),'Bảng công mọi người',['class'=>$clockscope==='team'?'active':'']).html_writer::link(new moodle_url('/local/ssi/',['view'=>'clock','scope'=>'mine']),'Chấm công của tôi',['class'=>$clockscope==='mine'?'active':'']).'</nav>';
    }
    if($clockscope==='team'){require_once(__DIR__.'/workforce_view.php');local_ssi_workforce_view(true);}else{
        echo '<p>'.html_writer::link(new moodle_url('/local/ssi/portal.php',['tab'=>'clockrequests']),'Đề nghị điều chỉnh & đối soát công').'</p>';
        require_capability('local/ssi:clock', $context);
        $shift=local_ssi_shift(time());
        echo '<section class="ssi-panel ssi-clock-panel"><span class="ssi-kicker">CHẤM CÔNG / '.s(local_ssi_workdate(time())).'</span><h2>Ca làm việc hôm nay</h2><p>Giờ Việt Nam · Ghi nhận theo đồng hồ máy chủ, một lần vào ca mỗi ngày.</p><div class="ssi-shift-times"><div><span>Giờ vào ca</span><strong>'.local_ssi_hm($shift->start).'</strong></div><div><span>Giờ tan ca</span><strong>'.local_ssi_hm($shift->end).'</strong></div><div><span>Tính trễ sau</span><strong>'.local_ssi_hm($shift->latefrom).'</strong></div></div>';
        if ($open) {
            echo '<p><strong>Đang trong ca ngày '.s($open->workdate).' từ '.local_ssi_hm($open->timein).'</strong> · '.local_ssi_status($open).'</p>';
        } else if ($today) {
            echo '<p class="ssi-success" id="ssi-clock-state">Đã kết thúc ca hôm nay lúc '.local_ssi_hm($today->timeout).'. Bạn có thể vào ca mới từ ngày tiếp theo.'.($today->legacy?' Bản ghi hôm nay được tổng hợp từ lịch sử trước nâng cấp.':'').'</p>';
        } else { echo '<p>Bạn chưa vào ca hôm nay.</p>'; }
        if ($open || !$today) {
            echo '<form method="post"><input type="hidden" name="sesskey" value="'.sesskey().'"><input type="hidden" name="clockaction" value="'.($open?'out':'in').'"><button class="ssi-button" type="submit">'.($open?'Kết thúc ca':'Bắt đầu ca').'</button></form>';
        } else {
            echo '<button class="ssi-button ssi-clock-locked" type="button" disabled aria-describedby="ssi-clock-state">Đã chấm công hôm nay</button>';
        }
        $currentday=$open?:$today;
        if($currentday){$currentreviews=local_ssi_clock_reviews([$currentday->id])[$currentday->id]??[];echo '<div class="ssi-personal-review"><h3>Xác nhận của admin</h3>'.local_ssi_clock_review_html($currentday,$currentreviews).'</div>';}
        if (has_capability('moodle/site:config', $context)) {
            echo '<div class="ssi-clock-admin-actions">'.html_writer::link(new moodle_url('/local/ssi/schedule.php'),'Đặt giờ ca & ngưỡng trễ',['class'=>'ssi-button ssi-button-secondary']).html_writer::link(new moodle_url('/local/ssi/clockdemo.php'),'Thử chấm công',['class'=>'ssi-button ssi-button-secondary']).'</div>';
        }
        echo '<p class="ssi-note">Admin nhận thông báo khi bạn vào ca. Số phút trễ tính sau ngưỡng trên; lịch sử giữ nguyên lịch ca tại lúc ghi nhận. HR đối soát dữ liệu trước khi duyệt công.</p></section>';
        $rows=$DB->get_records('local_ssi_daily',['userid'=>$USER->id],'workdate DESC','*',0,60);
        $reviewmap=local_ssi_clock_reviews(array_keys($rows));
        $table=new html_table(); $table->head=['Ngày','Giờ ca','Giờ tự ghi nhận','Tình trạng tự ghi nhận','Về sớm','Thời lượng tự ghi nhận','Xác nhận admin','Thời lượng đã xác nhận'];
        foreach($rows as $r) {
            $rs=$reviewmap[$r->id]??[];$verified=local_ssi_clock_verified($r,$rs);
            $early=$r->timeout&&!$r->legacy?(int)ceil(max(0,$r->shiftend-$r->timeout)/60):0;
            $table->data[]=[s($r->workdate),($r->legacy?'Chưa đặt lịch ca':local_ssi_hm($r->shiftstart).'–'.local_ssi_hm($r->shiftend)),local_ssi_hm($r->timein).' / '.($r->timeout?local_ssi_hm($r->timeout):'Đang trong ca'),local_ssi_status($r),$early?$early.' phút':'—',$r->timeout?format_time(local_ssi_duration($r)):'—',local_ssi_clock_review_html($r,$rs),$verified?format_time($verified->timeout-$verified->timein):'Chưa xác nhận đủ'];
        }
        echo '<h2>60 ngày ghi nhận gần nhất</h2><div class="ssi-table">'.html_writer::table($table).'</div><p class="ssi-note">Dữ liệu trước nâng cấp được gộp theo ngày và không đánh giá đi trễ; các phiên gốc vẫn được lưu.</p>';
    }
}
if ($view === 'manage') {
    echo '<h2>Quản trị đào tạo SSI</h2><div class="ssi-grid">';
    $links = $manage ? [
        ['/admin/user.php','Nhân viên','Tìm kiếm, cập nhật và khóa tài khoản'],
        ['/user/editadvanced.php?id=-1','Tạo tài khoản','Cấp tài khoản trước cho nhân viên'],
        ['/admin/tool/uploaduser/index.php','Import nhân viên CSV','Tạo tài khoản và gán nhóm hàng loạt'],
        ['/cohort/index.php','Nhóm nhân viên','Quản lý nhóm theo phòng ban và đợt thực tập'],
        ['/course/management.php','Quản lý khóa học','Tạo khóa, tài liệu, bài tập và bài kiểm tra'],
        ['/reportbuilder/index.php','Báo cáo Moodle','Báo cáo và xuất dữ liệu theo quyền'],
    ] : [];
    foreach($links as [$path,$title,$description]) { echo '<article class="ssi-panel"><h3>'.s($title).'</h3><p>'.s($description).'</p>'.html_writer::link(new moodle_url($path),'Mở quản lý',['class'=>'ssi-button']).'</article>'; }
    echo '</div><h2>Báo cáo chấm công</h2><p>Nhân viên ghi nhận; HR đối soát. Thời gian hiển thị theo múi giờ trang.</p>'.html_writer::link(new moodle_url('/local/ssi/workforce.php'),'Bảng công theo ngày',['class'=>'ssi-button']).' '.(has_capability('moodle/site:config',$context)?html_writer::link(new moodle_url('/local/ssi/schedule.php'),'Đặt giờ ca & ngưỡng trễ',['class'=>'ssi-button ssi-button-secondary']):'');
    echo '<h2 class="mt-4">Quản lý theo khóa học</h2><div class="ssi-grid">';
    foreach(get_courses('all','fullname ASC','c.id,c.fullname,c.visible') as $c) {
        if($c->id==SITEID || !has_capability('moodle/course:viewparticipants',context_course::instance($c->id))) { continue; }
        echo '<article class="ssi-panel"><h3>'.s($c->fullname).'</h3><p>'.
            html_writer::link(new moodle_url('/user/index.php',['id'=>$c->id]),'Thành viên & ghi danh').' · '.
            html_writer::link(new moodle_url('/grade/report/grader/index.php',['id'=>$c->id]),'Sổ điểm').' · '.
            html_writer::link(new moodle_url('/report/progress/index.php',['course'=>$c->id]),'Tiến độ').'</p>'.
            html_writer::link(new moodle_url('/course/view.php',['id'=>$c->id]),'Mở khóa học',['class'=>'ssi-button']).' '.html_writer::link(new moodle_url('/local/ssi/course.php',['id'=>$c->id]),'Dashboard đợt',['class'=>'ssi-button']).' '.(has_capability('moodle/course:update',context_course::instance($c->id))?html_writer::link(new moodle_url('/course/edit.php',['id'=>$c->id]),'Sửa tên & ảnh',['class'=>'ssi-text-link']):'').'</article>';
    }
    echo '</div>';
}
echo '<footer class="ssi-footer"><span>© '.date('Y').' SSI Training</span></footer></div></div></div>' . $OUTPUT->footer();
