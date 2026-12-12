-- Filter to the caller before evaluating per-row policies. This preserves RLS,
-- avoids scanning 100 learners' checklists for every learner request, and does
-- not increase statement timeouts to hide slow queries.
CREATE INDEX checklist_owner_course ON public.checklist_items(learner_id,course_id);
CREATE INDEX enrollment_owner ON public.course_enrollments(user_id,course_id);
CREATE INDEX journal_owner ON public.weekly_journals(learner_id,course_id);
CREATE INDEX clock_owner_history ON public.attendance_records(user_id,work_date DESC);
CREATE INDEX task_owner ON public.mentoring_tasks(learner_id,intake_id);
DO $$ DECLARE definition text; f record; BEGIN
 SELECT pg_get_functiondef('public.rpc_workspace_bundle()'::regprocedure) INTO definition;
 definition:=replace(definition,'EXECUTE ''SELECT coalesce(jsonb_agg(t)',
 $patch$IF app_current_role()='learner' THEN
   IF source.name='checklistItems' THEN source.query:='SELECT * FROM public.checklist_items WHERE learner_id=(SELECT auth.uid()) ORDER BY id';
   ELSIF source.name='enrollments' THEN source.query:='SELECT * FROM public.course_enrollments WHERE user_id=(SELECT auth.uid()) ORDER BY id';
   ELSIF source.name='weeklyJournals' THEN source.query:='SELECT * FROM public.weekly_journals WHERE learner_id=(SELECT auth.uid()) ORDER BY id';
   ELSIF source.name='attendanceRecords' THEN source.query:='SELECT * FROM public.attendance_records WHERE user_id=(SELECT auth.uid()) ORDER BY id';
   ELSIF source.name='mentoringTasks' THEN source.query:='SELECT * FROM public.mentoring_tasks WHERE learner_id=(SELECT auth.uid()) ORDER BY id';
   ELSIF source.name='mentoringMeetings' THEN source.query:='SELECT * FROM public.mentoring_meetings WHERE learner_id=(SELECT auth.uid()) ORDER BY id';
   ELSIF source.name='baselineSnapshots' THEN source.query:='SELECT * FROM public.baseline_snapshots WHERE learner_id=(SELECT auth.uid()) ORDER BY id';
   ELSIF source.name='practiceEvents' THEN source.query:='SELECT * FROM public.practice_event_history WHERE learner_id=(SELECT auth.uid()) ORDER BY id';
   ELSIF source.name='lifecycleHistory' THEN source.query:='SELECT * FROM public.lifecycle_history WHERE user_id=(SELECT auth.uid()) ORDER BY id';
   END IF;
 END IF;
 EXECUTE 'SELECT coalesce(jsonb_agg(t)$patch$);
 EXECUTE definition;
 FOR f IN SELECT oid FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN('rpc_read_submissions','rpc_read_quiz_attempts','rpc_read_quiz_answers','rpc_read_submission_revisions') LOOP
  definition:=pg_get_functiondef(f.oid);
  definition:=regexp_replace(definition,'OR app_can_review_course\(([^)]+)\)','OR ((SELECT app_current_role()) IN (''admin'',''mentor'') AND app_can_review_course(\1))','g');
  EXECUTE definition;
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.app_directory_users() RETURNS TABLE(id uuid,code text,full_name text,display_email text,role text,account_status text,must_change_password boolean,department text,created_at timestamptz,username text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT app_is_active_user() OR app_current_role()='manager' THEN RETURN; END IF;
 IF app_current_role()='learner' THEN
   RETURN QUERY SELECT p.id,p.code,p.full_name,p.display_email,p.role,p.account_status,p.must_change_password,p.department,p.created_at,coalesce(a.username,p.code)
   FROM profiles p LEFT JOIN auth_login_aliases a ON a.user_id=p.id WHERE p.id=auth.uid();
 ELSE
   RETURN QUERY SELECT p.id,p.code,p.full_name,p.display_email,p.role,p.account_status,p.must_change_password,p.department,p.created_at,coalesce(a.username,p.code)
   FROM profiles p LEFT JOIN auth_login_aliases a ON a.user_id=p.id
   WHERE app_is_admin() OR EXISTS(SELECT 1 FROM intake_memberships m WHERE m.user_id=p.id AND app_is_assigned_mentor(m.intake_id));
 END IF;
END $$;
