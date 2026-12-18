-- Correct reporting semantics without changing source records, deadlines, grants or RLS.
-- KPI/journals belong to their ISO week, not to the later submission deadline.
-- Additive JSON fields preserve compatibility with installed 0.3.0 clients.
CREATE OR REPLACE FUNCTION public.rpc_performance_dashboard(p_from date,p_to date,p_intake uuid DEFAULT NULL,p_course uuid DEFAULT NULL,p_mentor uuid DEFAULT NULL,p_learner uuid DEFAULT NULL,p_status text DEFAULT NULL,p_page integer DEFAULT 1,p_size integer DEFAULT 20)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public,pg_temp AS $$
DECLARE result jsonb;actor_role text:=app_current_role();start_at timestamptz;end_at timestamptz;
BEGIN
 IF NOT app_has_live_session() OR NOT app_is_active_user() OR actor_role NOT IN ('admin','mentor','learner') THEN RAISE EXCEPTION 'FORBIDDEN: Ngoài quyền dashboard';END IF;
 IF EXISTS(SELECT 1 FROM profiles WHERE id=auth.uid() AND must_change_password) THEN RAISE EXCEPTION 'FORBIDDEN: Cần đổi mật khẩu';END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to-p_from>366 OR p_page<1 OR p_size<1 OR p_size>100 THEN RAISE EXCEPTION 'INVALID_FILTER';END IF;
 IF actor_role<>'admin' AND p_mentor IS NOT NULL THEN RAISE EXCEPTION 'FORBIDDEN: Bộ lọc mentor';END IF;
 IF actor_role='learner' AND p_learner IS NOT NULL AND p_learner<>auth.uid() THEN RAISE EXCEPTION 'FORBIDDEN: Ngoài hồ sơ';END IF;
 IF p_status IS NOT NULL AND p_status NOT IN ('Đạt','Cần cải thiện','Cần hỗ trợ','Chờ duyệt','Thiếu dữ liệu') THEN RAISE EXCEPTION 'INVALID_FILTER';END IF;
 IF p_intake IS NOT NULL AND NOT EXISTS(SELECT 1 FROM intakes WHERE id=p_intake AND (app_is_admin() OR app_is_assigned_mentor(id) OR EXISTS(SELECT 1 FROM intake_memberships m WHERE m.intake_id=intakes.id AND m.user_id=auth.uid()))) THEN RAISE EXCEPTION 'FORBIDDEN: Ngoài đợt';END IF;
 IF p_course IS NOT NULL AND NOT app_can_access_course(p_course) THEN RAISE EXCEPTION 'FORBIDDEN: Ngoài khóa';END IF;
 start_at:=p_from::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh';end_at:=(p_to+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh';
 WITH members AS MATERIALIZED (
  SELECT m.* FROM intake_memberships m JOIN profiles p ON p.id=m.user_id JOIN intakes i ON i.id=m.intake_id
  WHERE p.role='learner' AND app_can_read_member(m.id) AND (actor_role<>'learner' OR m.user_id=auth.uid())
  AND (p_intake IS NULL OR m.intake_id=p_intake) AND (p_learner IS NULL OR m.user_id=p_learner)
  AND m.internship_start_date<=p_to AND coalesce(m.end_date,i.end_date)>=p_from
  AND (p_course IS NULL OR EXISTS(SELECT 1 FROM course_enrollments e WHERE e.membership_id=m.id AND e.course_id=p_course))
  AND (p_mentor IS NULL OR EXISTS(SELECT 1 FROM intake_mentors im WHERE im.intake_id=m.intake_id AND im.mentor_id=p_mentor AND im.is_active))
 ), enrolled AS MATERIALIZED (
  SELECT DISTINCT e.user_id,e.course_id FROM course_enrollments e JOIN members m ON m.id=e.membership_id JOIN courses c ON c.id=e.course_id
  WHERE (p_course IS NULL OR e.course_id=p_course) AND app_can_access_course(c.id)
 ), journals AS MATERIALIZED (
  SELECT j.*,to_date(j.period_code||'-1','IYYY-"W"IW-ID') AS period_start FROM weekly_journals j JOIN members m ON m.id=j.membership_id
  WHERE to_date(j.period_code||'-1','IYYY-"W"IW-ID')<=p_to
  AND to_date(j.period_code||'-1','IYYY-"W"IW-ID')+6>=p_from AND (p_course IS NULL OR j.course_id=p_course)
 ), snapshots AS MATERIALIZED (
  SELECT DISTINCT ON(s.learner_id,s.period_code) s.*,j.due_at,j.course_id,j.period_label,j.period_start FROM kpi_snapshots s JOIN journals j ON j.id=s.journal_id
  WHERE s.published AND s.overall_percent IS NOT NULL ORDER BY s.learner_id,s.period_code,s.frozen_at DESC,s.id
 ), latest AS MATERIALIZED (
  SELECT DISTINCT ON(learner_id) * FROM snapshots ORDER BY learner_id,period_start DESC,frozen_at DESC,id
 ), people AS MATERIALIZED (
  SELECT p.id,p.code,p.full_name AS name,l.overall_percent AS kpi,l.classification,l.period_label,
  CASE WHEN l.id IS NOT NULL THEN l.classification WHEN EXISTS(SELECT 1 FROM journals j WHERE j.learner_id=p.id AND j.status='Đã gửi') THEN 'Chờ duyệt' ELSE 'Thiếu dữ liệu' END AS status,
  (SELECT count(*) FROM checklist_items x JOIN members m ON m.id=x.membership_id WHERE x.learner_id=p.id AND (p_course IS NULL OR x.course_id=p_course) AND x.status='Đã duyệt') AS checklist_done,
  (SELECT count(*) FROM checklist_items x JOIN members m ON m.id=x.membership_id WHERE x.learner_id=p.id AND (p_course IS NULL OR x.course_id=p_course)) AS checklist_total,
  (SELECT count(*) FROM attendance_records a WHERE a.user_id=p.id AND NOT a.archived AND a.work_date BETWEEN p_from AND p_to AND EXISTS(SELECT 1 FROM members m WHERE m.user_id=p.id AND m.intake_id=a.intake_id) AND a.check_in_status='Đã xác nhận' AND a.check_out_status='Đã xác nhận') AS attendance_confirmed,
  (SELECT count(*) FROM attendance_records a WHERE a.user_id=p.id AND NOT a.archived AND a.work_date BETWEEN p_from AND p_to AND EXISTS(SELECT 1 FROM members m WHERE m.user_id=p.id AND m.intake_id=a.intake_id) AND (a.check_in_status='Chờ duyệt' OR a.check_out_status='Chờ duyệt')) AS attendance_pending,
  (SELECT count(*) FROM assignments a JOIN enrolled e ON e.course_id=a.course_id AND e.user_id=p.id WHERE a.due_at>=start_at AND a.due_at<least(end_at,now())) AS assignments_due,
  (SELECT count(*) FROM assignments a JOIN enrolled e ON e.course_id=a.course_id AND e.user_id=p.id WHERE a.due_at>=start_at AND a.due_at<least(end_at,now()) AND EXISTS(SELECT 1 FROM assignment_submissions s WHERE s.assignment_id=a.id AND s.learner_id=p.id AND s.submitted_at IS NOT NULL AND s.submitted_at<=a.due_at)) AS assignments_on_time,
  (SELECT count(*) FROM assignments a JOIN enrolled e ON e.course_id=a.course_id AND e.user_id=p.id WHERE a.due_at>=start_at AND a.due_at<least(end_at,now()) AND NOT EXISTS(SELECT 1 FROM assignment_submissions s WHERE s.assignment_id=a.id AND s.learner_id=p.id AND s.submitted_at IS NOT NULL)) AS assignments_overdue,
  (SELECT count(*) FROM mentoring_tasks t WHERE t.learner_id=p.id AND t.due_at>=start_at AND t.due_at<least(end_at,now()) AND t.status IN ('Chưa nộp','Nháp','Yêu cầu sửa') AND EXISTS(SELECT 1 FROM members m WHERE m.user_id=p.id AND m.intake_id=t.intake_id) AND (p_course IS NULL OR t.course_id=p_course)) AS tasks_overdue,
  (SELECT count(*) FROM journals j WHERE j.learner_id=p.id AND j.status='Đã gửi') AS journals_pending,
  (SELECT count(*) FROM assignment_submissions s JOIN assignments a ON a.id=s.assignment_id JOIN enrolled e ON e.course_id=a.course_id AND e.user_id=s.learner_id WHERE s.learner_id=p.id AND s.status='Đã nộp' AND a.due_at>=start_at AND a.due_at<end_at) AS submissions_pending,
  (SELECT count(*) FROM rpc_read_quiz_attempts() a JOIN quizzes q ON q.id=a.quiz_id JOIN enrolled e ON e.course_id=q.course_id AND e.user_id=a.learner_id WHERE a.learner_id=p.id AND a.status IN ('Đã nộp','Hết giờ tự chốt') AND a.total_score IS NULL AND a.submitted_at>=start_at AND a.submitted_at<end_at) AS quizzes_pending,
  (SELECT count(*) FROM work_schedule_requests w WHERE w.learner_id=p.id AND w.status='pending' AND EXISTS(SELECT 1 FROM members m WHERE m.id=w.membership_id)) AS schedules_pending,
  (SELECT count(*) FROM work_day_exceptions w WHERE w.learner_id=p.id AND w.status='pending' AND EXISTS(SELECT 1 FROM members m WHERE m.id=w.membership_id)) AS exceptions_pending
  FROM profiles p LEFT JOIN latest l ON l.learner_id=p.id WHERE EXISTS(SELECT 1 FROM members m WHERE m.user_id=p.id)
 ), filtered AS MATERIALIZED (SELECT * FROM people WHERE p_status IS NULL OR status=p_status),
 page_rows AS (SELECT * FROM filtered ORDER BY code,id LIMIT p_size OFFSET (p_page-1)*p_size),
 mentor_rows AS MATERIALIZED (
  SELECT p.id,p.code,p.full_name AS name,
  (SELECT count(DISTINCT m.user_id) FROM members m JOIN intake_mentors im ON im.intake_id=m.intake_id WHERE im.mentor_id=p.id AND im.is_active) AS learners,
  (SELECT count(*) FROM mentor_work_tasks t WHERE t.mentor_id=p.id AND t.due_at>=start_at AND t.due_at<end_at AND (p_intake IS NULL OR t.intake_id=p_intake) AND (p_course IS NULL OR t.course_id=p_course)) AS assigned,
  (SELECT count(*) FROM mentor_work_tasks t WHERE t.mentor_id=p.id AND t.due_at>=start_at AND t.due_at<least(end_at,now()) AND (p_intake IS NULL OR t.intake_id=p_intake) AND (p_course IS NULL OR t.course_id=p_course)) AS due,
  (SELECT count(*) FROM mentor_work_tasks t WHERE t.mentor_id=p.id AND t.due_at>=start_at AND t.due_at<least(end_at,now()) AND t.submitted_at<=t.due_at AND (p_intake IS NULL OR t.intake_id=p_intake) AND (p_course IS NULL OR t.course_id=p_course)) AS reported_on_time,
  (SELECT count(*) FROM mentor_work_tasks t WHERE t.mentor_id=p.id AND t.due_at>=start_at AND t.due_at<end_at AND t.status='Đã duyệt' AND (p_intake IS NULL OR t.intake_id=p_intake) AND (p_course IS NULL OR t.course_id=p_course)) AS approved,
  (SELECT count(*) FROM mentor_work_tasks t WHERE t.mentor_id=p.id AND t.due_at>=start_at AND t.due_at<end_at AND t.status='Đã báo cáo' AND (p_intake IS NULL OR t.intake_id=p_intake) AND (p_course IS NULL OR t.course_id=p_course)) AS pending,
  (SELECT count(*) FROM mentor_work_tasks t WHERE t.mentor_id=p.id AND t.due_at>=start_at AND t.due_at<least(end_at,now()) AND t.status IN ('Đã giao','Yêu cầu sửa') AND (p_intake IS NULL OR t.intake_id=p_intake) AND (p_course IS NULL OR t.course_id=p_course)) AS overdue,
  (SELECT count(*) FROM performance_events ev WHERE ev.actor_id=p.id AND ev.action='review' AND ev.occurred_at>=start_at AND ev.occurred_at<end_at AND (p_intake IS NULL OR ev.intake_id=p_intake) AND (p_course IS NULL OR ev.course_id=p_course)) AS reviews,
  (SELECT count(*) FROM mentoring_meetings mm WHERE mm.mentor_id=p.id AND mm.meeting_at>=start_at AND mm.meeting_at<end_at AND (p_intake IS NULL OR mm.intake_id=p_intake) AND (p_course IS NULL OR mm.course_id=p_course)) AS meetings
  FROM profiles p WHERE actor_role='admin' AND p.role IN ('mentor','admin') AND (p_mentor IS NULL OR p.id=p_mentor)
  AND (EXISTS(SELECT 1 FROM intake_mentors im JOIN intakes i ON i.id=im.intake_id WHERE im.mentor_id=p.id AND im.is_active AND (p_intake IS NULL OR im.intake_id=p_intake) AND (p_course IS NULL OR EXISTS(SELECT 1 FROM courses c WHERE c.id=p_course AND c.intake_id=i.id))) OR EXISTS(SELECT 1 FROM mentor_work_tasks t WHERE t.mentor_id=p.id AND t.due_at>=start_at AND t.due_at<end_at AND (p_intake IS NULL OR t.intake_id=p_intake) AND (p_course IS NULL OR t.course_id=p_course)))
 )
 SELECT jsonb_build_object(
 'asOf',now(),'from',p_from,'to',p_to,'role',actor_role,'scopeModel','intake-assignment','journalPeriodBasis','iso-week-overlap','trackingSince',(SELECT enabled_at FROM performance_tracking_state),
 'summary',jsonb_build_object('learners',(SELECT count(*) FROM filtered),'published',(SELECT count(kpi) FROM filtered),'kpiAverage',(SELECT round(avg(kpi),2) FROM filtered),'overdue',(SELECT coalesce(sum(assignments_overdue+tasks_overdue),0) FROM filtered),'pending',(SELECT coalesce(sum(journals_pending+submissions_pending+quizzes_pending+attendance_pending+schedules_pending+exceptions_pending),0) FROM filtered)),
 'statuses',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT status,count(*) AS count FROM people GROUP BY status ORDER BY status)x),
 'trend',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.due),'[]') FROM (SELECT period_code,min(period_label) AS label,min(period_start) AS due,count(*) AS count,round(avg(overall_percent),2) AS value FROM snapshots WHERE learner_id IN (SELECT id FROM filtered) GROUP BY period_code ORDER BY min(period_start) LIMIT 54)x),
 'rows',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY code,id),'[]') FROM page_rows x),'total',(SELECT count(*) FROM filtered),'page',p_page,'pageSize',p_size,
 'mentorTotal',(SELECT count(*) FROM mentor_rows),
 'mentorSummary',(SELECT jsonb_build_object('count',count(*),'assigned',coalesce(sum(assigned),0),'due',coalesce(sum(due),0),'onTime',coalesce(sum(reported_on_time),0),'approved',coalesce(sum(approved),0),'pending',coalesce(sum(pending),0),'overdue',coalesce(sum(overdue),0),'reviews',coalesce(sum(reviews),0),'meetings',coalesce(sum(meetings),0)) FROM mentor_rows),
 'mentors',CASE WHEN actor_role='admin' THEN (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY code,id),'[]') FROM (SELECT * FROM mentor_rows ORDER BY code,id LIMIT p_size OFFSET (p_page-1)*p_size)x) ELSE '[]'::jsonb END,
 'intakes',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY code),'[]') FROM (SELECT DISTINCT i.id,i.code,i.name FROM intakes i JOIN intake_memberships m ON m.intake_id=i.id WHERE app_can_read_member(m.id) AND (actor_role<>'learner' OR m.user_id=auth.uid()))x),
 'courses',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY code),'[]') FROM (SELECT DISTINCT c.id,c.code,c.name FROM courses c JOIN course_enrollments e ON e.course_id=c.id JOIN intake_memberships m ON m.id=e.membership_id WHERE app_can_read_member(m.id) AND (actor_role<>'learner' OR m.user_id=auth.uid()) AND (p_intake IS NULL OR c.intake_id=p_intake) AND app_can_access_course(c.id))x),
 'detail',CASE WHEN p_learner IS NOT NULL OR actor_role='learner' THEN (SELECT jsonb_build_object('learner',to_jsonb(p),'kpi',l.breakdown,'kpiSource',l.journal_id,'period',l.period_label,'courseId',l.course_id,'courseName',(SELECT c.name FROM courses c WHERE c.id=l.course_id),
 'periodCode',l.period_code,'periodStart',l.period_start,'periodEnd',l.period_start+6,'kpiDemo',coalesce((l.breakdown->>'demo')::boolean,false),
 'outsidePeriod',(SELECT jsonb_build_object('published',count(*),'latestStart',max(to_date(jj.period_code||'-1','IYYY-"W"IW-ID'))) FROM kpi_snapshots ss JOIN weekly_journals jj ON jj.id=ss.journal_id JOIN members mm ON mm.id=jj.membership_id WHERE ss.learner_id=p.id AND ss.published AND ss.overall_percent IS NOT NULL AND (p_course IS NULL OR jj.course_id=p_course) AND (to_date(jj.period_code||'-1','IYYY-"W"IW-ID')>p_to OR to_date(jj.period_code||'-1','IYYY-"W"IW-ID')+6<p_from)),
 'journals',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY due_at DESC),'[]') FROM (SELECT j.id,j.course_id,j.period_code,j.period_start,j.period_start+6 AS period_end,j.period_label,j.due_at,j.status,j.kpi_published,CASE WHEN j.kpi_published THEN j.kpi_summary ELSE NULL END AS published_summary FROM journals j WHERE j.learner_id=p.id ORDER BY due_at DESC LIMIT 30)x),
 'todo',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY due_at),'[]') FROM (
 SELECT a.id,a.course_id,a.title,a.due_at,'Bài tập cần nộp'::text AS kind FROM assignments a JOIN enrolled e ON e.user_id=p.id AND e.course_id=a.course_id WHERE a.due_at>=start_at AND a.due_at<end_at AND NOT EXISTS(SELECT 1 FROM assignment_submissions ss WHERE ss.assignment_id=a.id AND ss.learner_id=p.id AND ss.status IN ('Đã nộp','Đã chấm'))
 UNION ALL SELECT t.id,t.course_id,t.title,t.due_at,'Nhiệm vụ cần hoàn thành' FROM mentoring_tasks t WHERE t.learner_id=p.id AND t.due_at>=start_at AND t.due_at<end_at AND t.status IN ('Chưa nộp','Yêu cầu sửa') AND EXISTS(SELECT 1 FROM members m WHERE m.user_id=p.id AND m.intake_id=t.intake_id) AND (p_course IS NULL OR t.course_id=p_course)
 ORDER BY due_at LIMIT 20)x),
 'feedback',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT a.title,s.feedback,s.score,a.max_score FROM rpc_read_submissions() s JOIN assignments a ON a.id=s.assignment_id JOIN enrolled e ON e.user_id=s.learner_id AND e.course_id=a.course_id WHERE s.learner_id=p.id AND s.graded_at IS NOT NULL AND NOT a.is_hidden_score AND a.due_at>=start_at AND a.due_at<end_at ORDER BY s.graded_at DESC LIMIT 20)x),
 'assignments',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY due_at DESC),'[]') FROM (SELECT a.id,a.course_id,a.title,a.due_at,coalesce(s.status,'Chưa nộp') AS status,s.submitted_at,s.is_late,a.is_hidden_score AS score_hidden,CASE WHEN NOT a.is_hidden_score THEN s.score ELSE NULL END AS score,a.max_score,CASE WHEN NOT a.is_hidden_score THEN s.feedback ELSE '' END AS feedback FROM assignments a JOIN enrolled e ON e.course_id=a.course_id AND e.user_id=p.id LEFT JOIN rpc_read_submissions() s ON s.assignment_id=a.id AND s.learner_id=p.id WHERE a.due_at>=start_at AND a.due_at<end_at ORDER BY a.due_at DESC,a.id LIMIT 30)x),
 'quizzes',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT q.id AS quiz_id,a.id AS attempt_id,q.course_id,q.title,CASE WHEN NOT q.is_hidden_score AND a.status='Đã chấm' THEN a.total_score ELSE NULL END AS total_score,q.max_score,a.status,q.is_hidden_score AS score_hidden,a.submitted_at FROM rpc_read_quiz_attempts() a JOIN quizzes q ON q.id=a.quiz_id JOIN enrolled e ON e.user_id=a.learner_id AND e.course_id=q.course_id WHERE a.learner_id=p.id AND a.status IN ('Đã nộp','Đã chấm','Hết giờ tự chốt') AND a.submitted_at>=start_at AND a.submitted_at<end_at ORDER BY a.submitted_at DESC,a.id LIMIT 20)x)) FROM people p LEFT JOIN latest l ON l.learner_id=p.id WHERE p.id=coalesce(p_learner,auth.uid())) ELSE NULL END
 ) INTO result;
 IF p_learner IS NOT NULL AND NOT EXISTS(SELECT 1 FROM intake_memberships m WHERE m.user_id=p_learner AND app_can_read_member(m.id) AND (p_intake IS NULL OR m.intake_id=p_intake)) THEN RAISE EXCEPTION 'FORBIDDEN: Ngoài hồ sơ';END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.rpc_performance_dashboard(date,date,uuid,uuid,uuid,uuid,text,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_performance_dashboard(date,date,uuid,uuid,uuid,uuid,text,integer,integer) TO authenticated;
