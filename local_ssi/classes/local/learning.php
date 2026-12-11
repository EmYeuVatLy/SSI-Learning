<?php
namespace local_ssi\local;
defined('MOODLE_INTERNAL') || die();

/** Moodle owns enrolment, files, assessments and grades; intake records retain their original IDs/history. */
final class learning {
    public static function provision(int $bid): int {
        global $DB,$CFG;
        service::require_admin();$b=service::batch($bid,true);$lock=service::lock('course-'.$bid);
        require_once($CFG->dirroot.'/course/lib.php');require_once($CFG->dirroot.'/course/modlib.php');require_once($CFG->libdir.'/gradelib.php');
        try{
            $course=!empty($b->courseid)?$DB->get_record('course',['id'=>$b->courseid]):null;
            if(!$course){
                $category=$DB->get_record('course_categories',['idnumber'=>'ssi-internships']);
                if(!$category){$cat=\core_course_category::create(['name'=>'Thực tập & học việc SSI','idnumber'=>'ssi-internships','parent'=>0]);$catid=$cat->id;}else{$catid=$category->id;}
                $course=create_course((object)['fullname'=>$b->name,'shortname'=>'SSI-INTAKE-'.$bid,'idnumber'=>'ssi-intake-'.$bid,
                    'category'=>$catid,'summary'=>'Khóa thực tập tích hợp: học liệu, bài tập, nhật ký KPI, lộ trình và kèm cặp.','summaryformat'=>FORMAT_HTML,
                    'format'=>'topics','numsections'=>4,'enablecompletion'=>1,'visible'=>1,'startdate'=>policy::timestamp($b->trainingstart),
                    'enddate'=>policy::timestamp($b->enddate)+DAYSECS]);
                self::configure_new_grades($course->id,(float)service::decode(service::program($b->programid)->config)['pass']);
                $DB->set_field('local_ssi_batch','courseid',$course->id,['id'=>$bid]);$b->courseid=$course->id;
                $names=['1. Học liệu & đào tạo','2. Thực hành & KPI','3. Bài tập & kiểm tra','4. Kèm cặp & đánh giá'];
                foreach($names as $i=>$name){course_create_sections_if_missing($course,$i+1);$section=$DB->get_record('course_sections',['course'=>$course->id,'section'=>$i+1]);course_update_section($course,$section,(object)['name'=>$name]);}
                foreach([['Lộ trình và nhật ký KPI',2,'journal'],['Checklist thực hành',2,'checklist'],['Theo dõi đào tạo',1,'training'],['Kèm cặp và công việc',4,'mentoring']] as [$name,$section,$tab]){
                    add_moduleinfo((object)['course'=>$course->id,'modulename'=>'url','module'=>$DB->get_field('modules','id',['name'=>'url']),
                        'section'=>$section,'visible'=>1,'name'=>$name,'intro'=>'','introformat'=>FORMAT_HTML,
                        'introeditor'=>['text'=>'','format'=>FORMAT_HTML,'itemid'=>0],'externalurl'=>(new \moodle_url('/local/ssi/learning.php',['id'=>$course->id,'tab'=>$tab]))->out(false),
                        'display'=>0,'displayoptions'=>serialize([]),'parameters'=>[],'completion'=>0],$course);
                }
                service::audit('learningcourse',$course->id,'create',['batchid'=>$bid],0,$bid);
            }
            if($course->fullname!==$b->name || $course->startdate!=policy::timestamp($b->trainingstart) || $course->enddate!=policy::timestamp($b->enddate)+DAYSECS){update_course((object)['id'=>$course->id,'fullname'=>$b->name,'startdate'=>policy::timestamp($b->trainingstart),'enddate'=>policy::timestamp($b->enddate)+DAYSECS]);}
            foreach($DB->get_records('local_ssi_member',['batchid'=>$bid]) as $m){self::enrol($m);}
            foreach($DB->get_records('local_ssi_scope',['batchid'=>$bid,'role'=>'mentor']) as $s){self::mentor($bid,$s->userid);}
            foreach($DB->get_records('local_ssi_member',['batchid'=>$bid]) as $m){self::sync_grade($m->id);}
            return (int)$course->id;
        }finally{$lock->release();}
    }
    /** New courses use normalized equal means; teachers can explicitly change weights in Moodle. */
    public static function configure_new_grades(int $cid,float $pass): void {
        global $CFG;require_once($CFG->libdir.'/gradelib.php');
        $category=\grade_category::fetch_course_category($cid);
        $category->aggregation=GRADE_AGGREGATE_MEAN;$category->aggregateonlygraded=1;$category->update();
        $total=$category->get_grade_item();$total->grademin=0;$total->grademax=100;$total->gradepass=$pass;$total->update();
    }
    public static function enrol(object $m): void {
        global $DB;
        $cid=(int)$DB->get_field('local_ssi_batch','courseid',['id'=>$m->batchid]);if(!$cid || !$DB->record_exists('user',['id'=>$m->userid,'deleted'=>0])){return;}
        $plugin=enrol_get_plugin('manual');$instance=$DB->get_record('enrol',['courseid'=>$cid,'enrol'=>'manual']);
        if(!$instance){$id=$plugin->add_instance(get_course($cid),['status'=>ENROL_INSTANCE_ENABLED,'customint4'=>0]);$instance=$DB->get_record('enrol',['id'=>$id]);}
        $plugin->enrol_user($instance,$m->userid,$DB->get_field('role','id',['shortname'=>'student']),0,0,in_array($m->status,['active','completed'],true)?ENROL_USER_ACTIVE:ENROL_USER_SUSPENDED);
    }
    public static function mentor(int $bid,int $uid,bool $remove=false): void {
        global $DB;
        $cid=(int)$DB->get_field('local_ssi_batch','courseid',['id'=>$bid]);if(!$cid){return;}
        $plugin=enrol_get_plugin('manual');$instance=$DB->get_record('enrol',['courseid'=>$cid,'enrol'=>'manual']);if(!$instance){return;}
        $role=$DB->get_field('role','id',['shortname'=>'teacher']);
        if($remove){role_unassign($role,$uid,\context_course::instance($cid)->id);}
        else{$plugin->enrol_user($instance,$uid,$role);}
    }
    public static function sync_grade(int $mid): void {
        global $DB,$CFG;require_once($CFG->libdir.'/gradelib.php');require_once($CFG->libdir.'/completionlib.php');
        $m=$DB->get_record('local_ssi_member',['id'=>$mid]);if(!$m){return;}
        $cid=(int)$DB->get_field('local_ssi_batch','courseid',['id'=>$m->batchid]);if(!$cid){return;}
        $journals=$DB->get_records_select('local_ssi_journal','memberid=:mid AND status=:s AND period<=:d',['mid'=>$mid,'s'=>'approved','d'=>policy::today()],'period DESC','*',0,1);
        $j=$journals?reset($journals):null;$score=$j?service::decode($j->score):[];
        $config=service::decode(service::program($DB->get_field('local_ssi_batch','programid',['id'=>$m->batchid]))->config);
        $item=\grade_item::fetch(['courseid'=>$cid,'itemtype'=>'manual','idnumber'=>'ssi-kpi-'.$m->batchid]);
        if(!$item){$item=new \grade_item(['courseid'=>$cid,'itemtype'=>'manual','itemname'=>'KPI thực hành gần nhất đã duyệt (SSI đồng bộ)',
            'idnumber'=>'ssi-kpi-'.$m->batchid,'gradetype'=>GRADE_TYPE_VALUE,'grademin'=>0,'grademax'=>100,'gradepass'=>$config['pass']]);$item->insert();}
        $grade=\grade_grade::fetch(['itemid'=>$item->id,'userid'=>$m->userid]);
        if(($score['score']??null)===null && !$grade){return;}
        if(!$item->update_final_grade($m->userid,$score['score']??null,'local/ssi')){throw new \invalid_parameter_exception('Mục điểm KPI đang khóa. Quản trị cần mở khóa sổ điểm trước khi duyệt nhật ký.');}
        grade_regrade_final_grades($cid);
    }
    public static function grade_rows(object $course,int $uid): array {
        global $DB,$CFG;require_once($CFG->libdir.'/gradelib.php');require_once($CFG->libdir.'/completionlib.php');
        $context=\context_course::instance($course->id);$all=has_capability('moodle/grade:viewhidden',$context);
        if(!$all && (empty($course->showgrades) || !has_capability('moodle/grade:view',$context))){return [];}
        $rows=[];$withheld=false;$modinfo=get_fast_modinfo($course,$uid);$completion=new \completion_info($course);
        foreach(\grade_item::fetch_all(['courseid'=>$course->id])?:[] as $item){
            if($item->itemtype==='category'){continue;}
            if(!$all && $item->is_hidden()){$withheld=true;continue;}
            $grade=\grade_grade::fetch(['itemid'=>$item->id,'userid'=>$uid]);if(!$all && $grade && $grade->is_hidden()){$withheld=true;continue;}
            $name=$item->itemtype==='course'?'Tổng kết khóa học (theo cấu hình sổ điểm)':$item->get_name();$url=null;$state='Chưa đặt tiêu chí hoàn thành';
            if($item->itemtype==='mod'){
                foreach($modinfo->get_instances_of($item->itemmodule) as $cm){if($cm->instance==$item->iteminstance){
                    if(!$cm->uservisible && !$all){$withheld=true;continue 2;}$url=$cm->url;
                    if($cm->completion){$data=$completion->get_data($cm,false,$uid);$state=$data->completionstate?'Đã hoàn thành':'Chưa hoàn thành';}break;
                }}
            }
            $value=$grade && $grade->finalgrade!==null?(float)$grade->finalgrade:null;
            $rows[]=['name'=>$name,'grade'=>$value,'max'=>(float)$item->grademax,'pass'=>(float)$item->gradepass,'state'=>$state,'url'=>$url,'feedback'=>$grade?trim(strip_tags($grade->feedback??'')):'','total'=>$item->itemtype==='course'];
        }
        // Do not let a visible total disclose a component the learner is not allowed to see.
        if($withheld){foreach($rows as &$row){if($row['total']){$row['grade']=null;$row['feedback']='Tổng kết chờ công bố đủ các thành phần.';}}unset($row);}
        return $rows;
    }
}
