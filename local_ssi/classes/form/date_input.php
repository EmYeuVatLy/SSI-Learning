<?php
namespace local_ssi\form;
defined('MOODLE_INTERNAL') || die();
require_once('HTML/QuickForm/text.php');

/** Native ISO date control; Moodle text's Mustache template hardcodes type=text. */
class date_input extends \HTML_QuickForm_text {
    public function __construct($name=null,$label=null,$attributes=null) {
        $type=is_array($attributes) && ($attributes['type']??'')==='datetime-local'?'datetime-local':'date';
        parent::__construct($name,$label,$attributes);
        $this->updateAttributes(['type'=>$type,'class'=>'form-control']);
    }
    public function getHelpButton(){return '';}
}
