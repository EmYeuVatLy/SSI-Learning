<?php
defined('MOODLE_INTERNAL') || die();
function local_ssi_icon(string $name): string {
    $paths = [
        'home'=>'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
        'book'=>'M12 5C8 2 4 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-4-2-7-1-10 1Zm0 0v15',
        'clock'=>'M12 8v5l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
        'calendar'=>'M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2Z',
        'chart'=>'M4 3v18h17M8 16v-4m5 4V8m5 8V5',
        'settings'=>'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z',
        'check'=>'m6 12 4 4 8-8M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
        'search'=>'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
        'help'=>'M9 8a3 3 0 0 1 6 0c0 2-3 2-3 5m0 3v1M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
        'bell'=>'M18 8a6 6 0 0 0-12 0v7l-2 3h16l-2-3V8M10 21h4',
        'user'=>'M4 21v-3a8 8 0 0 1 16 0v3M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    ];
    return '<svg class="ssi-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'.($paths[$name]??$paths['book']).'"/></svg>';
}
function local_ssi_schedule(): object {
    $config = get_config('local_ssi');
    return (object)['shiftstart'=>$config->shiftstart ?? '08:00', 'shiftend'=>$config->shiftend ?? '17:00',
        'latefrom'=>$config->latefrom ?? '08:05'];
}
function local_ssi_workdate(int $time): string {
    return (new DateTimeImmutable('@'.$time))->setTimezone(new DateTimeZone('Asia/Ho_Chi_Minh'))->format('Y-m-d');
}
function local_ssi_shift(int $time): object {
    $date = local_ssi_workdate($time);
    $config = local_ssi_schedule();
    $tz = new DateTimeZone('Asia/Ho_Chi_Minh');
    return (object)['start'=>(new DateTimeImmutable($date.' '.$config->shiftstart, $tz))->getTimestamp(),
        'end'=>(new DateTimeImmutable($date.' '.$config->shiftend, $tz))->getTimestamp(),
        'latefrom'=>(new DateTimeImmutable($date.' '.$config->latefrom, $tz))->getTimestamp()];
}
function local_ssi_status(object $day): string {
    if ($day->legacy) { return 'Lịch sử trước nâng cấp'; }
    $late = (int)ceil(max(0, $day->timein - $day->latefrom) / MINSECS);
    $early = (int)floor(max(0, $day->shiftstart - $day->timein) / MINSECS);
    return $late ? 'Trễ '.$late.' phút' : ($early ? 'Sớm '.$early.' phút' : 'Đúng giờ');
}
function local_ssi_hm(int $time): string {
    return (new DateTimeImmutable('@'.$time))->setTimezone(new DateTimeZone('Asia/Ho_Chi_Minh'))->format('H:i');
}
/** Legacy totals exclude gaps between the original sessions. */
function local_ssi_duration(object $day): ?int {
    global $DB;
    if (!$day->timeout) { return null; }
    if (!$day->legacy) { return $day->timeout-$day->timein; }
    $start = (new DateTimeImmutable($day->workdate, new DateTimeZone('Asia/Ho_Chi_Minh')))->getTimestamp();
    return (int)$DB->get_field_sql('SELECT COALESCE(SUM(CASE WHEN timeout>0 THEN timeout-timein ELSE 0 END),0)
        FROM {local_ssi_clock} WHERE userid=:uid AND timein>=:starttime AND timein<:endtime',
        ['uid'=>$day->userid,'starttime'=>$start,'endtime'=>$start+DAYSECS]);
}
/** The optional clock is only used by CLI regression fixtures, never accepted from HTTP. */
function local_ssi_clock(int $userid, string $action, ?int $now = null, bool $notify = true): bool {
    global $DB;
    if (!in_array($action, ['in','out'], true)) { throw new invalid_parameter_exception('Invalid clock action'); }
    $now = $now ?? time();
    $factory = \core\lock\lock_config::get_lock_factory('local_ssi');
    $lock = $factory->get_lock('clock-' . $userid, 10);
    if (!$lock) { throw new moodle_exception('locktimeout'); }
    try {
        $open = $DB->get_record('local_ssi_daily', ['userid' => $userid, 'timeout' => 0]);
        if ($action === 'in' && !$open && !$DB->record_exists('local_ssi_daily', ['userid'=>$userid,'workdate'=>local_ssi_workdate($now)])) {
            $shift = local_ssi_shift($now);
            $day = (object)['userid'=>$userid,'workdate'=>local_ssi_workdate($now),'timein'=>$now,'timeout'=>0,
                'shiftstart'=>$shift->start,'shiftend'=>$shift->end,'latefrom'=>$shift->latefrom,'legacy'=>0];
            $transaction = $DB->start_delegated_transaction();
            $day->id = $DB->insert_record('local_ssi_daily', $day);
            if ($notify) { local_ssi_notify_clock($day); }
            $transaction->allow_commit();
            return true;
        }
        if ($action === 'out' && $open) {
            $open->timeout = max($now, $open->timein);
            $DB->update_record('local_ssi_daily', $open);
            return true;
        }
        return false;
    } finally { $lock->release(); }
}
function local_ssi_notify_clock(object $day, ?array $recipients = null): void {
    global $DB, $CFG;
    $employee = $DB->get_record('user', ['id'=>$day->userid], '*', MUST_EXIST);
    foreach ($recipients ?? get_admins() as $admin) {
        if ($admin->id == $day->userid || $admin->suspended || $admin->deleted) { continue; }
        $message = new \core\message\message();
        $message->component = 'local_ssi';
        $message->name = 'clockin';
        $message->userfrom = \core_user::get_noreply_user();
        $message->userto = $admin;
        $message->subject = fullname($employee).' vừa vào ca · '.local_ssi_status($day);
        $message->fullmessage = fullname($employee).' ('.$employee->email.') vào ca ngày '.$day->workdate.
            ' lúc '.local_ssi_hm($day->timein).'. '.local_ssi_status($day).'. Giờ Việt Nam. Vui lòng đối soát với thực tế.';
        $message->fullmessageformat = FORMAT_PLAIN;
        $message->fullmessagehtml = '';
        $message->smallmessage = $message->fullmessage;
        $message->notification = 1;
        $message->contexturl = $CFG->wwwroot.'/local/ssi/workforce.php';
        $message->contexturlname = 'Bảng công SSI';
        message_send($message);
    }
}
function local_ssi_course_cover(object $course): ?moodle_url {
    global $CFG;
    require_once($CFG->dirroot.'/course/classes/list_element.php');
    foreach ((new core_course_list_element($course))->get_course_overviewfiles() as $file) {
        if ($file->is_valid_image()) {
            return moodle_url::make_file_url($CFG->wwwroot.'/pluginfile.php', '/'.$file->get_contextid().
                '/'.$file->get_component().'/'.$file->get_filearea().$file->get_filepath().$file->get_filename());
        }
    }
    return null;
}
function local_ssi_can_course_report(context_course $context): bool {
    return has_capability('local/ssi:viewreports', context_system::instance()) ||
        (has_capability('moodle/course:viewparticipants', $context) && has_capability('moodle/grade:viewall', $context));
}
/** Per-course records; work attendance and training attendance are kept distinct. */
function local_ssi_course_people(object $course): array {
    global $DB, $CFG;
    require_once($CFG->libdir.'/completionlib.php');
    $context = context_course::instance($course->id);
    $people = get_enrolled_users($context, 'moodle/course:isincompletionreports', 0, 'u.*', 'u.lastname,u.firstname', 0, 0, true);
    $item = $DB->get_record('grade_items', ['courseid'=>$course->id,'itemtype'=>'course']);
    $grades = $item ? $DB->get_records('grade_grades', ['itemid'=>$item->id], '', 'userid,finalgrade') : [];
    $logs = $DB->get_records_sql('SELECT l.studentid, COUNT(*) AS marked,
        SUM(CASE WHEN st.acronym IN (:present, :late) THEN 1 ELSE 0 END) AS attended
        FROM {attendance_log} l JOIN {attendance_sessions} s ON s.id=l.sessionid
        JOIN {attendance} a ON a.id=s.attendanceid LEFT JOIN {attendance_statuses} st ON st.id=l.statusid
        WHERE a.course=:course GROUP BY l.studentid', ['present'=>'P','late'=>'L','course'=>$course->id]);
    foreach ($people as $person) {
        $p = \core_completion\progress::get_course_progress_percentage($course, $person->id);
        $person->progress = $p === null ? null : (int)round($p);
        $person->finalgrade = $grades[$person->id]->finalgrade ?? null;
        $person->grademax = $item->grademax ?? null;
        $person->attended = $logs[$person->id]->attended ?? 0;
        $person->marked = $logs[$person->id]->marked ?? 0;
    }
    return $people;
}
function local_ssi_report_dates(): array {
    $from = optional_param('from', local_ssi_workdate(time()-30*DAYSECS), PARAM_RAW_TRIMMED);
    $to = optional_param('to', local_ssi_workdate(time()), PARAM_RAW_TRIMMED);
    foreach ([$from,$to] as $date) {
        $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
        if (!$parsed || $parsed->format('Y-m-d') !== $date) { throw new invalid_parameter_exception('Ngày không hợp lệ.'); }
    }
    if ($from > $to || strtotime($to)-strtotime($from) > 366*DAYSECS) {
        throw new invalid_parameter_exception('Chọn khoảng ngày tối đa một năm, từ ngày trước đến ngày sau.');
    }
    return [$from,$to];
}
function local_ssi_work_records(string $from, string $to, int $userid=0): array {
    global $DB;
    if($userid<0){throw new invalid_parameter_exception('Tài khoản không hợp lệ.');}
    $params=['fromdate'=>$from,'todate'=>$to];
    $userwhere='';
    if($userid){$userwhere=' AND t.userid=:userid';$params['userid']=$userid;}
    return $DB->get_records_sql('SELECT t.*,u.username,u.firstname,u.lastname,u.firstnamephonetic,u.lastnamephonetic,
        u.middlename,u.alternatename,u.email FROM {local_ssi_daily} t JOIN {user} u ON u.id=t.userid
        WHERE t.workdate>=:fromdate AND t.workdate<=:todate'.$userwhere.' ORDER BY t.workdate DESC,t.timein DESC', $params);
}
