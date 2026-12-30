// Preview inbox. Delivery and read state are keyed by the source record, never by list order.
export function createPreviewInbox(role, userId) {
  const ledger = new Map();
  const staff = role === 'admin';
  const root = staff ? '/quan-tri' : '/hoc-vien';
  let initial = true;
  return function sync(data) {
    const now = data.serverVnNow.isoUtc;
    const rows = [];
    function add(event_key, title, detail, path, resolved = false, occurredAt) {
      const id = role + '-' + event_key.replaceAll(':', '-');
      let n = ledger.get(id);
      if (!n) {
        n = { id, event_key, target_space: role, created_at: initial && occurredAt && Date.parse(occurredAt) <= Date.parse(now) ? new Date(occurredAt).toISOString() : now, read_at: initial && resolved ? now : null };
        ledger.set(id, n);
      }
      Object.assign(n, { title, detail, link_path: root + path });
      rows.push(n);
    }

    const enrolled = new Set(data.enrollments.filter(e => e.user_id === userId && e.status === 'active').map(e => e.course_id));
    const courses = data.courses.filter(c => c.status === 'Đang mở' && (staff || enrolled.has(c.id)));
    for (const record of data.attendanceRecords) {
      if (record.archived || record.archived_at || (!staff && record.user_id !== userId)) continue;
      const pending = [record.check_in_status, record.check_out_status].includes('Chờ duyệt')
        || data.attendanceCorrections?.some(r => r.attendance_id === record.id && r.status === 'Chờ xử lý');
      if (!pending && !(record.check_in_status || record.check_out_status)) continue;
      const key = 'attendance:' + record.id;
      if (staff && !pending && !ledger.has(role + '-attendance-' + record.id)) continue;
      if (!staff && pending) continue;
      add(key, pending ? 'Yêu cầu xác nhận chấm công' : 'Kết quả chấm công', record.work_date, '/cham-cong', !pending,
        record.updated_at || record.work_date + 'T' + (record.self_clock_out || record.self_clock_in) + '+07:00');
    }
    for (const c of courses) {
      const path = '/khoa-hoc/' + c.id;
      for (const [kind,items] of [['assignment', data.assignments], ['quiz', data.quizzes], ['journal', data.weeklyJournals]]) {
        for (const item of items.filter(x => x.course_id === c.id)) {
          if (kind === 'journal' && !staff && item.learner_id !== userId) continue;
          const title = item.title || 'Nhật ký KPI · ' + item.period_label;
          const submissions = kind === 'quiz' ? data.attempts.filter(a => a.quiz_id === item.id && a.status !== 'Đang làm')
            : data.submissions.filter(s => s.assignment_id === item.id && s.status !== 'Nháp');
          const sent = kind === 'journal' ? ['Đã gửi','Chờ duyệt','Đã duyệt'].includes(item.status)
            : submissions.some(s => (staff || s.learner_id === userId) && s.status !== 'Yêu cầu nộp lại');
          const pending = kind === 'journal' ? ['Đã gửi','Chờ duyệt'].includes(item.status)
            : submissions.some(s => ['Đã nộp','Hết giờ tự chốt'].includes(s.status));
          const key = (staff ? 'review:' : 'due:') + kind + ':' + item.id;
          if (staff && !sent && !ledger.has(role + '-review-' + kind + '-' + item.id)) continue;
          const days = (Date.parse(item.due_at) - Date.parse(now)) / 86400000;
          if (!staff && !(days <= 7 && days >= -7) && !ledger.has(role + '-due-' + kind + '-' + item.id)) continue;
          const occurredAt = kind === 'journal' ? item.updated_at : submissions
            .filter(s => staff || s.learner_id === userId).map(s => s.submitted_at).filter(Boolean).sort().at(-1);
          add(key, title, c.name, path, staff ? !pending : sent, occurredAt);
        }
      }
    }
    const sessions = data.trainingSessions.filter(s => courses.some(c => c.id === s.course_id))
      .sort((a,b) => Date.parse(a.scheduled_start)-Date.parse(b.scheduled_start));
    const next = sessions.find(s => Date.parse(s.scheduled_start) > Date.parse(now));
    for (const s of sessions) {
      if (s !== next && !ledger.has(role + '-session-' + s.id)) continue;
      add('session:' + s.id, 'Buổi đào tạo sắp tới', s.title, '/lich-hoc', true);
    }
    initial = false;
    return rows.sort((a,b) => b.created_at.localeCompare(a.created_at) || Number(!!a.read_at) - Number(!!b.read_at));
  };
}
