<?php
namespace local_ssi\local;
defined('MOODLE_INTERNAL') || die();

/** Small presentation helpers; all untrusted text is escaped at this boundary. */
final class presentation {
    public const STATUS=['draft'=>'Bản nháp','submitted'=>'Chờ duyệt','approved'=>'Đã duyệt','changes'=>'Cần chỉnh sửa',
        'missing'=>'Thiếu dữ liệu','pass'=>'Đạt','improve'=>'Cần cải thiện','alert'=>'Cần hỗ trợ',
        'todo'=>'Chưa bắt đầu','doing'=>'Đang thực hiện','done'=>'Đã xác nhận','confirmed'=>'Đã xác nhận',
        'present'=>'Có mặt','late'=>'Đi trễ','absent'=>'Vắng','makeup'=>'Đã học bù',
        'active'=>'Đang tham gia','paused'=>'Tạm dừng','completed'=>'Đã kết thúc','withdrawn'=>'Dừng tham gia',
        'pending'=>'Chờ đối soát','rejected'=>'Từ chối','closed'=>'Đã đóng','observation'=>'Ghi nhận cần hỗ trợ','verified'=>'Vi phạm đã xác nhận','resolved'=>'Ghi nhận đã xử lý'];
    public static function url(array $params=[]): \moodle_url { return new \moodle_url('/local/ssi/portal.php',$params); }
    public static function link(string $text,array $params=[],string $class=''): string {
        return \html_writer::link(self::url($params),s($text),['class'=>$class]);
    }
    public static function badge(string $status): string {
        return '<span class="ssi-pill state-'.s($status).'">'.s(self::STATUS[$status]??$status).'</span>';
    }
    public static function note(string $text): string { return '<p class="ssi-muted">'.s($text).'</p>'; }
    public static function prose(string $text): string { return '<div class="ssi-prose">'.nl2br(s($text)).'</div>'; }
    public static function card(string $label,$value,string $detail=''): string {
        return '<article class="ssi-metric"><span>'.s($label).'</span><strong>'.s((string)$value).'</strong><small>'.s($detail).'</small></article>';
    }
    public static function table(array $head,array $rows,string $empty='Chưa có dữ liệu.'): string {
        if (!$rows) { return '<div class="ssi-empty">'.s($empty).'</div>'; }
        $t=new \html_table(); $t->head=array_map('s',$head); $t->data=$rows;
        return '<div class="ssi-data-table" tabindex="0" aria-label="Bảng dữ liệu, cuộn ngang khi cần">'.\html_writer::table($t).'</div>';
    }
    public static function journal_score(array $score): string {
        $rows=[];
        foreach ($score['metrics']??[] as $key=>$r) {
            $rows[]=[s($r['label']??(policy::defaults()['metrics'][$key]['label']??$key)),!empty($r['declaredna'])?'Khai N/A • cần đối soát mục tiêu':($r['raw']===null?'Thiếu dữ liệu':s(round($r['raw'],2).' '.$r['unit'])),
                s($r['operator'].' '.round($r['target'],2)), $r['ratio']===null?'—':s(round($r['ratio']*100,1).'%'),
                $r['met']===null?'—':($r['met']?'Đạt chỉ tiêu':'Chưa đạt chỉ tiêu')];
        }
        return self::table(['Chỉ tiêu','Giá trị gốc','Mục tiêu','Tỷ lệ tính điểm (tối đa 100%)','Đối chiếu'],$rows);
    }
}
