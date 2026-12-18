<?php
namespace local_ssi\local;
defined('MOODLE_INTERNAL') || die();
final class importer {
    public const COLUMNS=['userid','internstart','trainingstart','roadmapstart','enddate','status'];
    public static function preview(int $bid,string $csv): array {
        global $DB;
        service::require_admin(); service::batch($bid,true);
        if (strlen($csv)>1000000) { throw new \invalid_parameter_exception('CSV tối đa 1 MB.'); }
        $f=fopen('php://temp','r+'); fwrite($f,preg_replace('/^\xEF\xBB\xBF/','',$csv)); rewind($f);
        $head=fgetcsv($f); if ($head!==self::COLUMNS) { throw new \invalid_parameter_exception('Tiêu đề CSV phải đúng: '.implode(',',self::COLUMNS)); }
        $rows=[]; $seen=[]; $line=1;
        while(($values=fgetcsv($f))!==false) {
            $line++; if ($values===[null]) { continue; }
            if ($line>501) { throw new \invalid_parameter_exception('Mỗi lần tối đa 500 thành viên.'); }
            $errors=[]; $data=[];
            if (count($values)!==count(self::COLUMNS)) { $errors[]='Sai số cột'; }
            else {
                $data=array_combine(self::COLUMNS,array_map('trim',$values));
                if (!ctype_digit($data['userid']) || (int)$data['userid']<2) { $errors[]='userid phải là ID Moodle'; }
                elseif (isset($seen[$data['userid']])) { $errors[]='Trùng userid trong CSV'; }
                else {
                    $seen[$data['userid']]=true;
                    if (!$DB->record_exists('user',['id'=>(int)$data['userid'],'deleted'=>0,'suspended'=>0])) { $errors[]='Tài khoản không tồn tại/đã khóa'; }
                }
                foreach(['internstart','trainingstart','roadmapstart','enddate'] as $k) {
                    try { policy::date($data[$k]); } catch(\Throwable $e) { $errors[]='Sai ngày '.$k; }
                }
                if ($data['enddate']<max($data['internstart'],$data['trainingstart'],$data['roadmapstart'])) { $errors[]='Ngày kết thúc quá sớm'; }
                if (!in_array($data['status'],['active','paused','completed','withdrawn'])) { $errors[]='Sai trạng thái'; }
                $old=$DB->get_record('local_ssi_member',['batchid'=>$bid,'userid'=>(int)$data['userid']]);
                if ($old && $old->roadmapstart!==$data['roadmapstart'] && $DB->record_exists('local_ssi_journal',['memberid'=>$old->id])) { $errors[]='Không đổi mốc khi đã có nhật ký'; }
            }
            $rows[]=['line'=>$line,'data'=>$data,'errors'=>$errors];
        }
        fclose($f); if (!$rows) { throw new \invalid_parameter_exception('CSV chưa có dữ liệu.'); }
        return $rows;
    }
    public static function commit(int $bid,string $csv): int {
        global $DB;
        service::require_admin(); $rows=self::preview($bid,$csv);
        foreach($rows as $r) { if ($r['errors']) { throw new \invalid_parameter_exception('CSV còn lỗi; chưa nhập dòng nào.'); } }
        $tx=$DB->start_delegated_transaction();
        try {
            foreach($rows as $r) { service::save_member($r['data']+['batchid'=>$bid]); }
            service::audit('import',$bid,'commit',['rows'=>count($rows),'sha256'=>hash('sha256',$csv)],0,$bid);
            $tx->allow_commit(); return count($rows);
        } catch(\Throwable $e) { $tx->rollback($e); }
    }
}
