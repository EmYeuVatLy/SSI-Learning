-- One RLS-enforced, consistent snapshot avoids dozens of HTTP subrequests and
-- the 1000-row PostgREST cap. SECURITY INVOKER never bypasses client policies.
CREATE FUNCTION public.rpc_workspace_bundle() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
DECLARE source record; rows jsonb; result jsonb:='{}';
BEGIN
 IF NOT app_has_live_session() THEN RAISE EXCEPTION 'Phiên đã hết hạn'; END IF;
 FOR source IN SELECT * FROM (VALUES
  ('intakes','SELECT * FROM public.intakes ORDER BY id'),
  ('programs','SELECT * FROM public.programs ORDER BY id'),
  ('programVersions','SELECT * FROM public.program_versions ORDER BY id'),
  ('intakeMentors','SELECT * FROM public.intake_mentors WHERE is_active ORDER BY id'),
  ('courses','SELECT * FROM public.courses ORDER BY id'),
  ('sections','SELECT * FROM public.course_sections ORDER BY id'),
  ('materials','SELECT * FROM public.learning_materials ORDER BY id'),
  ('materialProgress','SELECT * FROM public.material_progress ORDER BY id'),
  ('enrollments','SELECT * FROM public.course_enrollments ORDER BY id'),
  ('assignments','SELECT * FROM public.assignments ORDER BY id'),
  ('quizzes','SELECT * FROM public.quizzes ORDER BY id'),
  ('questions','SELECT * FROM public.quiz_questions ORDER BY id'),
  ('gradeItems','SELECT * FROM public.grade_items ORDER BY id'),
  ('grades','SELECT * FROM public.grades ORDER BY id'),
  ('trainingSessions','SELECT * FROM public.training_sessions ORDER BY id'),
  ('sessionAttendance','SELECT * FROM public.session_attendance ORDER BY id'),
  ('makeupLinks','SELECT * FROM public.makeup_links ORDER BY id'),
  ('attendanceRecords','SELECT * FROM public.attendance_records ORDER BY id'),
  ('attendanceCorrections','SELECT * FROM public.attendance_correction_requests ORDER BY id'),
  ('attendanceAuditLogs','SELECT * FROM public.attendance_audit_logs ORDER BY id'),
  ('weeklyJournals','SELECT * FROM public.weekly_journals ORDER BY id'),
  ('checklistItems','SELECT * FROM public.checklist_items ORDER BY id'),
  ('mentoringMeetings','SELECT * FROM public.mentoring_meetings ORDER BY id'),
  ('mentoringPrivateNotes','SELECT * FROM public.mentoring_private_notes ORDER BY id'),
  ('mentoringTasks','SELECT * FROM public.mentoring_tasks ORDER BY id'),
  ('baselineSnapshots','SELECT * FROM public.baseline_snapshots ORDER BY id'),
  ('notifications','SELECT * FROM public.notifications WHERE recipient_id=auth.uid() ORDER BY created_at DESC LIMIT 50'),
  ('discussionThreads','SELECT * FROM public.discussion_threads ORDER BY id'),
  ('discussionPosts','SELECT * FROM public.discussion_posts ORDER BY id'),
  ('supportTickets','SELECT * FROM public.support_tickets ORDER BY id'),
  ('auditLogs','SELECT * FROM public.audit_logs ORDER BY server_time DESC LIMIT 150'),
  ('systemSettings','SELECT * FROM public.system_settings ORDER BY key'),
  ('kpiSnapshots','SELECT * FROM public.kpi_snapshots ORDER BY id'),
  ('journalRevisions','SELECT * FROM public.weekly_journal_revisions ORDER BY id'),
  ('checklistHistory','SELECT * FROM public.checklist_history ORDER BY id'),
  ('practiceEvents','SELECT * FROM public.practice_event_history ORDER BY id'),
  ('sessionHistory','SELECT * FROM public.session_attendance_history ORDER BY id'),
  ('users','SELECT id,code,full_name,display_email,role,account_status,must_change_password,department,created_at FROM public.profiles WHERE app_current_role()<>''manager'' ORDER BY id'),
  ('memberships','SELECT to_jsonb(m) || CASE WHEN app_is_admin() OR app_is_assigned_mentor(m.intake_id) THEN jsonb_build_object(''private_note'',coalesce(n.note,'''')) ELSE ''{}''::jsonb END AS row_data FROM public.intake_memberships m LEFT JOIN public.membership_private_notes n ON n.membership_id=m.id WHERE app_current_role()<>''manager'' ORDER BY m.id'),
  ('managerScopes','SELECT * FROM public.manager_scopes WHERE app_is_admin() ORDER BY intake_id,manager_id'),
  ('answerKeys','SELECT * FROM public.quiz_answer_keys ORDER BY question_id'),
  ('fileObjects','SELECT id,original_name,mime_type,size_bytes,entity_type,entity_id,course_id,owner_id,created_at FROM public.file_objects ORDER BY id'),
  ('lifecycleHistory','SELECT * FROM public.lifecycle_history WHERE app_current_role()<>''manager'' ORDER BY created_at DESC'),
  ('submissions','SELECT * FROM public.rpc_read_submissions() ORDER BY id'),
  ('attempts','SELECT * FROM public.rpc_read_quiz_attempts() ORDER BY id'),
  ('answers','SELECT * FROM public.rpc_read_quiz_answers() ORDER BY id'),
  ('submissionRevisions','SELECT * FROM public.rpc_read_submission_revisions() ORDER BY id')
 ) AS sources(name,query) LOOP
   EXECUTE 'SELECT coalesce(jsonb_agg(t),''[]''::jsonb) FROM ('||source.query||') t' INTO rows;
   IF jsonb_array_length(rows)>50000 THEN RAISE EXCEPTION 'Phạm vi dữ liệu quá lớn; cần phân trang trước khi mở rộng'; END IF;
   IF source.name='memberships' THEN SELECT coalesce(jsonb_agg(x->'row_data'),'[]'::jsonb) INTO rows FROM jsonb_array_elements(rows) x; END IF;
   result:=result||jsonb_build_object(source.name,rows);
 END LOOP;RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.rpc_workspace_bundle() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rpc_workspace_bundle() TO authenticated,service_role;
