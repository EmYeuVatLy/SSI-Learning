<?php
namespace local_ssi\local;
defined('MOODLE_INTERNAL') || die();

/** Pure, deterministic rules. No network access or inference from workbook row order. */
final class policy {
    public static function defaults(): array {
        $stages = [
            ['channel','Xây kênh',1,2,['video'=>5,'followers'=>50,'channel'=>100]],
            ['video','Sản xuất video',3,4,['video'=>5]],
            ['live1','Livestream 1',5,6,['video'=>3,'live'=>3,'duration'=>60,'views'=>300]],
            ['live2','Livestream 2',7,10,['video'=>3,'live'=>5,'duration'=>90,'views'=>700]],
            ['community','Cộng đồng',11,14,['video'=>3,'live'=>5,'duration'=>90,'views'=>1000,'viewers'=>20,'community'=>200]],
            ['vip','Nhóm VIP',15,18,['live'=>5,'duration'=>90,'vip'=>10]],
            ['conversion','Chuyển đổi',19,22,['live'=>5,'duration'=>90,'accounts'=>10]],
            ['fans','Fans & tư vấn',23,26,['live'=>5,'duration'=>90,'active'=>50]],
            ['maintain','Duy trì',27,5200,['live'=>5,'duration'=>90,'active'=>50]],
        ];
        $metrics = [];
        foreach ([
            ['video','Video','video','sum','week'],['live','Buổi livestream','buổi','sum','week'],
            ['duration','Thời lượng trung bình','phút/buổi','weighted','week'],
            ['views','Lượt xem livestream','lượt','sum','week'],
            ['followers','Follower cuối kỳ','người','latest','period'],
            ['viewers','Người xem đồng thời TB','người','weighted','week'],
            ['community','Thành viên cộng đồng cuối kỳ','người','latest','period'],
            ['vip','VIP mới','người','sum','stage'],['accounts','Tài khoản mới','tài khoản','sum','stage'],
            ['active','Tỷ lệ hoạt động','%','ratio','period'],
            ['channel','Checklist xây kênh','%','ratio','period'],
        ] as [$key,$label,$unit,$aggregation,$period]) {
            $metrics[$key] = compact('label','unit','aggregation','period') + ['operator'=>'>=','source'=>'manual_evidence','missing'=>'unknown'];
        }
        $checklist = [];
        foreach ([
            'Đặt tên và mục tiêu kênh','Hoàn thiện ảnh đại diện và giới thiệu','Xác định nhóm nội dung',
            'Lập lịch nội dung','Rà soát thông tin liên hệ công khai','Mentor kiểm tra kênh',
            'Viết kịch bản video','Quay video thử','Rà soát nội dung chuyên môn','Đăng video đã duyệt',
            'Chuẩn bị buổi live','Kiểm tra âm thanh và hình ảnh','Thực hành trình bày','Tổng kết phản hồi buổi live',
            'Xây nội quy cộng đồng','Kế hoạch chăm sóc cộng đồng','Quy tắc bảo mật thông tin',
            'Kế hoạch nhóm VIP','Theo dõi chuyển đổi bằng số tổng hợp','Tự đánh giá và kế hoạch duy trì',
        ] as $i=>$label) {
            $checklist['task'.($i+1)] = ['label'=>$label,'dueweek'=>$i<6?2:($i<10?4:($i<14?10:14)),
                'group'=>$i<6?'channel':'practice','confirmation'=>true];
        }
        $sessions = [];
        foreach ([['Hội nhập SSI',1,0],['Kinh tế vĩ mô',2,0],['Đầu tư và đầu cơ',2,2],
            ['Phân tích kỹ thuật 1',3,0],['Phân tích kỹ thuật 2',4,0],['Sản phẩm SSI',4,2],
            ['Khởi động livestream',5,0]] as $i=>[$label,$week,$day]) {
            $sessions['session'.($i+1)] = compact('label','week','day') + ['courseid'=>0,'cmid'=>0];
        }
        return ['stages'=>$stages,'metrics'=>$metrics,'checklist'=>$checklist,'sessions'=>$sessions,
            'pass'=>90,'improve'=>70,'journalhour'=>20,'endingdays'=>14,'lateweeks'=>2,
            'weekbasis'=>'monday_calendar','firstweek'=>'partial','makeupweek'=>6,
            'assumptions'=>['PENDING: tuần đầu là tuần lịch không trọn vẹn; hạn Chủ nhật 20:00 Việt Nam.',
                'PENDING: định nghĩa lượt xem, trọng số người xem và các chỉ tiêu tham chiếu cần chủ nhiệm chốt.',
                'PENDING: toán tử mặc định >=; xác nhận các mô tả có dấu > trong Excel.',
                'PENDING: KPI VIP/tài khoản chia theo số tuần đã trôi qua trong giai đoạn; không có trọng số KPI.']];
    }
    public static function date(string $value): string {
        $d = \DateTimeImmutable::createFromFormat('!Y-m-d', $value, new \DateTimeZone('Asia/Ho_Chi_Minh'));
        if (!$d || $d->format('Y-m-d') !== $value) { throw new \invalid_parameter_exception('Ngày phải có dạng YYYY-MM-DD và tồn tại.'); }
        return $value;
    }
    public static function timestamp(string $date, string $hm='00:00'): int {
        self::date($date);
        return (new \DateTimeImmutable($date.' '.$hm, new \DateTimeZone('Asia/Ho_Chi_Minh')))->getTimestamp();
    }
    public static function today(?int $now=null): string {
        return (new \DateTimeImmutable('@'.($now??time())))->setTimezone(new \DateTimeZone('Asia/Ho_Chi_Minh'))->format('Y-m-d');
    }
    public static function monday(string $date): string {
        $d = new \DateTimeImmutable(self::date($date), new \DateTimeZone('Asia/Ho_Chi_Minh'));
        return $d->modify('-'.((int)$d->format('N')-1).' days')->format('Y-m-d');
    }
    public static function week(string $start, string $date): int {
        return (int)floor((self::timestamp($date)-self::timestamp($start))/(7*DAYSECS))+1;
    }
    public static function stage(array $config, int $week): ?array {
        foreach ($config['stages'] as $s) { if ($week >= $s[2] && $week <= $s[3]) { return $s; } }
        return null;
    }
    public static function validate(array $c): array {
        foreach (['stages','metrics','sessions','checklist','pass','improve','journalhour','assumptions'] as $key) {
            if (!array_key_exists($key,$c)) { throw new \invalid_parameter_exception('Thiếu cấu hình '.$key); }
        }
        if ($c['improve']<0 || $c['pass']>100 || $c['improve']>=$c['pass'] ||
                $c['journalhour']<0 || $c['journalhour']>23 || ($c['endingdays']??0)<0 || ($c['lateweeks']??0)<1 ||
                ($c['weekbasis']??'')!=='monday_calendar') {
            throw new \invalid_parameter_exception('Ngưỡng hoặc cơ sở tuần không hợp lệ.');
        }
        $last=0; $keys=[];
        foreach ($c['stages'] as $s) {
            if (count($s)!==5 || isset($keys[$s[0]]) || $s[2]!==$last+1 || $s[3]<$s[2]) {
                throw new \invalid_parameter_exception('Giai đoạn phải liên tục, không trùng mã.');
            }
            $last=$s[3]; $keys[$s[0]]=true;
            foreach ($s[4] as $metric=>$target) {
                if (!isset($c['metrics'][$metric]) || !is_numeric($target) || $target<=0) {
                    throw new \invalid_parameter_exception('Chỉ tiêu không hợp lệ.');
                }
            }
        }
        foreach ($c['metrics'] as $key=>$m) {
            if (!preg_match('/^[a-z][a-z0-9_]{0,30}$/D',$key) || !in_array($m['operator'],['>=','>']) ||
                !in_array($m['aggregation'],['sum','latest','weighted','ratio']) || !in_array($m['period'],['week','period','stage'])) {
                throw new \invalid_parameter_exception('Định nghĩa KPI không hợp lệ.');
            }
        }
        foreach ($c['sessions'] as $key=>$s) {
            if (!preg_match('/^[a-z0-9_]{1,80}$/D',$key) || $s['week']<1 || $s['day']<0 || $s['day']>6) {
                throw new \invalid_parameter_exception('Buổi học không hợp lệ.');
            }
        }
        foreach ($c['checklist'] as $key=>$s) {
            if (!preg_match('/^[a-z0-9_]{1,80}$/D',$key) || $s['dueweek']<1) { throw new \invalid_parameter_exception('Checklist không hợp lệ.'); }
        }
        return $c;
    }
    /** A missing cell is null; an explicit N/A remains distinct from numeric zero. */
    public static function metric_input(array $data, array $config): array {
        $clean=[];
        foreach ($config['metrics'] as $key=>$definition) {
            $v=$data[$key]??null;
            if ($v===null || $v==='') { $clean[$key]=null; continue; }
            if ($v==='na') { $clean[$key]='na'; continue; }
            if ($definition['aggregation']==='ratio' || $definition['aggregation']==='weighted') {
                if (!is_array($v) || !isset($v['numerator'],$v['denominator']) || !is_numeric($v['numerator']) ||
                        !is_numeric($v['denominator']) || $v['numerator']<0 || $v['denominator']<=0 ||
                        $v['numerator']>1e12 || $v['denominator']>1e12 ||
                        ($definition['aggregation']==='ratio' && $v['numerator']>$v['denominator'])) {
                    throw new \invalid_parameter_exception('KPI '.$key.' cần tử số/tổng có trọng số và mẫu số > 0.');
                }
                $clean[$key]=['numerator'=>(float)$v['numerator'],'denominator'=>(float)$v['denominator']];
            } else {
                if (!is_numeric($v) || !is_finite((float)$v) || $v<0 || $v>1e12) { throw new \invalid_parameter_exception('KPI '.$key.' cần số không âm.'); }
                if (floor((float)$v)!=(float)$v) { throw new \invalid_parameter_exception('KPI '.$key.' là số đếm, cần số nguyên không âm.'); }
                $clean[$key]=(float)$v;
            }
        }
        return $clean;
    }
    /** Period-aware aggregation: flows sum, stocks latest, averages weighted, rates numerator/denominator. */
    public static function score(array $journals, array $config, array $stage, int $week): array {
        usort($journals,fn($a,$b)=>strcmp($a['period'],$b['period']));
        $out=[]; $ratios=[]; $missing=false;
        foreach ($stage[4] as $key=>$target) {
            $def=$config['metrics'][$key]; $values=[];
            foreach ($journals as $j) {
                if ($def['period']==='stage' ? $j['stagekey']!==$stage[0] : $j['weeknum']!==$week) { continue; }
                $values[]=$j['metrics'][$key]??null;
            }
            $latest=$values?end($values):null;
            if (!$values || in_array(null,$values,true) || in_array('na',$values,true)) {
                $value=null; $missing=true;
            } elseif ($def['aggregation']==='latest') { $value=$latest; }
            elseif ($def['aggregation']==='sum') { $value=array_sum($values); }
            else {
                $den=array_sum(array_column($values,'denominator'));
                $value=$den ? array_sum(array_column($values,'numerator'))/$den*($def['aggregation']==='ratio'?100:1):null;
            }
            // Cumulative stage targets are prorated to elapsed weeks, never to the whole calendar history.
            $applied=$def['period']==='stage' ? $target*min($week-$stage[2]+1,$stage[3]-$stage[2]+1)/($stage[3]-$stage[2]+1) : $target;
            $ratio=$value===null?null:min(1,$value/$applied);
            $met=$value===null?null:($def['operator']==='>'?$value>$applied:$value>=$applied);
            $out[$key]=['label'=>$def['label'],'declaredna'=>in_array('na',$values,true),'raw'=>$value,'target'=>$applied,'operator'=>$def['operator'],'ratio'=>$ratio,'met'=>$met,'unit'=>$def['unit']];
            if ($ratio!==null) { $ratios[]=$ratio; }
        }
        $score=$missing||!$ratios?null:array_sum($ratios)/count($ratios)*100;
        return ['metrics'=>$out,'score'=>$score,'status'=>$score===null?'missing':($score>=$config['pass']?'pass':($score>=$config['improve']?'improve':'alert')),
            'definition'=>'Equal mean of applicable capped ratios; raw values retained. Missing applicable values prevent a final score.'];
    }
}
