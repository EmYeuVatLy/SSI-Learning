-- Admin may enter a learner's weekly journal while keeping the learner,
-- reviewer and KPI publication roles distinct. Every edit keeps its actor.
CREATE FUNCTION public.rpc_admin_create_journal(
 p_course_id uuid,p_period text,p_label text,p_learner_id uuid
) RETURNS public.weekly_journals
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE m public.intake_memberships; j public.weekly_journals; cfg jsonb; deadline jsonb;
 phase jsonb; monday date; due_date date; clock_time text; weekday text;
 day_index integer; week_index integer;
BEGIN
 IF NOT app_is_active_user() OR NOT app_is_admin() THEN RAISE EXCEPTION 'Chỉ quản trị được nhập nhật ký thay học viên'; END IF;
 IF NOT app_can_participate_course(p_course_id) THEN RAISE EXCEPTION 'Khóa học chưa mở hoặc không còn quyền thao tác'; END IF;
 IF p_period IS NULL OR p_period!~'^(20[0-9]{2}|21[0-9]{2})-W(0[1-9]|[1-4][0-9]|5[0-3])$' THEN RAISE EXCEPTION 'Mã tuần cần YYYY-Www'; END IF;
 monday:=to_date(p_period||'-1','IYYY-"W"IW-ID');
 IF to_char(monday,'IYYY-"W"IW')<>p_period THEN RAISE EXCEPTION 'Tuần ISO không tồn tại'; END IF;
 SELECT x.* INTO m FROM intake_memberships x
 JOIN courses c ON c.intake_id=x.intake_id AND c.id=p_course_id
 JOIN course_enrollments ce ON ce.course_id=c.id AND ce.user_id=p_learner_id AND ce.membership_id=x.id AND ce.status='active'
 JOIN profiles p ON p.id=x.user_id AND p.role='learner' AND p.account_status='active'
 WHERE x.user_id=p_learner_id AND x.status='Đang tham gia';
 IF NOT FOUND OR monday+6<m.roadmap_start_date OR monday>(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date THEN
  RAISE EXCEPTION 'Học viên không có ghi danh đang hoạt động hoặc tuần ngoài lộ trình';
 END IF;
 SELECT config INTO cfg FROM program_versions WHERE id=m.program_version_id;
 SELECT value INTO deadline FROM system_settings WHERE key='journal_deadline';
 weekday:=coalesce(deadline->>'dayOfWeek',cfg#>>'{kpi,journalDeadlineDay}','Chủ nhật');
 day_index:=array_position(ARRAY['Thứ hai','Thứ ba','Thứ tư','Thứ năm','Thứ sáu','Thứ bảy','Chủ nhật'],weekday);
 IF day_index IS NULL THEN RAISE EXCEPTION 'Cấu hình thứ của hạn nộp không hợp lệ'; END IF;
 due_date:=monday+CASE WHEN day_index=7 THEN 6 ELSE 6+day_index END;
 clock_time:=CASE WHEN deadline IS NULL THEN coalesce(cfg#>>'{kpi,journalDeadlineTime}','20:00') ELSE lpad((deadline->>'hour'),2,'0')||':'||lpad((deadline->>'minute'),2,'0') END;
 IF clock_time!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'Hạn nộp không hợp lệ'; END IF;
 week_index:=((monday-date_trunc('week',m.roadmap_start_date::timestamp)::date)/7)+1;
 SELECT x INTO phase FROM jsonb_array_elements(cfg#>'{templates,roadmapPhases}') x
 WHERE week_index BETWEEN (x->>'weekFrom')::integer AND (x->>'weekTo')::integer LIMIT 1;
 IF phase IS NULL THEN RAISE EXCEPTION 'Chưa có cấu hình giai đoạn cho tuần này'; END IF;
 INSERT INTO weekly_journals(membership_id,course_id,learner_id,period_code,period_label,roadmap_phase,due_at)
 VALUES(m.id,p_course_id,p_learner_id,p_period,left(coalesce(p_label,p_period),120),phase->>'title',
 (due_date+clock_time::time) AT TIME ZONE 'Asia/Ho_Chi_Minh')
 ON CONFLICT(membership_id,period_code) DO NOTHING RETURNING * INTO j;
 IF FOUND THEN
  INSERT INTO weekly_journal_revisions(journal_id,revision_number,status,snapshot,actor_id,reason)
  VALUES(j.id,j.revision,j.status,jsonb_build_object('work_summary',j.work_summary,'results_summary',j.results_summary,
  'blockers_summary',j.blockers_summary,'next_plan',j.next_plan,'kpi_metrics',j.kpi_metrics),auth.uid(),
  'Quản trị khởi tạo nhật ký thay học viên');
 ELSE
  SELECT * INTO j FROM weekly_journals WHERE membership_id=m.id AND period_code=p_period;
 END IF;
 RETURN j;
END $$;
REVOKE ALL ON FUNCTION public.rpc_admin_create_journal(uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_admin_create_journal(uuid,text,text,uuid) TO authenticated;

-- Extend the existing revision-locked state machine. A review never edits
-- learner content, and an admin edit never approves or publishes KPI.
DO $$ DECLARE definition text; previous text; BEGIN
 SELECT pg_get_functiondef('public.rpc_transition_journal(uuid,integer,text,text,text,text,text,text,jsonb,jsonb,jsonb,numeric,text)'::regprocedure) INTO definition;
 previous:=definition;
 definition:=replace(definition,
 '  ELSIF v_is_reviewer AND p_next_status IN (''Đã duyệt'', ''Yêu cầu sửa'', ''Mở lại'') THEN',
 $branch$  ELSIF public.app_is_admin() AND p_next_status IN ('Nháp', 'Đã gửi') THEN
    IF v_journal.learner_id=v_actor OR v_journal.status NOT IN ('Nháp','Yêu cầu sửa','Mở lại','Đã gửi')
       OR (v_journal.status='Đã gửi' AND p_next_status<>'Đã gửi') THEN
      RAISE EXCEPTION 'Trạng thái nhật ký không cho phép quản trị sửa nội dung';
    END IF;
    IF length(btrim(coalesce(p_reason,'')))<3 THEN RAISE EXCEPTION 'Quản trị cần ghi lý do khi nhập thay học viên'; END IF;
    IF NOT app_can_participate_course(v_journal.course_id) OR NOT EXISTS(
      SELECT 1 FROM intake_memberships m JOIN course_enrollments ce ON ce.membership_id=m.id
      WHERE m.id=v_journal.membership_id AND m.user_id=v_journal.learner_id AND m.status='Đang tham gia'
      AND ce.course_id=v_journal.course_id AND ce.user_id=m.user_id AND ce.status='active'
    ) THEN RAISE EXCEPTION 'Học viên hoặc khóa học không còn quyền thao tác'; END IF;
  ELSIF v_is_reviewer AND p_next_status IN ('Đã duyệt', 'Yêu cầu sửa', 'Mở lại') THEN$branch$);
 IF definition=previous THEN RAISE EXCEPTION 'Không tìm thấy nhánh quyền duyệt nhật ký'; END IF;
 previous:=definition;
 definition:=replace(definition,
 '    IF p_next_status IN (''Yêu cầu sửa'', ''Mở lại'') AND length(trim(COALESCE(p_reason, ''''))) < 3 THEN',
 $review$    IF p_work_summary IS NOT NULL OR p_results_summary IS NOT NULL OR p_blockers_summary IS NOT NULL
       OR p_next_plan IS NOT NULL OR p_evidence_links IS NOT NULL OR p_kpi_metrics IS NOT NULL THEN
      RAISE EXCEPTION 'Duyệt nhật ký không được sửa nội dung hoặc KPI';
    END IF;
    IF length(trim(COALESCE(p_reason, ''))) < 3 THEN$review$);
 IF definition=previous THEN RAISE EXCEPTION 'Không tìm thấy kiểm tra lý do duyệt nhật ký'; END IF;
 definition:=replace(definition,'Yêu cầu sửa hoặc mở lại nhật ký bắt buộc nhập lý do.','Duyệt nhật ký bắt buộc nhập lý do.');
 EXECUTE definition;
END $$;
