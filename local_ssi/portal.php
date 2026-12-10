<?php
require('../../config.php');
require_once(__DIR__.'/locallib.php');
require_login();
if (isguestuser()) { throw new moodle_exception('noguest'); }
use local_ssi\local\{service as S,policy as P,presentation as V};
$context=context_system::instance();
$mid=optional_param('mid',0,PARAM_INT); $bid=optional_param('bid',0,PARAM_INT);
$tab=optional_param('tab','overview',PARAM_ALPHA); $formkind=optional_param('form','',PARAM_ALPHA);
$stagefilter=optional_param('stage','',PARAM_ALPHANUMEXT);
$asof=optional_param('asof',P::today(),PARAM_RAW_TRIMMED); P::date($asof);
if ($asof>P::today()) { throw new invalid_parameter_exception('Ngày xem báo cáo không thuộc tương lai.'); }
$tabs=['overview'=>'Tổng quan','training'=>'Đào tạo','roadmap'=>'Lộ trình','journal'=>'Nhật ký & KPI',
    'checklist'=>'Checklist','mentoring'=>'Kèm cặp','baseline'=>'Hiện trạng','history'=>'Lịch sử'];
if (!isset($tabs[$tab]) && $tab!=='clockrequests') { $tab='overview'; }
$member=$mid?S::member($mid):null;
if ($member) { $bid=$member->batchid; }
$batch=$bid?S::batch($bid):null;
$role=$batch?S::role($bid):(S::admin()?'admin':'learner');
$mentor=in_array($role,['admin','mentor']);
$base=['bid'=>$bid,'mid'=>$mid,'tab'=>$tab];
$PAGE->set_url(V::url($base)); $PAGE->set_context($context); $PAGE->set_pagelayout('standard');
$PAGE->set_title('Thực tập & học việc | SSI Training'); $PAGE->set_heading('SSI Training');
$PAGE->requires->css('/local/ssi/styles.css'); $PAGE->requires->css('/local/ssi/portal.css?v='.filemtime(__DIR__.'/portal.css'));
$PAGE->navbar->add('SSI Training',new moodle_url('/local/ssi/'));
$PAGE->navbar->add('Thực tập & học việc',V::url());
if ($member) { $PAGE->navbar->add(fullname(core_user::get_user($member->userid))); }
$config=$member?S::decode(S::applicable($member,max(P::today(),$member->roadmapstart))->config):null;
$fields=[]; $optional=[]; $defaults=[]; $hint=''; $submit='Lưu thay đổi';
$row=null; $period=optional_param('period',P::monday(P::today()),PARAM_RAW_TRIMMED);
if ($formkind) {
    if ($asof!==P::today()) { throw new invalid_parameter_exception('Chuyển về hôm nay để cập nhật dữ liệu.'); }
    switch ($formkind) {
        case 'batch':
            S::require_admin(); $program=S::program();
            $programs=[]; foreach ($DB->get_records('local_ssi_program',null,'code,version') as $p) { $programs[$p->id]=$p->name.' • v'.$p->version.' • '.$p->effective; }
            $fields=['code'=>['Mã đợt (không trùng)','text'],'name'=>['Tên đợt','text'],'programid'=>['Chương trình','select',$programs],
                'trainingstart'=>['Ngày đào tạo chung','date'],'enddate'=>['Ngày kết thúc','date'],'status'=>['Trạng thái','select',['active'=>'Đang mở','closed'=>'Đã đóng']]];
            $defaults=$batch?(array)$batch:['code'=>'K-'.date('Ym').'-A','name'=>'Đợt '.date('m/Y'),'programid'=>$program->id]; break;
        case 'member':
        case 'scope':
            S::require_admin(); if (!$batch) { throw new invalid_parameter_exception('Chọn đợt trước.'); }
            $users=[]; foreach ($DB->get_records_select('user','deleted=0 AND suspended=0 AND id>1',null,'lastname,firstname','id,firstname,lastname,email') as $u) { $users[$u->id]=fullname($u).' • '.$u->email.' • ID '.$u->id; }
            $fields=['userid'=>['Tài khoản Moodle','select',$users]];
            if ($formkind==='member') {
                $fields+=['internstart'=>['Ngày bắt đầu thực tập','date'],'trainingstart'=>['Ngày bắt đầu đào tạo cá nhân','date'],
                    'roadmapstart'=>['Ngày bắt đầu lộ trình','date'],'enddate'=>['Ngày kết thúc','date'],
                    'status'=>['Trạng thái tham gia','select',array_intersect_key(V::STATUS,array_flip(['active','paused','completed','withdrawn']))]];
                $defaults=['internstart'=>$batch->trainingstart,'trainingstart'=>$batch->trainingstart,'roadmapstart'=>$batch->trainingstart,'enddate'=>$batch->enddate];
                $edit=optional_param('editmember',0,PARAM_INT);
                if ($edit) { $editrow=S::member($edit,true); if ($editrow->batchid!=$bid) { throw new invalid_parameter_exception('Sai đợt.'); } $defaults=(array)$editrow; }
                $hint='Chọn cùng tài khoản trong đợt để cập nhật. Chuyển đợt: kết thúc hồ sơ cũ, tạo hồ sơ ở đợt mới; giữ nguyên lịch sử.';
            } else {
                $fields+=['role'=>['Vai trò trong đợt','select',['mentor'=>'Mentor • xem và duyệt hồ sơ','manager'=>'Quản lý • chỉ xem tổng hợp']],
                    'operation'=>['Thao tác','select',['assign'=>'Gán quyền','remove'=>'Thu hồi quyền']]];
            } break;
        case 'policy':
            S::require_admin(); $p=S::program($batch?$batch->programid:null);
            $policyconfig=S::decode($p->config);
            $fields=['generalheader'=>['1. Thông tin phiên bản','header'],'name'=>['Tên phiên bản','text'],'effective'=>['Ngày hiệu lực (từ ngày mai)','date'],
                'ruleheader'=>['2. Ngưỡng đánh giá và nhắc hạn','header'],
                'pass'=>['Ngưỡng đạt KPI (%)','text'],'improve'=>['Ngưỡng cần cải thiện (%)','text'],
                'journalhour'=>['Giờ hạn gửi Chủ nhật (0–23, Việt Nam)','text'],
                'endingdays'=>['Nhắc sắp kết thúc trước (ngày)','text'],'lateweeks'=>['Nhắc khi trễ nhật ký (tuần)','text'],
                ];
            $defaults=['name'=>$p->name,'effective'=>P::today(time()+DAYSECS),'assumptions'=>implode("\n",$policyconfig['assumptions'])];
            foreach(['pass','improve','journalhour','endingdays','lateweeks'] as $k) { $defaults[$k]=$policyconfig[$k]; }
            $courses=[0=>'Chưa gắn khóa học'];
            foreach($DB->get_records_select('course','id<>:site',['site'=>SITEID],'fullname','id,fullname') as $c) { $courses[$c->id]=$c->fullname; }
            $fields['sessionheader']=['3. Lịch đào tạo • 7 buổi','header'];
            foreach($policyconfig['sessions'] as $key=>$s) {
                $fields['sessiongroup_'.$key]=[$s['label'],'subheader'];
                foreach(['label'=>['Tên buổi','text'],'week'=>['Tuần đào tạo','text'],'day'=>['Ngày lệch trong tuần (0–6)','text'],'courseid'=>['Khóa học Moodle','select',$courses]] as $field=>$spec) {
                    $fields['session_'.$key.'_'.$field]=[$spec[0],$spec[1],$spec[2]??[]];
                    $defaults['session_'.$key.'_'.$field]=$s[$field];
                }
            }
            $fields['kpiheader']=['4. Lộ trình và mục tiêu • 9 giai đoạn','header'];
            foreach($policyconfig['stages'] as $i=>$stage) {
                $fields['stageheader'.$i]=[$stage[1].' • tuần '.$stage[2].'–'.($stage[3]===5200?'duy trì':$stage[3]),'subheader'];
                $fields['stage_'.$i.'_name']=['Tên giai đoạn','text']; $defaults['stage_'.$i.'_name']=$stage[1];
                $fields['stage_'.$i.'_start']=['Từ tuần','text']; $defaults['stage_'.$i.'_start']=$stage[2];
                $fields['stage_'.$i.'_end']=['Đến tuần (5200 = duy trì dài hạn)','text']; $defaults['stage_'.$i.'_end']=$stage[3];
                foreach($policyconfig['metrics'] as $key=>$m) {
                    $field='target_'.$i.'_'.$key; $m=$policyconfig['metrics'][$key];
                    $fields[$field]=[$m['label'].' ('.$m['unit'].') • trống = không áp dụng','text']; $defaults[$field]=$stage[4][$key]??''; $optional[]=$field;
                }
            }
            $fields['operatorheader']=['5. Cách đối chiếu chỉ tiêu','header'];
            foreach($policyconfig['metrics'] as $key=>$m) {
                $aggregation=['sum'=>'Cộng phát sinh','latest'=>'Số dư cuối kỳ','weighted'=>'Trung bình có trọng số','ratio'=>'Tỷ lệ'];
                $periodlabel=['week'=>'từng tuần','period'=>'kỳ báo cáo','stage'=>'trong giai đoạn'];
                $field='operator_'.$key; $fields[$field]=[$m['label'].' • '.$aggregation[$m['aggregation']].' / '.$periodlabel[$m['period']],'select',['>='=>'Lớn hơn hoặc bằng','>'=>'Lớn hơn']]; $defaults[$field]=$m['operator'];
            }
            $fields['checkheader']=['6. Hạn checklist • 20 nhiệm vụ','header'];
            foreach($policyconfig['checklist'] as $key=>$item) { $fields['due_'.$key]=[$item['label'].' • hạn tuần','text']; $defaults['due_'.$key]=$item['dueweek']; }
            $fields['assumptionheader']=['7. Giả định và quyết định nghiệp vụ','header'];
            $fields['assumptions']=['Nội dung cần xác nhận (mỗi dòng một nội dung)','textarea'];
            $hint='Tạo phiên bản bất biến cùng mã chương trình, chỉ áp dụng cho kỳ mới từ ngày hiệu lực. Nhật ký đã có giữ nguyên phiên bản. Các giả định PENDING cần chủ nhiệm xác nhận.'; break;
        case 'journal':
            if (!$member) { throw new invalid_parameter_exception('Chọn hồ sơ.'); }
            P::date($period); $row=$DB->get_record('local_ssi_journal',['memberid'=>$mid,'period'=>$period]);
            if ($member->userid!=$USER->id && !$mentor) { throw new invalid_parameter_exception('Không có quyền.'); }
            $self=$member->userid==$USER->id;
            if ($row && $row->programid) { $config=S::decode(S::program($row->programid)->config); }
            if ($self && (!$row || in_array($row->status,['draft','changes']))) {
                $fields=['period'=>['Thứ Hai đầu kỳ','date'],'summary'=>['Kết quả, khó khăn và kế hoạch','textarea'],'evidence'=>['Minh chứng / liên kết hoặc giải thích chưa phát sinh','textarea']];
                $optional=[]; $defaults=['period'=>$period,'revision'=>$row->revision??0];
                $d=$row?S::decode($row->data):['metrics'=>[]];
                $defaults+=array_intersect_key($d,array_flip(['summary','evidence']));
                foreach ($config['metrics'] as $key=>$m) {
                    if($key==='channel') { continue; }
                    $hintunit=in_array($m['aggregation'],['weighted','ratio'])?'tử số/mẫu số; ví dụ 120/2':$m['unit'];
                    $fields['metric_'.$key]=[$m['label'].' ('.$hintunit.')','metric']; $optional[]='metric_'.$key;
                    $v=$d['metrics'][$key]??null; $defaults['metric_'.$key]=is_array($v)?$v['numerator'].'/'.$v['denominator']:($v??'');
                }
                $fields['operation']=['Thao tác','select',['save'=>'Lưu bản nháp','submit'=>'Gửi mentor duyệt']];
                $hint='Để trống = thiếu dữ liệu; 0 = đã xác nhận không phát sinh; na = không áp dụng. Tỷ lệ checklist tự tính từ các mục mentor đã xác nhận. Không nhập thông tin định danh khách hàng. Thời lượng: tổng phút/số buổi; người xem: tổng có trọng số/tổng trọng số; tỷ lệ: số đạt/tổng số.';
            } elseif ($mentor && $row && in_array($row->status,['submitted','approved'])) {
                $fields=['feedback'=>['Phản hồi / lý do quyết định','textarea'],'operation'=>['Quyết định','select',
                    $row->status==='approved'?['reopen'=>'Mở lại và yêu cầu sửa']:['approve'=>'Duyệt báo cáo','changes'=>'Yêu cầu chỉnh sửa']]];
                $defaults=['revision'=>$row->revision];
            } else { $formkind=''; }
            break;
        case 'check':
            if (!$member) { throw new invalid_parameter_exception('Chọn hồ sơ.'); }
            $key=required_param('item',PARAM_ALPHANUMEXT);
            if (!isset($config['checklist'][$key])) { throw new invalid_parameter_exception('Không có nhiệm vụ này.'); }
            $r=$DB->get_record('local_ssi_check',['memberid'=>$mid,'itemkey'=>$key]);
            $fields=['evidence'=>['Minh chứng • '.$config['checklist'][$key]['label'],'textarea'],
                'operation'=>['Thao tác','select',$member->userid==$USER->id?['submit'=>'Gửi xác nhận','reset'=>'Lưu nháp']:
                    (($r->status??'')==='confirmed'?['reopen'=>'Mở lại có lý do']:['confirm'=>'Xác nhận minh chứng'])]];
            $defaults=['evidence'=>$r->evidence??'']; break;
        case 'meeting':
            S::member($mid,true); $fields=['occurred'=>['Ngày kèm cặp','date'],'shared'=>['Phản hồi chia sẻ với người học','textarea'],
                'private'=>['Ghi chú riêng của mentor (không chia sẻ)','textarea']]; $optional=['private']; break;
        case 'task':
            S::member($mid,true); $fields=['title'=>['Công việc giao cho người học','text'],'duedate'=>['Hạn hoàn thành','date']]; break;
        case 'taskupdate':
            $id=required_param('task',PARAM_INT); $r=$DB->get_record('local_ssi_task',['id'=>$id,'memberid'=>$mid],'*',MUST_EXIST); S::member($mid);
            if($member->userid==$USER->id) {
                $operations=$r->status==='todo'?['start'=>'Bắt đầu','submit'=>'Gửi kết quả']:(in_array($r->status,['doing','changes'])?['submit'=>'Gửi kết quả']:[]);
            } else { $operations=$r->status==='submitted'?['confirm'=>'Xác nhận hoàn thành','changes'=>'Yêu cầu sửa']:($r->status==='done'?['changes'=>'Mở lại có lý do']:[]); }
            if(!$operations) { $formkind=''; break; }
            $fields=['evidence'=>['Kết quả / phản hồi','textarea'],'operation'=>['Thao tác','select',$operations]]; $defaults=['evidence'=>$r->evidence]; break;
        case 'attendance':
            S::member($mid,true); $sessions=[]; foreach($config['sessions'] as $key=>$s) { $sessions[$key]=$s['label']; }
            $fields=['sessionkey'=>['Buổi cần tham gia','select',$sessions],'status'=>['Xác nhận','select',array_intersect_key(V::STATUS,array_flip(['present','late','absent','makeup']))],
                'occurred'=>['Ngày tham gia/vắng','date'],'evidence'=>['Ghi chú / minh chứng học bù','textarea']]; $optional=['evidence'];
            $hint='Học bù chỉ xác nhận cho buổi đã vắng. Một buổi chỉ được tính một lần; lịch sử vắng được lưu. Không thay dữ liệu Attendance gốc của Moodle.'; break;
        case 'baseline':
            S::member($mid,true); $fields=['asofdate'=>['Ngày chốt hiện trạng','date'],'source'=>['Nguồn','text'],'raw'=>['Nguyên văn số liệu','textarea'],
                'metric'=>['Chỉ tiêu','select',array_map(fn($m)=>$m['label'],$config['metrics'])],
                'valuetype'=>['Kiểu dữ liệu','select',['number'=>'Một số xác định','range'=>'Khoảng giá trị','text'=>'Mô tả chưa quy đổi']],
                'unit'=>['Đơn vị','text'],'value'=>['Giá trị xác định / mô tả','text'],'minimum'=>['Giới hạn dưới (nếu là khoảng)','text'],
                'maximum'=>['Giới hạn trên (nếu là khoảng)','text']];
            $optional=['value','minimum','maximum']; $hint='Ví dụ “30–40 follower”: chọn khoảng, điền 30 và 40, đơn vị người; không tự chọn trung điểm. Mỗi chỉ tiêu được lưu thành snapshot có nguồn.'; break;
        case 'concern':
            S::member($mid,true); $fields=['status'=>['Phân loại ghi nhận','select',array_intersect_key(V::STATUS,array_flip(['observation','verified']))],
                'reason'=>['Nội dung & lý do','textarea'],'evidence'=>['Minh chứng & căn cứ xác nhận','textarea']];
            $hint='Nhắc nhở hỗ trợ không đồng nghĩa với vi phạm. Vi phạm chỉ được ghi khi mentor chủ động xác nhận có căn cứ; hệ thống không tự đưa ra quyết định nhân sự.'; break;
        case 'correction':
            $days=[]; foreach($DB->get_records('local_ssi_daily',['userid'=>$USER->id,'legacy'=>0],'workdate DESC','*',0,60) as $d) { $days[$d->id]=$d->workdate.' • '.local_ssi_hm($d->timein); }
            $fields=['dailyid'=>['Bản ghi của bạn','select',$days],'proposedin'=>['Giờ vào đề nghị (YYYY-MM-DDTHH:MM)','text'],
                'proposedout'=>['Giờ ra đề nghị (YYYY-MM-DDTHH:MM)','text'],'reason'=>['Lý do điều chỉnh','textarea']]; break;
        case 'reviewclock':
            S::require_admin(); $id=required_param('request',PARAM_INT);
            $request=$DB->get_record('local_ssi_correction',['id'=>$id],'*',MUST_EXIST);
            $original=$DB->get_record('local_ssi_daily',['id'=>$request->dailyid],'*',MUST_EXIST);
            $fields=['response'=>['Kết quả đối soát / lý do','textarea'],'operation'=>['Quyết định','select',['approve'=>'Chấp nhận điều chỉnh','reject'=>'Từ chối']]]; break;
        default: throw new invalid_parameter_exception('Biểu mẫu không tồn tại.');
    }
}
$form=null; $formerror='';
if ($formkind) {
    // A null Moodle form action strips the query string. Preserve the operation and
    // its typed context as hidden parameters so real browser submissions reach it.
    $formparams=$base+['form'=>$formkind,'asof'=>$asof];
    foreach(['editmember','task','request'] as $param) {
        $value=optional_param($param,0,PARAM_INT);
        if($value){$formparams[$param]=$value;}
    }
    if($formkind==='check'){$formparams['item']=$key;}
    if($formkind==='journal'){$formparams['period']=$period;}
    $form=new \local_ssi\form\internship(V::url($formparams),['kind'=>$formkind,'fields'=>$fields,'optional'=>$optional,'hint'=>$hint,'submit'=>$submit]);
    $form->set_data($defaults);
    if ($form->is_cancelled()) { redirect(V::url($base)); }
    if ($d=$form->get_data()) {
        try {
            // Moodle form checks sesskey before get_data(); explicit guard for this mutation boundary.
            require_sesskey();
            switch ($formkind) {
                case 'batch': $bid=S::save_batch((array)$d+['id'=>$bid]); $base=['bid'=>$bid]; break;
                case 'member': $mid=S::save_member((array)$d+['batchid'=>$bid]); $base=['mid'=>$mid]; break;
                case 'scope': S::assign_scope($bid,(int)$d->userid,$d->role,$d->operation==='remove'); break;
                case 'policy':
                    $c=$policyconfig;
                    foreach(['pass','improve','journalhour','endingdays','lateweeks'] as $k) {
                        if(!is_numeric($d->$k)) { throw new invalid_parameter_exception('Ngưỡng cần là số.'); }
                        $c[$k]=$k==='pass'||$k==='improve'?(float)$d->$k:(int)$d->$k;
                    }
                    $c['assumptions']=array_values(array_filter(array_map('trim',explode("\n",$d->assumptions))));
                    foreach($c['sessions'] as $key=>&$session) {
                        foreach(['label','week','day','courseid'] as $field) {
                            $v=$d->{'session_'.$key.'_'.$field};
                            if($field!=='label' && !ctype_digit((string)$v)) { throw new invalid_parameter_exception('Tuần/ngày/khóa học cần số nguyên không âm.'); }
                            $session[$field]=$field==='label'?$v:(int)$v;
                        }
                    } unset($session);
                    foreach($c['stages'] as $i=>&$stage) {
                        $stage[1]=$d->{'stage_'.$i.'_name'};
                        foreach(['start'=>2,'end'=>3] as $field=>$index) { $v=$d->{'stage_'.$i.'_'.$field}; if(!ctype_digit((string)$v)) { throw new invalid_parameter_exception('Mốc giai đoạn cần số nguyên.'); } $stage[$index]=(int)$v; }
                        $stage[4]=[];
                        foreach($c['metrics'] as $key=>$metric) { $v=trim($d->{'target_'.$i.'_'.$key}??''); if($v==='') { continue; } if(!is_numeric($v)) { throw new invalid_parameter_exception('Mục tiêu KPI cần số dương.'); } $stage[4][$key]=(float)$v; }
                    } unset($stage);
                    foreach($c['metrics'] as $key=>&$metric) { $metric['operator']=$d->{'operator_'.$key}; } unset($metric);
                    foreach($c['checklist'] as $key=>&$item) { $v=$d->{'due_'.$key}; if(!ctype_digit((string)$v)) { throw new invalid_parameter_exception('Hạn checklist cần số nguyên dương.'); } $item['dueweek']=(int)$v; } unset($item);
                    S::version($batch?$batch->programid:S::program()->id,$d->effective,$d->name,$c); break;
                case 'journal':
                    $metrics=[];
                    foreach($config['metrics'] as $key=>$def) {
                        $v=$d->{'metric_'.$key}??null;
                        if ($v && str_contains($v,'/')) { $pieces=explode('/',$v); $v=count($pieces)===2?['numerator'=>$pieces[0],'denominator'=>$pieces[1]]:$v; }
                        $metrics[$key]=$v;
                    }
                    S::journal($mid,$d->period??$period,['metrics'=>$metrics,'summary'=>$d->summary??'','evidence'=>$d->evidence??''],
                        $d->operation,(int)$d->revision,$d->feedback??''); break;
                case 'check': S::checklist($mid,$key,$d->operation,$d->evidence); break;
                case 'meeting': S::meeting($mid,$d->occurred,$d->shared,$d->private??''); break;
                case 'task': S::task($mid,$d->title,$d->duedate); break;
                case 'taskupdate': S::task_update($id,$d->operation,$d->evidence); break;
                case 'attendance': S::attendance($mid,$d->sessionkey,$d->status,$d->status==='makeup'?$d->sessionkey:'',$d->occurred,$d->evidence??''); break;
                case 'baseline':
                    $normalized=[$d->metric=>['type'=>$d->valuetype,'unit'=>$d->unit]];
                    if($d->valuetype==='range') { $normalized[$d->metric]+=['min'=>$d->minimum,'max'=>$d->maximum]; }
                    else { $normalized[$d->metric]['value']=$d->value; }
                    S::baseline($mid,$d->asofdate,$d->source,$d->raw,$normalized); break;
                case 'concern': S::concern($mid,$d->status,$d->reason,$d->evidence); break;
                case 'correction': S::correction((int)$d->dailyid,$d->proposedin,$d->proposedout,$d->reason); $base=['tab'=>'clockrequests']; break;
                case 'reviewclock': S::review_correction($id,$d->operation==='approve',$d->response); break;
            }
            redirect(V::url($base),'Đã lưu thay đổi.',null,\core\output\notification::NOTIFY_SUCCESS);
        } catch (\invalid_parameter_exception|\JsonException $e) {
            $formerror=$e instanceof \JsonException?'JSON không hợp lệ. Kiểm tra dấu ngoặc, dấu phẩy và kiểu dữ liệu.':($e->debuginfo??$e->getMessage());
        }
    }
}
echo $OUTPUT->header();
echo '<main class="ssi-portal"><div class="ssi-portal-top"><a class="ssi-portal-brand" href="'.V::url().'"><img src="assets/ssi-official-logo.png" alt="SSI">Training <span class="ssi-pill">Thực tập & học việc</span></a><div class="ssi-portal-actions">';
echo html_writer::link(new moodle_url('/local/ssi/'),'Học tập',['class'=>'ssi-cta secondary']);
echo V::link('Đợt của tôi',[],'ssi-cta secondary');
echo html_writer::link(new moodle_url('/login/logout.php',['sesskey'=>sesskey()]),'Đăng xuất',['class'=>'ssi-cta secondary']);
echo '</div></div>';
echo '<nav class="ssi-portal-breadcrumb" aria-label="Vị trí trong SSI">'.V::link('Thực tập & học việc');
if ($batch) { echo '<span>/</span>'.V::link($batch->name,['bid'=>$bid]); }
if ($member) { echo '<span>/</span><span>'.s(fullname(core_user::get_user($member->userid))).'</span>'; }
echo '</nav>';
if ($formerror) { echo $OUTPUT->notification(s($formerror),'error'); }
if ($formkind) {
    echo '<section class="ssi-portal-card"><h1>'.s(['batch'=>'Đợt thực tập','member'=>'Thành viên đợt','scope'=>'Phân công vai trò','policy'=>'Phiên bản chương trình',
        'journal'=>'Nhật ký tuần','check'=>'Checklist','meeting'=>'Buổi kèm cặp','task'=>'Giao công việc','taskupdate'=>'Cập nhật công việc',
        'attendance'=>'Xác nhận tham gia đào tạo','baseline'=>'Hiện trạng ban đầu','concern'=>'Ghi nhận hỗ trợ / xác minh','correction'=>'Đề nghị điều chỉnh công','reviewclock'=>'Đối soát công'][$formkind]).'</h1>';
    if($formkind==='reviewclock') {
        echo V::prose('Bản ghi gốc '.$original->workdate.': '.local_ssi_hm($original->timein).' / '.($original->timeout?local_ssi_hm($original->timeout):'Chưa ra ca'));
        echo V::prose('Đề nghị: '.local_ssi_hm($request->proposedin).' / '.local_ssi_hm($request->proposedout)).V::prose($request->reason);
    }
    if ($formkind==='journal' && $row) {
        $data=S::decode($row->data); echo V::badge($row->status).V::prose($data['summary']).V::prose($data['evidence']);
        echo V::journal_score(S::decode($row->score));
    }
    $form->display(); echo '</section>';
} else {
    require(__DIR__.'/views/portal_content.php');
}
echo '</main>'.$OUTPUT->footer();
