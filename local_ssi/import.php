<?php
require('../../config.php'); require_login();
use local_ssi\local\{service as S,importer as I,presentation as V};
S::require_admin(); $bid=required_param('bid',PARAM_INT); S::batch($bid,true);
$PAGE->set_url(new moodle_url('/local/ssi/import.php',['bid'=>$bid])); $PAGE->set_context(context_system::instance());
$PAGE->set_title('Nhập thành viên | SSI Training'); $PAGE->set_heading('Nhập thành viên');
$PAGE->requires->css('/local/ssi/styles.css');$PAGE->requires->js('/local/ssi/csvdrop.js'); $PAGE->requires->css('/local/ssi/portal.css');
$csv=''; $rows=[]; $error='';
if ($_SERVER['REQUEST_METHOD']==='POST') {
    require_sesskey(); $action=required_param('action',PARAM_ALPHA);
    try {
        if ($action==='preview') {
            $csv=required_param('csv',PARAM_RAW); $rows=I::preview($bid,$csv);
            $SESSION->ssiimport=['bid'=>$bid,'csv'=>$csv,'token'=>bin2hex(random_bytes(20)),'created'=>time()];
        } elseif ($action==='commit') {
            $p=$SESSION->ssiimport??null; $token=required_param('token',PARAM_ALPHANUM);
            if (!$p || $p['bid']!==$bid || time()-$p['created']>900 || !hash_equals($p['token'],$token)) { throw new invalid_parameter_exception('Bản xem trước hết hạn.'); }
            $n=I::commit($bid,$p['csv']); unset($SESSION->ssiimport);
            redirect(V::url(['bid'=>$bid]),'Đã nhập '.$n.' hồ sơ.');
        } else { throw new invalid_parameter_exception('Thao tác không hợp lệ.'); }
    } catch(invalid_parameter_exception $e) { $error=$e->debuginfo??$e->getMessage(); }
}
echo $OUTPUT->header().'<main class="ssi-portal"><h1>Nhập thành viên vào đợt</h1>'.V::link('Về đợt',['bid'=>$bid],'ssi-cta secondary');
if($error) { echo $OUTPUT->notification(s($error),'error'); }
echo '<p>Chỉ dùng tài khoản đã được quản trị tạo trước. Liên kết theo userid của Moodle; không ghép theo tên hoặc số thứ tự Excel. CSV không thực thi công thức.</p><pre>'.s(implode(',',I::COLUMNS)).'</pre>';
echo '<form method="post"><input type="hidden" name="sesskey" value="'.sesskey().'"><input type="hidden" name="action" value="preview"><div class="ssi-csv-drop" data-target="csv"><label for="csvfile">Kéo thả tệp CSV UTF-8 vào đây hoặc chọn tệp</label><input type="file" id="csvfile" accept=".csv,text/csv"><p role="status" aria-live="polite"></p></div><label for="csv">Nội dung CSV UTF-8 (kiểm tra trước khi nhập)</label><textarea class="form-control" rows="10" id="csv" name="csv" required maxlength="1000000">'.s($csv).'</textarea><button class="ssi-cta mt-3">Kiểm tra & xem trước</button></form>';
if($rows) {
    $table=[]; $valid=true;
    foreach($rows as $r) { if($r['errors']) { $valid=false; } $table[]=[s($r['line']),s(implode(' • ',$r['data'])),s(implode('; ',$r['errors'])?:'Hợp lệ')]; }
    echo V::table(['Dòng','Dữ liệu','Kiểm tra'],$table);
    if($valid) { echo '<form method="post" class="mt-3"><input type="hidden" name="sesskey" value="'.sesskey().'"><input type="hidden" name="action" value="commit"><input type="hidden" name="token" value="'.s($SESSION->ssiimport['token']).'"><button class="ssi-cta">Xác nhận nhập '.count($rows).' hồ sơ</button></form>'; }
}
echo '</main>'.$OUTPUT->footer();
