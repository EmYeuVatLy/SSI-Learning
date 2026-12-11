<?php
namespace local_ssi\local;
defined('MOODLE_INTERNAL') || die();

/** All writes and authorization live here; controllers never trust posted user or batch IDs. */
final class service {
    public static function admin(): bool {
        return has_capability('moodle/site:config', \context_system::instance());
    }
    public static function require_admin(): void {
        require_capability('moodle/site:config', \context_system::instance());
    }
    public static function json($data): string {
        return json_encode($data, JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR);
    }
    public static function decode(string $json): array {
        return json_decode($json,true,32,JSON_THROW_ON_ERROR);
    }
    public static function text(string $value, int $limit=10000): string {
        $value=trim($value);
        if (\core_text::strlen($value)>$limit) { throw new \invalid_parameter_exception('Nội dung vượt giới hạn '.$limit.' ký tự.'); }
        return $value;
    }
    public static function active_user(int $id): \stdClass {
        global $DB;
        return $DB->get_record('user',['id'=>$id,'deleted'=>0,'suspended'=>0], '*', MUST_EXIST);
    }
    public static function role(int $batchid): string {
        global $DB,$USER;
        if (self::admin()) { return 'admin'; }
        if ($DB->record_exists('local_ssi_scope',['batchid'=>$batchid,'userid'=>$USER->id,'role'=>'mentor'])) { return 'mentor'; }
        if ($DB->record_exists('local_ssi_scope',['batchid'=>$batchid,'userid'=>$USER->id,'role'=>'manager'])) { return 'manager'; }
        return 'learner';
    }
    public static function batch(int $id, bool $write=false): \stdClass {
        global $DB,$USER;
        $b=$DB->get_record('local_ssi_batch',['id'=>$id],'*',MUST_EXIST);
        $role=self::role($id);
        if ($write ? $role!=='admin' : ($role==='learner' && !$DB->record_exists('local_ssi_member',['batchid'=>$id,'userid'=>$USER->id,'status'=>'active']))) {
            throw new \required_capability_exception(\context_system::instance(),'local/ssi:manageinternships','nopermissions','');
        }
        return $b;
    }
    public static function member(int $id, bool $mentor=false): \stdClass {
        global $DB,$USER;
        $m=$DB->get_record('local_ssi_member',['id'=>$id],'*',MUST_EXIST);
        $role=self::role($m->batchid);
        if (!in_array($role,['admin','mentor']) && ($mentor || $m->userid!=$USER->id || $m->status!=='active')) {
            throw new \required_capability_exception(\context_system::instance(),'local/ssi:mentorinternships','nopermissions','');
        }
        // Aggregate managers receive no learner detail, unless separately assigned as mentor.
        if ($role==='manager') { throw new \required_capability_exception(\context_system::instance(),'local/ssi:mentorinternships','nopermissions',''); }
        return $m;
    }
    public static function batches(): array {
        global $DB,$USER;
        if (self::admin()) { return $DB->get_records('local_ssi_batch',null,'id DESC'); }
        return $DB->get_records_sql('SELECT DISTINCT b.* FROM {local_ssi_batch} b
            LEFT JOIN {local_ssi_scope} s ON s.batchid=b.id AND s.userid=:scopeuser
            LEFT JOIN {local_ssi_member} m ON m.batchid=b.id AND m.userid=:memberuser AND m.status=:active
            WHERE s.id IS NOT NULL OR m.id IS NOT NULL ORDER BY b.id DESC', ['scopeuser'=>$USER->id,'memberuser'=>$USER->id,'active'=>'active']);
    }
    public static function members(int $batchid): array {
        global $DB,$USER;
        self::batch($batchid);
        if(self::role($batchid)==='manager') { throw new \required_capability_exception(\context_system::instance(),'local/ssi:mentorinternships','nopermissions',''); }
        $params=['batchid'=>$batchid];
        if (self::role($batchid)==='learner') { $params['userid']=$USER->id; $params['status']='active'; }
        return $DB->get_records('local_ssi_member',$params,'id');
    }
    public static function audit(string $entity, int $id, string $action, array $payload, int $memberid=0, int $batchid=0): void {
        global $DB,$USER;
        if ($memberid && !$batchid) { $batchid=(int)$DB->get_field('local_ssi_member','batchid',['id'=>$memberid],MUST_EXIST); }
        $DB->insert_record('local_ssi_audit',(object)['batchid'=>$batchid,'memberid'=>$memberid,'actorid'=>$USER->id,
            'entity'=>$entity,'entityid'=>$id,'action'=>$action,'payload'=>self::json($payload),'timecreated'=>time()]);
    }
    public static function program(?int $id=null): \stdClass {
        global $DB;
        if ($id) { return $DB->get_record('local_ssi_program',['id'=>$id],'*',MUST_EXIST); }
        $p=$DB->get_record('local_ssi_program',['code'=>'ssi-social-selling','version'=>1]);
        if (!$p) { throw new \invalid_parameter_exception('Chưa có chương trình mặc định. Quản trị cần chạy nâng cấp plugin bằng CLI.'); }
        return $p;
    }
    public static function version(int $id, string $effective, string $name, array $config): int {
        global $DB;
        self::require_admin(); $base=self::program($id); policy::date($effective); policy::validate($config);
        if ($effective<=policy::today()) { throw new \invalid_parameter_exception('Phiên bản mới phải có hiệu lực từ ngày mai; không sửa quy tắc quá khứ.'); }
        $lock=self::lock('program-'.$base->code);
        try {
            $v=1+(int)$DB->get_field_sql('SELECT MAX(version) FROM {local_ssi_program} WHERE code=:code',['code'=>$base->code]);
            $p=(object)['code'=>$base->code,'version'=>$v,'effective'=>$effective,'name'=>self::text($name,200),'config'=>self::json($config),'timecreated'=>time()];
            $p->id=$DB->insert_record('local_ssi_program',$p); self::audit('program',$p->id,'version',(array)$p);
            return $p->id;
        } finally { $lock->release(); }
    }
    public static function applicable(\stdClass $member, string $date, ?int $knownat=null): \stdClass {
        global $DB;
        $base=self::program((int)$DB->get_field('local_ssi_batch','programid',['id'=>$member->batchid],MUST_EXIST));
        $versions=$DB->get_records_select('local_ssi_program','code=:code AND effective<=:day AND timecreated<=:known',
            ['code'=>$base->code,'day'=>$date,'known'=>$knownat??time()],'effective DESC,version DESC','*',0,1);
        if (!$versions) { throw new \invalid_parameter_exception('Chưa có phiên bản quy tắc có hiệu lực cho kỳ này.'); }
        return reset($versions);
    }
    public static function save_batch(array $data): int {
        global $DB;
        self::require_admin();
        $id=(int)($data['id']??0); $old=$id?self::batch($id,true):null;
        $code=self::text($data['code'],80); $name=self::text($data['name'],200);
        if (!preg_match('/^[A-Za-z0-9_-]{2,80}$/D',$code) || !$name) { throw new \invalid_parameter_exception('Mã đợt 2–80 ký tự ASCII, tên không được trống.'); }
        if($DB->record_exists_select('local_ssi_batch','code=:code AND id<>:id',['code'=>$code,'id'=>$id])) {
            throw new \invalid_parameter_exception('Mã đợt đã được sử dụng. Chọn mã khác hoặc mở đợt hiện có để chỉnh sửa.');
        }
        $start=policy::date($data['trainingstart']); $end=policy::date($data['enddate']);
        if ($end<$start) { throw new \invalid_parameter_exception('Ngày kết thúc phải sau ngày bắt đầu.'); }
        self::program((int)$data['programid']);
        if($old && $old->programid!=(int)$data['programid'] && $DB->record_exists('local_ssi_member',['batchid'=>$id])) {
            throw new \invalid_parameter_exception('Đợt đã có thành viên: giữ chương trình gốc và tạo phiên bản hiệu lực mới để bảo toàn lịch sử.');
        }
        $b=(object)['code'=>$code,'name'=>$name,'programid'=>(int)$data['programid'],'trainingstart'=>$start,'enddate'=>$end,'status'=>$data['status']??'active'];
        if (!in_array($b->status,['active','closed'])) { throw new \invalid_parameter_exception('Trạng thái đợt không hợp lệ.'); }
        $tx=$DB->start_delegated_transaction();
        try {
        if ($id) { $b->id=$id; $DB->update_record('local_ssi_batch',$b); }
        else { $b->timecreated=time(); $b->id=$DB->insert_record('local_ssi_batch',$b); }
        self::audit('batch',$b->id,$id?'update':'create',['before'=>$old,'after'=>$b],0,$b->id);
        learning::provision($b->id);
        $tx->allow_commit();return $b->id;
        }catch(\Throwable $e){$tx->rollback($e);}
    }
    public static function save_member(array $data): int {
        global $DB;
        self::require_admin(); self::batch((int)$data['batchid'],true); self::active_user((int)$data['userid']);
        foreach (['internstart','trainingstart','roadmapstart','enddate'] as $key) { policy::date($data[$key]); }
        if ($data['enddate']<max($data['internstart'],$data['trainingstart'],$data['roadmapstart'])) { throw new \invalid_parameter_exception('Ngày kết thúc quá sớm.'); }
        if (!in_array($data['status'],['active','paused','completed','withdrawn'])) { throw new \invalid_parameter_exception('Trạng thái thành viên không hợp lệ.'); }
        $old=$DB->get_record('local_ssi_member',['batchid'=>$data['batchid'],'userid'=>$data['userid']]);
        if ($old && $old->roadmapstart!==$data['roadmapstart'] && $DB->record_exists('local_ssi_journal',['memberid'=>$old->id])) {
            throw new \invalid_parameter_exception('Đã có nhật ký: không đổi mốc lộ trình cũ; tạo đợt mới để giữ lịch sử.');
        }
        $m=(object)array_intersect_key($data,array_flip(['batchid','userid','internstart','trainingstart','roadmapstart','enddate','status']));
        $tx=$DB->start_delegated_transaction();
        try {
        if ($old) { $m->id=$old->id; $DB->update_record('local_ssi_member',$m); }
        else { $m->timecreated=time(); $m->id=$DB->insert_record('local_ssi_member',$m); }
        self::audit('member',$m->id,$old?'update':'create',['before'=>$old,'after'=>$m],$m->id);
        learning::enrol($m);learning::sync_grade($m->id);
        $tx->allow_commit();return $m->id;
        }catch(\Throwable $e){$tx->rollback($e);}
    }
    public static function assign_scope(int $batchid,int $userid,string $role, bool $remove=false): void {
        global $DB;
        self::require_admin(); self::batch($batchid,true); self::active_user($userid);
        if (!in_array($role,['mentor','manager'])) { throw new \invalid_parameter_exception('Vai trò không hợp lệ.'); }
        $keys=compact('batchid','userid','role');
        if ($remove) { $DB->delete_records('local_ssi_scope',$keys); }
        elseif (!$DB->record_exists('local_ssi_scope',$keys)) { $DB->insert_record('local_ssi_scope',(object)($keys+['timecreated'=>time()])); }
        self::audit('scope',$userid,$remove?'remove':'assign',$keys,0,$batchid);
        if($role==='mentor'){learning::mentor($batchid,$userid,$remove);}
    }
    public static function lock(string $key): \core\lock\lock {
        $lock=\core\lock\lock_config::get_lock_factory('local_ssi')->get_lock('internship-'.$key,10);
        if (!$lock) { throw new \moodle_exception('locktimeout'); }
        return $lock;
    }
    /** Optimistic revision + lock prevent two tabs silently overwriting each other. */
    public static function journal(int $memberid,string $period,array $input,string $action,int $revision,string $feedback=''): int {
        global $DB,$USER;
        $mentor=in_array($action,['approve','changes','reopen']);
        $m=self::member($memberid,$mentor); policy::date($period);
        if ($mentor && $m->userid==$USER->id) { throw new \invalid_parameter_exception('Người học không được tự duyệt hoặc mở lại nhật ký của mình.'); }
        if ($period!==policy::monday($period) || $period<policy::monday($m->roadmapstart) || $period>policy::monday(policy::today())) {
            throw new \invalid_parameter_exception('Kỳ báo cáo là thứ Hai, trong thời gian tham gia và không thuộc tương lai.');
        }
        if (!$mentor && $m->userid!=$USER->id) { throw new \invalid_parameter_exception('Chỉ người học được soạn và gửi nhật ký của mình.'); }
        if (!$mentor && $m->status!=='active') { throw new \invalid_parameter_exception('Đợt tham gia đã khóa.'); }
        if (!$mentor && policy::today()>$m->enddate) { throw new \invalid_parameter_exception('Đã hết thời gian tham gia. Liên hệ quản trị để gia hạn trước khi cập nhật.'); }
        if (!in_array($action,['save','submit','approve','changes','reopen'])) { throw new \invalid_parameter_exception('Thao tác không hợp lệ.'); }
        $lock=self::lock('journal-'.$memberid.'-'.$period);
        try {
            $tx=$DB->start_delegated_transaction();
            $old=$DB->get_record('local_ssi_journal',['memberid'=>$memberid,'period'=>$period]);
            if (($old->revision??0)!=$revision) { throw new \invalid_parameter_exception('Có thay đổi từ phiên khác. Tải lại trang trước khi lưu.'); }
            $status=$old->status??'draft';
            $allowed=['save'=>['draft','changes'],'submit'=>['draft','changes'], 'approve'=>['submitted'],
                'changes'=>['submitted'],'reopen'=>['approved']];
            if (!in_array($status,$allowed[$action])) { throw new \invalid_parameter_exception('Trạng thái '.$status.' không cho phép thao tác này.'); }
            if ($mentor && self::text($feedback)==='') { throw new \invalid_parameter_exception('Cần ghi phản hồi/lý do duyệt, yêu cầu sửa hoặc mở lại.'); }
            $program=$old?self::program($old->programid):self::applicable($m,max($period,$m->roadmapstart));
            $config=self::decode($program->config);
            $week=policy::week($m->roadmapstart,policy::today(policy::timestamp($period)+6*DAYSECS));
            $stage=policy::stage($config,$week);
            if (!$stage) { throw new \invalid_parameter_exception('Tuần không nằm trong lộ trình.'); }
            if ($mentor) { $data=self::decode($old->data); }
            else {
                $data=['metrics'=>policy::metric_input($input['metrics']??[],$config),'summary'=>self::text($input['summary']??''),
                    'evidence'=>self::text($input['evidence']??''),'feedback'=>''];
                $total=0; $confirmed=0;
                $checks=self::snapshot_internal($memberid,'check',policy::today(policy::timestamp($period)+6*DAYSECS));
                $bykey=[]; foreach($checks as $c) { $bykey[$c->itemkey]=$c; }
                foreach($config['checklist'] as $k=>$item) {
                    if ($item['group']==='channel') { $total++; if(($bykey[$k]->status??'')==='confirmed') { $confirmed++; } }
                }
                $data['metrics']['channel']=$total?['numerator'=>$confirmed,'denominator'=>$total]:null;
                if ($action==='submit' && $data['summary']==='') { throw new \invalid_parameter_exception('Cần mô tả kết quả tuần trước khi gửi.'); }
                if ($action==='submit' && $data['evidence']==='') { throw new \invalid_parameter_exception('Cần liên kết hoặc mô tả minh chứng (ghi rõ chưa phát sinh nếu bằng 0).'); }
            }
            if ($mentor) { $data['feedback']=self::text($feedback); }
            $rows=self::journals($memberid,policy::today(),false);
            $calculation=[];
            foreach ($rows as $r) {
                if ($r->period!==$period && in_array($r->status,['submitted','approved'])) {
                    $d=self::decode($r->data); $calculation[]=['period'=>$r->period,'stagekey'=>$r->stagekey,'weeknum'=>$r->weeknum,'metrics'=>$d['metrics']];
                }
            }
            $calculation[]=['period'=>$period,'stagekey'=>$stage[0],'weeknum'=>$week,'metrics'=>$data['metrics']];
            // Missing prior periods in a cumulative stage are unknown, never implicitly zero.
            $knownperiods=array_column($calculation,null,'period');
            for($t=policy::timestamp(policy::monday($m->roadmapstart)); $t<policy::timestamp($period); $t+=7*DAYSECS) {
                $missingperiod=policy::today($t); $missingweek=policy::week($m->roadmapstart,policy::today($t+6*DAYSECS));
                if(!isset($knownperiods[$missingperiod]) && $missingweek>=$stage[2] && $missingweek<=$stage[3]) {
                    $calculation[]=['period'=>$missingperiod,'stagekey'=>$stage[0],'weeknum'=>$missingweek,'metrics'=>[]];
                }
            }
            $score=policy::score($calculation,$config,$stage,$week);
            $score['policy']=['id'=>$program->id,'version'=>$program->version,'effective'=>$program->effective];
            $row=(object)['memberid'=>$memberid,'period'=>$period,'weeknum'=>$week,'stagekey'=>$stage[0],'programid'=>$program->id,
                'status'=>['save'=>'draft','submit'=>'submitted','approve'=>'approved','changes'=>'changes','reopen'=>'changes'][$action],
                'revision'=>$revision+1,'data'=>self::json($data),'score'=>self::json($score),
                'submitted'=>$action==='submit'?time():($old->submitted??0),'approved'=>$action==='approve'?time():($action==='reopen'?0:($old->approved??0)),
                'timecreated'=>$old->timecreated??time(),'timemodified'=>time()];
            if ($old) { $row->id=$old->id; $DB->update_record('local_ssi_journal',$row); }
            else { $row->id=$DB->insert_record('local_ssi_journal',$row); }
            self::audit('journal',$row->id,$action,['before'=>$old,'after'=>$row],$memberid);
            learning::sync_grade($memberid);
            $tx->allow_commit();
            if ($action==='submit') { self::notify_mentors($m,'journal-'.$row->id.'-'.$row->revision,'Nhật ký tuần chờ duyệt','Kỳ '.$period.' đã được gửi.'); }
            elseif ($mentor) { self::notify($m->userid,'journal-'.$row->id.'-'.$row->revision,'Mentor phản hồi nhật ký',$data['feedback'],$memberid); }
            return $row->id;
        } catch (\Throwable $e) {
            if (isset($tx) && !$tx->is_disposed()) { $tx->rollback($e); }
            throw $e;
        } finally { $lock->release(); }
    }
    /** History is bitemporal: period cutoff AND revision known by that date. Never re-score historical approvals. */
    public static function journals(int $memberid,string $asof,bool $authorize=true): array {
        global $DB;
        if ($authorize) { self::member($memberid); }
        policy::date($asof); $cutoff=policy::timestamp($asof,'23:59')+59;
        $audits=$DB->get_records_select('local_ssi_audit','memberid=:m AND entity=:entity AND timecreated<=:cutoff',
            ['m'=>$memberid,'entity'=>'journal','cutoff'=>$cutoff],'timecreated,id');
        $latest=[];
        foreach ($audits as $a) {
            $after=self::decode($a->payload)['after']??null;
            if ($after && $after['period']<=$asof) { $latest[$after['id']]=(object)$after; }
        }
        uasort($latest,fn($a,$b)=>strcmp($b->period,$a->period));
        return $latest;
    }
    public static function checklist(int $memberid,string $key,string $action,string $evidence): void {
        global $DB,$USER;
        $m=self::member($memberid,in_array($action,['confirm','reopen'])); $p=self::applicable($m,policy::today());
        if ($action==='confirm' && $m->userid==$USER->id) { throw new \invalid_parameter_exception('Cần một mentor khác xác nhận checklist.'); }
        $items=self::decode($p->config)['checklist'];
        if (!isset($items[$key]) || !in_array($action,['submit','confirm','reset','reopen'])) { throw new \invalid_parameter_exception('Checklist không hợp lệ.'); }
        if (!in_array($action,['confirm','reopen']) && $m->userid!=$USER->id) { throw new \invalid_parameter_exception('Chỉ người học cập nhật minh chứng.'); }
        if (!in_array($action,['confirm','reopen']) && policy::today()>$m->enddate) { throw new \invalid_parameter_exception('Đã hết thời gian tham gia, cần quản trị gia hạn.'); }
        $evidence=self::text($evidence);
        $lock=self::lock('check-'.$memberid.'-'.$key);
        try {
            $old=$DB->get_record('local_ssi_check',['memberid'=>$memberid,'itemkey'=>$key]);
            if ($action==='confirm' && (!$old || $old->status!=='submitted')) { throw new \invalid_parameter_exception('Cần minh chứng đã gửi trước khi xác nhận.'); }
            if ($action==='submit' && !$evidence) { throw new \invalid_parameter_exception('Cần minh chứng.'); }
            if ($action==='reopen' && (($old->status??'')!=='confirmed' || !$evidence)) { throw new \invalid_parameter_exception('Mở lại cần checklist đã xác nhận và lý do.'); }
            if (!in_array($action,['confirm','reopen']) && ($old->status??'')==='confirmed') { throw new \invalid_parameter_exception('Đã xác nhận; liên hệ mentor để điều chỉnh.'); }
            $row=(object)['memberid'=>$memberid,'itemkey'=>$key,'status'=>['submit'=>'submitted','confirm'=>'confirmed','reset'=>'draft','reopen'=>'changes'][$action],
                'evidence'=>$action==='confirm'?$old->evidence:$evidence,'confirmedby'=>$action==='confirm'?$USER->id:0,'timemodified'=>time()];
            if ($old) { $row->id=$old->id; $DB->update_record('local_ssi_check',$row); }
            else { $row->id=$DB->insert_record('local_ssi_check',$row); }
            self::audit('check',$row->id,$action,['before'=>$old,'after'=>$row],$memberid);
        } finally { $lock->release(); }
    }
    public static function meeting(int $memberid,string $date,string $shared,string $private): int {
        global $DB,$USER;
        self::member($memberid,true); policy::date($date);
        if ($date>policy::today() || !trim($shared)) { throw new \invalid_parameter_exception('Buổi kèm cặp cần kết quả chia sẻ và ngày đã diễn ra.'); }
        $row=(object)['memberid'=>$memberid,'mentorid'=>$USER->id,'occurred'=>policy::timestamp($date),
            'shared'=>self::text($shared),'private'=>self::text($private),'timecreated'=>time()];
        $row->id=$DB->insert_record('local_ssi_meeting',$row);
        // Private notes never enter the shared audit stream or exports.
        self::audit('meeting',$row->id,'create',['after'=>array_diff_key((array)$row,['private'=>true])],$memberid);
        return $row->id;
    }
    public static function task(int $memberid,string $title,string $due): int {
        global $DB,$USER;
        $m=self::member($memberid,true); policy::date($due);
        $title=self::text($title,255); if (!$title) { throw new \invalid_parameter_exception('Cần tên công việc.'); }
        $row=(object)['memberid'=>$memberid,'ownerid'=>$m->userid,'title'=>$title,'duedate'=>$due,'status'=>'todo',
            'evidence'=>'','createdby'=>$USER->id,'timecreated'=>time(),'timemodified'=>time()];
        $row->id=$DB->insert_record('local_ssi_task',$row); self::audit('task',$row->id,'create',['after'=>$row],$memberid);
        self::notify($m->userid,'task-'.$row->id,'Công việc mentor giao',$title.' • Hạn '.$due,$memberid);
        return $row->id;
    }
    public static function task_update(int $id,string $action,string $evidence): void {
        global $DB,$USER;
        $r=$DB->get_record('local_ssi_task',['id'=>$id],'*',MUST_EXIST); $m=self::member($r->memberid,$action==='confirm');
        if (!in_array($action,['start','submit','confirm','changes'])) { throw new \invalid_parameter_exception('Thao tác không hợp lệ.'); }
        if (in_array($action,['confirm','changes'])) {
            self::member($r->memberid,true);
            if ($action==='confirm' && $m->userid==$USER->id) { throw new \invalid_parameter_exception('Người thực hiện không được tự xác nhận hoàn thành.'); }
        }
        elseif ($m->userid!=$USER->id) { throw new \invalid_parameter_exception('Sai người thực hiện.'); }
        if (in_array($action,['start','submit']) && policy::today()>$m->enddate) { throw new \invalid_parameter_exception('Đã hết thời gian tham gia, cần quản trị gia hạn.'); }
        $allowed=['start'=>['todo'],'submit'=>['todo','doing','changes'],'confirm'=>['submitted'],'changes'=>['submitted','done']];
        $lock=self::lock('task-'.$id);
        try {
            $old=$DB->get_record('local_ssi_task',['id'=>$id],'*',MUST_EXIST);
            if (!in_array($old->status,$allowed[$action])) { throw new \invalid_parameter_exception('Trạng thái công việc đã thay đổi.'); }
            if ($action==='submit' && !trim($evidence)) { throw new \invalid_parameter_exception('Cần kết quả hoặc minh chứng.'); }
            $r->status=['start'=>'doing','submit'=>'submitted','confirm'=>'done','changes'=>'changes'][$action];
            $r->evidence=in_array($action,['confirm','changes'])?$old->evidence."\n\nMentor: ".self::text($evidence):self::text($evidence);
            $r->timemodified=time(); $DB->update_record('local_ssi_task',$r);
            self::audit('task',$id,$action,['before'=>$old,'after'=>$r],$r->memberid);
        } finally { $lock->release(); }
    }
    public static function attendance(int $memberid,string $key,string $status,string $makeupfor,string $date,string $evidence): void {
        global $DB,$USER;
        $m=self::member($memberid,true); policy::date($date); $p=self::applicable($m,max($m->trainingstart,$date));
        if ($m->userid==$USER->id) { throw new \invalid_parameter_exception('Cần mentor khác xác nhận tham gia đào tạo.'); }
        $sessions=self::decode($p->config)['sessions'];
        if (!isset($sessions[$key]) || !in_array($status,['present','late','absent','makeup']) || $date>policy::today() ||
                ($status==='makeup' && (!isset($sessions[$makeupfor]) || $makeupfor!==$key || !trim($evidence)))) {
            throw new \invalid_parameter_exception('Buổi học, liên kết học bù hoặc minh chứng không hợp lệ.');
        }
        $old=$DB->get_record('local_ssi_attend',['memberid'=>$memberid,'sessionkey'=>$key]);
        if ($status==='makeup' && (!$old || $old->status!=='absent')) { throw new \invalid_parameter_exception('Học bù phải gắn buổi đã vắng. Lịch sử vắng vẫn được giữ.'); }
        $r=(object)['memberid'=>$memberid,'sessionkey'=>$key,'status'=>$status,'makeupfor'=>$status==='makeup'?$key:'',
            'evidence'=>self::text($evidence),'confirmedby'=>$USER->id,'occurred'=>$date,'timemodified'=>time()];
        if ($old) { $r->id=$old->id; $DB->update_record('local_ssi_attend',$r); }
        else { $r->id=$DB->insert_record('local_ssi_attend',$r); }
        self::audit('attend',$r->id,'confirm',['before'=>$old,'after'=>$r],$memberid);
    }
    public static function baseline(int $memberid,string $date,string $source,string $raw,array $normalized): int {
        global $DB;
        self::member($memberid,true); policy::date($date);
        if (!$source || !$raw || $date>policy::today()) { throw new \invalid_parameter_exception('Hiện trạng cần ngày chốt, nguồn và nguyên văn.'); }
        // Ranges remain typed ranges; never choose an unprovided midpoint.
        foreach ($normalized as $key=>$v) {
            if (!is_array($v) || !isset($v['unit'],$v['type']) || !in_array($v['type'],['number','range','text'])) {
                throw new \invalid_parameter_exception('Mỗi số liệu nền cần type và unit.');
            }
            if ($v['type']==='range' && (!isset($v['min'],$v['max']) || !is_numeric($v['min']) || !is_numeric($v['max']) || $v['min']>$v['max'])) {
                throw new \invalid_parameter_exception('Khoảng nền không hợp lệ.');
            }
            if ($v['type']==='number' && (!isset($v['value']) || !is_numeric($v['value']))) { throw new \invalid_parameter_exception('Số nền không hợp lệ.'); }
        }
        $r=(object)['memberid'=>$memberid,'asof'=>$date,'source'=>self::text($source,255),'raw'=>self::text($raw),
            'normalized'=>self::json($normalized),'timecreated'=>time()];
        $r->id=$DB->insert_record('local_ssi_baseline',$r); self::audit('baseline',$r->id,'create',['after'=>$r],$memberid);
        return $r->id;
    }
    public static function concern(int $memberid,string $status,string $reason,string $evidence): int {
        global $DB,$USER;
        self::member($memberid,true);
        if(!in_array($status,['observation','verified']) || !trim($reason) || !trim($evidence)) {
            throw new \invalid_parameter_exception('Cần phân loại rõ, lý do và minh chứng.');
        }
        $r=(object)['memberid'=>$memberid,'status'=>$status,'reason'=>self::text($reason),'evidence'=>self::text($evidence),
            'verifiedby'=>$status==='verified'?$USER->id:0,'timecreated'=>time(),'timemodified'=>time()];
        $r->id=$DB->insert_record('local_ssi_case',$r); self::audit('case',$r->id,'record',['after'=>$r],$memberid); return $r->id;
    }
    public static function correction(int $dailyid,string $in,string $out,string $reason): int {
        global $DB,$USER;
        $d=$DB->get_record('local_ssi_daily',['id'=>$dailyid,'userid'=>$USER->id],'*',MUST_EXIST);
        $a=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i',$in,new \DateTimeZone('Asia/Ho_Chi_Minh'));
        $b=\DateTimeImmutable::createFromFormat('!Y-m-d\TH:i',$out,new \DateTimeZone('Asia/Ho_Chi_Minh'));
        if (!$a || !$b || $a->format('Y-m-d\TH:i')!==$in || $b->format('Y-m-d\TH:i')!==$out ||
                $a->format('Y-m-d')!==$d->workdate || $b<=$a || $b->getTimestamp()>time() || !trim($reason) || $d->legacy) {
            throw new \invalid_parameter_exception('Giờ đề nghị phải hợp lệ, sau giờ vào, không thuộc tương lai; bản ghi cũ cần quản trị đối soát riêng.');
        }
        $lock=self::lock('correction-'.$dailyid);
        try {
            if ($DB->record_exists('local_ssi_correction',['dailyid'=>$dailyid,'status'=>'pending'])) { throw new \invalid_parameter_exception('Đã có yêu cầu đang chờ.'); }
            $r=(object)['userid'=>$USER->id,'dailyid'=>$dailyid,'proposedin'=>$a->getTimestamp(),'proposedout'=>$b->getTimestamp(),
                'reason'=>self::text($reason),'status'=>'pending','reviewerid'=>0,'response'=>'','timecreated'=>time(),'timemodified'=>time()];
            $r->id=$DB->insert_record('local_ssi_correction',$r); self::audit('correction',$r->id,'request',['after'=>$r]);
            return $r->id;
        } finally { $lock->release(); }
    }
    public static function review_correction(int $id,bool $approve,string $response): void {
        global $DB,$USER;
        self::require_admin(); if (!trim($response)) { throw new \invalid_parameter_exception('Cần lý do quyết định.'); }
        $r=$DB->get_record('local_ssi_correction',['id'=>$id],'*',MUST_EXIST);
        // Same lock as actual clock-in/out: a correction cannot race a clock-out.
        $lock=\core\lock\lock_config::get_lock_factory('local_ssi')->get_lock('clock-'.$r->userid,10);
        if (!$lock) { throw new \moodle_exception('locktimeout'); }
        try {
            $tx=$DB->start_delegated_transaction();
            $r=$DB->get_record('local_ssi_correction',['id'=>$id],'*',MUST_EXIST);
            if ($r->status!=='pending' || $r->userid==$USER->id) { throw new \invalid_parameter_exception('Yêu cầu đã xử lý hoặc không được tự duyệt.'); }
            $before=$DB->get_record('local_ssi_daily',['id'=>$r->dailyid],'*',MUST_EXIST);
            if ($approve) {
                $d=clone $before; $d->timein=$r->proposedin; $d->timeout=$r->proposedout; $DB->update_record('local_ssi_daily',$d);
            }
            $r->status=$approve?'approved':'rejected'; $r->reviewerid=$USER->id; $r->response=self::text($response); $r->timemodified=time();
            $DB->update_record('local_ssi_correction',$r);
            self::audit('correction',$id,$r->status,['before'=>$before,'after'=>$r]); $tx->allow_commit();
        } catch (\Throwable $e) {
            if (isset($tx) && !$tx->is_disposed()) { $tx->rollback($e); }
            throw $e;
        } finally { $lock->release(); }
    }
    public static function notify_mentors(\stdClass $m,string $key,string $subject,string $body): void {
        global $DB;
        foreach ($DB->get_records('local_ssi_scope',['batchid'=>$m->batchid,'role'=>'mentor']) as $s) {
            self::notify($s->userid,$key,$subject,$body,$m->id);
        }
    }
    public static function notify(int $userid,string $key,string $subject,string $body,int $memberid): void {
        global $DB,$CFG;
        $lock=self::lock('notice-'.$userid.'-'.$key);
        try {
            if ($DB->record_exists('local_ssi_notice',['eventkey'=>$key,'userid'=>$userid])) { return; }
            $recipient=$DB->get_record('user',['id'=>$userid,'deleted'=>0,'suspended'=>0]);
            if (!$recipient) { return; }
            $message=new \core\message\message(); $message->component='local_ssi'; $message->name='internship';
            $message->userfrom=\core_user::get_noreply_user(); $message->userto=$recipient; $message->subject=$subject;
            $message->fullmessage=$body; $message->fullmessageformat=FORMAT_PLAIN; $message->fullmessagehtml='';
            $message->smallmessage=$body; $message->notification=1;
            $message->contexturl=$CFG->wwwroot.'/local/ssi/portal.php?mid='.$memberid; $message->contexturlname='Hồ sơ thực tập';
            if (message_send($message)) { $DB->insert_record('local_ssi_notice',(object)['eventkey'=>$key,'userid'=>$userid,'timecreated'=>time()]); }
        } finally { $lock->release(); }
    }
    /** Snapshot all stateful items from the audit stream, scoped by member and knowledge cutoff. */
    public static function snapshot(int $memberid,string $entity,string $asof): array {
        self::member($memberid);
        return self::snapshot_internal($memberid,$entity,$asof);
    }
    private static function snapshot_internal(int $memberid,string $entity,string $asof): array {
        global $DB;
        policy::date($asof); $rows=[];
        foreach ($DB->get_records_select('local_ssi_audit','memberid=:m AND entity=:e AND timecreated<=:t',
                ['m'=>$memberid,'e'=>$entity,'t'=>policy::timestamp($asof,'23:59')+59],'timecreated,id') as $a) {
            $data=self::decode($a->payload)['after']??null;
            if ($data) { $rows[$a->entityid]=(object)$data; }
        }
        return $rows;
    }
    public static function summary(int $memberid,string $asof): array {
        $m=self::member($memberid); policy::date($asof);
        return self::summarize($m,$asof);
    }
    private static function summarize(\stdClass $m,string $asof): array {
        global $DB;
        $memberid=$m->id;
        $history=self::snapshot_internal($memberid,'member',$asof);
        if (!$history) { return ['known'=>false,'reason'=>'Chưa có hồ sơ được ghi nhận tại ngày này.']; }
        $m=end($history); $week=policy::week($m->roadmapstart,$asof);
        $p=self::applicable($m,max($asof,$m->roadmapstart)); $config=self::decode($p->config);
        $stage=policy::stage($config,$week); $journals=self::journals($memberid,$asof,false);
        $latest=null; $waiting=0;
        foreach ($journals as $j) {
            if ($j->status==='submitted') { $waiting++; }
            if (!$latest && in_array($j->status,['submitted','approved'])) { $latest=$j; }
        }
        $lag=$latest ? (int)floor((policy::timestamp(policy::monday($asof))-policy::timestamp($latest->period))/(7*DAYSECS)) : max(0,$week-1);
        $score=$latest?self::decode($latest->score):null;
        $overdue=0;
        foreach (self::snapshot_internal($memberid,'task',$asof) as $t) { if ($t->duedate<$asof && $t->status!=='done') { $overdue++; } }
        $remaining=(int)((policy::timestamp($m->enddate)-policy::timestamp($asof))/DAYSECS);
        $attended=0;
        foreach (self::snapshot_internal($memberid,'attend',$asof) as $a) { if ($a->occurred<=$asof && in_array($a->status,['present','late','makeup'])) { $attended++; } }
        $due=0;
        foreach ($config['sessions'] as $s) { if (policy::timestamp($m->trainingstart)+(($s['week']-1)*7+$s['day'])*DAYSECS<=policy::timestamp($asof)) { $due++; } }
        $verified=0;
        foreach(self::snapshot_internal($memberid,'case',$asof) as $case) { if($case->status==='verified') { $verified++; } }
        return ['known'=>true,'member'=>$m,'week'=>$week,'stage'=>$stage,'score'=>$score,'latest'=>$latest,'waiting'=>$waiting,'verified'=>$verified,
            'late'=>$lag>=($config['lateweeks']??2),'overdue'=>$overdue,'remaining'=>$remaining,
            'ending'=>$remaining>=0 && $remaining<=($config['endingdays']??14),'expired'=>$remaining<0,
            'attended'=>$attended,'missingclasses'=>max(0,$due-$attended),'sessions'=>count($config['sessions'])];
    }
    public static function aggregate(int $batchid,string $asof,string $stagefilter=''): array {
        global $DB;
        self::batch($batchid);
        if (!in_array(self::role($batchid),['admin','mentor','manager'])) { throw new \invalid_parameter_exception('Không có quyền xem tổng hợp.'); }
        $out=['people'=>0,'waiting'=>0,'late'=>0,'overdue'=>0,'ending'=>0,'expired'=>0,'missingclasses'=>0,'verified'=>0,'pass'=>0,'improve'=>0,'alert'=>0,'missing'=>0,'pendingkpi'=>0,'stages'=>[]];
        foreach ($DB->get_records('local_ssi_member',['batchid'=>$batchid]) as $m) {
            $s=self::summarize($m,$asof);
            if (!$s['known'] || $s['member']->status!=='active') { continue; }
            if ($stagefilter!=='' && ($s['stage'][0]??'notstarted')!==$stagefilter) { continue; }
            $out['people']++;
            foreach(['waiting','late','overdue','ending','expired','missingclasses','verified'] as $k) { $out[$k]+=(int)$s[$k]; }
            $status=$s['latest'] && $s['latest']->status!=='approved'?'pendingkpi':($s['score']['status']??'missing');
            $out[$status]++;
            $stage=$s['stage'][1]??'Chưa bắt đầu'; $out['stages'][$stage]=($out['stages'][$stage]??0)+1;
        }
        return $out;
    }
}
