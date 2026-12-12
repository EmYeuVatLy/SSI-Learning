-- A single transaction claims notification delivery and records its ledger entry.
-- Authenticated mentors can only sweep their assigned intakes; service cron has full scope.
CREATE FUNCTION public.rpc_send_due_reminders() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_count integer;
BEGIN
 IF auth.role()<>'service_role' AND NOT (app_is_admin() OR (app_is_active_user() AND app_current_role()='mentor')) THEN
   RAISE EXCEPTION 'Không có quyền gửi nhắc hạn';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('ssi-reminders',0));
 WITH eligible AS (
   SELECT ce.course_id,ce.user_id,c.intake_id FROM course_enrollments ce
   JOIN courses c ON c.id=ce.course_id
   JOIN intake_memberships m ON m.id=ce.membership_id AND m.user_id=ce.user_id
   JOIN profiles p ON p.id=ce.user_id
   WHERE ce.status='active' AND m.status='Đang tham gia' AND p.account_status='active'
   AND c.status='Đang mở'
   AND (auth.role()='service_role' OR app_is_admin() OR app_is_assigned_mentor(c.intake_id))
 ), candidates AS (
   SELECT j.learner_id recipient_id,j.course_id,'journal:'||j.id::text||':'||j.status event,
     'Nhắc hạn: '||j.period_label title,j.due_at
   FROM weekly_journals j JOIN eligible e ON e.course_id=j.course_id AND e.user_id=j.learner_id
   WHERE j.status IN ('Nháp','Yêu cầu sửa','Mở lại')
   UNION ALL
   SELECT e.user_id,a.course_id,'assignment:'||a.id::text,'Sắp hết hạn bài tập: '||a.title,a.due_at
   FROM assignments a JOIN eligible e ON e.course_id=a.course_id
   WHERE NOT EXISTS(SELECT 1 FROM assignment_submissions s WHERE s.assignment_id=a.id AND s.learner_id=e.user_id AND s.status IN ('Đã nộp','Đã chấm'))
   UNION ALL
   SELECT e.user_id,q.course_id,'quiz:'||q.id::text,'Sắp hết hạn kiểm tra: '||q.title,q.due_at
   FROM quizzes q JOIN eligible e ON e.course_id=q.course_id
   WHERE NOT EXISTS(SELECT 1 FROM quiz_attempts a WHERE a.quiz_id=q.id AND a.learner_id=e.user_id AND a.status<>'Đang làm')
 ), delivered AS (
   INSERT INTO notifications(recipient_id,target_space,event_key,title,detail,link_path)
   SELECT DISTINCT recipient_id,'learner','due:'||event||':'||(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
     title,'Hạn nộp: '||to_char(due_at AT TIME ZONE 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI')||' (giờ Việt Nam).',
     '/hoc-vien/khoa-hoc/'||course_id
   FROM candidates WHERE due_at BETWEEN now()-interval '7 days' AND now()+interval '24 hours'
   ON CONFLICT(recipient_id,event_key) WHERE event_key IS NOT NULL DO NOTHING
   RETURNING recipient_id,event_key
 ), ledger AS (
   INSERT INTO notification_delivery_ledger(job_key)
   SELECT recipient_id::text||':'||event_key FROM delivered ON CONFLICT(job_key) DO NOTHING RETURNING id
 ) SELECT count(*) INTO v_count FROM delivered;
 RETURN v_count;
END $$;
REVOKE ALL ON FUNCTION public.rpc_send_due_reminders() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_send_due_reminders() TO authenticated,service_role;
