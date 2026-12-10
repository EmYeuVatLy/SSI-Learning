<?php
namespace local_ssi\form;
defined('MOODLE_INTERNAL') || die();
require_once($CFG->libdir.'/formslib.php');
use local_ssi\local\service;

/** Accessible Moodle forms provide CSRF, typed cleaning, labels and server-side required validation. */
class internship extends \moodleform {
    protected function definition() {
        $m=$this->_form; $c=$this->_customdata; $kind=$c['kind'];
        \MoodleQuickForm::registerElementType('ssi_date',__DIR__.'/date_input.php','\\local_ssi\\form\\date_input');
        $m->addElement('hidden','kind',$kind); $m->setType('kind',PARAM_ALPHA);
        $m->addElement('hidden','revision',0); $m->setType('revision',PARAM_INT);
        // Keep the legacy date renderer's fieldset outside all native details.
        // Otherwise its implicit closing tags can move the submit button out of the form.
        if($kind==='policy'){$m->addElement('header','policywrapper','');$m->setExpanded('policywrapper',true);}
        $section=false; $subsection=false;
        foreach ($c['fields'] as $key=>$spec) {
            [$label,$type,$options]=$spec+['','text',[]];
            if($kind==='policy' && in_array($type,['header','subheader'],true)) {
                if($subsection){$m->addElement('html','</div></details>');$subsection=false;}
                if($type==='header' && $section){$m->addElement('html','</div></details>');$section=false;}
                $open=(!$section && $key==='generalheader') || $_SERVER['REQUEST_METHOD']==='POST';
                $m->addElement('html','<details class="ssi-policy-'.($type==='header'?'section':'subsection').'" id="ssi-'.s($key).'"'.($open?' open':'').'><summary>'.s($label).'</summary><div class="ssi-policy-fields">');
                if($type==='header'){$section=true;}else{$subsection=true;}
                continue;
            }
            if ($type==='header') { $m->addElement('header',$key,$label); $m->setExpanded($key,false); continue; }
            if ($type==='select') { $m->addElement('select',$key,$label,$options); }
            elseif ($type==='textarea') { $m->addElement('textarea',$key,$label,['rows'=>5,'cols'=>50]); }
            elseif ($type==='static') { $m->addElement('static',$key,$label,$options); continue; }
            else {
                $element=$m->addElement($type==='date'?'ssi_date':'text',$key,$label,['size'=>50]);
                if ($type==='date') {
                    $m->setDefault($key,\local_ssi\local\policy::today());
                }
            }
            $m->setType($key,in_array($type,['textarea','metric'])?PARAM_RAW_TRIMMED:PARAM_TEXT);
            if (!in_array($key,$c['optional']??[],true)) { $m->addRule($key,'Bắt buộc','required',null,'server'); if($type==='date'){$element->updateAttributes(['aria-required'=>'true']);} }
        }
        if($subsection){$m->addElement('html','</div></details>');}
        if($section){$m->addElement('html','</div></details>');}
        if (!empty($c['hint'])) { $m->addElement('static','hint','',s($c['hint'])); }
        $this->add_action_buttons(true,$c['submit']??'Lưu thay đổi');
    }
    public function validation($data,$files) {
        $errors=parent::validation($data,$files);
        foreach ($this->_customdata['fields'] as $key=>$spec) {
            if ($spec[1]==='date' && !empty($data[$key])) {
                try { \local_ssi\local\policy::date($data[$key]); }
                catch (\Throwable $e) { $errors[$key]='Ngày không hợp lệ, dùng YYYY-MM-DD.'; }
            }
        }
        if($this->_customdata['kind']==='batch' && empty($errors['trainingstart']) && empty($errors['enddate']) && ($data['enddate']??'')<($data['trainingstart']??'')) {
            $errors['enddate']='Ngày kết thúc phải từ ngày bắt đầu đào tạo trở đi.';
        }
        return $errors;
    }
}
