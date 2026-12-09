<?php
namespace local_ssi\form;
defined('MOODLE_INTERNAL') || die();
require_once($CFG->libdir.'/formslib.php');
class schedule extends \moodleform {
    public function definition() {
        $m = $this->_form;
        foreach (['shiftstart'=>'Giờ vào ca','shiftend'=>'Giờ tan ca','latefrom'=>'Bắt đầu tính trễ từ'] as $key=>$label) {
            $m->addElement('text', $key, $label, ['placeholder'=>'08:00','size'=>8,'maxlength'=>5]);
            $m->setType($key, PARAM_RAW_TRIMMED);
            $m->addRule($key, 'Nhập giờ theo định dạng HH:MM.', 'required', null, 'client');
        }
        $m->addElement('static','explanation','','Giờ Việt Nam · Ca trong cùng ngày. Chỉ áp dụng cho lần vào ca tiếp theo; lịch sử giữ nguyên giờ ca đã ghi nhận.');
        $this->add_action_buttons(true, 'Lưu lịch chấm công');
    }
    public function validation($data, $files) {
        $errors = parent::validation($data, $files);
        foreach (['shiftstart','shiftend','latefrom'] as $key) {
            if (!preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $data[$key])) {
                $errors[$key] = 'Nhập giờ hợp lệ, ví dụ 08:30.';
            }
        }
        if (!$errors) {
            if ($data['shiftend'] <= $data['shiftstart']) { $errors['shiftend']='Giờ tan ca phải sau giờ vào ca trong cùng ngày.'; }
            if ($data['latefrom'] < $data['shiftstart'] || $data['latefrom'] >= $data['shiftend']) {
                $errors['latefrom']='Ngưỡng trễ phải từ giờ vào ca và trước giờ tan ca.';
            }
        }
        return $errors;
    }
}
