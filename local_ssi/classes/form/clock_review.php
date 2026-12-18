<?php
namespace local_ssi\form;
defined('MOODLE_INTERNAL') || die();
require_once($CFG->libdir.'/formslib.php');
class clock_review extends \moodleform {
    protected function definition(){
        $m=$this->_form;
        \MoodleQuickForm::registerElementType('ssi_date',__DIR__.'/date_input.php','\\local_ssi\\form\\date_input');
        $m->addElement('hidden','revision',0);$m->setType('revision',PARAM_INT);
        $m->addElement('hidden','recordhash','');$m->setType('recordhash',PARAM_ALPHANUM);
        $m->addElement('select','decision','Quyết định',['approved'=>'Xác nhận đã đối chiếu thực tế','rejected'=>'Từ chối ghi nhận này']);
        $m->setType('decision',PARAM_ALPHA);
        $m->addElement('ssi_date','observedat','Ngày giờ thực tế (giờ Việt Nam)',[
            'type'=>'datetime-local','step'=>1,'max'=>(new \DateTimeImmutable('now',new \DateTimeZone('Asia/Ho_Chi_Minh')))->format('Y-m-d\TH:i:s')]);
        $m->setType('observedat',PARAM_RAW_TRIMMED);
        if(optional_param('event','in',PARAM_ALPHA)==='in'){
            $m->addElement('select','arrivalstatus','Kết luận giờ vào',['auto'=>'Tính theo giờ thực tế và lịch ca','ontime'=>'Đúng giờ theo đối chiếu admin','late'=>'Đi trễ theo đối chiếu admin']);$m->setType('arrivalstatus',PARAM_ALPHA);
            $m->addElement('text','lateoverride','Số phút trễ (chỉ khi admin kết luận đi trễ)');$m->setType('lateoverride',PARAM_INT);$m->setDefault('lateoverride',0);
        }
        $m->addElement('textarea','reason','Căn cứ xác nhận / lý do từ chối',['rows'=>4,'cols'=>55]);$m->setType('reason',PARAM_RAW_TRIMMED);
        $m->addRule('reason','Cần ghi căn cứ hoặc lý do.','required',null,'server');
        $this->add_action_buttons(true,'Lưu xác nhận');
    }
    public function validation($data,$files){
        $errors=parent::validation($data,$files);
        if(($data['decision']??'')==='approved'){
            try{\local_ssi_clock_observed($data['observedat']??'');}catch(\Throwable $e){$errors['observedat']='Chọn ngày giờ thực tế hợp lệ.';}
        }
        if(\core_text::strlen(trim($data['reason']??''))<3){$errors['reason']='Nhập căn cứ hoặc lý do từ 3 ký tự.';}
        return $errors;
    }
}
