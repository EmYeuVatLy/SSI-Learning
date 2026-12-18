<?php
defined('MOODLE_INTERNAL') || die();
use local_ssi\local\{service as S,policy as P,presentation as V};

function local_ssi_bar_chart(string $title,array $values,array $links=[],string $intro=''): string {
    $max=max(1,...array_values($values));$html='<section class="ssi-chart-card"><h3>'.s($title).'</h3>'.$intro.'<div class="ssi-chart-bars">';
    foreach($values as $label=>$n){$content='<span>'.s($label).'</span><span class="ssi-chart-track"><i style="width:'.round(100*$n/$max,2).'%"></i></span><strong>'.(int)$n.'</strong>';
        $html.=isset($links[$label])?html_writer::link($links[$label],$content,['class'=>'ssi-chart-bar']):'<div class="ssi-chart-bar">'.$content.'</div>';}
    return $html.'</div></section>';
}
function local_ssi_kpi_line(array $mids,string $asof): string {
    $weeks=[];$monday=P::timestamp(P::monday($asof));for($i=7;$i>=0;$i--){$weeks[P::today($monday-$i*7*DAYSECS)]=[];}
    foreach($mids as $mid){foreach(S::journals($mid,$asof) as $j){$r=S::decode($j->score);if(isset($weeks[$j->period]) && $j->status==='approved' && ($r['score']??null)!==null){$weeks[$j->period][]=$r['score'];}}}
    $html='<section class="ssi-chart-card"><h3>KPI đã duyệt theo tuần</h3><p>Trung bình điểm của các nhật ký đã duyệt trong từng tuần. Tuần thiếu dữ liệu được để trống.</p>';
    if(!array_filter($weeks)){return $html.'<div class="ssi-chart-empty">Chưa có nhật ký đã duyệt và đủ điểm trong 8 tuần này.</div></section>';}
    $html.='<svg class="ssi-line-chart" viewBox="0 0 640 200" role="img" aria-label="Biểu đồ KPI đã duyệt 8 tuần, thang 0 đến 100 phần trăm">';
    foreach([0,50,100] as $v){$y=160-1.3*$v;$html.='<line x1="42" y1="'.$y.'" x2="620" y2="'.$y.'" stroke="#dfe5ef"/><text x="4" y="'.($y+5).'">'.$v.'%</text>';}
    $points=[];$i=0;
    foreach($weeks as $date=>$values){$x=50+$i*80;$html.='<text x="'.$x.'" y="190" text-anchor="middle">'.s(substr($date,8,2).'/'.substr($date,5,2)).'</text>';
        if($values){$v=array_sum($values)/count($values);$y=round(160-1.3*$v,1);$points[]=$x.','.$y;$html.='<circle cx="'.$x.'" cy="'.$y.'" r="5" fill="#bb1937"><title>'.s($date.': '.round($v,1).'% · '.count($values).' nhật ký').'</title></circle>';}
        elseif($points){$html.='<polyline points="'.implode(' ',$points).'" fill="none" stroke="#bb1937" stroke-width="3"/>';$points=[];}$i++;}
    if($points){$html.='<polyline points="'.implode(' ',$points).'" fill="none" stroke="#bb1937" stroke-width="3"/>';}
    return $html.'</svg></section>';
}
function local_ssi_batch_dashboard(object $batch,string $asof,array $aggregate,string $stage=''): string {
    global $DB;
    $url=fn($focus)=>(new moodle_url('/local/ssi/portal.php',['bid'=>$batch->id,'asof'=>$asof,'stage'=>$stage,'focus'=>$focus]))->out(false).'#ssi-queue';
    $values=['Đạt'=>$aggregate['pass'],'Cần cải thiện'=>$aggregate['improve'],'Cần hỗ trợ'=>$aggregate['alert'],'Thiếu dữ liệu'=>$aggregate['missing'],'Chờ mentor duyệt'=>$aggregate['pendingkpi']];
    $keys=['Đạt'=>'pass','Cần cải thiện'=>'improve','Cần hỗ trợ'=>'alert','Thiếu dữ liệu'=>'missing','Chờ mentor duyệt'=>'pendingkpi'];$links=[];foreach($keys as $label=>$key){$links[$label]=$url($key);}
    $work=['Nhật ký chờ duyệt'=>$aggregate['waiting'],'Trễ hạn nhật ký'=>$aggregate['late'],'Buổi cần bổ sung'=>$aggregate['missingclasses'],'Công việc quá hạn'=>$aggregate['overdue'],'Sắp hết hạn'=>$aggregate['ending'],'Đã hết hạn'=>$aggregate['expired'],'Ghi nhận vi phạm đã xác nhận'=>$aggregate['verified']];
    $workkeys=['waiting','late','missingclasses','overdue','ending','expired','verified'];$worklinks=[];$i=0;foreach($work as $label=>$n){$worklinks[$label]=$url($workkeys[$i++]);}
    $mids=[];if(S::role($batch->id)!=='manager'){foreach($DB->get_records('local_ssi_member',['batchid'=>$batch->id]) as $m){$s=S::summary($m->id,$asof);if($s['known'] && ($stage==='' || ($s['stage'][0]??'notstarted')===$stage)){$mids[]=$m->id;}}}
    $verified=$aggregate['pass']+$aggregate['improve']+$aggregate['alert'];$pct=$aggregate['people']?round(100*$verified/$aggregate['people']):0;
    $ratio='<div class="ssi-approval-ratio"><div class="ssi-donut" style="--percent:'.$pct.'"><strong>'.$pct.'%</strong></div><p><strong>'.$verified.' / '.$aggregate['people'].'</strong> hồ sơ có KPI đã duyệt.<small>Thiếu dữ liệu và chờ duyệt được theo dõi riêng.</small></p></div>';
    return '<div class="ssi-summary-strip"><span><strong>'.$aggregate['people'].'</strong> Đang tham gia</span><span><strong>'.$pct.'%</strong> Hồ sơ có KPI đã duyệt</span><span><strong>'.$aggregate['waiting'].'</strong> Nhật ký chờ duyệt</span><a href="'.s($url('all')).'">Xem danh sách chi tiết ↓</a></div><div class="ssi-dashboard-grid">'.local_ssi_bar_chart('KPI đã duyệt và dữ liệu còn thiếu',$values,$links,$ratio).local_ssi_bar_chart('Hàng đợi cần xử lý',$work,$worklinks).(S::role($batch->id)==='manager'?'':local_ssi_kpi_line($mids,$asof)).local_ssi_bar_chart('Phân bố theo giai đoạn',$aggregate['stages']?:['Chưa có hồ sơ'=>0]).'</div>';
}
function local_ssi_focus_matches(array $s,string $focus): bool {
    if(!$focus || $focus==='all'){return true;}
    if(in_array($focus,['pass','improve','alert','missing','pendingkpi'],true)){$key=$s['latest'] && $s['latest']->status!=='approved'?'pendingkpi':($s['score']['status']??'missing');return $key===$focus;}
    return in_array($focus,['waiting','late','missingclasses','overdue','ending','expired','verified'],true) && !empty($s[$focus]);
}
